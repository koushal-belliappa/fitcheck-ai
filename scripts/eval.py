"""Synthetic offline evaluation harness for the FitCheck AI fit engine.

Compares chart-only matching against chart + preference + review signals across
12 labelled synthetic test cases cleanly isolated from production shopper metrics.
"""

import sys
from dataclasses import dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.domain.fit_engine.engine import (  # noqa: E402
    ChartRowSpec,
    FitPreference,
    ReviewNote,
    Unit,
    recommend_size,
)


@dataclass(frozen=True)
class SyntheticEvalCase:
    name: str
    brand: str
    rows: list[ChartRowSpec]
    chart_kind: str
    chart_unit: Unit
    basis: str
    chest: float
    unit: Unit
    preference: FitPreference
    reviews: list[ReviewNote]
    expected_size: str | None


TEE_A_ROWS = [
    ChartRowSpec("S", chest_min=92, chest_max=96),
    ChartRowSpec("M", chest_min=97, chest_max=101),
    ChartRowSpec("L", chest_min=102, chest_max=106),
]

TEE_B_ROWS = [
    ChartRowSpec("XS", chest_min=92, chest_max=96),
    ChartRowSpec("S", chest_min=97, chest_max=101),
    ChartRowSpec("M", chest_min=102, chest_max=106),
]

FLAT_GARMENT_ROWS = [
    ChartRowSpec("S", chest_min=50, chest_max=51, sleeve_min=21, sleeve_max=21),
    ChartRowSpec("M", chest_min=54, chest_max=54, sleeve_min=22, sleeve_max=22),
    ChartRowSpec("L", chest_min=56, chest_max=58, sleeve_min=23, sleeve_max=23),
]

CASES: list[SyntheticEvalCase] = [
    SyntheticEvalCase(
        "Sample Tee A regular 100cm",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        100.0,
        "cm",
        "regular",
        [],
        "M",
    ),
    SyntheticEvalCase(
        "Sample Tee B regular 100cm",
        "Sample Workwear Co.",
        TEE_B_ROWS,
        "body",
        "cm",
        "circumference",
        100.0,
        "cm",
        "regular",
        [],
        "S",
    ),
    SyntheticEvalCase(
        "Sample Tee A inch equiv 39.37in",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        39.37,
        "in",
        "regular",
        [],
        "M",
    ),
    SyntheticEvalCase(
        "Sample Tee A boundary lower 92cm",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        92.0,
        "cm",
        "regular",
        [],
        "S",
    ),
    SyntheticEvalCase(
        "Sample Tee A relaxed upper edge 100.5cm",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        100.5,
        "cm",
        "relaxed",
        [],
        "L",
    ),
    SyntheticEvalCase(
        "Sample Tee A snug lower edge 97.5cm",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        97.5,
        "cm",
        "snug",
        [],
        "S",
    ),
    SyntheticEvalCase(
        "Review near-tie runs_small breaks 96.5cm center tie toward M",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        96.5,
        "cm",
        "regular",
        [ReviewNote("shoulders", "runs_small", 8, "Shoulders run snug")],
        "M",
    ),
    SyntheticEvalCase(
        "Review clear inside band does NOT flip S -> M at 94cm",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        94.0,
        "cm",
        "regular",
        [ReviewNote("shoulders", "runs_small", 12, "Slightly trim fit")],
        "S",
    ),
    SyntheticEvalCase(
        "54 cm flat-width (108 cm) with 101 cm regular (+6.5 cm ease -> 107.5 cm) -> M",
        "LoomCraft Synthetic",
        FLAT_GARMENT_ROWS,
        "garment",
        "cm",
        "laid_flat",
        101.0,
        "cm",
        "regular",
        [],
        "M",
    ),
    SyntheticEvalCase(
        "Garment laid-flat relaxed 101 cm (+11.5 cm ease -> 112.5 cm) -> L",
        "LoomCraft Synthetic",
        FLAT_GARMENT_ROWS,
        "garment",
        "cm",
        "laid_flat",
        101.0,
        "cm",
        "relaxed",
        [],
        "L",
    ),
    SyntheticEvalCase(
        "Outside chart above max 130cm -> None",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        130.0,
        "cm",
        "regular",
        [],
        None,
    ),
    SyntheticEvalCase(
        "Outside chart below min 75cm -> None",
        "Sample Heritage Studio",
        TEE_A_ROWS,
        "body",
        "cm",
        "circumference",
        75.0,
        "cm",
        "regular",
        [],
        None,
    ),
]


def main() -> int:
    chart_only_hits = 0
    full_engine_hits = 0

    for case in CASES:
        baseline = recommend_size(
            brand=case.brand,
            rows=case.rows,
            chart_kind=case.chart_kind,  # type: ignore[arg-type]
            chart_unit=case.chart_unit,
            measurement_basis=case.basis,  # type: ignore[arg-type]
            measurements={"chest": case.chest},
            measurement_unit=case.unit,
            preference="regular",
            review_notes=[],
        )
        full = recommend_size(
            brand=case.brand,
            rows=case.rows,
            chart_kind=case.chart_kind,  # type: ignore[arg-type]
            chart_unit=case.chart_unit,
            measurement_basis=case.basis,  # type: ignore[arg-type]
            measurements={"chest": case.chest},
            measurement_unit=case.unit,
            preference=case.preference,
            review_notes=case.reviews,
        )
        b_label = baseline.best_size.size_label if baseline.best_size else None
        f_label = full.best_size.size_label if full.best_size else None
        if b_label == case.expected_size:
            chart_only_hits += 1
        if f_label == case.expected_size:
            full_engine_hits += 1
        status_tag = "PASS" if f_label == case.expected_size else "FAIL"
        print(
            f"[{status_tag}] {case.name}: "
            f"chart_only={b_label} full={f_label} expected={case.expected_size}"
        )

    total = len(CASES)
    print("\n=== SYNTHETIC FIXTURE EVALUATION (distinct from live real-world accuracy) ===")
    print(f"Fixtures evaluated: {total}")
    print(f"Chart-only baseline: {chart_only_hits}/{total} ({chart_only_hits / total:.0%})")
    print(
        f"Full engine (preference + review tie-breaks): "
        f"{full_engine_hits}/{total} ({full_engine_hits / total:.0%})"
    )
    return 0 if full_engine_hits == total else 1


if __name__ == "__main__":
    raise SystemExit(main())
