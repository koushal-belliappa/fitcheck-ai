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

# Explicit target wearing ease (garment circumference minus body circumference in cm)
# Assumes woven/mid-weight cotton jersey unless stretch overrides are supplied later.
GARMENT_EASE_RANGE_CM: dict[FitPreference, tuple[float, float]] = {
    "snug": (1.0, 4.0),
    "regular": (4.0, 9.0),
    "relaxed": (9.0, 15.0),
}

GARMENT_TARGET_EASE_CM: dict[FitPreference, dict[str, float]] = {
    "snug": {
        "chest": 2.5,
        "waist": 1.5,
        "hip": 2.0,
        "shoulder": 1.0,
        "sleeve": 0.0,
        "length": 0.0,
        "inseam": 0.0,
        "foot_length": 0.0,
    },
    "regular": {
        "chest": 6.5,
        "waist": 3.5,
        "hip": 4.5,
        "shoulder": 2.0,
        "sleeve": 0.0,
        "length": 0.0,
        "inseam": 0.0,
        "foot_length": 0.0,
    },
    "relaxed": {
        "chest": 11.5,
        "waist": 6.5,
        "hip": 7.5,
        "shoulder": 3.5,
        "sleeve": 0.0,
        "length": 0.0,
        "inseam": 0.0,
        "foot_length": 0.0,
    },
}

DIM_PRIORITY: dict[str, float] = {
    "chest": 1.0,
    "waist": 0.9,
    "hip": 0.85,
    "foot_length": 1.0,
    "inseam": 0.4,
    "shoulder": 0.45,
    "sleeve": 0.3,
    "length": 0.25,
}

DIMENSION_ORDER: tuple[str, ...] = (
    "chest",
    "waist",
    "hip",
    "foot_length",
    "inseam",
    "shoulder",
    "sleeve",
    "length",
)

CIRCUMFERENCE_DIMS: frozenset[str] = frozenset({"chest", "waist", "hip"})


@dataclass(frozen=True)
class ChartRowSpec:
    size_label: str
    chest_min: float | None = None
    chest_max: float | None = None
    waist_min: float | None = None
    waist_max: float | None = None
    hip_min: float | None = None
    hip_max: float | None = None
    inseam_min: float | None = None
    inseam_max: float | None = None
    foot_length_min: float | None = None
    foot_length_max: float | None = None
    shoulder_min: float | None = None
    shoulder_max: float | None = None
    sleeve_min: float | None = None
    sleeve_max: float | None = None
    length_min: float | None = None
    length_max: float | None = None


@dataclass(frozen=True)
class ReviewNote:
    area: str
    direction: str  # "runs_small" | "true_to_size" | "runs_large"
    count: int
    snippet: str
    source: str = "reviews"


@dataclass(frozen=True)
class SizeOption:
    size_label: str
    chart_range_text: str
    reason: str
    normalized_cm_range: str | None = None
    in_stock: bool | None = None


@dataclass(frozen=True)
class EvidenceRecord:
    source_type: Literal[
        "product_chart", "measurement", "review_signal", "brand_memory", "availability"
    ]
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


def default_fields_for_category(category: str | None) -> list[str]:
    norm = (category or "tshirt").strip().lower()
    if norm == "shoes":
        return ["foot_length"]
    if norm == "trousers":
        return ["waist", "hip", "inseam"]
    if norm == "dress":
        return ["chest", "waist", "hip", "length"]
    return ["chest"]


def required_measurements_for_rows(
    rows: list[ChartRowSpec], category: str | None = None
) -> list[str]:
    fields: list[str] = []
    for dim in DIMENSION_ORDER:
        if any(
            getattr(r, f"{dim}_min") is not None or getattr(r, f"{dim}_max") is not None
            for r in rows
        ):
            fields.append(dim)
    return fields or default_fields_for_category(category)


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
    # Only flat width circumferences (chest/waist/hip) double when source confirms laid_flat.
    # Sleeve, shoulder seam, inseam, foot_length, and length remain linear measurements.
    factor = 2.0 if (basis == "laid_flat" and dim in CIRCUMFERENCE_DIMS) else 1.0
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
    dim_label = dim.replace("_", " ")
    if abs(low - high) < 0.15:
        return f"{_format_num(low)} {display_unit} {dim_label}"
    return f"{_format_num(low)}–{_format_num(high)} {display_unit} {dim_label}"


def _distance_to_band(target: float, low: float, high: float) -> float:
    if low <= target <= high:
        return 0.0
    return (low - target) if target < low else (target - high)


