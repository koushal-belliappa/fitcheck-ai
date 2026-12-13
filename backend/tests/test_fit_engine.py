from app.domain.fit_engine.engine import (
    ChartRowSpec,
    FitPreference,
    ReviewNote,
    recommend_size,
)
from hypothesis import given
from hypothesis import strategies as st

SAMPLE_TEE_A_ROWS = [
    ChartRowSpec("S", chest_min=92, chest_max=96),
    ChartRowSpec("M", chest_min=97, chest_max=101),
    ChartRowSpec("L", chest_min=102, chest_max=106),
]

SAMPLE_TEE_B_ROWS = [
    ChartRowSpec("XS", chest_min=92, chest_max=96),
    ChartRowSpec("S", chest_min=97, chest_max=101),
    ChartRowSpec("M", chest_min=102, chest_max=106),
]

SIZE_ORDER_A = {"S": 0, "M": 1, "L": 2}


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
    assert rec_a.alternative is not None and rec_a.alternative.size_label == "L"
    assert rec_b.best_size.size_label == "S"
    assert rec_b.alternative is not None and rec_b.alternative.size_label == "M"


def test_54cm_flat_width_doubles_chest_to_108cm_while_sleeve_stays_linear() -> None:
    # 54 cm laid-flat width = 108 cm garment circumference; sleeve 22 cm stays 22 cm linear.
    # For 101.5 cm body chest + regular ease (+6.5 cm => 108.0 cm), size 2 matches center.
    garment_rows = [
        ChartRowSpec("1", chest_min=50, chest_max=50, sleeve_min=21, sleeve_max=21),
        ChartRowSpec("2", chest_min=54, chest_max=54, sleeve_min=22, sleeve_max=22),
        ChartRowSpec("3", chest_min=58, chest_max=58, sleeve_min=23, sleeve_max=23),
    ]
    rec = recommend_size(
        brand="LoomCraft Synthetic",
        rows=garment_rows,
        chart_kind="garment",
        chart_unit="cm",
        measurement_basis="laid_flat",
        measurements={"chest": 101.5, "sleeve": 22.0},
        measurement_unit="cm",
        preference="regular",
    )
    assert rec.status == "recommended"
    assert rec.best_size is not None
    assert rec.best_size.size_label == "2"
    assert rec.best_size.normalized_cm_range == "108 cm chest"
    assert any("Estimated wearing ease" in ev.summary for ev in rec.chart_evidence)


def test_contradicting_dimensions_exposes_primary_driver() -> None:
    rows = [
        ChartRowSpec("S", chest_min=49, chest_max=51, sleeve_min=20, sleeve_max=21),
        ChartRowSpec("M", chest_min=52, chest_max=54, sleeve_min=21, sleeve_max=22),
        ChartRowSpec("L", chest_min=55, chest_max=57, sleeve_min=23, sleeve_max=24),
    ]
    rec = recommend_size(
        brand="LoomCraft",
        rows=rows,
        chart_kind="garment",
        chart_unit="cm",
        measurement_basis="laid_flat",
        measurements={"chest": 100, "sleeve": 23.5},
        measurement_unit="cm",
        preference="regular",
    )
    assert rec.status == "recommended" and rec.best_size is not None
    assert rec.best_size.size_label == "M"
    assert rec.confidence == "medium"
    assert any(
        "Sleeve leans toward L; chest drove the primary match" in e.summary
        for e in rec.chart_evidence
    )


def test_overlapping_and_gapped_charts_stay_deterministic() -> None:
    rows = [
        ChartRowSpec("S", chest_min=90, chest_max=96),
        ChartRowSpec("M", chest_min=95, chest_max=101),  # overlaps 95-96; gap before L
        ChartRowSpec("L", chest_min=104, chest_max=110),
    ]
    rec_gap = recommend_size(
        brand="GapTest",
        rows=rows,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 102.2},
        measurement_unit="cm",
        preference="regular",
    )
    assert rec_gap.status == "recommended" and rec_gap.best_size is not None
    assert rec_gap.best_size.size_label == "M"
    assert rec_gap.confidence == "medium"


def test_sold_out_best_size_preserves_size_and_reports_availability() -> None:
    rec = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 99},
        measurement_unit="cm",
        preference="regular",
        stock_by_size={"S": True, "M": False, "L": True},
    )
    assert rec.best_size is not None and rec.best_size.size_label == "M"
    assert rec.best_size.in_stock is False
    assert any(e.source_type == "availability" for e in rec.chart_evidence)


