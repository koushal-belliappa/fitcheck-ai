import { useCallback, useEffect, useState } from "react";
import {
  v1Api,
  type ProductSummary,
  type StyleFeedbackResponse,
  type TryOnCapabilitiesResponse,
  type TryOnJobStatusResponse,
} from "../../lib/v1Api";
import { TryOnIcon } from "../icons/FitCheckIcons";

export interface TryOnStudioProps {
  recommendationId: string;
  product?: ProductSummary | null;
}

export function TryOnStudio({ recommendationId, product = null }: TryOnStudioProps) {
  const [caps, setCaps] = useState<TryOnCapabilitiesResponse | null>(null);
  const [capsError, setCapsError] = useState<string | null>(null);
  const [explicitDemo, setExplicitDemo] = useState(false);
  const [fixtureMode, setFixtureMode] = useState<"happy" | "delayed" | "expired" | "failed">(
    "happy"
  );
  const [consented, setConsented] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedGarmentFile, setSelectedGarmentFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [localGarmentPreviewUrl, setLocalGarmentPreviewUrl] = useState<string | null>(null);

  const [jobStatus, setJobStatus] = useState<TryOnJobStatusResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"before" | "split" | "preview">("split");
  const [seamPct, setSeamPct] = useState(55);

  const [occasion, setOccasion] = useState("casual studio day");
  const [styleNotes, setStyleNotes] = useState<StyleFeedbackResponse | null>(null);
  const [loadingStyle, setLoadingStyle] = useState(false);

  const loadCapabilities = useCallback(async () => {
    setCapsError(null);
    try {
      const next = await v1Api.getTryOnCapabilities();
      setCaps(next);
    } catch (err) {
      setCapsError(err instanceof Error ? err.message : "Could not check try-on capabilities.");
    }
  }, []);

  useEffect(() => {
    void loadCapabilities();
  }, [loadCapabilities]);

  useEffect(() => {
    if (!selectedFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(selectedFile);
    setLocalPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [selectedFile]);

  useEffect(() => {
    if (!selectedGarmentFile) {
      setLocalGarmentPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(selectedGarmentFile);
    setLocalGarmentPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [selectedGarmentFile]);

  useEffect(() => {
    if (!jobStatus || !["queued", "processing"].includes(jobStatus.state)) return;
    const timer = window.setTimeout(async () => {
      try {
        const next = await v1Api.getTryOnJob(jobStatus.job_id);
        setJobStatus(next);
        if (!["queued", "processing"].includes(next.state)) {
          setRunning(false);
        }
      } catch (err) {
        setJobError(err instanceof Error ? err.message : "Failed polling preview job.");
        setRunning(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [jobStatus]);

  const useDemoFlow = caps?.mode === "demo" || (caps?.mode === "live" && explicitDemo);

  const handleGenerate = async () => {
    if (!caps) return;
    setJobError(null);
    setStyleNotes(null);
    setRunning(true);
    const idempotencyKey = `fitcheck-${recommendationId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const created = await v1Api.createTryOnJob({
        recommendation_id: recommendationId,
        idempotency_key: idempotencyKey,
        consent_version: !useDemoFlow && consented ? caps.consent_version : undefined,
        fixture_id: useDemoFlow ? fixtureMode : undefined,
        demo_override: caps.mode === "live" && explicitDemo ? true : undefined,
        photo: !useDemoFlow ? selectedFile : undefined,
        garment_photo: !useDemoFlow ? selectedGarmentFile : undefined,
      });
      const initial = await v1Api.getTryOnJob(created.job_id);
      setJobStatus(initial);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Could not start preview job.");
      setRunning(false);
    }
  };

  const handleRetryPollOrStart = async () => {
    setJobError(null);
    if (jobStatus && ["queued", "processing"].includes(jobStatus.state)) {
      setRunning(true);
      try {
        const next = await v1Api.getTryOnJob(jobStatus.job_id);
        setJobStatus(next);
        if (!["queued", "processing"].includes(next.state)) {
          setRunning(false);
        }
      } catch (err) {
        setJobError(err instanceof Error ? err.message : "Failed polling preview job.");
        setRunning(false);
      }
      return;
    }
    await handleGenerate();
  };

  const handleCancelOrDelete = async () => {
    if (!jobStatus) return;
    try {
      await v1Api.deleteTryOnJob(jobStatus.job_id);
      setJobStatus({
        ...jobStatus,
        state: "cancelled",
        stage: "Deleted by user",
        result_url: null,
      });
      setRunning(false);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Could not delete preview.");
    }
  };

  const handleRequestStyleNotes = async () => {
    if (!jobStatus || jobStatus.state !== "ready") return;
    setLoadingStyle(true);
    try {
      const res = await v1Api.getStyleFeedback({
        job_id: jobStatus.job_id,
        occasion,
        opt_in: true,
      });
      setStyleNotes(res);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Could not load style suggestions.");
    } finally {
      setLoadingStyle(false);
    }
  };

  return (
    <section
      aria-labelledby="tryon-studio-heading"
      className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[12px] font-bold tracking-wider text-[var(--forest)] uppercase">
            <TryOnIcon size={16} active={running || jobStatus?.state === "ready"} />
            <span>4. Optional Visual Preview</span>
          </p>
          <h2
            id="tryon-studio-heading"
            className="font-display text-[26px] font-bold text-[var(--ink)]"
          >
            Try-on &amp; style suggestions
          </h2>
        </div>
        {caps && (
          <span className="rounded-[8px] bg-[var(--marigold)] px-2.5 py-1 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
            {caps.mode === "demo"
              ? "SAMPLE DEMO MODE"
              : caps.mode === "live"
                ? "LIVE MODE"
                : "UNAVAILABLE"}
          </span>
        )}
      </div>

      {capsError && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--danger-bg)] px-3 py-2 text-[13px] text-[var(--danger-text)]"
        >
          <span>{capsError}</span>
          <button
            type="button"
            onClick={() => void loadCapabilities()}
            className="inline-flex min-h-[34px] cursor-pointer items-center rounded-[8px] border border-current px-3 text-[12px] font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {caps && (
        <div className="mt-4 space-y-4">
          <div className="rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-3.5 text-[13px]">
            <p className="font-semibold text-[var(--ink)]">
              Provider: {caps.provider_name} (Consent v{caps.consent_version})
            </p>
            <p className="mt-1 text-[var(--muted)]">{caps.retention_summary}</p>
            <p className="mt-1 text-[var(--muted)]">
              Accepted photos: JPEG, PNG, WebP · min {caps.accepted_file_limits.min_width}×
              {caps.accepted_file_limits.min_height}px · max 8 MB.
            </p>
          </div>

          {caps.mode === "live" && (
            <label className="flex items-start gap-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--paper)] px-3 py-2.5 text-[13px] font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={explicitDemo}
                onChange={(e) => {
                  setExplicitDemo(e.target.checked);
                  setJobError(null);
                }}
                className="mt-0.5 h-4 w-4 accent-[var(--forest)]"
              />
              <span>
                Use sample demo fixture instead (explicit demo mode — no personal photo sent)
              </span>
            </label>
          )}

          {useDemoFlow ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="demo-fixture-select" className="block text-[13px] font-semibold">
                  Sample preview scenario
                </label>
                <select
                  id="demo-fixture-select"
                  value={fixtureMode}
                  onChange={(e) => setFixtureMode(e.target.value as typeof fixtureMode)}
                  className="mt-1 h-[48px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--paper)] px-3 text-[14px]"
                >
                  <option value="happy">Sample pair (standard)</option>
                  <option value="delayed">Sample pair (delayed stage progress)</option>
                  <option value="expired">Expired preview retention test</option>
                  <option value="failed">Provider failure error test</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={running}
                  onClick={handleGenerate}
                  className="h-[48px] w-full cursor-pointer rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)] disabled:opacity-60"
                >
                  {running ? "Generating preview…" : "Run sample preview"}
                </button>
              </div>
            </div>
          ) : caps.mode === "live" ? (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 text-[13px]">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(e) => setConsented(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--forest)]"
                />
                <span>
                  I confirm this photo is of myself, consent under {caps.consent_version}, and
                  understand it is deleted automatically within 1 hour.
                </span>
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-3">
                  <label
                    htmlFor="tryon-person-photo"
                    className="block text-[13px] font-semibold text-[var(--ink)]"
                  >
                    1. Upload your portrait photo
                  </label>
                  <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                    Front-facing photo (512×768 min). EXIF stripped &amp; auto-deleted within 1 hr.
                  </p>
                  <input
                    id="tryon-person-photo"
                    type="file"
                    aria-label="Upload your front-facing photo"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="mt-2 block w-full text-[13px]"
                  />
                  {localPreviewUrl && (
                    <img
                      src={localPreviewUrl}
                      alt="Your uploaded photo preview"
                      className="mt-2 h-24 w-20 rounded-[8px] border border-[var(--line)] object-cover"
                    />
                  )}
                </div>

                <div className="rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-3">
                  <label
                    htmlFor="tryon-garment-photo"
                    className="block text-[13px] font-semibold text-[var(--ink)]"
                  >
                    2. Dress / garment photo (optional)
                  </label>
                  <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                    {product?.image_url && !selectedGarmentFile
                      ? "Using the imported item image automatically, or pick another flat photo."
                      : "Upload a clean product/dress photo or leave blank to use the item silhouette."}
                  </p>
                  <input
                    id="tryon-garment-photo"
                    type="file"
                    aria-label="Upload dress or garment photo"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setSelectedGarmentFile(e.target.files?.[0] ?? null)}
                    className="mt-2 block w-full text-[13px]"
                  />
                  {(localGarmentPreviewUrl || product?.image_url) && (
                    <img
                      src={localGarmentPreviewUrl ?? product?.image_url ?? ""}
                      alt={product?.title ?? "Selected dress or garment"}
                      className="mt-2 h-24 w-20 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] object-contain"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={running || !consented || !selectedFile}
                  onClick={handleGenerate}
                  className="h-[48px] cursor-pointer rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] disabled:opacity-50"
                >
                  {running ? "Applying garment onto photo…" : "Preview garment on my photo"}
                </button>
              </div>
            </div>
          ) : null}

          {jobError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
            >
              <span>{jobError}</span>
              <button
                type="button"
                onClick={() => void handleRetryPollOrStart()}
                className="inline-flex min-h-[34px] cursor-pointer items-center rounded-[8px] border border-current px-3 text-[12px] font-bold"
              >
                Retry
              </button>
            </div>
          )}

          {/* Stage progress & result comparison */}
          {jobStatus && (
            <div className="rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[12px] font-bold uppercase text-[var(--forest)]">
                    State: {jobStatus.state}
                  </span>
                  <p className="text-[14px] font-semibold text-[var(--ink)]">{jobStatus.stage}</p>
                </div>

                {["queued", "processing", "ready"].includes(jobStatus.state) && (
                  <button
                    type="button"
                    onClick={handleCancelOrDelete}
                    className="inline-flex min-h-[40px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)]"
                  >
                    {jobStatus.state === "ready" ? "Delete preview" : "Cancel"}
                  </button>
                )}
              </div>

              {jobStatus.error && (
                <div className="mt-3 rounded-[10px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--danger-text)]">
                  <p className="font-bold">{jobStatus.error.message}</p>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="mt-2 inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-current px-3 text-[12px] font-bold"
                  >
                    Retry preview
                  </button>
                </div>
              )}

              {jobStatus.state === "ready" && jobStatus.result_url && (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className="flex items-center gap-1.5"
                      role="group"
                      aria-label="Try-on comparison view"
                    >
                      {(["before", "split", "preview"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={viewMode === mode}
                          onClick={() => {
                            setViewMode(mode);
                            setSeamPct(mode === "before" ? 0 : mode === "preview" ? 100 : 55);
                          }}
                          className={`min-h-[44px] cursor-pointer rounded-[10px] border px-3 text-[13px] font-semibold ${
                            viewMode === mode
                              ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                          }`}
                        >
                          {mode === "before"
                            ? "Original"
                            : mode === "preview"
                              ? "Preview"
                              : "Split"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative mx-auto h-[260px] w-full max-w-[300px] overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)]">
                    <img
                      src={jobStatus.original_url ?? localPreviewUrl ?? "/brand/sample-before.svg"}
                      alt="Original uploaded photo or sample silhouette"
                      width={260}
                      height={320}
                      className="h-full w-full object-contain p-3"
                    />
                    <div
                      className="absolute inset-0 overflow-hidden bg-[var(--deep)]"
                      style={{ clipPath: `inset(0 0 0 ${100 - seamPct}%)` }}
                      aria-hidden={seamPct === 0}
                    >
                      <img
                        src={jobStatus.result_url}
                        alt="Generated garment preview"
                        width={260}
                        height={320}
                        className="h-full w-full object-contain p-3"
                      />
                    </div>
                  </div>

                  <div className="mx-auto max-w-[300px]">
                    <label
                      htmlFor="workspace-seam-slider"
                      className="block text-[12px] font-medium text-[var(--muted)]"
                    >
                      Adjust Original / Preview seam ({seamPct}%)
                    </label>
                    <input
                      id="workspace-seam-slider"
                      type="range"
                      min={0}
                      max={100}
                      value={seamPct}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSeamPct(v);
                        setViewMode(v === 0 ? "before" : v === 100 ? "preview" : "split");
                      }}
                      className="mt-1 h-8 w-full cursor-pointer accent-[var(--forest)]"
                    />
                  </div>

                  <p className="rounded-[10px] bg-[var(--warn-bg)] px-3 py-2 text-center text-[13px] font-semibold text-[var(--warn-text)]">
                    Visual preview. Your size recommendation comes from the chart.
                  </p>

                  {/* Optional Style Notes */}
                  <div className="border-t border-[var(--line)] pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        aria-label="Optional styling occasion"
                        value={occasion}
                        onChange={(e) => setOccasion(e.target.value)}
                        placeholder="Occasion (optional)"
                        className="h-[44px] flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[13px]"
                      />
                      <button
                        type="button"
                        disabled={loadingStyle}
                        onClick={handleRequestStyleNotes}
                        className="h-[44px] cursor-pointer rounded-[10px] border border-[var(--forest)] bg-[var(--surface)] px-4 text-[13px] font-semibold text-[var(--forest)] hover:bg-[var(--mist)]"
                      >
                        {loadingStyle ? "Loading notes…" : "Get optional style notes"}
                      </button>
                    </div>

                    {styleNotes && (
                      <div className="mt-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 text-[13px]">
                        <p className="font-bold text-[var(--forest)] uppercase">
                          Style suggestions ({styleNotes.source})
                        </p>
                        <p className="mt-1.5 text-[var(--ink)]">{styleNotes.color_harmony}</p>
                        <p className="mt-1 text-[var(--muted)]">{styleNotes.occasion_notes}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--ink)]">
                          {styleNotes.styling_options.map((opt) => (
                            <li key={opt}>{opt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
