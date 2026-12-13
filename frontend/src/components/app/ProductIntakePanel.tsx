import { useState, type ChangeEvent, type FormEvent } from "react";
import { FindSizeIcon } from "../icons/FitCheckIcons";
import {
  v1Api,
  type ChartKind,
  type ChartRowSpec,
  type MeasurementBasis,
  type ProductSummary,
  type UnitSystem,
} from "../../lib/v1Api";

export interface ProductIntakePanelProps {
  urlValue: string;
  onUrlChange: (value: string) => void;
  product: ProductSummary | null;
  onProductReady: (product: ProductSummary) => void;
  onError: (message: string | null) => void;
}

const DEFAULT_EDITABLE_ROWS: ChartRowSpec[] = [
  { size_label: "S", chest_min: 92, chest_max: 96 },
  { size_label: "M", chest_min: 97, chest_max: 101 },
  { size_label: "L", chest_min: 102, chest_max: 106 },
];

export function ProductIntakePanel({
  urlValue,
  onUrlChange,
  product,
  onProductReady,
  onError,
}: ProductIntakePanelProps) {
  const [resolving, setResolving] = useState(false);
  const [showManualCreate, setShowManualCreate] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualBrand, setManualBrand] = useState("");
  const [manualVariant, setManualVariant] = useState("Evergreen");

  const [editingChart, setEditingChart] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  const [chartKind, setChartKind] = useState<ChartKind>("garment");
  const [chartUnit, setChartUnit] = useState<UnitSystem>("cm");
  const [basis, setBasis] = useState<MeasurementBasis>("laid_flat");
  const [rows, setRows] = useState<ChartRowSpec[]>(DEFAULT_EDITABLE_ROWS);
  const [confirming, setConfirming] = useState(false);

  const handleResolveUrl = async (event: FormEvent) => {
    event.preventDefault();
    if (!urlValue.trim()) {
      onError("Paste a shopping product URL or open one of the two SAMPLE tees.");
      return;
    }
    setResolving(true);
    onError(null);
    setScanWarnings([]);
    try {
      const resolved = await v1Api.resolveProduct(urlValue.trim());
      onProductReady(resolved);
      if (resolved.chart_preview) {
        setChartKind(resolved.chart_preview.chart_kind);
        setChartUnit(resolved.chart_preview.unit);
        setBasis(resolved.chart_preview.measurement_basis);
        setRows(resolved.chart_preview.rows);
      }
      setEditingChart(resolved.chart_status !== "ready");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not resolve product URL.");
    } finally {
      setResolving(false);
    }
  };

  const handleLoadSample = async (sampleId: "sample-tee-a" | "sample-tee-b") => {
    setResolving(true);
    onError(null);
    setEditingChart(false);
    setScanWarnings([]);
    try {
      const samples = await v1Api.getSampleProducts();
      const match = samples.find((s) => s.product_id === sampleId) ?? samples[0];
      if (match) {
        if (match.chart_preview) {
          setChartKind(match.chart_preview.chart_kind);
          setChartUnit(match.chart_preview.unit);
          setBasis(match.chart_preview.measurement_basis);
          setRows(match.chart_preview.rows);
        }
        onUrlChange(`https://sample.fitcheck.example/items/${match.product_id}`);
        onProductReady(match);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load sample product.");
    } finally {
      setResolving(false);
    }
  };

  const handleCreateManual = async (event: FormEvent) => {
    event.preventDefault();
    setResolving(true);
    onError(null);
    try {
      const created = await v1Api.createManualProduct({
        title: manualTitle,
        brand: manualBrand,
        category: "tshirt",
        variant: manualVariant,
      });
      onProductReady(created);
      setShowManualCreate(false);
      setEditingChart(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not create manual product.");
    } finally {
      setResolving(false);
    }
  };

  const handleScreenshotUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !product) return;
    setScanning(true);
    onError(null);
    setScanWarnings([]);
    try {
      const draft = await v1Api.scanProductChart(product.product_id, file);
      setChartKind(draft.chart_kind);
      setChartUnit(draft.unit);
      setBasis(draft.measurement_basis);
      setRows(draft.rows);
      setScanWarnings(draft.warnings);
      setEditingChart(true);
    } catch (err) {
      onError(
        err instanceof Error
          ? `${err.message} Next step: upload a clearer PNG/JPEG chart crop or enter the chest values in the table below.`
          : "Could not scan this chart image. Enter the rows manually below."
      );
      setEditingChart(true);
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmChart = async () => {
    if (!product) return;
    setConfirming(true);
    onError(null);
    try {
      const updated = await v1Api.confirmProductChart(product.product_id, {
        chart_kind: chartKind,
        unit: chartUnit,
        measurement_basis: basis,
        source: scanWarnings.length > 0 ? "screenshot_ocr" : "manual",
        rows,
      });
      onProductReady(updated);
      setEditingChart(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save chart confirmation.");
    } finally {
      setConfirming(false);
    }
  };

  return (
    <section
      aria-labelledby="intake-heading"
      className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[12px] font-bold tracking-wider text-[var(--forest)] uppercase">
            <FindSizeIcon size={16} />
            <span>1. Garment Intake</span>
          </p>
          <h2 id="intake-heading" className="font-display text-[26px] font-bold text-[var(--ink)]">
            Product &amp; size chart
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleLoadSample("sample-tee-a")}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--paper)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
          >
            Load Sample Tee A
          </button>
          <button
            type="button"
            onClick={() => handleLoadSample("sample-tee-b")}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--paper)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
          >
            Load Sample Tee B
          </button>
        </div>
      </div>

      {/* Live link resolve form */}
      <form onSubmit={handleResolveUrl} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <label htmlFor="workspace-url-input" className="sr-only">
          Shopping product link
        </label>
        <input
          id="workspace-url-input"
          type="url"
          value={urlValue}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="Paste a shopping URL (e.g. https://shop.example.org/products/heavy-crew-tee)"
          className="h-[52px] min-w-0 flex-1 rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[15px] text-[var(--ink)]"
        />
        <button
          type="submit"
          disabled={resolving}
          className="inline-flex h-[52px] cursor-pointer items-center justify-center rounded-[14px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)] disabled:opacity-60"
        >
          {resolving ? "Importing…" : "Import link"}
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px]">
        <button
          type="button"
          onClick={() => setShowManualCreate((v) => !v)}
          className="inline-flex min-h-[36px] cursor-pointer items-center font-semibold text-[var(--forest)] underline underline-offset-4"
        >
          {showManualCreate ? "Hide manual product entry" : "Or add a garment without a URL"}
        </button>
      </div>

      {showManualCreate && (
        <form
          onSubmit={handleCreateManual}
          className="mt-4 grid gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:grid-cols-2"
        >
          <div className="min-w-0">
            <label htmlFor="manual-brand" className="block text-[13px] font-semibold">
              Brand
            </label>
            <input
              id="manual-brand"
              required
              value={manualBrand}
              onChange={(e) => setManualBrand(e.target.value)}
              placeholder="e.g. Uniqlo"
              className="mt-1 h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="manual-title" className="block text-[13px] font-semibold">
              Garment title
            </label>
            <input
              id="manual-title"
              required
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="e.g. Heavyweight Crew Tee"
              className="mt-1 h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
            />
          </div>
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor="manual-variant" className="block text-[13px] font-semibold">
              Color / variant
            </label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input
                id="manual-variant"
                value={manualVariant}
                onChange={(e) => setManualVariant(e.target.value)}
                className="h-[44px] min-w-0 flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
              />
              <button
                type="submit"
                disabled={resolving}
                className="h-[44px] shrink-0 cursor-pointer rounded-[10px] bg-[var(--forest)] px-5 text-[13px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
              >
                Create
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Selected garment summary card */}
      {product && (
        <div className="mt-5 rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {product.is_sample && (
                  <span className="rounded-[6px] bg-[var(--marigold)] px-2 py-0.5 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
                    SAMPLE
                  </span>
                )}
                <span className="text-[13px] font-semibold text-[var(--muted)]">
                  {product.brand} · {product.variant}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                    product.chart_status === "ready"
                      ? "bg-[var(--mist)] text-[var(--forest)]"
                      : "bg-[var(--warn-bg)] text-[var(--warn-text)]"
                  }`}
                >
                  {product.chart_status === "ready"
                    ? "Chart ready"
                    : product.chart_status === "needs_confirmation"
                      ? "Confirm chart units & basis"
                      : "Needs chart"}
                </span>
              </div>
              <h3 className="mt-1 text-[18px] font-bold text-[var(--ink)]">{product.title}</h3>
              <p className="text-[13px] text-[var(--muted)]">
                Source: {product.source_kind.replace("_", " ")} · Measurements needed:{" "}
                {product.required_measurements.join(", ")}
              </p>
            </div>

            {!product.is_sample && product.chart_status === "ready" && (
              <button
                type="button"
                onClick={() => setEditingChart((v) => !v)}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold"
              >
                {editingChart ? "Hide chart editor" : "Edit chart"}
              </button>
            )}
          </div>

          {product.chart_preview && product.chart_preview.rows.length > 0 && !editingChart && (
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--muted)]">
                <span className="font-semibold text-[var(--ink)]">
                  Loaded size chart (
                  {product.chart_preview.chart_kind === "body"
                    ? "Body measurements"
                    : "Garment dimensions"}
                  )
                </span>
                <span>
                  {product.chart_preview.unit} ·{" "}
                  {product.chart_preview.measurement_basis.replace("_", " ")}
                </span>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="py-1.5 pr-3">Size</th>
                      <th className="py-1.5 pr-3">Chest ({product.chart_preview.unit})</th>
                      {product.chart_preview.rows.some((r) => r.sleeve_min != null) && (
                        <th className="py-1.5 pr-3">Sleeve ({product.chart_preview.unit})</th>
                      )}
                      {product.chart_preview.rows.some((r) => r.shoulder_min != null) && (
                        <th className="py-1.5 pr-3">Shoulder ({product.chart_preview.unit})</th>
                      )}
                      {product.chart_preview.rows.some((r) => r.length_min != null) && (
                        <th className="py-1.5 pr-3">Length ({product.chart_preview.unit})</th>
                      )}
                      {product.stock_by_size && <th className="py-1.5">Availability</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {product.chart_preview.rows.map((row) => {
                      const inStock = product.stock_by_size?.[row.size_label];
                      const showSleeve = product.chart_preview?.rows.some(
                        (r) => r.sleeve_min != null
                      );
                      const showShoulder = product.chart_preview?.rows.some(
                        (r) => r.shoulder_min != null
                      );
                      const showLength = product.chart_preview?.rows.some(
                        (r) => r.length_min != null
                      );
                      return (
                        <tr key={row.size_label} className="border-b border-[var(--line)]">
                          <td className="py-1.5 pr-3 font-bold text-[var(--ink)]">
                            {row.size_label}
                          </td>
                          <td className="tabular-nums py-1.5 pr-3">
                            {row.chest_min ?? "?"}–{row.chest_max ?? "?"}
                          </td>
                          {showSleeve && (
                            <td className="tabular-nums py-1.5 pr-3">
                              {row.sleeve_min != null
                                ? `${row.sleeve_min}–${row.sleeve_max ?? row.sleeve_min}`
                                : "—"}
                            </td>
                          )}
                          {showShoulder && (
                            <td className="tabular-nums py-1.5 pr-3">
                              {row.shoulder_min != null
                                ? `${row.shoulder_min}–${row.shoulder_max ?? row.shoulder_min}`
                                : "—"}
                            </td>
                          )}
                          {showLength && (
                            <td className="tabular-nums py-1.5 pr-3">
                              {row.length_min != null
                                ? `${row.length_min}–${row.length_max ?? row.length_min}`
                                : "—"}
                            </td>
                          )}
                          {product.stock_by_size && (
                            <td className="py-1.5 text-[12px] text-[var(--muted)]">
                              {inStock === false
                                ? "Out of stock"
                                : inStock === true
                                  ? "In stock"
                                  : "Unknown"}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Needs chart / Screenshot OCR & manual chart confirmation table */}
          {(product.chart_status !== "ready" || editingChart) && !product.is_sample && (
            <div className="mt-4 border-t border-[var(--line)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  No verified retailer chart yet. Scan a screenshot or confirm rows below:
                </p>
                <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--forest)] bg-[var(--surface)] px-3.5 text-[13px] font-semibold text-[var(--forest)] hover:bg-[var(--mist)]">
                  <span>{scanning ? "Scanning screenshot…" : "Upload chart screenshot"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleScreenshotUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {scanWarnings.length > 0 && (
                <div className="mt-3 rounded-[10px] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn-text)]">
                  {scanWarnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}

              {/* Explicit chart verification selectors: units, basis, body vs garment */}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="chart-kind-select"
                    className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                  >
                    Chart type
                  </label>
                  <select
                    id="chart-kind-select"
                    value={chartKind}
                    onChange={(e) => setChartKind(e.target.value as ChartKind)}
                    className="mt-1 h-[44px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                  >
                    <option value="garment">Garment dimensions</option>
                    <option value="body">Body measurements</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="chart-basis-select"
                    className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                  >
                    Chest measurement basis
                  </label>
                  <select
                    id="chart-basis-select"
                    value={basis}
                    onChange={(e) => setBasis(e.target.value as MeasurementBasis)}
                    className="mt-1 h-[44px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                  >
                    <option value="laid_flat">Laid-flat width (doubled)</option>
                    <option value="circumference">Full circumference</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="chart-unit-select"
                    className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                  >
                    Chart unit
                  </label>
                  <select
                    id="chart-unit-select"
                    value={chartUnit}
                    onChange={(e) => setChartUnit(e.target.value as UnitSystem)}
                    className="mt-1 h-[44px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                  >
                    <option value="cm">Centimeters (cm)</option>
                    <option value="in">Inches (in)</option>
                  </select>
                </div>
              </div>

              {/* Editable chart rows */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="py-2 pr-2">Size</th>
                      <th className="py-2 pr-2">Chest min ({chartUnit})</th>
                      <th className="py-2">Chest max ({chartUnit})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, idx) => (
                      <tr key={idx} className="border-b border-[var(--line)]">
                        <td className="py-1.5 pr-2">
                          <input
                            aria-label={`Size label row ${idx + 1}`}
                            value={row.size_label}
                            onChange={(e) => {
                              const next = [...rows];
                              next[idx] = { ...row, size_label: e.target.value };
                              setRows(next);
                            }}
                            className="h-[40px] w-20 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2 font-bold"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            step="0.5"
                            aria-label={`${row.size_label} minimum chest`}
                            value={row.chest_min ?? ""}
                            onChange={(e) => {
                              const next = [...rows];
                              next[idx] = { ...row, chest_min: Number(e.target.value) };
                              setRows(next);
                            }}
                            className="tabular-nums h-[40px] w-24 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2"
                          />
                        </td>
                        <td className="py-1.5">
                          <input
                            type="number"
                            step="0.5"
                            aria-label={`${row.size_label} maximum chest`}
                            value={row.chest_max ?? ""}
                            onChange={(e) => {
                              const next = [...rows];
                              next[idx] = { ...row, chest_max: Number(e.target.value) };
                              setRows(next);
                            }}
                            className="tabular-nums h-[40px] w-24 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) => [...prev, { size_label: "XL", chest_min: 57, chest_max: 59 }])
                  }
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold"
                >
                  + Add size row
                </button>
                <button
                  type="button"
                  disabled={confirming}
                  onClick={handleConfirmChart}
                  className="inline-flex h-[48px] cursor-pointer items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
                >
                  {confirming ? "Saving chart…" : "Confirm chart & continue"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
