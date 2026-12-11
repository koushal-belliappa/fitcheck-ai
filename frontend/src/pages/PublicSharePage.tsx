import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { v1Api, type ShareSummaryResponse } from "../lib/v1Api";

export default function PublicSharePage() {
  const { token = "" } = useParams<{ token: string }>();
  const [summary, setSummary] = useState<ShareSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    v1Api
      .getPublicShare(token)
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : "Share link unavailable."));
  }, [token]);

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="rounded-[8px] bg-[var(--marigold)] px-2.5 py-1 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
            Public Fit Summary
          </span>
          <span className="text-[12px] text-[var(--muted)]">
            Excludes personal photos, account names, and raw measurements
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6"
          >
            <h1 className="font-display text-[32px] font-bold">Share link unavailable</h1>
            <p className="mt-2 text-[15px] text-[var(--muted)]">{error}</p>
            <Link
              to="/"
              className="mt-5 inline-flex h-[48px] items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)]"
            >
              Go to FitCheck AI
            </Link>
          </div>
        )}

        {summary && (
          <div className="sewn-label rounded-[18px] p-6">
            <div className="sewn-label-inner rounded-[12px] p-5">
              <p className="text-[13px] font-semibold text-[var(--muted)]">{summary.brand}</p>
              <h1 className="font-display mt-1 text-[34px] font-bold text-[var(--ink)]">
                {summary.product_title}
              </h1>

              <div className="mt-5 flex items-center gap-4 rounded-[14px] bg-[var(--paper)] p-4">
                <span className="font-display text-[48px] leading-none font-bold text-[var(--forest)]">
                  {summary.best_size.size_label}
                </span>
                <div>
                  <p className="tabular-nums text-[14px] font-bold text-[var(--forest)]">
                    {summary.best_size.chart_range_text} · {summary.confidence} confidence
                  </p>
                  <p className="mt-1 text-[14px] text-[var(--ink)]">{summary.best_size.reason}</p>
                </div>
              </div>

              {summary.alternative && (
                <p className="mt-4 text-[14px] text-[var(--muted)]">
                  Runner-up: <strong>{summary.alternative.size_label}</strong> (
                  {summary.alternative.chart_range_text}) — {summary.alternative.reason}
                </p>
              )}

              <div className="mt-6">
                <Link
                  to="/app"
                  className="inline-flex h-[48px] items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)]"
                >
                  Check this fit for your own measurements
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
