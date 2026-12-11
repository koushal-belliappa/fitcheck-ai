import { useState } from "react";

export function TryOnIllustration() {
  const [view, setView] = useState<"before" | "preview" | "split">("split");
  const [seamPct, setSeamPct] = useState(52);

  return (
    <div className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="flex items-center gap-2">
          <span className="rounded-[8px] bg-[var(--marigold)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--marigold-ink)] uppercase">
            SAMPLE PREVIEW
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink)]">
            Before / after illustrated garment overlay
          </span>
        </div>

        {/* Keyboard and screen-reader alternative buttons */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Preview view mode">
          <button
            type="button"
            onClick={() => {
              setView("before");
              setSeamPct(0);
            }}
            aria-pressed={view === "before"}
            className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border px-3 text-[13px] font-semibold ${
              view === "before"
                ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]"
            }`}
          >
            Original
          </button>
          <button
            type="button"
            onClick={() => {
              setView("split");
              setSeamPct(52);
            }}
            aria-pressed={view === "split"}
            className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border px-3 text-[13px] font-semibold ${
              view === "split"
                ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]"
            }`}
          >
            Split
          </button>
          <button
            type="button"
            onClick={() => {
              setView("preview");
              setSeamPct(100);
            }}
            aria-pressed={view === "preview"}
            className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border px-3 text-[13px] font-semibold ${
              view === "preview"
                ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]"
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      {/* Adjustable seam stage */}
      <div className="mt-5 grid items-center gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="relative mx-auto h-[290px] w-full max-w-[340px] overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--paper)]">
            <img
              src="/brand/sample-before.svg"
              alt="Sample before silhouette illustration without garment overlay"
              width={260}
              height={320}
              loading="lazy"
              className="h-full w-full object-contain p-4"
            />
            <div
              className="absolute inset-0 overflow-hidden bg-[var(--deep)]"
              style={{ clipPath: `inset(0 0 0 ${100 - seamPct}%)` }}
              aria-hidden={seamPct === 0}
            >
              <img
                src="/brand/sample-after-tee.svg"
                alt="Sample virtual try-on silhouette showing evergreen tee overlay"
                width={260}
                height={320}
                loading="lazy"
                className="h-full w-full object-contain p-4"
              />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[var(--marigold)]"
              style={{ left: `${100 - seamPct}%` }}
            />
          </div>

          <div className="mx-auto mt-3 max-w-[340px]">
            <label
              htmlFor="landing-tryon-seam"
              className="block text-[13px] font-medium text-[var(--muted)]"
            >
              Compare Original and Preview seam ({seamPct}% preview)
            </label>
            <input
              id="landing-tryon-seam"
              type="range"
              min={0}
              max={100}
              value={seamPct}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSeamPct(v);
                setView(v === 0 ? "before" : v === 100 ? "preview" : "split");
              }}
              className="mt-1.5 h-8 w-full cursor-pointer accent-[var(--forest)]"
            />
          </div>
        </div>

        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4">
            <p className="text-[12px] font-bold tracking-wider text-[var(--forest)] uppercase">
              Optional Style Notes (Sample)
            </p>
            <p className="mt-1.5 text-[14px] text-[var(--ink)]">
              Evergreen cotton pairs cleanly with raw indigo denim, stone chinos, or warm cream
              trousers.
            </p>
            <p className="mt-2 text-[13px] text-[var(--muted)]">
              Style notes comment strictly on color harmony and occasion options — never body
              ratings or scores.
            </p>
          </div>

          <p className="rounded-[10px] bg-[var(--warn-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--warn-text)]">
            Visual preview. Your size recommendation comes from the chart.
          </p>
        </div>
      </div>
    </div>
  );
}
