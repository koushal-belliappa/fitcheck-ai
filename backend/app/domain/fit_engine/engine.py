"""Pure deterministic garment sizing engine.

Must remain completely free of web framework, database, HTTP, and LLM imports.
"""

from dataclasses import dataclass, field
from typing import Literal

Unit = Literal["cm", "in"]
ChartKind = Literal["body", "garment"]
MeasurementBasis = Literal["circumference", "laid_flat"]
FitPreference = Literal["snug", "regular", "relaxed"]
RecommendationStatus = Literal["recommended", "needs_input", "outside_chart"]
ConfidenceLevel = Literal["high", "medium", "low"]

CM_PER_INCH = 2.54

GARMENT_EASE_CM: dict[FitPreference, dict[str, float]] = {
    "snug": {"chest": 2.0, "shoulder": 1.0, "length": 0.0},
    "regular": {"chest": 6.0, "shoulder": 2.0, "length": 0.0},
    "relaxed": {"chest": 11.0, "shoulder": 3.5, "length": 0.0},
}

BODY_PREFERENCE_OFFSET_CM: dict[FitPreference, dict[str, float]] = {
    "snug": {"chest": -1.5, "shoulder": -0.5, "length": 0.0},
    "regular": {"chest": 0.0, "shoulder": 0.0, "length": 0.0},
    "relaxed": {"chest": 2.5, "shoulder": 1.0, "length": 0.0},
}


@dataclass(frozen=True)
class ChartRowSpec:
    size_label: str
    chest_min: float | None = None
    chest_max: float | None = None
    shoulder_min: float | None = None
    shoulder_max: float | None = None
    length_min: float | None = None
    length_max: float | None = None


@dataclass(frozen=True)
class ReviewNote:
    area: str
    direction: str  # "runs_small" | "true_to_size" | "runs_large"
    count: int
    snippet: str


@dataclass(frozen=True)
class SizeOption:
    size_label: str
    chart_range_text: str
    reason: str


@dataclass(frozen=True)
class EvidenceRecord:
    source_type: Literal["product_chart", "measurement", "review_signal", "brand_memory"]
    summary: str
    count: int | None = None
    value: float | None = None
    unit: str | None = None


@dataclass(frozen=True)
class FitRecommendation:
    status: RecommendationStatus
    best_size: SizeOption | None
    alternative: SizeOption | None
    confidence: ConfidenceLevel
    measurements_used: dict[str, float]
    chart_evidence: list[EvidenceRecord] = field(default_factory=list)
    review_evidence: list[EvidenceRecord] = field(default_factory=list)
    missing_fields: list[str] = field(default_factory=list)
    next_action: str | None = None


def to_cm(value: float, unit: Unit) -> float:
    return value * CM_PER_INCH if unit == "in" else value


def from_cm(value_cm: float, unit: Unit) -> float:
    return value_cm / CM_PER_INCH if unit == "in" else value_cm


def _format_num(value: float) -> str:
    rounded = round(value, 1)
    if abs(rounded - round(rounded)) < 0.05:
        return str(int(round(rounded)))
    return f"{rounded:.1f}"


def required_measurements_for_rows(rows: list[ChartRowSpec]) -> list[str]:
    fields: list[str] = []
    if any(r.chest_min is not None or r.chest_max is not None for r in rows):
        fields.append("chest")
    if any(r.shoulder_min is not None or r.shoulder_max is not None for r in rows):
        fields.append("shoulder")
    if any(r.length_min is not None or r.length_max is not None for r in rows):
        fields.append("length")
    return fields or ["chest"]


def _row_bounds_cm(
    row: ChartRowSpec,
    dim: str,
    chart_unit: Unit,
    basis: MeasurementBasis,
) -> tuple[float, float] | None:
    raw_min = getattr(row, f"{dim}_min")
    raw_max = getattr(row, f"{dim}_max")
    if raw_min is None and raw_max is None:
        return None
    low = raw_min if raw_min is not None else raw_max
    high = raw_max if raw_max is not None else raw_min
    assert low is not None and high is not None
    if low > high:
        low, high = high, low
    factor = 2.0 if (basis == "laid_flat" and dim in {"chest", "shoulder"}) else 1.0
    return to_cm(low * factor, chart_unit), to_cm(high * factor, chart_unit)


def _format_range(
    row: ChartRowSpec,
    dim: str,
    chart_unit: Unit,
    basis: MeasurementBasis,
    display_unit: Unit,
) -> str:
    bounds = _row_bounds_cm(row, dim, chart_unit, basis)
    if bounds is None:
        return "Chart range unavailable"
    low = from_cm(bounds[0], display_unit)
    high = from_cm(bounds[1], display_unit)
    if abs(low - high) < 0.15:
        return f"{_format_num(low)} {display_unit} {dim}"
    return f"{_format_num(low)}–{_format_num(high)} {display_unit} {dim}"


def _distance_to_band(target: float, low: float, high: float) -> float:
    if low <= target <= high:
        return 0.0
    return (low - target) if target < low else (target - high)


