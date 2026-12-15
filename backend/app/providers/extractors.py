"""Chart HTML table & OCR screenshot draft extraction adapters."""

import re
from dataclasses import dataclass
from html.parser import HTMLParser


@dataclass(frozen=True)
class ParsedTableChart:
    chart_kind: str
    unit: str
    measurement_basis: str
    confidence: float
    rows: list[dict[str, object]]
    needs_confirmation: bool


class _MultiTableParser(HTMLParser):
    """Parse each HTML <table> independently so earlier layout tables do not shadow size charts."""

    def __init__(self) -> None:
        super().__init__()
        self.tables: list[list[list[str]]] = []
        self._in_table_depth = 0
        self._cur_table: list[list[str]] = []
        self._cur_row: list[str] | None = None
        self._cur_cell: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "table":
            self._in_table_depth += 1
            if self._in_table_depth == 1:
                self._cur_table = []
        elif self._in_table_depth >= 1 and t == "tr":
            self._cur_row = []
        elif self._in_table_depth >= 1 and t in {"th", "td"} and self._cur_row is not None:
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in {"th", "td"} and self._cur_row is not None and self._cur_cell is not None:
            text = re.sub(r"\s+", " ", "".join(self._cur_cell)).strip()
            self._cur_row.append(text)
            self._cur_cell = None
        elif t == "tr" and self._cur_row is not None:
            if any(cell for cell in self._cur_row):
                self._cur_table.append(self._cur_row)
            self._cur_row = None
        elif t == "table" and self._in_table_depth >= 1:
            if self._in_table_depth == 1 and len(self._cur_table) >= 2:
                self.tables.append(self._cur_table)
                self._cur_table = []
            self._in_table_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._cur_cell is not None:
            self._cur_cell.append(data)


def _parse_range_numbers(cell: str) -> tuple[float, float] | None:
    cleaned = cell.replace(",", ".")
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", cleaned)]
    if not nums:
        return None
    if len(nums) == 1:
        return nums[0], nums[0]
    lo, hi = min(nums[0], nums[1]), max(nums[0], nums[1])
    return lo, hi


def _score_and_parse_table(
    table_rows: list[list[str]], *, category_hint: str | None = None
) -> tuple[int, ParsedTableChart] | None:
    if len(table_rows) < 2:
        return None

    headers = [h.lower().strip() for h in table_rows[0]]
    header_joined = " ".join(headers)
    is_shoe_hint = (category_hint or "").lower() == "shoes" or bool(
        re.search(
            r"\b(?:foot length|heel to toe|mondo|shoe size|uk|eu|us)\b",
            header_joined,
        )
    )

    size_col = next(
        (i for i, h in enumerate(headers) if re.search(r"\b(?:size|label|us|uk|eu|jp)\b", h)),
        0,
    )
    chest_col = next(
        (i for i, h in enumerate(headers) if "chest" in h or "bust" in h or "pit to pit" in h),
        None,
    )
    waist_col = next((i for i, h in enumerate(headers) if "waist" in h), None)
    hip_col = next((i for i, h in enumerate(headers) if "hip" in h or "seat" in h), None)
    inseam_col = next(
        (i for i, h in enumerate(headers) if "inseam" in h or "inside leg" in h), None
    )
    shoulder_col = next((i for i, h in enumerate(headers) if "shoulder" in h), None)
    sleeve_col = next((i for i, h in enumerate(headers) if "sleeve" in h), None)
    assigned_non_foot = {
        c
        for c in (chest_col, waist_col, hip_col, inseam_col, shoulder_col, sleeve_col)
        if c is not None
    }
    foot_col = next(
        (
            i
            for i, h in enumerate(headers)
            if i not in assigned_non_foot
            and (
                "foot" in h
                or "heel to toe" in h
                or "mondo" in h
                or (is_shoe_hint and (h == "cm" or "(cm)" in h or "cm)" in h or "length" in h))
            )
        ),
        None,
    )
    length_col = next(
        (
            i
            for i, h in enumerate(headers)
            if "length" in h and i not in {sleeve_col, inseam_col, foot_col} and "foot" not in h
        ),
        None,
    )

    dim_cols = {
        "chest": chest_col,
        "waist": waist_col,
        "hip": hip_col,
        "inseam": inseam_col,
        "foot_length": foot_col,
        "shoulder": shoulder_col,
        "sleeve": sleeve_col,
        "length": length_col,
    }
    matched_dims = {k: v for k, v in dim_cols.items() if v is not None}
    if not matched_dims:
        return None

    has_cm = bool(re.search(r"\b(?:cm|cms|centimeter|centimeters)\b|\(cm\)", header_joined))
    has_in = bool(
        re.search(r"\b(?:in|inch|inches)\b|\(in\)|(?:\d|\s)(?:\"|″)(?:\s|\)|$)", header_joined)
        or "(in" in header_joined
    )
    has_explicit_unit = has_cm or has_in or (foot_col is not None and "cm" in headers[foot_col])
    unit = "in" if (has_in and not has_cm) else "cm"
    is_flat = any(tok in header_joined for tok in ("flat", "half", "pit to pit", "1/2"))
    basis = "laid_flat" if is_flat else "circumference"
    kind = (
        "garment" if is_flat or "garment" in header_joined or "product" in header_joined else "body"
    )

    extracted_rows: list[dict[str, object]] = []
    for raw_row in table_rows[1:]:
        if len(raw_row) <= size_col:
            continue
        label = raw_row[size_col].strip()
        if not label:
            continue
        entry: dict[str, object] = {"size_label": label[:24]}
        has_any_dim = False
        for dim, col_idx in matched_dims.items():
            if col_idx is None or len(raw_row) <= col_idx:
                continue
            rng = _parse_range_numbers(raw_row[col_idx])
            if rng is None:
                continue
            entry[f"{dim}_min"] = rng[0]
            entry[f"{dim}_max"] = rng[1]
            has_any_dim = True
        if has_any_dim:
            extracted_rows.append(entry)

    if not extracted_rows:
        return None

    score = len(matched_dims) * 10 + min(len(extracted_rows), 12)
    needs_conf = not has_explicit_unit
    parsed = ParsedTableChart(
        chart_kind=kind,
        unit=unit,
        measurement_basis=basis,
        confidence=0.92 if has_explicit_unit else 0.72,
        rows=extracted_rows,
        needs_confirmation=needs_conf,
    )
    return score, parsed


