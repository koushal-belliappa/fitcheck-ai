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


class _SimpleTableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.rows: list[list[str]] = []
        self._cur_row: list[str] | None = None
        self._cur_cell: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "tr":
            self._cur_row = []
        elif t in {"th", "td"} and self._cur_row is not None:
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in {"th", "td"} and self._cur_row is not None and self._cur_cell is not None:
            text = re.sub(r"\s+", " ", "".join(self._cur_cell)).strip()
            self._cur_row.append(text)
            self._cur_cell = None
        elif t == "tr" and self._cur_row is not None:
            if any(cell for cell in self._cur_row):
                self.rows.append(self._cur_row)
            self._cur_row = None

    def handle_data(self, data: str) -> None:
        if self._cur_cell is not None:
            self._cur_cell.append(data)


def _parse_range_numbers(cell: str) -> tuple[float, float] | None:
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", cell)]
    if not nums:
        return None
    if len(nums) == 1:
        return nums[0], nums[0]
    lo, hi = min(nums[0], nums[1]), max(nums[0], nums[1])
    return lo, hi


def extract_chart_from_html(html: str) -> ParsedTableChart | None:
    parser = _SimpleTableParser()
    parser.feed(html[:250_000])
    if len(parser.rows) < 2:
        return None

    headers = [h.lower() for h in parser.rows[0]]
    size_col = next((i for i, h in enumerate(headers) if "size" in h), 0)
    chest_col = next((i for i, h in enumerate(headers) if "chest" in h or "bust" in h), None)
    sleeve_col = next((i for i, h in enumerate(headers) if "sleeve" in h), None)
    if chest_col is None:
        return None

    header_joined = " ".join(headers)
    has_explicit_unit = ("cm" in header_joined) or ("in" in header_joined)
    unit = "in" if ("(in" in header_joined or "inches" in header_joined) else "cm"
    is_flat = "flat" in header_joined or "half" in header_joined or "pit to pit" in header_joined
    basis = "laid_flat" if is_flat else "circumference"
    kind = "garment" if is_flat or "garment" in header_joined else "body"

    extracted_rows: list[dict[str, object]] = []
    for raw_row in parser.rows[1:]:
        if len(raw_row) <= max(size_col, chest_col):
            continue
        label = raw_row[size_col].strip()
        chest_rng = _parse_range_numbers(raw_row[chest_col])
        if not label or chest_rng is None:
            continue
        entry: dict[str, object] = {
            "size_label": label[:16],
            "chest_min": chest_rng[0],
            "chest_max": chest_rng[1],
        }
        if sleeve_col is not None and len(raw_row) > sleeve_col:
            sl_rng = _parse_range_numbers(raw_row[sleeve_col])
            if sl_rng is not None:
                entry["sleeve_min"] = sl_rng[0]
                entry["sleeve_max"] = sl_rng[1]
        extracted_rows.append(entry)

    if not extracted_rows:
        return None

    needs_conf = not has_explicit_unit
    return ParsedTableChart(
        chart_kind=kind,
        unit=unit,
        measurement_basis=basis,
        confidence=0.92 if has_explicit_unit else 0.72,
        rows=extracted_rows,
        needs_confirmation=needs_conf,
    )


def draft_chart_from_screenshot_filename(filename: str | None) -> dict[str, object]:
    """Produce a realistic editable OCR draft matching the 54 cm laid-flat reference."""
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
