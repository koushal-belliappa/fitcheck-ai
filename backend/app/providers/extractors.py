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


def scan_chart(image: bytes, category: str) -> ParsedTableChart:
    """Run local English OCR on validated pixels. Never infer rows from filenames."""
    import subprocess

    from app.core.errors import AppError

    try:
        result = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"],
            input=image,
            capture_output=True,
            timeout=12,
            check=True,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise AppError(
            code="OCR_UNAVAILABLE",
            status_code=503,
            message="Chart scanning is unavailable. Enter the measurements manually.",
        ) from exc
    return parse_chart_text(result.stdout.decode("utf-8", errors="replace"), category)


def parse_chart_text(text: str, category: str) -> ParsedTableChart:
    from app.core.errors import AppError

    lines = [line.replace("|", " ").strip() for line in text.splitlines() if line.strip()]
    for index, line in enumerate(lines):
        if not re.search(r"\b(size|label|uk|eu|us)\b", line, re.I):
            continue
        headers = re.findall(
            r"\b(?:size|label|uk|eu|us|chest|bust|waist|hips?|inseam|shoulder|"
            r"sleeve(?: length)?|foot(?: length)?|length)\b",
            line,
            re.I,
        )
        if len(headers) < 2:
            continue
        context = " ".join(lines[max(0, index - 1) : index + 1])
        headers[-1] += " " + " ".join(
            re.findall(r"\b(?:flat|half|garment|cm|in|inch|inches)\b", context, re.I)
        )
        rows = [headers]
        for raw in lines[index + 1 :]:
            cells = re.sub(r"(?<=\d)\s*[-??]\s*(?=\d)", "-", raw).split()
            if len(cells) == len(headers):
                rows.append(cells)
        parsed = _score_and_parse_table(rows, category_hint=category)
        if parsed:
            return parsed[1]
    raise AppError(
        code="CHART_UNREADABLE",
        status_code=422,
        message=(
            "No readable size table found. Crop to the headers and rows or enter sizes manually."
        ),
    )
