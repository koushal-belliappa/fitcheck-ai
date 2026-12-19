import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Bookmark, Copy, ExternalLink, FileCode2, Sparkles, Upload } from "lucide-react";
import { FindSizeIcon } from "../icons/FitCheckIcons";
import {
  buildBookmarkletUrl,
  buildNetscapeBookmarkFileHtml,
  extractHttpUrl,
  parsePastedImportInput,
} from "../../lib/browserImport";
import {
  v1Api,
  type ChartKind,
  type ChartRowSpec,
  type MeasurementBasis,
  type MeasurementDim,
  type ProductCategory,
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

const CATEGORY_OPTIONS: Array<{ value: ProductCategory; label: string }> = [
  { value: "tshirt", label: "T-shirt / Tee" },
  { value: "top", label: "Top / Knit" },
  { value: "shirt", label: "Shirt / Blouse" },
  { value: "dress", label: "Dress / Gown" },
  { value: "outerwear", label: "Jacket / Coat" },
  { value: "trousers", label: "Trousers / Skirt" },
  { value: "shoes", label: "Shoes / Footwear" },
];

const DEFAULT_EDITABLE_ROWS: ChartRowSpec[] = [
  { size_label: "S", chest_min: 92, chest_max: 96 },
  { size_label: "M", chest_min: 97, chest_max: 101 },
  { size_label: "L", chest_min: 102, chest_max: 106 },
];

function starterRowsForCategory(cat: ProductCategory): ChartRowSpec[] {
  if (cat === "shoes") {
    return [
      { size_label: "US 7 / EU 40", foot_length_min: 24.5, foot_length_max: 25 },
      { size_label: "US 8 / EU 41", foot_length_min: 25.5, foot_length_max: 26 },
      { size_label: "US 9 / EU 42", foot_length_min: 26.5, foot_length_max: 27 },
    ];
  }
  if (cat === "trousers") {
    return [
      {
        size_label: "30 / S",
        waist_min: 76,
        waist_max: 79,
        hip_min: 92,
        hip_max: 95,
        inseam_min: 78,
        inseam_max: 79,
      },
      {
        size_label: "32 / M",
        waist_min: 80,
        waist_max: 84,
        hip_min: 96,
        hip_max: 100,
        inseam_min: 79,
        inseam_max: 80,
      },
      {
        size_label: "34 / L",
        waist_min: 85,
        waist_max: 89,
        hip_min: 101,
        hip_max: 105,
        inseam_min: 80,
        inseam_max: 81,
      },
    ];
  }
  if (cat === "dress") {
    return [
      {
        size_label: "S",
        chest_min: 84,
        chest_max: 88,
        waist_min: 66,
        waist_max: 70,
        hip_min: 90,
        hip_max: 94,
      },
      {
        size_label: "M",
        chest_min: 89,
        chest_max: 94,
        waist_min: 71,
        waist_max: 76,
        hip_min: 95,
        hip_max: 100,
      },
      {
        size_label: "L",
        chest_min: 95,
        chest_max: 101,
        waist_min: 77,
        waist_max: 83,
        hip_min: 101,
        hip_max: 107,
      },
    ];
  }
  return DEFAULT_EDITABLE_ROWS;
}

const DIM_COLUMN_ORDER: MeasurementDim[] = [
  "chest",
  "waist",
  "hip",
  "inseam",
  "foot_length",
  "shoulder",
  "sleeve",
  "length",
];

const DIM_SHORT_LABEL: Record<MeasurementDim, string> = {
  chest: "Chest/Bust",
  waist: "Waist",
  hip: "Hip",
  inseam: "Inseam",
  foot_length: "Foot length",
  shoulder: "Shoulder",
  sleeve: "Sleeve",
  length: "Length",
};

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
  const [manualCategory, setManualCategory] = useState<ProductCategory>("tshirt");
  const [manualVariant, setManualVariant] = useState("Evergreen");

  const [showBrowserImport, setShowBrowserImport] = useState(false);
  const [pastedPageSource, setPastedPageSource] = useState("");
  const [bookmarkCopyNote, setBookmarkCopyNote] = useState<string | null>(null);
  const [importingPage, setImportingPage] = useState(false);
  const browserImportInputRef = useRef<HTMLTextAreaElement>(null);

  const openAndFocusBrowserImport = () => {
    setShowBrowserImport(true);
    setTimeout(() => {
      const el = browserImportInputRef.current;
      if (!el) return;
      if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      el.focus();
    }, 30);
  };

  const [editingChart, setEditingChart] = useState(false);
  const [editCategory, setEditCategory] = useState<ProductCategory>("tshirt");
  const [scanning, setScanning] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [selectedGalleryUrl, setSelectedGalleryUrl] = useState<string | null>(null);
  const [failedImgUrls, setFailedImgUrls] = useState<Record<string, true>>({});
  const [dismissedNoteKey, setDismissedNoteKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedGalleryUrl(null);
    setFailedImgUrls({});
  }, [product?.product_id, product?.image_url]);
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  const [chartKind, setChartKind] = useState<ChartKind>("garment");
  const [chartUnit, setChartUnit] = useState<UnitSystem>("cm");
  const [basis, setBasis] = useState<MeasurementBasis>("laid_flat");
  const [rows, setRows] = useState<ChartRowSpec[]>(DEFAULT_EDITABLE_ROWS);
  const [confirming, setConfirming] = useState(false);

  const syncEditorForProduct = (p: ProductSummary) => {
    const cat = (p.category as ProductCategory | undefined) ?? "tshirt";
    setEditCategory(cat);
    if (p.chart_preview) {
      setChartKind(p.chart_preview.chart_kind);
      setChartUnit(p.chart_preview.unit);
      setBasis(p.chart_preview.measurement_basis);
      setRows(p.chart_preview.rows);
    } else {
      setChartKind(cat === "tshirt" || cat === "top" || cat === "shirt" ? "garment" : "body");
      setChartUnit("cm");
      setBasis(
        cat === "tshirt" || cat === "top" || cat === "shirt" ? "laid_flat" : "circumference"
      );
      setRows(starterRowsForCategory(cat));
    }
  };

  const handleResolveUrl = async (event: FormEvent) => {
    event.preventDefault();
    const cleanUrl = extractHttpUrl(urlValue);
    if (!cleanUrl) {
      onError("Paste a shopping product URL or open one of the two SAMPLE tees.");
      return;
    }
    if (cleanUrl !== urlValue) {
      onUrlChange(cleanUrl);
    }
    setResolving(true);
    onError(null);
    setScanWarnings([]);
    try {
      const resolved = await v1Api.resolveProduct(cleanUrl);
      onProductReady(resolved);
      syncEditorForProduct(resolved);
      setEditingChart(resolved.chart_status !== "ready");
      setShowBrowserImport(false);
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
        category: manualCategory,
        variant: manualVariant,
      });
      onProductReady(created);
      syncEditorForProduct(created);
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

  const handleProductPhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !product) return;
    setUploadingPhoto(true);
    onError(null);
    try {
      const updated = await v1Api.uploadProductImage(product.product_id, file);
      onProductReady(updated);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not upload garment photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const activeStoreUrl = (() => {
    const cand = product?.details?.source_url || urlValue.trim();
    return cand && cand.startsWith("https://") && !cand.includes("sample.fitcheck") ? cand : null;
  })();

  const handleCopyBookmarklet = async () => {
    if (typeof window === "undefined") return;
    const bmUrl = buildBookmarkletUrl(window.location.origin);
    try {
      await navigator.clipboard?.writeText(bmUrl);
      setBookmarkCopyNote(
        "Bookmarklet copied. Add a bookmark in your browser with that URL, then tap it while viewing any product page."
      );
    } catch {
      setBookmarkCopyNote(
        "Download the bookmark file (.html) and import it into Chrome or Safari."
      );
    }
  };

  const handleDownloadBookmark = () => {
    if (typeof window === "undefined") return;
    const html = buildNetscapeBookmarkFileHtml(window.location.origin);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "fitcheck-reader-bookmark.html";
    link.click();
    URL.revokeObjectURL(href);
  };

  const submitBrowserPageImport = async (rawContent: string) => {
    const targetUrl =
      activeStoreUrl ||
      (urlValue.trim().startsWith("http") ? urlValue.trim() : "https://shop.example.com/item");
    const parsedPayload = parsePastedImportInput(rawContent, targetUrl);
    if (!parsedPayload) {
      onError("Paste page HTML (Ctrl+U then Copy) or a FitCheck reader JSON snippet first.");
      return;
    }
    setImportingPage(true);
    onError(null);
    try {
      const imported = await v1Api.importProductPage(parsedPayload);
      onUrlChange(imported.details?.source_url || parsedPayload.url);
      onProductReady(imported);
      syncEditorForProduct(imported);
      setEditingChart(imported.chart_status !== "ready");
      setShowBrowserImport(false);
      setPastedPageSource("");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not extract product data from page.");
    } finally {
      setImportingPage(false);
    }
  };

  const handleHtmlFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await submitBrowserPageImport(text);
    event.target.value = "";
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
        category: editCategory,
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
            className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-3.5 text-[13px] font-semibold"
          >
            <span>Load Sample Tee A</span>
          </button>
          <button
            type="button"
            onClick={() => handleLoadSample("sample-tee-b")}
            className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-3.5 text-[13px] font-semibold"
          >
            <span>Load Sample Tee B</span>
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
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          value={urlValue}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="Paste a shopping URL (e.g. https://shop.example.org/products/heavy-crew-tee)"
          className="h-[52px] min-w-0 flex-1 rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[16px] text-[var(--ink)]"
        />
        <button
          type="submit"
          disabled={resolving}
          className="liquid-btn liquid-btn-primary inline-flex h-[52px] cursor-pointer items-center justify-center rounded-[14px] px-6 text-[14px] font-semibold disabled:opacity-60"
        >
          <span>{resolving ? "Importing…" : "Import link"}</span>
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
        <button
          type="button"
          onClick={() => setShowManualCreate((v) => !v)}
          className="inline-flex min-h-[36px] cursor-pointer items-center font-semibold text-[var(--forest)] underline underline-offset-4"
        >
          {showManualCreate ? "Hide manual product entry" : "Or add a garment without a URL"}
        </button>
        <button
          type="button"
          onClick={() => setShowBrowserImport((v) => !v)}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 font-semibold text-[var(--forest)] underline underline-offset-4"
        >
          <FileCode2 size={14} aria-hidden="true" />
          <span>
            {showBrowserImport
              ? "Hide browser / HTML importer"
              : "Import directly from open tab or .html page"}
          </span>
        </button>
      </div>

      {showBrowserImport && (
        <div
          data-testid="browser-import-drawer"
          className="mt-4 space-y-3 rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[14px] font-bold text-[var(--ink)]">
                Import directly from your browser tab
              </p>
              <p className="text-[12.5px] text-[var(--muted)]">
                Open the item in your own browser and paste copied product text, page HTML, a saved
                .html file, or send it via the reader bookmark (no passwords or cookies shared):
              </p>
            </div>
            {activeStoreUrl && (
              <a
                href={activeStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-semibold"
              >
                <span>Open store page</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyBookmarklet()}
              className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-semibold"
            >
              <Copy size={14} aria-hidden="true" />
              <span>Copy Bookmarklet Reader</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadBookmark}
              className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-semibold"
            >
              <Bookmark size={14} aria-hidden="true" />
              <span>Download Bookmark (.html)</span>
            </button>
            <label className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-semibold">
              <Upload size={14} aria-hidden="true" />
              <span>{importingPage ? "Extracting…" : "Upload saved .html page"}</span>
              <input
                type="file"
                accept=".html,.htm,text/html,.txt"
                onChange={(e) => void handleHtmlFileUpload(e)}
                className="sr-only"
              />
            </label>
          </div>

          {bookmarkCopyNote && (
            <p
              role="status"
              className="rounded-[10px] bg-[var(--mist)] px-3 py-2 text-[12.5px] font-medium text-[var(--forest)]"
            >
              {bookmarkCopyNote}
            </p>
          )}

          <div>
            <label
              htmlFor="browser-html-input"
              className="block text-[12.5px] font-semibold text-[var(--muted)]"
            >
              Or paste Page Source, copied product details (title/price/size table), or FitCheck
              Reader output:
            </label>
            <textarea
              ref={browserImportInputRef}
              id="browser-html-input"
              rows={3}
              value={pastedPageSource}
              onChange={(e) => setPastedPageSource(e.target.value)}
              placeholder="Paste copied product text, page HTML, or FITCHECK_IMPORT:{...} here"
              className="mt-1.5 w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--surface)] p-3 text-[13px] text-[var(--ink)]"
            />
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={importingPage || !pastedPageSource.trim()}
                onClick={() => void submitBrowserPageImport(pastedPageSource)}
                className="liquid-btn liquid-btn-primary inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-4 text-[13px] font-semibold disabled:opacity-55"
              >
                <span>{importingPage ? "Extracting…" : "Extract all item info"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
          <div className="min-w-0">
            <label htmlFor="manual-category" className="block text-[13px] font-semibold">
              Category
            </label>
            <select
              id="manual-category"
              value={manualCategory}
              onChange={(e) => setManualCategory(e.target.value as ProductCategory)}
              className="mt-1 h-[44px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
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

      {/* Selected garment summary card with full image gallery & extracted details */}
      {product && (
        <div
          data-testid="imported-product-card"
          className="mt-5 rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"
        >
          {(() => {
            const gallery = [
              ...(product.image_url ? [product.image_url] : []),
              ...(product.details?.gallery_urls ?? []).filter((g) => g !== product.image_url),
            ]
              .filter((urlItem) => !failedImgUrls[urlItem])
              .slice(0, 40);
            const activeSrc =
              selectedGalleryUrl && !failedImgUrls[selectedGalleryUrl]
                ? selectedGalleryUrl
                : ((product.image_url && !failedImgUrls[product.image_url]
                    ? product.image_url
                    : gallery[0]) ?? null);
            const showPhoto = Boolean(activeSrc);
            const sourceUrl = product.details?.source_url;
            const hasExternalLink = Boolean(
              sourceUrl && sourceUrl.startsWith("http") && !sourceUrl.includes("sample.fitcheck")
            );
            const stockEntries = Object.entries(product.stock_by_size ?? {});

            return (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                {/* Product image & gallery switcher */}
                <div className="flex flex-row items-start gap-2.5 sm:flex-col">
                  {showPhoto ? (
                    <img
                      src={activeSrc!}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImgUrls((prev) => ({ ...prev, [activeSrc!]: true }))}
                      width={120}
                      height={160}
                      className="h-[144px] w-[108px] shrink-0 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] object-cover shadow-xs sm:h-[168px] sm:w-[126px]"
                    />
                  ) : (
                    <div
                      aria-label="No item photo loaded"
                      className="flex h-[144px] w-[108px] shrink-0 flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--field-border)] bg-[var(--surface)] px-2 text-center text-[11px] font-medium text-[var(--muted)] sm:h-[168px] sm:w-[126px]"
                    >
                      <Sparkles size={18} className="mb-1.5 text-[var(--forest)]" />
                      <span>Upload photo for preview</span>
                    </div>
                  )}

                  {gallery.length > 1 && (
                    <div className="flex max-h-36 min-w-0 flex-wrap gap-1.5 overflow-auto p-1 sm:max-h-32 sm:w-32">
                      {gallery.map((thumb, idx) => (
                        <button
                          key={thumb}
                          type="button"
                          onClick={() => {
                            setSelectedGalleryUrl(thumb);
                          }}
                          aria-label={`View item photo ${idx + 1}`}
                          className={`h-10 w-8 shrink-0 cursor-pointer overflow-hidden rounded-[6px] border ${
                            activeSrc === thumb
                              ? "border-[var(--forest)] ring-2 ring-[var(--forest)]/30"
                              : "border-[var(--line)] opacity-75 hover:opacity-100"
                          }`}
                        >
                          <img
                            loading="lazy"
                            src={thumb}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() => setFailedImgUrls((prev) => ({ ...prev, [thumb]: true }))}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Complete extracted product details */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {product.is_sample && (
                      <span className="rounded-[6px] bg-[var(--marigold)] px-2 py-0.5 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
                        SAMPLE
                      </span>
                    )}
                    <span className="rounded-[6px] border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--muted)]">
                      {(product.category ?? "tshirt").replace("_", " ")}
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--muted)]">
                      {product.brand} · {product.variant}
                    </span>
                    {product.details?.price_text && (
                      <span
                        data-testid="imported-product-price"
                        className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--ink)] ring-1 ring-[var(--line)]"
                      >
                        {product.details.price_text}
                      </span>
                    )}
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

                  <h3 className="mt-1.5 text-[19px] leading-snug font-bold text-[var(--ink)]">
                    {product.title}
                  </h3>

                  {Object.entries(product.details?.colour_images ?? {}).map(([name, src]) =>
                    gallery.includes(src) ? (
                      <button
                        key={name}
                        type="button"
                        aria-label={`Preview ${name}`}
                        aria-pressed={activeSrc === src}
                        className="mt-2 mr-2 rounded-full border border-[var(--line)] px-3 py-1 text-sm aria-pressed:bg-[var(--mist)]"
                        onClick={() => setSelectedGalleryUrl(src)}
                      >
                        {name}
                      </button>
                    ) : null
                  )}
                  {product.details?.attributes && (
                    <dl className="mt-2 flex flex-col gap-1 text-[13px]">
                      {Object.entries(product.details.attributes).map(([label, value]) => (
                        <div key={label} className="flex flex-wrap gap-x-2">
                          <dt className="font-semibold">{label}</dt>
                          <dd className="break-words">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {product.details?.description && (
                    <p
                      data-testid="imported-product-description"
                      className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink)]/90"
                    >
                      {product.details.description}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px]">
                    {product.details?.material && (
                      <span className="rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--ink)]">
                        Fabric: {product.details.material}
                      </span>
                    )}
                    {product.details?.rating_text && (
                      <span className="rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--ink)]">
                        Rating: {product.details.rating_text}
                      </span>
                    )}
                    {hasExternalLink && (
                      <a
                        href={sourceUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] px-2 font-semibold text-[var(--forest)] underline underline-offset-4"
                      >
                        <span>{product.details?.retailer_name || "Store page"}</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  {stockEntries.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-[var(--muted)]">
                        Detected sizes:
                      </span>
                      {stockEntries.map(([lbl, avail]) => (
                        <span
                          key={lbl}
                          className={`rounded-[6px] border px-2 py-0.5 text-[11.5px] font-semibold ${
                            avail
                              ? "border-[var(--forest)]/30 bg-[var(--mist)] text-[var(--forest)]"
                              : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] line-through"
                          }`}
                        >
                          {lbl}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="mt-2 text-[12.5px] text-[var(--muted)]">
                    Source: {product.source_kind.replace("_", " ")} · Measurements needed:{" "}
                    {product.required_measurements.map((d) => d.replace("_", " ")).join(", ")}
                  </p>

                  {product.details?.fetch_note &&
                    product.chart_status !== "ready" &&
                    dismissedNoteKey !== `${product.product_id}:${product.details.fetch_note}` && (
                      <div
                        role="status"
                        data-testid="product-fetch-note"
                        className="mt-2.5 flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[12.5px] text-[var(--muted)]"
                      >
                        <p className="min-w-0 flex-1">{product.details.fetch_note}</p>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={openAndFocusBrowserImport}
                            className="inline-flex min-h-[44px] cursor-pointer items-center px-1.5 font-semibold text-[var(--forest)] underline underline-offset-4"
                          >
                            Paste page info
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedNoteKey(
                                `${product.product_id}:${product.details?.fetch_note ?? ""}`
                              )
                            }
                            aria-label="Dismiss store sync note"
                            className="inline-flex min-h-[44px] cursor-pointer items-center px-1.5 font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!product.is_sample && product.tryon_supported && (
                      <label className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-3.5 text-[13px] font-semibold">
                        <span>
                          {uploadingPhoto
                            ? "Uploading…"
                            : product.image_url
                              ? "Replace item photo"
                              : "Upload item photo"}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleProductPhotoUpload}
                          className="sr-only"
                        />
                      </label>
                    )}
                    {!product.is_sample && product.chart_status === "ready" && (
                      <button
                        type="button"
                        onClick={() => {
                          syncEditorForProduct(product);
                          setEditingChart((v) => !v);
                        }}
                        className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-3.5 text-[13px] font-semibold"
                      >
                        <span>{editingChart ? "Hide chart editor" : "Edit chart"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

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
                {(() => {
                  const previewRows = product.chart_preview!.rows;
                  const visibleDims = DIM_COLUMN_ORDER.filter((dim) =>
                    previewRows.some((r) => r[`${dim}_min`] != null || r[`${dim}_max`] != null)
                  );
                  return (
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                          <th className="py-1.5 pr-3">Size</th>
                          {visibleDims.map((dim) => (
                            <th key={dim} className="py-1.5 pr-3">
                              {DIM_SHORT_LABEL[dim]} ({product.chart_preview!.unit})
                            </th>
                          ))}
                          {product.stock_by_size && <th className="py-1.5">Availability</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row) => {
                          const inStock = product.stock_by_size?.[row.size_label];
                          return (
                            <tr key={row.size_label} className="border-b border-[var(--line)]">
                              <td className="py-1.5 pr-3 font-bold text-[var(--ink)]">
                                {row.size_label}
                              </td>
                              {visibleDims.map((dim) => {
                                const minV = row[`${dim}_min`];
                                const maxV = row[`${dim}_max`];
                                return (
                                  <td key={dim} className="tabular-nums py-1.5 pr-3">
                                    {minV != null
                                      ? maxV != null && maxV !== minV
                                        ? `${minV}–${maxV}`
                                        : `${minV}`
                                      : "—"}
                                  </td>
                                );
                              })}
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
                  );
                })()}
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

              {/* Explicit chart verification selectors: category, units, basis, body vs garment */}
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor="chart-category-select"
                    className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                  >
                    Category
                  </label>
                  <select
                    id="chart-category-select"
                    value={editCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as ProductCategory;
                      setEditCategory(nextCat);
                      if (product.chart_status !== "ready") {
                        setRows(starterRowsForCategory(nextCat));
                        setChartKind(
                          nextCat === "tshirt" || nextCat === "top" || nextCat === "shirt"
                            ? "garment"
                            : "body"
                        );
                        setBasis(
                          nextCat === "tshirt" || nextCat === "top" || nextCat === "shirt"
                            ? "laid_flat"
                            : "circumference"
                        );
                      }
                    }}
                    className="mt-1 h-[44px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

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
                    Measurement basis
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
              {(() => {
                const activeDim: MeasurementDim =
                  editCategory === "shoes"
                    ? "foot_length"
                    : editCategory === "trousers"
                      ? "waist"
                      : "chest";
                const minKey = `${activeDim}_min` as keyof ChartRowSpec;
                const maxKey = `${activeDim}_max` as keyof ChartRowSpec;
                const activeLabel = DIM_SHORT_LABEL[activeDim];
                const extraDims: MeasurementDim[] =
                  editCategory === "dress"
                    ? ["waist", "hip"]
                    : editCategory === "trousers"
                      ? ["hip", "inseam"]
                      : [];
                return (
                  <>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full border-collapse text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                            <th className="py-2 pr-2">Size</th>
                            <th className="py-2 pr-2">
                              {activeLabel} min ({chartUnit})
                            </th>
                            <th className="py-2 pr-2">
                              {activeLabel} max ({chartUnit})
                            </th>
                            {extraDims.map((ed) => (
                              <th key={ed} className="py-2 pr-2">
                                {DIM_SHORT_LABEL[ed]} ({chartUnit})
                              </th>
                            ))}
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
                                  className="h-[40px] w-24 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2 font-bold"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.5"
                                  aria-label={`${row.size_label} minimum ${activeLabel.toLowerCase()}`}
                                  value={(row[minKey] as number | null | undefined) ?? ""}
                                  onChange={(e) => {
                                    const next = [...rows];
                                    const v = e.target.value === "" ? null : Number(e.target.value);
                                    next[idx] = { ...row, [minKey]: v };
                                    setRows(next);
                                  }}
                                  className="tabular-nums h-[40px] w-24 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2"
                                />
                              </td>
                              <td className="py-1.5 pr-2">
                                <input
                                  type="number"
                                  step="0.5"
                                  aria-label={`${row.size_label} maximum ${activeLabel.toLowerCase()}`}
                                  value={(row[maxKey] as number | null | undefined) ?? ""}
                                  onChange={(e) => {
                                    const next = [...rows];
                                    const v = e.target.value === "" ? null : Number(e.target.value);
                                    next[idx] = { ...row, [maxKey]: v };
                                    setRows(next);
                                  }}
                                  className="tabular-nums h-[40px] w-24 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2"
                                />
                              </td>
                              {extraDims.map((ed) => {
                                const eMinKey = `${ed}_min` as keyof ChartRowSpec;
                                const eMaxKey = `${ed}_max` as keyof ChartRowSpec;
                                return (
                                  <td key={ed} className="py-1.5 pr-2">
                                    <input
                                      type="number"
                                      step="0.5"
                                      aria-label={`${row.size_label} ${DIM_SHORT_LABEL[ed].toLowerCase()}`}
                                      value={(row[eMinKey] as number | null | undefined) ?? ""}
                                      onChange={(e) => {
                                        const next = [...rows];
                                        const v =
                                          e.target.value === "" ? null : Number(e.target.value);
                                        next[idx] = { ...row, [eMinKey]: v, [eMaxKey]: v };
                                        setRows(next);
                                      }}
                                      placeholder="opt."
                                      className="tabular-nums h-[40px] w-20 rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2"
                                    />
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setRows((prev) => [
                            ...prev,
                            editCategory === "shoes"
                              ? {
                                  size_label: "US 10",
                                  foot_length_min: 27.5,
                                  foot_length_max: 28,
                                }
                              : editCategory === "trousers"
                                ? { size_label: "XL", waist_min: 90, waist_max: 94 }
                                : { size_label: "XL", chest_min: 107, chest_max: 112 },
                          ])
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
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