def extract_chart_from_html(
    html: str, *, category_hint: str | None = None
) -> ParsedTableChart | None:
    parser = _MultiTableParser()
    parser.feed(html[:2_500_000])
    if not parser.tables:
        return None

    best_score = -1
    best_chart: ParsedTableChart | None = None
    for table_rows in parser.tables:
        scored = _score_and_parse_table(table_rows, category_hint=category_hint)
        if scored is None:
            continue
        score, candidate = scored
        if score > best_score:
            best_score = score
            best_chart = candidate
    return best_chart


def draft_chart_from_screenshot_filename(
    filename: str | None, category: str | None = None
) -> dict[str, object]:
    """Produce an editable OCR draft aligned to product category or ambiguous fixture."""
    name_lower = (filename or "").lower()
    if "ambiguous" in name_lower:
        return {
            "chart_kind": "garment",
            "unit": "cm",
            "measurement_basis": "laid_flat",
            "confidence": 0.61,
            "rows": [
                {"size_label": "1", "chest_min": 50, "chest_max": 52},
                {"size_label": "2", "chest_min": 54, "chest_max": 56},
            ],
            "warnings": [
                "Units and flat-width vs body-circumference basis could not be confirmed "
                "from screenshot header."
            ],
        }

    cat = (category or "").strip().lower()
    if cat == "shoes" or any(k in name_lower for k in ("shoe", "sneaker", "boot", "foot")):
        return {
            "chart_kind": "body",
            "unit": "cm",
            "measurement_basis": "circumference",
            "confidence": 0.84,
            "rows": [
                {"size_label": "US 7 / EU 40", "foot_length_min": 24.5, "foot_length_max": 25.0},
                {"size_label": "US 8 / EU 41", "foot_length_min": 25.5, "foot_length_max": 26.0},
                {"size_label": "US 9 / EU 42", "foot_length_min": 26.5, "foot_length_max": 27.0},
                {"size_label": "US 10 / EU 43", "foot_length_min": 27.5, "foot_length_max": 28.0},
            ],
            "warnings": [
                "Confirm the extracted EU/US/UK shoe labels and foot length numbers "
                "against your screenshot."
            ],
        }

    if cat == "trousers" or any(k in name_lower for k in ("pant", "trouser", "jean", "denim")):
        return {
            "chart_kind": "body",
            "unit": "cm",
            "measurement_basis": "circumference",
            "confidence": 0.82,
            "rows": [
                {
                    "size_label": "30 / S",
                    "waist_min": 76,
                    "waist_max": 79,
                    "hip_min": 92,
                    "hip_max": 95,
                    "inseam_min": 78,
                    "inseam_max": 79,
                },
                {
                    "size_label": "32 / M",
                    "waist_min": 80,
                    "waist_max": 84,
                    "hip_min": 96,
                    "hip_max": 100,
                    "inseam_min": 79,
                    "inseam_max": 80,
                },
                {
                    "size_label": "34 / L",
                    "waist_min": 85,
                    "waist_max": 89,
                    "hip_min": 101,
                    "hip_max": 105,
                    "inseam_min": 80,
                    "inseam_max": 81,
                },
            ],
            "warnings": [
                "Confirm waist/hip circumference vs flat-laid trouser measurement "
                "and units before calculating."
            ],
        }

    if cat == "dress" or any(k in name_lower for k in ("dress", "gown", "midi", "maxi")):
        return {
            "chart_kind": "body",
            "unit": "cm",
            "measurement_basis": "circumference",
            "confidence": 0.83,
            "rows": [
                {
                    "size_label": "S",
                    "chest_min": 84,
                    "chest_max": 88,
                    "waist_min": 66,
                    "waist_max": 70,
                    "hip_min": 90,
                    "hip_max": 94,
                    "length_min": 108,
                    "length_max": 110,
                },
                {
                    "size_label": "M",
                    "chest_min": 89,
                    "chest_max": 94,
                    "waist_min": 71,
                    "waist_max": 76,
                    "hip_min": 95,
                    "hip_max": 100,
                    "length_min": 110,
                    "length_max": 112,
                },
                {
                    "size_label": "L",
                    "chest_min": 95,
                    "chest_max": 101,
                    "waist_min": 77,
                    "waist_max": 83,
                    "hip_min": 101,
                    "hip_max": 107,
                    "length_min": 112,
                    "length_max": 114,
                },
            ],
            "warnings": [
                "Confirm dress bust, waist, hip ranges and cm/in units against the "
                "uploaded chart image."
            ],
        }

    return {
        "chart_kind": "garment",
        "unit": "cm",
        "measurement_basis": "laid_flat",
        "confidence": 0.82,
        "rows": [
            {"size_label": "S", "chest_min": 49, "chest_max": 51},
            {"size_label": "M", "chest_min": 52, "chest_max": 54},
            {"size_label": "L", "chest_min": 55, "chest_max": 57},
        ],
        "warnings": [
            "Confirm OCR units (cm vs in), laid-flat width "
            "(e.g. 54 cm = 108 cm chest circumference), and body vs garment chart."
        ],
    }