def test_sparse_conflicting_and_deduplicated_reviews() -> None:
    rec = recommend_size(
        brand="Sample Heritage Studio",
        rows=SAMPLE_TEE_A_ROWS,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 94},
        measurement_unit="cm",
        preference="regular",
        review_notes=[
            ReviewNote("chest", "runs_small", 5, "Runs tight"),
            ReviewNote("chest", "runs_small", 5, "Runs tight"),  # duplicate filtered
            ReviewNote("chest", "runs_large", 4, "Runs roomy"),
        ],
    )
    assert rec.best_size is not None and rec.best_size.size_label == "S"
    # Deduplicated 2 distinct notes + 1 conflict summary
    assert len(rec.review_evidence) == 3
    assert any("disagree" in e.summary for e in rec.review_evidence)


def test_missing_chart_preserves_directional_brand_clue() -> None:
    rec = recommend_size(
        brand="Sample Heritage Studio",
        rows=[],
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 100},
        measurement_unit="cm",
        preference="regular",
        known_brand_size="M",
    )
    assert rec.status == "needs_input"
    assert rec.best_size is None
    assert any(e.source_type == "brand_memory" for e in rec.chart_evidence)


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


@given(
    chest_a=st.floats(min_value=89.0, max_value=109.0, allow_nan=False, allow_infinity=False),
    delta=st.floats(min_value=0.0, max_value=15.0, allow_nan=False, allow_infinity=False),
    pref=st.sampled_from(["snug", "regular", "relaxed"]),
)
def test_larger_chest_never_produces_smaller_size(
    chest_a: float, delta: float, pref: FitPreference
) -> None:
    chest_b = min(109.0, chest_a + delta)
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


@given(chest=st.floats(min_value=90.0, max_value=108.0, allow_nan=False, allow_infinity=False))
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


@given(chest_cm=st.floats(min_value=91.0, max_value=107.0, allow_nan=False, allow_infinity=False))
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


def test_dress_trousers_and_shoes_multi_category_matching() -> None:
    dress_rows = [
        ChartRowSpec(
            "S", chest_min=84, chest_max=88, waist_min=66, waist_max=70, hip_min=90, hip_max=94
        ),
        ChartRowSpec(
            "M", chest_min=89, chest_max=94, waist_min=71, waist_max=76, hip_min=95, hip_max=100
        ),
        ChartRowSpec(
            "L", chest_min=95, chest_max=101, waist_min=77, waist_max=83, hip_min=101, hip_max=107
        ),
    ]
    dress_rec = recommend_size(
        brand="Atelier",
        rows=dress_rows,
        chart_kind="body",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"chest": 91, "waist": 73, "hip": 98},
        measurement_unit="cm",
        preference="regular",
        category="dress",
    )
    assert dress_rec.status == "recommended"
    assert dress_rec.best_size is not None and dress_rec.best_size.size_label == "M"

    trouser_rows = [
        ChartRowSpec(
            "30",
            waist_min=38,
            waist_max=39.5,
            hip_min=46,
            hip_max=47.5,
            inseam_min=78,
            inseam_max=79,
        ),
        ChartRowSpec(
            "32", waist_min=40, waist_max=42, hip_min=48, hip_max=50, inseam_min=79, inseam_max=80
        ),
    ]
    trouser_rec = recommend_size(
        brand="Tailor",
        rows=trouser_rows,
        chart_kind="garment",
        chart_unit="cm",
        measurement_basis="laid_flat",
        measurements={"waist": 80, "hip": 94, "inseam": 79.5},
        measurement_unit="cm",
        preference="regular",
        category="trousers",
    )
    assert trouser_rec.status == "recommended"
    assert trouser_rec.best_size is not None and trouser_rec.best_size.size_label == "32"

    shoe_rows = [
        ChartRowSpec("US 8 / EU 41", foot_length_min=25.5, foot_length_max=26.0),
        ChartRowSpec("US 9 / EU 42", foot_length_min=26.5, foot_length_max=27.0),
    ]
    shoe_rec = recommend_size(
        brand="Stride",
        rows=shoe_rows,
        chart_kind="garment",
        chart_unit="cm",
        measurement_basis="circumference",
        measurements={"foot_length": 26.8},
        measurement_unit="cm",
        preference="regular",
        category="shoes",
    )
    assert shoe_rec.status == "recommended"
    assert shoe_rec.best_size is not None and shoe_rec.best_size.size_label == "US 9 / EU 42"
