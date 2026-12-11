from app.domain.fit_engine.engine import (
    ChartRowSpec,
    FitPreference,
    ReviewNote,
    recommend_size,
)
from hypothesis import given
from hypothesis import strategies as st

SAMPLE_TEE_A_ROWS = [
    ChartRowSpec("S", chest_min=91, chest_max=96),
    ChartRowSpec("M", chest_min=97, chest_max=101),
    ChartRowSpec("L", chest_min=102, chest_max=106),
    ChartRowSpec("XL", chest_min=107, chest_max=112),
]

SAMPLE_TEE_B_ROWS = [
    ChartRowSpec("XS", chest_min=91, chest_max=96),
    ChartRowSpec("S", chest_min=97, chest_max=101),
    ChartRowSpec("M", chest_min=102, chest_max=106),
    ChartRowSpec("L", chest_min=107, chest_max=112),
]

SIZE_ORDER_A = {"S": 0, "M": 1, "L": 2, "XL": 3}


def test_100cm_chest_switches_from_m_on_sample_a_to_s_on_sample_b() -> None:
    rec_a = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 100},
        measurement_unit="cm",
        preference="regular",
    )
    rec_b = recommend_size(
        brand="Sample Workwear Co.",
        rows=SAMPLE_TEE_B_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 100},
        measurement_unit="cm",
        preference="regular",
    )
    assert rec_a.status == "recommended" and rec_a.best_size is not None
    assert rec_b.status == "recommended" and rec_b.best_size is not None
    assert rec_a.best_size.size_label == "M"
    assert rec_b.best_size.size_label == "S"


def test_garment_laid_flat_chart_adds_ease_and_doubles_width() -> None:
    # Laid-flat width 52-54 cm => 104-108 cm circumference.
    # For a 98 cm body chest with regular ease (+6 cm => 104 cm), M matches cleanly.
    garment_rows = [
        ChartRowSpec("S", chest_min=49, chest_max=51),
        ChartRowSpec("M", chest_min=52, chest_max=54),
        ChartRowSpec("L", chest_min=55, chest_max=57),
    ]
    rec = recommend_size(
        brand="Sample Knit",
        rows=garment_rows,
        chart_kind="garment",
        chart_unit="cm",
        measurement_basis="laid_flat",
        measurements={"chest": 98},
        measurement_unit="cm",
        preference="regular",
    )
    assert rec.status == "recommended"
    assert rec.best_size is not None
    assert rec.best_size.size_label == "M"


def test_needs_input_and_outside_chart_cases() -> None:
    missing = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={},
        measurement_unit="cm",
        preference="regular",
    )
    assert missing.status == "needs_input"
    assert missing.best_size is None
    assert missing.missing_fields == ["chest"]

    outside = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 135},
        measurement_unit="cm",
        preference="regular",
    )
    assert outside.status == "outside_chart"
    assert outside.best_size is None
    assert outside.next_action is not None


def test_between_sizes_flags_medium_confidence_and_preserves_review_note() -> None:
    rec = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 101.5},
        measurement_unit="cm",
        preference="regular",
        review_notes=[
            ReviewNote(
                area="shoulders", direction="runs_small", count=10, snippet="Tight shoulders"
            )
        ],
        known_brand_size="M",
    )
    assert rec.status == "recommended"
    assert rec.confidence == "medium"
    assert rec.best_size is not None and rec.alternative is not None
    assert any(item.source_type == "review_signal" for item in rec.review_evidence)


@given(
    chest_a=st.floats(min_value=88.0, max_value=115.0, allow_nan=False, allow_infinity=False),
    delta=st.floats(min_value=0.0, max_value=20.0, allow_nan=False, allow_infinity=False),
    pref=st.sampled_from(["snug", "regular", "relaxed"]),
)
def test_larger_chest_never_produces_smaller_size(
    chest_a: float, delta: float, pref: FitPreference
) -> None:
    chest_b = min(115.0, chest_a + delta)
    rec_a = recommend_size(
        brand="Sample",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": chest_a},
        measurement_unit="cm",
        preference=pref,
    )
    rec_b = recommend_size(
        brand="Sample",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": chest_b},
        measurement_unit="cm",
        preference=pref,
    )
    if rec_a.best_size and rec_b.best_size:
        assert SIZE_ORDER_A[rec_b.best_size.size_label] >= SIZE_ORDER_A[rec_a.best_size.size_label]


@given(chest=st.floats(min_value=90.0, max_value=113.0, allow_nan=False, allow_infinity=False))
def test_preference_ease_is_monotonic(chest: float) -> None:
    labels = []
    for pref in ("snug", "regular", "relaxed"):
        rec = recommend_size(
            brand="Sample",
            rows=SAMPLE_TEE_A_ROWS,
            chart_kind="body",
            chart_unit="cm",
            measurement_basis="circumference",
            measurements={"chest": chest},
            measurement_unit="cm",
            preference=pref,  # type: ignore[arg-type]
        )
        assert rec.best_size is not None
        labels.append(SIZE_ORDER_A[rec.best_size.size_label])
    assert labels[0] <= labels[1] <= labels[2]


@given(chest_cm=st.floats(min_value=91.0, max_value=112.0, allow_nan=False, allow_infinity=False))
def test_results_stable_under_cm_in_conversion(chest_cm: float) -> None:
    rec_cm = recommend_size(
        brand="Sample",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": chest_cm},
        measurement_unit="cm",
        preference="regular",
    )
    rec_in = recommend_size(
        brand="Sample",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": chest_cm / 2.54},
        measurement_unit="in",
        preference="regular",
    )
    assert rec_cm.best_size is not None and rec_in.best_size is not None
    assert rec_cm.best_size.size_label == rec_in.best_size.size_label