def _deduplicate_reviews(notes: list[ReviewNote]) -> list[ReviewNote]:
    seen: dict[tuple[str, str, str], ReviewNote] = {}
    for note in notes:
        key = (
            note.area.strip().lower(),
            note.direction.strip().lower(),
            note.snippet.strip().lower(),
        )
        existing = seen.get(key)
        if existing is None or note.count > existing.count:
            seen[key] = note
    return list(seen.values())


def _single_row_match_index(
    row_entries: list[tuple[int, ChartRowSpec, tuple[float, float]]], val_cm: float
) -> int:
    best_idx = 0
    best_score = (float("inf"), float("inf"))
    for i, (_, _, (lo, hi)) in enumerate(row_entries):
        d = _distance_to_band(val_cm, lo, hi)
        c = abs(val_cm - (lo + hi) / 2.0)
        if (d, c) < best_score:
            best_score = (d, c)
            best_idx = i
    return best_idx


def _pick_primary_dimension(req_fields: list[str], category: str) -> str:
    norm = category.strip().lower()
    if norm == "shoes" and "foot_length" in req_fields:
        return "foot_length"
    if norm == "trousers" and "waist" in req_fields:
        return "waist"
    if "chest" in req_fields:
        return "chest"
    if "waist" in req_fields:
        return "waist"
    if "foot_length" in req_fields:
        return "foot_length"
    return req_fields[0]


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
    category: str = "tshirt",
    review_notes: list[ReviewNote] | None = None,
    known_brand_size: str | None = None,
    stock_by_size: dict[str, bool] | None = None,
) -> FitRecommendation:
    deduped_reviews = _deduplicate_reviews(review_notes or [])

    if not rows:
        fallback_ev: list[EvidenceRecord] = []
        if known_brand_size:
            fallback_ev.append(
                EvidenceRecord(
                    source_type="brand_memory",
                    summary=(
                        f"Directional clue only: you wear {known_brand_size} in {brand}. "
                        "Confirm a size chart to lock in an accurate recommendation."
                    ),
                )
            )
        return FitRecommendation(
            status="needs_input",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used={},
            chart_evidence=fallback_ev,
            review_evidence=[
                EvidenceRecord(source_type="review_signal", summary=n.snippet, count=n.count)
                for n in deduped_reviews
            ],
            next_action=(
                "Upload a chart screenshot or enter size rows "
                "to receive a definitive recommendation."
            ),
        )

    req_fields = required_measurements_for_rows(rows, category=category)
    primary_dim = _pick_primary_dimension(req_fields, category)
    primary_label = primary_dim.replace("_", " ")

    provided = {k: v for k, v in measurements.items() if k in req_fields and v > 0}
    missing = [f for f in req_fields if f not in provided]

    if primary_dim not in provided:
        brand_ev: list[EvidenceRecord] = []
        if known_brand_size:
            brand_ev.append(
                EvidenceRecord(
                    source_type="brand_memory",
                    summary=(
                        f"Saved size in {brand}: {known_brand_size} "
                        f"(awaiting {primary_label} measurement)."
                    ),
                )
            )
        return FitRecommendation(
            status="needs_input",
            best_size=None,
            alternative=None,
            confidence="low",
            measurements_used=provided,
            chart_evidence=brand_ev,
            review_evidence=[
                EvidenceRecord(source_type="review_signal", summary=n.snippet, count=n.count)
                for n in deduped_reviews
            ],
            missing_fields=missing or [primary_dim],
            next_action=(
                f"Enter your {primary_label} measurement to compare against the {brand} chart."
            ),
        )

    body_cm = {dim: to_cm(val, measurement_unit) for dim, val in provided.items()}
    # Body charts and footwear charts compare directly; finished-garment apparel charts
    # apply explicit wearing ease offsets for chest/waist/hip/shoulder.
    is_shoe = category.strip().lower() == "shoes" or primary_dim == "foot_length"
    if chart_kind == "garment" and not is_shoe:
        targets_cm = {
            dim: body_cm[dim] + GARMENT_TARGET_EASE_CM[preference].get(dim, 0.0) for dim in body_cm
        }
    else:
        targets_cm = dict(body_cm)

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
            next_action="Confirm numeric chart ranges before running fit matching.",
        )

    # Sort copy by midpoint while preserving each row's original `idx` for tie/order provenance.
    ordered_by_size = sorted(
        row_entries, key=lambda item: ((item[2][0] + item[2][1]) / 2.0, item[0])
    )

    min_chart_cm = ordered_by_size[0][2][0]
    max_chart_cm = ordered_by_size[-1][2][1]
    outside_tolerance_cm = 1.8 if is_shoe else 4.0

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
                        f"Smallest listed size {ordered_by_size[0][1].size_label} starts at "
                        f"{min_disp} {measurement_unit} {primary_label}."
                    ),
                    value=round(from_cm(min_chart_cm, measurement_unit), 1),
                    unit=measurement_unit,
                )
            ],
            next_action=(
                f"{entered_disp} {measurement_unit} is below the smallest listed size "
                f"({min_disp} {measurement_unit}). Check smaller sizing or verify your unit."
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
                        f"Largest listed size {ordered_by_size[-1][1].size_label} ends at "
                        f"{max_disp} {measurement_unit} {primary_label}."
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

    # Bounded nudges (<= 0.35 cm apparel, <= 0.2 cm footwear) break only near-ties.
    has_runs_small = any(n.direction == "runs_small" and n.count >= 3 for n in deduped_reviews)
    has_runs_large = any(n.direction == "runs_large" and n.count >= 3 for n in deduped_reviews)
    conflicting_reviews = has_runs_small and has_runs_large
    sparse_reviews = bool(deduped_reviews) and all(n.count < 3 for n in deduped_reviews)

    review_nudge = 0.0
    if not conflicting_reviews:
        nudge_cap = 0.2 if is_shoe else 0.35
        if has_runs_small:
            review_nudge = nudge_cap
        elif has_runs_large:
            review_nudge = -nudge_cap

    # On body/shoe charts, preference steers only borderline neighbors where adjacent
    # sizes are plausible without altering mid-band body fits.
    pref_nudge_cm = 0.0
    if is_shoe:
        if preference == "relaxed":
            pref_nudge_cm = 0.25
        elif preference == "snug":
            pref_nudge_cm = -0.15
    elif chart_kind == "body":
        if preference == "relaxed":
            pref_nudge_cm = 2.1
        elif preference == "snug":
            pref_nudge_cm = -1.6

    border_window_cm = 0.45 if is_shoe else 2.0
    plausible_count = sum(
        1
        for _, _, (lo, hi) in ordered_by_size
        if _distance_to_band(primary_target, lo, hi) <= border_window_cm
    )

    def score_entry(
        entry: tuple[int, ChartRowSpec, tuple[float, float]],
    ) -> tuple[float, float, int]:
        pos, row, (low, high) = entry
        raw_dist = _distance_to_band(primary_target, low, high)
        sec_penalty = 0.0
        for dim in req_fields:
            if dim == primary_dim or dim not in targets_cm:
                continue
            sb = _row_bounds_cm(row, dim, chart_unit, measurement_basis)
            if sb is not None:
                weight = DIM_PRIORITY.get(dim, 0.25)
                sec_penalty += _distance_to_band(targets_cm[dim], sb[0], sb[1]) * weight

        use_pref = (
            plausible_count > 1 and pref_nudge_cm != 0.0 and raw_dist <= (border_window_cm + 0.05)
        )
        effective_target = (
            primary_target + pref_nudge_cm + review_nudge
            if use_pref
            else primary_target + review_nudge
        )
        dist = _distance_to_band(effective_target, low, high) if use_pref else raw_dist

        center_diff = abs(effective_target - ((low + high) / 2.0))
        return (round(dist + sec_penalty, 6), round(center_diff, 6), pos)

    ranked = sorted(ordered_by_size, key=score_entry)
    best_pos, best_row, best_bounds = ranked[0]
    best_range_text = _format_range(
        best_row, primary_dim, chart_unit, measurement_basis, measurement_unit
    )
    best_cm_range = _format_range(best_row, primary_dim, chart_unit, measurement_basis, "cm")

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

    best_in_stock = stock_by_size.get(best_row.size_label) if stock_by_size else None

    best_opt = SizeOption(
        size_label=best_row.size_label,
        chart_range_text=best_range_text,
        reason=best_reason,
        normalized_cm_range=best_cm_range,
        in_stock=best_in_stock,
    )

    alt_opt: SizeOption | None = None
    if len(ranked) > 1:
        _, alt_row, alt_bounds = ranked[1]
        alt_range = _format_range(
            alt_row, primary_dim, chart_unit, measurement_basis, measurement_unit
        )
        alt_cm_range = _format_range(alt_row, primary_dim, chart_unit, measurement_basis, "cm")
        is_larger = (alt_bounds[0] + alt_bounds[1]) > (best_bounds[0] + best_bounds[1])
        diff_cm = abs(
            ((alt_bounds[0] + alt_bounds[1]) / 2.0) - ((best_bounds[0] + best_bounds[1]) / 2.0)
        )
        diff_disp = _format_num(from_cm(diff_cm, measurement_unit))
        alt_reason = (
            f"Size up to {alt_row.size_label} for +{diff_disp} {measurement_unit} more room."
            if is_larger
            else (
                f"Size down to {alt_row.size_label} for a closer "
                f"-{diff_disp} {measurement_unit} cut."
            )
        )
        alt_opt = SizeOption(
            size_label=alt_row.size_label,
            chart_range_text=alt_range,
            reason=alt_reason,
            normalized_cm_range=alt_cm_range,
            in_stock=stock_by_size.get(alt_row.size_label) if stock_by_size else None,
        )

    # Check if secondary dimensions point to a different size label than primary
    disagreements: list[str] = []
    for dim in req_fields:
        if dim == primary_dim or dim not in targets_cm:
            continue
        sec_entries = []
        for idx, row, _ in ordered_by_size:
            sb = _row_bounds_cm(row, dim, chart_unit, measurement_basis)
            if sb is not None:
                sec_entries.append((idx, row, sb))
        if sec_entries:
            sec_match_row = sec_entries[_single_row_match_index(sec_entries, targets_cm[dim])][1]
            if sec_match_row.size_label != best_row.size_label:
                dim_title = dim.replace("_", " ").capitalize()
                disagreements.append(
                    f"{dim_title} leans toward {sec_match_row.size_label}; "
                    f"{primary_label} drove the primary match ({best_row.size_label})."
                )

    if missing or between_sizes or disagreements:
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
                f"{chart_kind.capitalize()} chart ({chart_unit}, "
                f"{measurement_basis.replace('_', ' ')}, normalized {best_cm_range}): "
                f"{best_row.size_label} covers {best_range_text}."
            ),
            value=round(from_cm(best_bounds[0], measurement_unit), 1),
            unit=measurement_unit,
        ),
        EvidenceRecord(
            source_type="measurement",
            summary=(
                f"{primary_label.capitalize()} entered as {entered_disp} {measurement_unit} "
                f"({pref_label} fit)."
            ),
            value=round(provided[primary_dim], 1),
            unit=measurement_unit,
        ),
    ]

    if chart_kind == "garment" and not is_shoe and primary_dim in body_cm:
        mid_cm = (best_bounds[0] + best_bounds[1]) / 2.0
        wearing_ease = round(mid_cm - body_cm[primary_dim], 1)
        chart_evidence.append(
            EvidenceRecord(
                source_type="measurement",
                summary=(
                    f"Estimated wearing ease in {best_row.size_label}: "
                    f"{wearing_ease:+.1f} cm at {primary_label}."
                ),
                value=wearing_ease,
                unit="cm",
            )
        )

    for note in disagreements:
        chart_evidence.append(EvidenceRecord(source_type="product_chart", summary=note))

    if best_in_stock is False:
        chart_evidence.append(
            EvidenceRecord(
                source_type="availability",
                summary=(
                    f"Best fit {best_row.size_label} is currently listed sold out; "
                    "size preserved accurately above."
                ),
            )
        )

    if known_brand_size:
        clean_known = known_brand_size.strip()
        chart_evidence.append(
            EvidenceRecord(
                source_type="brand_memory",
                summary=(
                    f"Matches your saved size ({clean_known}) in {brand}."
                    if clean_known.upper() == best_row.size_label.upper()
                    else (
                        f"Your saved size in {brand} is {clean_known}, "
                        f"while this chart points to {best_row.size_label}."
                    )
                ),
            )
        )

    review_evidence = [
        EvidenceRecord(source_type="review_signal", summary=n.snippet, count=n.count)
        for n in deduped_reviews
    ]
    if conflicting_reviews:
        review_evidence.append(
            EvidenceRecord(
                source_type="review_signal",
                summary=(
                    "Shopper reviews disagree (both small and large notes); "
                    "kept chart interval unchanged."
                ),
            )
        )
    elif sparse_reviews:
        review_evidence.append(
            EvidenceRecord(
                source_type="review_signal",
                summary="Review volume is sparse (<3 reports per note); shown for context only.",
            )
        )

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