def recommend_size(
    *,
    brand: str,
    rows: list[ChartRowSpec],
    chart_kind: ChartKind,
    chart_unit: Unit,
    measurement_basis: MeasurementBasis,
    measurements: dict[str, float],
    measurement_unit: Unit,
    preference: FitPreference,
    review_notes: list[ReviewNote] | None = None,
    known_brand_size: str | None = None,
) -> FitRecommendation:
    if not rows:
        return FitRecommendation(
            status="needs_input",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used={},
            next_action="Add or confirm at least one size chart row before calculating.",
        )

    req_fields = required_measurements_for_rows(rows)
    primary_dim = "chest" if "chest" in req_fields else req_fields[0]

    provided = {k: v for k, v in measurements.items() if k in req_fields and v > 0}
    missing = [f for f in req_fields if f not in provided]

    if primary_dim not in provided:
        return FitRecommendation(
            status="needs_input",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used=provided,
            missing_fields=missing or [primary_dim],
            next_action=(
                f"Enter your {primary_dim} measurement to compare against the {brand} chart."
            ),
        )

    # Compute comparable target values in cm (incorporating garment ease or body fit offset).
    offsets = (
        GARMENT_EASE_CM[preference]
        if chart_kind == "garment"
        else BODY_PREFERENCE_OFFSET_CM[preference]
    )

    targets_cm: dict[str, float] = {}
    for dim, val in provided.items():
        targets_cm[dim] = to_cm(val, measurement_unit) + offsets.get(dim, 0.0)

    primary_target = targets_cm[primary_dim]
    row_entries: list[tuple[int, ChartRowSpec, tuple[float, float]]] = []
    for idx, row in enumerate(rows):
        b = _row_bounds_cm(row, primary_dim, chart_unit, measurement_basis)
        if b is not None:
            row_entries.append((idx, row, b))

    if not row_entries:
        return FitRecommendation(
            status="needs_input",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used=provided,
            missing_fields=[primary_dim],
            next_action="Confirm chart numeric ranges for the primary measurement.",
        )

    # Sort rows ascending by midpoint so monotonicity holds even if input rows are unordered.
    row_entries.sort(key=lambda item: (item[2][0] + item[2][1]) / 2.0)

    min_chart_cm = row_entries[0][2][0]
    max_chart_cm = row_entries[-1][2][1]
    outside_tolerance_cm = 4.0

    if primary_target < min_chart_cm - outside_tolerance_cm:
        min_disp = _format_num(from_cm(min_chart_cm, measurement_unit))
        entered_disp = _format_num(provided[primary_dim])
        return FitRecommendation(
            status="outside_chart",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used=provided,
            chart_evidence=[
                EvidenceRecord(
                    source_type="product_chart",
                    summary=(
                        f"Smallest listed size {row_entries[0][1].size_label} starts at "
                        f"{min_disp} {measurement_unit} {primary_dim}."
                    ),
                    value=round(from_cm(min_chart_cm, measurement_unit), 1),
                    unit=measurement_unit,
                )
            ],
            next_action=(
                f"{entered_disp} {measurement_unit} is below the smallest listed size "
                f"({min_disp} {measurement_unit}). Check youth/petite sizing or verify your unit."
            ),
        )

    if primary_target > max_chart_cm + outside_tolerance_cm:
        max_disp = _format_num(from_cm(max_chart_cm, measurement_unit))
        entered_disp = _format_num(provided[primary_dim])
        return FitRecommendation(
            status="outside_chart",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used=provided,
            chart_evidence=[
                EvidenceRecord(
                    source_type="product_chart",
                    summary=(
                        f"Largest listed size {row_entries[-1][1].size_label} ends at "
                        f"{max_disp} {measurement_unit} {primary_dim}."
                    ),
                    value=round(from_cm(max_chart_cm, measurement_unit), 1),
                    unit=measurement_unit,
                )
            ],
            next_action=(
                f"{entered_disp} {measurement_unit} exceeds the largest listed size "
                f"({max_disp} {measurement_unit}). Check extended sizing or verify your unit."
            ),
        )

    # Score every size deterministically: primary distance, secondary dims distance, center offset.
    # Review signals only break near-exact ties without overriding the chart range.
    review_nudge = 0.0
    notes = review_notes or []
    for note in notes:
        if note.direction == "runs_small" and note.count >= 3:
            review_nudge += 0.35
        elif note.direction == "runs_large" and note.count >= 3:
            review_nudge -= 0.35

    def score_entry(
        entry: tuple[int, ChartRowSpec, tuple[float, float]],
    ) -> tuple[float, float, int]:
        pos, row, (low, high) = entry
        dist = _distance_to_band(primary_target, low, high)
        sec_penalty = 0.0
        for dim in req_fields:
            if dim == primary_dim or dim not in targets_cm:
                continue
            sb = _row_bounds_cm(row, dim, chart_unit, measurement_basis)
            if sb is not None:
                sec_penalty += _distance_to_band(targets_cm[dim], sb[0], sb[1]) * 0.4
        midpoint = (low + high) / 2.0
        # Slight tie-break toward larger size when runs_small review signal is strong
        center_diff = abs((primary_target + review_nudge) - midpoint)
        return (round(dist + sec_penalty, 6), round(center_diff, 6), pos)

    ranked = sorted(row_entries, key=score_entry)
    best_pos, best_row, best_bounds = ranked[0]
    best_range_text = _format_range(
        best_row, primary_dim, chart_unit, measurement_basis, measurement_unit
    )

    entered_disp = _format_num(provided[primary_dim])
    pref_label = preference.capitalize()
    best_dist = _distance_to_band(primary_target, best_bounds[0], best_bounds[1])

    between_sizes = best_dist > 0.0 or (
        len(ranked) > 1
        and min(abs(primary_target - best_bounds[0]), abs(primary_target - best_bounds[1])) <= 1.0
    )

    if best_dist == 0.0 and not between_sizes:
        best_reason = (
            f"{entered_disp} {measurement_unit} sits cleanly inside {brand}'s "
            f"{best_range_text} range for a {pref_label} fit."
        )
    else:
        best_reason = (
            f"{entered_disp} {measurement_unit} sits near the edge of {brand}'s "
            f"{best_range_text} band for a {pref_label} fit."
        )

    best_opt = SizeOption(
        size_label=best_row.size_label,
        chart_range_text=best_range_text,
        reason=best_reason,
    )

    alt_opt: SizeOption | None = None
    if len(ranked) > 1:
        _, alt_row, alt_bounds = ranked[1]
        alt_range = _format_range(
            alt_row, primary_dim, chart_unit, measurement_basis, measurement_unit
        )
        is_larger = (alt_bounds[0] + alt_bounds[1]) > (best_bounds[0] + best_bounds[1])
        diff_cm = abs(
            ((alt_bounds[0] + alt_bounds[1]) / 2.0) - ((best_bounds[0] + best_bounds[1]) / 2.0)
        )
        diff_disp = _format_num(from_cm(diff_cm, measurement_unit))
        alt_reason = (
            f"Size up to {alt_row.size_label} for +{diff_disp} {measurement_unit} more chest room."
            if is_larger
            else (
                f"Size down to {alt_row.size_label} for a closer "
                f"-{diff_disp} {measurement_unit} trim."
            )
        )
        alt_opt = SizeOption(
            size_label=alt_row.size_label,
            chart_range_text=alt_range,
            reason=alt_reason,
        )

    # Confidence calculation
    if missing or between_sizes:
        confidence: ConfidenceLevel = "medium"
    elif best_dist > 0:
        confidence = "low"
    else:
        confidence = "high"

    if known_brand_size and known_brand_size.strip().upper() != best_row.size_label.upper():
        confidence = "medium" if confidence == "high" else confidence

    chart_evidence: list[EvidenceRecord] = [
        EvidenceRecord(
            source_type="product_chart",
            summary=(
                f"{chart_kind.capitalize()} chart "
                f"({chart_unit}, {measurement_basis.replace('_', ' ')}): "
                f"{best_row.size_label} covers {best_range_text}."
            ),
            value=round(from_cm(best_bounds[0], measurement_unit), 1),
            unit=measurement_unit,
        ),
        EvidenceRecord(
            source_type="measurement",
            summary=(
                f"{primary_dim.capitalize()} entered as {entered_disp} {measurement_unit} "
                f"({pref_label} fit)."
            ),
            value=round(provided[primary_dim], 1),
            unit=measurement_unit,
        ),
    ]

    if known_brand_size:
        clean_known = known_brand_size.strip()
        if clean_known.upper() == best_row.size_label.upper():
            chart_evidence.append(
                EvidenceRecord(
                    source_type="brand_memory",
                    summary=f"Matches your saved size ({clean_known}) in {brand}.",
                )
            )
        else:
            chart_evidence.append(
                EvidenceRecord(
                    source_type="brand_memory",
                    summary=(
                        f"Your saved size in {brand} is {clean_known}, "
                        f"while this item's chart points to {best_row.size_label}."
                    ),
                )
            )

    review_evidence = [
        EvidenceRecord(
            source_type="review_signal",
            summary=note.snippet,
            count=note.count,
        )
        for note in notes
    ]

    next_action = (
        f"Enter {', '.join(missing)} too for higher confidence."
        if missing
        else (
            (
                f"Close to the boundary between {best_opt.size_label} and "
                f"{alt_opt.size_label}; compare both."
            )
            if between_sizes and alt_opt
            else None
        )
    )

    return FitRecommendation(
        status="recommended",
        best_size=best_opt,
        alternative=alt_opt,
        confidence=confidence,
        measurements_used=provided,
        chart_evidence=chart_evidence,
        review_evidence=review_evidence,
        missing_fields=missing,
        next_action=next_action,
    )
