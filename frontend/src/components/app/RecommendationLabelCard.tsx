import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import type { RecommendationResponse } from "../../lib/v1Api";

export interface RecommendationLabelCardProps {
  recommendation: RecommendationResponse | null;
  savedInWishlist: boolean;
  savingWishlist: boolean;
  onToggleWishlist: () => void;
  onShare?: () => void;
  shareUrl?: string | null;
  onOpenTryOn: () => void;
}

export function RecommendationLabelCard({
  recommendation,
  savedInWishlist,
  savingWishlist,
  onToggleWishlist,
  onShare,
  shareUrl,
  onOpenTryOn,
}: RecommendationLabelCardProps) {
  const [showEvidence, setShowEvidence] = useState(true);
  const reducedMotion = useReducedMotion();

  if (!recommendation) {
    return (
      <section
        aria-label="Size result placeholder"
        className="sewn-label rounded-[18px] p-5 sm:p-6"
      >
        <div className="sewn-label-inner rounded-[12px] p-5 text-center">
          <p className="text-[13px] font-bold tracking-wider text-[var(--muted)] uppercase">
            3. Sewn Clothing Label Result
          </p>
          <p className="mt-2 text-[16px] text-[var(--muted)]">
            Import a product (or load Sample Tee A / B) and calculate your size to inspect the
            recommendation and evidence.
          </p>
        </div>
      </section>
    );
  }

  const allEvidence = [...recommendation.chart_evidence, ...recommendation.review_evidence];

  return (
    <section aria-labelledby="result-heading" className="sewn-label rounded-[18px] p-5 sm:p-6">
      <div className="sewn-label-inner rounded-[12px] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {recommendation.is_sample && (
                <span className="rounded-[6px] bg-[var(--marigold)] px-2 py-0.5 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
                  SAMPLE
                </span>
              )}
              <span className="text-[13px] font-semibold text-[var(--muted)]">
                {recommendation.brand}
              </span>
              <span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-bold capitalize text-[var(--ink)]">
                {recommendation.confidence} confidence
              </span>
            </div>
            <h2 id="result-heading" className="mt-1 text-[20px] font-bold text-[var(--ink)]">
              {recommendation.product_title}
            </h2>
          </div>

          {/* Magnetic fabric-tab bookmark wishlist control — changes label to Saved ONLY after API persists */}
          <button
            type="button"
            disabled={savingWishlist}
            onClick={onToggleWishlist}
            aria-label={
              savingWishlist ? "Saving…" : savedInWishlist ? "Saved" : "Save item to wishlist"
            }
            aria-pressed={savedInWishlist}
            className={`relative inline-flex min-h-[44px] cursor-pointer items-center gap-2 overflow-hidden rounded-[12px] border px-3.5 text-[13px] font-semibold transition-colors ${
              savedInWishlist
                ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--mist)]"
            }`}
          >
            <motion.span
              animate={
                reducedMotion
                  ? {}
                  : savedInWishlist
                    ? { y: [4, -1, 0], scale: [0.9, 1.15, 1] }
                    : { y: 0, scale: 1 }
              }
              transition={{ duration: 0.25 }}
              aria-hidden="true"
              className="inline-block h-3.5 w-2.5 rounded-xs border border-current bg-[var(--marigold)]"
            />
            <span>{savingWishlist ? "Saving…" : savedInWishlist ? "Saved" : "Save item"}</span>
          </button>
        </div>

        {/* Recommendation outcome */}
        {recommendation.status === "recommended" && recommendation.best_size ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-[var(--forest)]/30 bg-[var(--paper)] p-4">
              <div className="flex h-20 min-w-[80px] flex-col items-center justify-center rounded-[12px] bg-[var(--forest)] px-3 text-[var(--forest-ink)]">
                <span className="text-[11px] font-semibold uppercase opacity-80">Recommended</span>
                <span
                  data-testid="recommended-size-badge"
                  className="font-display tabular-nums text-[44px] leading-none font-bold"
                >
                  {recommendation.best_size.size_label}
                </span>
              </div>
              <div className="min-w-[200px] flex-1">
                <p className="tabular-nums text-[14px] font-bold text-[var(--forest)]">
                  Chart range: {recommendation.best_size.chart_range_text}
                </p>
                <p className="mt-1 text-[15px] text-[var(--ink)]">
                  {recommendation.best_size.reason}
                </p>
              </div>
            </div>

            {recommendation.alternative && (
              <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5 text-[14px]">
                <span className="font-bold text-[var(--ink)]">
                  Next closest: {recommendation.alternative.size_label}
                </span>{" "}
                <span className="tabular-nums text-[var(--muted)]">
                  ({recommendation.alternative.chart_range_text})
                </span>{" "}
                — <span className="text-[var(--muted)]">{recommendation.alternative.reason}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-[14px] bg-[var(--warn-bg)] p-4 text-[14px] font-medium text-[var(--warn-text)]">
            <p className="font-bold">
              {recommendation.status === "needs_input"
                ? "Measurement needed"
                : "Measurement falls outside chart bounds"}
            </p>
            <p className="mt-1">{recommendation.next_action}</p>
          </div>
        )}

        {/* Itemized evidence provenance */}
        <div className="mt-4">
          <button
            type="button"
            aria-expanded={showEvidence}
            onClick={() => setShowEvidence((v) => !v)}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-[14px] font-bold text-[var(--ink)] underline underline-offset-4"
          >
            <span>{showEvidence ? "Hide evidence sources" : "Why this size? (show sources)"}</span>
          </button>

          {showEvidence && allEvidence.length > 0 && (
            <ul className="mt-2.5 space-y-2">
              {allEvidence.map((ev, i) => (
                <li
                  key={`${ev.source_type}-${i}`}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-[13px]"
                >
                  <div>
                    <span className="mr-2 inline-block rounded-[6px] bg-[var(--mist)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--forest)]">
                      {ev.source_type.replace("_", " ")}
                    </span>
                    <span className="text-[var(--ink)]">{ev.summary}</span>
                  </div>
                  {ev.count !== null && (
                    <span className="tabular-nums text-[12px] font-semibold text-[var(--muted)]">
                      {ev.count} notes
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4">
          {recommendation.tryon_eligible && (
            <button
              type="button"
              onClick={onOpenTryOn}
              className="inline-flex h-[48px] cursor-pointer items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
            >
              See it on me (optional preview)
            </button>
          )}
          {onShare && recommendation.best_size && (
            <button
              type="button"
              onClick={onShare}
              className="inline-flex h-[48px] cursor-pointer items-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
            >
              Share fit summary
            </button>
          )}
          <Link
            to="/tools"
            className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[var(--muted)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            Compare or log fit outcome →
          </Link>
        </div>

        {shareUrl && (
          <p className="mt-3 rounded-[10px] border border-[var(--line)] bg-[var(--mist)] px-3.5 py-2 text-[13px] text-[var(--ink)]">
            Public summary link (excludes photo &amp; body measurements):{" "}
            <Link to={shareUrl} className="font-bold text-[var(--forest)] underline">
              {shareUrl}
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
