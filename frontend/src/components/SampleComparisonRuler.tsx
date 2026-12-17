import { useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";

interface SampleChartTee {
  id: "sample-tee-a" | "sample-tee-b";
  name: string;
  brand: string;
  cutSummary: string;
  recommendedTag: "M" | "S";
  rangeFor100: string;
  reviewNote: string;
  imageUrl: string;
  rows: Array<{ label: string; chest: string; highlight?: boolean }>;
}

const SAMPLE_TEES: Record<"sample-tee-a" | "sample-tee-b", SampleChartTee> = {
  "sample-tee-a": {
    id: "sample-tee-a",
    name: "Sample Tee A — Evergreen Cotton Crew",
    brand: "Sample Heritage Studio",
    cutSummary: "Structured regular crew cut",
    recommendedTag: "M",
    rangeFor100: "97–101 cm chest",
    reviewNote:
      "Sample reviews (14 notes): shoulders feel slightly fitted (note only; chart range unchanged).",
    imageUrl: "/brand/sample-tee-a.svg",
    rows: [
      { label: "S", chest: "92–96 cm" },
      { label: "M", chest: "97–101 cm", highlight: true },
      { label: "L", chest: "102–106 cm" },
    ],
  },
  "sample-tee-b": {
    id: "sample-tee-b",
    name: "Sample Tee B — Boxy Heavyweight Tee",
    brand: "Sample Workwear Co.",
    cutSummary: "Wide boxy workwear block",
    recommendedTag: "S",
    rangeFor100: "97–101 cm chest",
    reviewNote: "Sample reviews (19 notes): generous boxy body, true to chart.",
    imageUrl: "/brand/sample-tee-b.svg",
    rows: [
      { label: "XS", chest: "92–96 cm" },
      { label: "S", chest: "97–101 cm", highlight: true },
      { label: "M", chest: "102–106 cm" },
    ],
  },
};

export function SampleComparisonRuler() {
  const [selected, setSelected] = useState<"sample-tee-a" | "sample-tee-b">("sample-tee-a");
  const active = SAMPLE_TEES[selected];

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      setSelected("sample-tee-b");
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      setSelected("sample-tee-a");
    }
  };

  return (
    <section
      id="sample-comparison"
      aria-labelledby="sample-comparison-heading"
      className="defer-section border-b border-[var(--line)] bg-[var(--surface)] py-12 sm:py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Aligned 2D Tailor Ruler Bar (receives Beat 2 scroll tape alignment) */}
        <div
          aria-label="Chest measurement ruler pinned at 100 cm"
          className="mb-8 rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="rounded-[8px] bg-[var(--marigold)] px-2.5 py-0.5 text-[12px] font-bold tracking-wide text-[var(--marigold-ink)] uppercase">
                SAMPLE DEMO
              </span>
              <span className="text-[14px] font-semibold text-[var(--ink)]">
                Fixed chest measurement:{" "}
                <strong className="tabular-nums text-[var(--forest)]">100 cm</strong>{" "}
                <span className="tabular-nums text-[var(--muted)]">(39.4 in)</span>
              </span>
            </div>
            <span className="text-[13px] text-[var(--muted)]">
              Switch tees to watch the sewn tag change for the exact same chest
            </span>
          </div>

          <div className="mt-4">
            <div className="relative h-9 w-full overflow-hidden rounded-[10px] border border-[var(--field-border)] bg-[var(--marigold)]/25">
              {/* Tick marks every 2 cm from 88 to 116 */}
              <div className="flex h-full items-end justify-between px-4">
                {[88, 92, 96, 100, 104, 108, 112, 116].map((cm) => (
                  <div key={cm} className="flex flex-col items-center">
                    <span
                      className={`tabular-nums text-[11px] font-bold ${
                        cm === 100 ? "text-[var(--forest)]" : "text-[var(--ink)]"
                      }`}
                    >
                      {cm}
                    </span>
                    <span
                      className={`mt-0.5 block w-[2px] ${
                        cm === 100 ? "h-4 bg-[var(--forest)]" : "h-2.5 bg-[var(--ink)]/50"
                      }`}
                    />
                  </div>
                ))}
              </div>
              {/* Pin highlight at 100 cm center-left */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-[43%] w-1 -translate-x-1/2 bg-[var(--forest)]"
              />
            </div>
          </div>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2
              id="sample-comparison-heading"
              className="font-display text-[36px] leading-[1.04] font-bold text-[var(--ink)] sm:text-[44px]"
            >
              Same 100 cm chest. Two different tags.
            </h2>
            <p className="mt-3 text-[16px] leading-relaxed text-[var(--muted)]">
              Clothing labels are not standardized. Use the buttons or Left/Right arrow keys to
              switch between two <strong className="text-[var(--ink)]">SAMPLE</strong> brand charts
              for the exact same 97–101 cm band.
            </p>

            {/* Interactive two-brand switcher */}
            <div
              role="radiogroup"
              aria-label="Choose sample garment chart"
              className="mt-6 grid gap-3"
            >
              {(["sample-tee-a", "sample-tee-b"] as const).map((teeId) => {
                const item = SAMPLE_TEES[teeId];
                const isSelected = selected === teeId;
                return (
                  <button
                    key={teeId}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelected(teeId)}
                    onKeyDown={handleKeyDown}
                    className={`flex min-h-[60px] cursor-pointer items-center justify-between gap-4 rounded-[14px] border p-4 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--forest)] bg-[var(--mist)] shadow-sm"
                        : "border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--paper)]"
                    }`}
                  >
                    <div>
                      <p className="text-[15px] font-bold text-[var(--ink)]">{item.name}</p>
                      <p className="text-[13px] text-[var(--muted)]">
                        {item.brand} · {item.cutSummary}
                      </p>
                    </div>
                    <span
                      className={`inline-flex h-10 min-w-[44px] items-center justify-center rounded-[10px] px-3 font-display text-[22px] font-bold ${
                        isSelected
                          ? "bg-[var(--forest)] text-[var(--forest-ink)]"
                          : "bg-[var(--surface-alt)] text-[var(--ink)]"
                      }`}
                    >
                      {item.recommendedTag}
                    </span>
                  </button>
                );
              })}
            </div>

            <p aria-live="polite" className="mt-3 text-[14px] font-medium text-[var(--forest)]">
              Showing {active.name}: 100 cm chest maps to tag {active.recommendedTag} (
              {active.rangeFor100}).
            </p>

            <div className="mt-5">
              <Link
                to={`/app?sample=${active.id}&chest=100`}
                className="inline-flex h-[52px] items-center justify-center rounded-[14px] bg-[var(--forest)] px-6 text-[15px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
              >
                Open {active.id === "sample-tee-a" ? "Sample Tee A" : "Sample Tee B"} in App
              </Link>
            </div>
          </div>

          {/* Sewn clothing label + Opaque highlighted size chart */}
          <div className="lg:col-span-7">
            <div className="sewn-label rounded-[18px] p-5 sm:p-6">
              <div className="sewn-label-inner rounded-[12px] p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
                  <div className="flex items-center gap-4">
                    <img
                      src={active.imageUrl}
                      alt={`${active.name} flat illustration`}
                      width={76}
                      height={76}
                      loading="lazy"
                      decoding="async"
                      className="rounded-[10px] border border-[var(--line)] bg-[var(--paper)] p-1"
                    />
                    <div>
                      <span className="rounded-[6px] bg-[var(--marigold)] px-2 py-0.5 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
                        SAMPLE
                      </span>
                      <p className="mt-1 text-[13px] font-semibold text-[var(--muted)]">
                        {active.brand}
                      </p>
                      <h3 className="text-[19px] font-bold text-[var(--ink)]">{active.name}</h3>
                    </div>
                  </div>

                  {/* Sewn garment tag flipping M <-> S */}
                  <div
                    key={active.recommendedTag + active.id}
                    className="flex flex-col items-center rounded-[12px] border-2 border-[var(--forest)] bg-[var(--paper)] px-4 py-2 text-center transition-transform duration-200"
                  >
                    <span className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                      Tag for 100 cm
                    </span>
                    <span className="font-display tabular-nums text-[40px] leading-none font-bold text-[var(--forest)]">
                      {active.recommendedTag}
                    </span>
                  </div>
                </div>

                {/* Opaque body text and chart cells */}
                <div className="mt-4">
                  <p className="text-[15px] font-medium text-[var(--ink)]">
                    Recommended <strong>{active.recommendedTag}</strong> because your{" "}
                    <span className="tabular-nums font-semibold">100 cm</span> chest sits inside{" "}
                    {active.brand}&apos;s <span className="tabular-nums">{active.rangeFor100}</span>{" "}
                    range.
                  </p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[14px]">
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                          <th className="py-2 pr-4 font-semibold">Tag size</th>
                          <th className="py-2 pr-4 font-semibold">Body chest range</th>
                          <th className="py-2 font-semibold">100 cm match</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {active.rows.map((row) => (
                          <tr
                            key={row.label}
                            className={
                              row.highlight
                                ? "bg-[var(--marigold)]/25 font-semibold text-[var(--ink)]"
                                : "bg-[var(--surface)] text-[var(--muted)]"
                            }
                          >
                            <td className="py-2.5 pr-4 font-bold text-[var(--ink)]">{row.label}</td>
                            <td className="tabular-nums py-2.5 pr-4">{row.chest}</td>
                            <td className="py-2.5">
                              {row.highlight ? (
                                <span className="inline-flex items-center rounded-full bg-[var(--forest)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--forest-ink)]">
                                  100 cm fits here
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <p className="mt-4 rounded-[10px] bg-[var(--warn-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]">
                    {active.reviewNote}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
