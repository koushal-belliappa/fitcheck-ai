import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { MeasurementsPanel, type ExtraMeasurementDim } from "../components/app/MeasurementsPanel";
import { ProductIntakePanel } from "../components/app/ProductIntakePanel";
import { RecommendationLabelCard } from "../components/app/RecommendationLabelCard";
import { TryOnStudio } from "../components/app/TryOnStudio";
import { decodeImportHash, type BrowserImportHashPayload } from "../lib/browserImport";
import {
  V1ApiError,
  v1Api,
  type FitPreference,
  type ProductSummary,
  type Profile,
  type RecommendationResponse,
  type UnitSystem,
} from "../lib/v1Api";
import {
  convertMeasurementInput,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
} from "../lib/workspaceStorage";

export default function AppHomePage() {
  const [searchParams] = useSearchParams();
  const initialDraft = loadWorkspaceSnapshot();

  const [urlValue, setUrlValue] = useState(() => searchParams.get("url") || initialDraft.url || "");
  const [product, setProduct] = useState<ProductSummary | null>(() => initialDraft.product);
  const [chest, setChest] = useState(
    () => searchParams.get("chest") || initialDraft.chest || "100"
  );
  const [extraMeasurements, setExtraMeasurements] = useState<Record<ExtraMeasurementDim, string>>({
    waist: "",
    hip: "",
    inseam: "",
    foot_length: "",
    shoulder: "",
    sleeve: "",
    length: "",
  });
  const [unit, setUnit] = useState<UnitSystem>(() => initialDraft.unit);
  const canonicalChestCmRef = useRef<number | null>(
    Number.isFinite(Number(chest)) && Number(chest) > 0
      ? initialDraft.unit === "in"
        ? Number(chest) * 2.54
        : Number(chest)
      : null
  );
  const [preference, setPreference] = useState<FitPreference>(() => initialDraft.preference);

  const [authenticated, setAuthenticated] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    () => initialDraft.profileId
  );

  const [recommendation, setRecommendation] = useState<RecommendationResponse | null>(
    () => initialDraft.recommendation
  );
  const [calculating, setCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authHint, setAuthHint] = useState<string | null>(null);

  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [showTryOn, setShowTryOn] = useState(false);
  const retryActionRef = useRef<(() => void) | null>(null);
  const pendingImportRef = useRef<BrowserImportHashPayload | null>(null);

  // Sync workspace state for login round-trip preservation
  useEffect(() => {
    saveWorkspaceSnapshot({
      url: urlValue,
      productId: product?.product_id ?? null,
      product,
      chest,
      unit,
      preference,
      profileId: selectedProfileId,
      recommendation,
    });
  }, [urlValue, product, chest, unit, preference, selectedProfileId, recommendation]);

  const loadWorkspace = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      setErrorMsg(null);
      retryActionRef.current = () => {
        void loadWorkspace();
      };
      try {
        const sess = await v1Api.getSession();
        if (isCancelled()) return;
        setAuthenticated(sess.authenticated);
        if (sess.authenticated) {
          const [profList, wishList] = await Promise.all([
            v1Api.listProfiles(),
            v1Api.getWishlist(),
          ]);
          if (!isCancelled()) {
            setProfiles(profList);
            setWishlistIds(new Set(wishList.map((p) => p.product_id)));
            const paramProfile = searchParams.get("profile");
            const activeSnap = loadWorkspaceSnapshot();
            const preferredId = paramProfile || activeSnap.profileId;
            const matched = preferredId ? profList.find((p) => p.id === preferredId) : undefined;
            if (paramProfile && matched) {
              setSelectedProfileId(matched.id);
              setUnit(matched.unit);
              setPreference(matched.default_preference);
              if (typeof matched.measurements.chest === "number") {
                setChest(String(matched.measurements.chest));
                canonicalChestCmRef.current =
                  matched.unit === "in"
                    ? matched.measurements.chest * 2.54
                    : matched.measurements.chest;
              }
            } else if (preferredId && !matched) {
              setSelectedProfileId(null);
            }
          }
        } else {
          setProfiles([]);
          setWishlistIds(new Set());
          setSelectedProfileId(null);
        }
      } catch {
        // Backend session/product checks below will surface connectivity errors directly.
      }

      const snap = loadWorkspaceSnapshot();
      const paramUrl = searchParams.get("url");
      const paramSample = searchParams.get("sample");
      const paramProduct = searchParams.get("product");
      const paramRec = searchParams.get("rec");

      if (typeof window !== "undefined" && window.location.hash.startsWith("#import=")) {
        const decoded = decodeImportHash(window.location.hash);
        if (decoded) {
          pendingImportRef.current = decoded;
        }
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (pendingImportRef.current) {
        const imp = pendingImportRef.current;
        try {
          const imported = await v1Api.importProductPage({
            url: imp.url,
            variant: imp.variant,
            extracted: imp.extracted,
          });
          if (!isCancelled()) {
            pendingImportRef.current = null;
            setRecommendation(null);
            setProduct(imported);
            setUrlValue(imp.url);
          }
        } catch (err) {
          if (!isCancelled()) {
            setErrorMsg(
              err instanceof Error ? err.message : "Could not import browser product details."
            );
          }
        }
        return;
      }

      if (paramRec) {
        try {
          const loadedRec = await v1Api.getRecommendation(paramRec);
          if (!isCancelled()) {
            setRecommendation(loadedRec);
            if (!paramUrl && !paramSample && !paramProduct) {
              const recProd = await v1Api.getProduct(loadedRec.product_id);
              if (!isCancelled()) setProduct(recProd);
              return;
            }
          }
        } catch (err) {
          if (!isCancelled()) {
            setErrorMsg(
              err instanceof Error ? err.message : "Could not load saved recommendation."
            );
          }
        }
      }

      if (paramUrl) {
        try {
          const resolved = await v1Api.resolveProduct(paramUrl);
          if (!isCancelled()) {
            if (snap.product?.product_id !== resolved.product_id) {
              setRecommendation(null);
            }
            setProduct(resolved);
            setUrlValue(paramUrl);
          }
        } catch (err) {
          if (!isCancelled()) {
            setErrorMsg(err instanceof Error ? err.message : "Could not resolve product URL.");
          }
        }
        return;
      }

      if (paramSample === "sample-tee-a" || paramSample === "sample-tee-b") {
        try {
          const samples = await v1Api.getSampleProducts();
          const chosen = samples.find((s) => s.product_id === paramSample) ?? samples[0];
          if (chosen && !isCancelled()) {
            if (snap.product?.product_id !== chosen.product_id) {
              setRecommendation(null);
            }
            setProduct(chosen);
            setUrlValue(`https://sample.fitcheck.example/items/${chosen.product_id}`);
          }
        } catch (err) {
          if (!isCancelled()) {
            setErrorMsg(err instanceof Error ? err.message : "Failed to load sample product.");
          }
        }
        return;
      }

      if (paramProduct) {
        try {
          const fetched = await v1Api.getProduct(paramProduct);
          if (!isCancelled()) {
            if (snap.product?.product_id !== fetched.product_id) {
              setRecommendation(null);
            }
            setProduct(fetched);
            if (fetched.is_sample) {
              setUrlValue(`https://sample.fitcheck.example/items/${fetched.product_id}`);
            }
          }
        } catch (err) {
          if (!isCancelled()) {
            setErrorMsg(err instanceof Error ? err.message : "Failed to load product.");
          }
        }
        return;
      }

      if (snap.product && !snap.product.is_sample) {
        try {
          const refreshed = await v1Api.getProduct(snap.product.product_id);
          if (!isCancelled()) setProduct(refreshed);
          return;
        } catch (err) {
          if (err instanceof V1ApiError && err.status === 0) {
            if (!isCancelled()) setErrorMsg(err.message);
            return;
          }
          // Non-network 404/403 (e.g. expired guest session): fall back to sample product cleanly.
        }
      }

      try {
        const samples = await v1Api.getSampleProducts();
        const preferredId = snap.product?.is_sample ? snap.product.product_id : "sample-tee-a";
        const chosen = samples.find((s) => s.product_id === preferredId) ?? samples[0];
        if (chosen && !isCancelled()) {
          setProduct(chosen);
          if (!snap.url) {
            setUrlValue(`https://sample.fitcheck.example/items/${chosen.product_id}`);
          }
        }
      } catch (err) {
        if (!isCancelled()) {
          setErrorMsg(err instanceof Error ? err.message : "Backend unreachable.");
        }
      }
    },
    [searchParams]
  );

  // Bootstrap session + optional URL / sample / product query parameters
  useEffect(() => {
    let cancelled = false;
    void loadWorkspace(() => cancelled);
    const unsub = v1Api.onSessionChange((next) => {
      if (cancelled) return;
      setAuthenticated(next.authenticated);
      if (!next.authenticated) {
        setProfiles([]);
        setWishlistIds(new Set());
        setSelectedProfileId(null);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [loadWorkspace]);

  const handleProductReady = (nextProduct: ProductSummary) => {
    if (product?.product_id !== nextProduct.product_id || product?.chart_status !== "ready") {
      setRecommendation(null);
    }
    setProduct(nextProduct);
    setShareUrl(null);
    setShowTryOn(false);
    setErrorMsg(null);
  };

  const handleWorkspaceError = (msg: string | null) => {
    if (msg) {
      retryActionRef.current = () => {
        void loadWorkspace();
      };
    }
    setErrorMsg(msg);
  };

  const handleChestChange = (nextVal: string) => {
    setChest(nextVal);
    const num = Number(nextVal);
    canonicalChestCmRef.current =
      nextVal.trim() && Number.isFinite(num) && num > 0 ? (unit === "in" ? num * 2.54 : num) : null;
  };

  const handleUnitSwitch = (nextUnit: UnitSystem) => {
    if (nextUnit === unit) return;
    if (canonicalChestCmRef.current !== null) {
      const target =
        nextUnit === "in" ? canonicalChestCmRef.current / 2.54 : canonicalChestCmRef.current;
      setChest(target.toFixed(1).replace(/\.0$/, ""));
    } else {
      setChest((prev) => convertMeasurementInput(prev, unit, nextUnit));
    }
    setExtraMeasurements((prev) => ({
      waist: convertMeasurementInput(prev.waist, unit, nextUnit),
      hip: convertMeasurementInput(prev.hip, unit, nextUnit),
      inseam: convertMeasurementInput(prev.inseam, unit, nextUnit),
      foot_length: convertMeasurementInput(prev.foot_length, unit, nextUnit),
      shoulder: convertMeasurementInput(prev.shoulder, unit, nextUnit),
      sleeve: convertMeasurementInput(prev.sleeve, unit, nextUnit),
      length: convertMeasurementInput(prev.length, unit, nextUnit),
    }));
    setUnit(nextUnit);
  };

  const handleProfileSelect = (profId: string | null) => {
    setSelectedProfileId(profId);
    const chosen = profiles.find((p) => p.id === profId);
    if (chosen) {
      setUnit(chosen.unit);
      setPreference(chosen.default_preference);
      if (typeof chosen.measurements.chest === "number") {
        setChest(String(chosen.measurements.chest));
        canonicalChestCmRef.current =
          chosen.unit === "in" ? chosen.measurements.chest * 2.54 : chosen.measurements.chest;
      }
      setExtraMeasurements({
        waist:
          typeof chosen.measurements.waist === "number" ? String(chosen.measurements.waist) : "",
        hip: typeof chosen.measurements.hip === "number" ? String(chosen.measurements.hip) : "",
        inseam:
          typeof chosen.measurements.inseam === "number" ? String(chosen.measurements.inseam) : "",
        foot_length:
          typeof chosen.measurements.foot_length === "number"
            ? String(chosen.measurements.foot_length)
            : "",
        shoulder:
          typeof chosen.measurements.shoulder === "number"
            ? String(chosen.measurements.shoulder)
            : "",
        sleeve:
          typeof chosen.measurements.sleeve === "number" ? String(chosen.measurements.sleeve) : "",
        length:
          typeof chosen.measurements.length === "number" ? String(chosen.measurements.length) : "",
      });
    }
  };

  const runRecommendation = async (nextPref?: FitPreference) => {
    if (!product) return;
    setCalculating(true);
    setErrorMsg(null);
    setShareUrl(null);
    const prefToUse = nextPref ?? preference;
    const chestNum = Number(chest);
    const measurements: Record<string, number> =
      chest.trim() && Number.isFinite(chestNum) && chestNum > 0 ? { chest: chestNum } : {};
    for (const dim of [
      "waist",
      "hip",
      "inseam",
      "foot_length",
      "shoulder",
      "sleeve",
      "length",
    ] as const) {
      if (product.required_measurements.includes(dim)) {
        const raw = extraMeasurements[dim];
        const parsed = raw ? Number(raw) : NaN;
        if (raw && Number.isFinite(parsed) && parsed > 0) {
          measurements[dim] = parsed;
        }
      }
    }

    try {
      const rec = await v1Api.recommendSize({
        product_id: product.product_id,
        measurements,
        unit,
        preference: prefToUse,
        profile_id: selectedProfileId,
      });
      setRecommendation(rec);
    } catch (err) {
      retryActionRef.current = () => {
        void runRecommendation(prefToUse);
      };
      setErrorMsg(err instanceof Error ? err.message : "Could not compute recommendation.");
    } finally {
      setCalculating(false);
    }
  };

  const handlePreferenceChange = (pref: FitPreference) => {
    setPreference(pref);
    if (recommendation && product?.chart_status === "ready") {
      void runRecommendation(pref);
    }
  };

  const handleToggleWishlist = async () => {
    if (!product) return;
    setAuthHint(null);
    setSavingWishlist(true);
    try {
      const already = wishlistIds.has(product.product_id);
      if (already) {
        await v1Api.removeWishlist(product.product_id);
        setWishlistIds((prev) => {
          const copy = new Set(prev);
          copy.delete(product.product_id);
          return copy;
        });
      } else {
        await v1Api.addWishlist(product.product_id);
        setWishlistIds((prev) => new Set([...prev, product.product_id]));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in to save items to your wishlist.";
      setAuthHint(msg);
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleShare = async () => {
    if (!recommendation) return;
    setAuthHint(null);
    try {
      const created = await v1Api.createShare(recommendation.id);
      setShareUrl(`/share/${created.token}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in to create a share link.";
      setAuthHint(msg);
    }
  };

  const isSaved = Boolean(product && wishlistIds.has(product.product_id));

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[36px] leading-none font-bold text-[var(--ink)] sm:text-[42px]">
            Fitting Table Workspace
          </h1>
          <p className="mt-1 text-[15px] text-[var(--muted)]">
            Import a link, confirm chart units, match your chest measurement, and optionally preview
            the garment.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--danger-text)]/30 bg-[var(--danger-bg)] px-4 py-3 text-[14px] font-medium text-[var(--danger-text)]"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              const retry = retryActionRef.current;
              setErrorMsg(null);
              if (retry) retry();
              else void loadWorkspace();
            }}
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center rounded-[10px] border border-current px-3.5 text-[13px] font-bold hover:opacity-85"
          >
            Retry
          </button>
        </div>
      )}

      {authHint && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--warn-bg)] px-4 py-3 text-[14px] text-[var(--warn-text)]">
          <span>{authHint} — your active product and numbers stay preserved.</span>
          <Link
            to="/signin?next=%2Fapp"
            className="inline-flex min-h-[40px] items-center rounded-[10px] bg-[var(--forest)] px-4 text-[13px] font-semibold text-[var(--forest-ink)]"
          >
            Sign in &amp; return here
          </Link>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <ProductIntakePanel
            urlValue={urlValue}
            onUrlChange={setUrlValue}
            product={product}
            onProductReady={handleProductReady}
            onError={handleWorkspaceError}
          />

          <MeasurementsPanel
            product={product}
            chest={chest}
            onChestChange={handleChestChange}
            extraMeasurements={extraMeasurements}
            onExtraMeasurementChange={(dim, val) =>
              setExtraMeasurements((prev) => ({ ...prev, [dim]: val }))
            }
            unit={unit}
            onUnitSwitch={handleUnitSwitch}
            preference={preference}
            onPreferenceChange={handlePreferenceChange}
            profiles={profiles}
            selectedProfileId={selectedProfileId}
            onProfileSelect={handleProfileSelect}
            authenticated={authenticated}
            calculating={calculating}
            onSubmit={() => void runRecommendation()}
          />
        </div>

        <div className="space-y-6 lg:col-span-6">
          <RecommendationLabelCard
            recommendation={recommendation}
            savedInWishlist={isSaved}
            savingWishlist={savingWishlist}
            onToggleWishlist={handleToggleWishlist}
            onShare={handleShare}
            shareUrl={shareUrl}
            onOpenTryOn={() => setShowTryOn(true)}
          />

          {showTryOn && recommendation && (
            <TryOnStudio recommendationId={recommendation.id} product={product} />
          )}
        </div>
      </div>
    </AppShell>
  );
}
