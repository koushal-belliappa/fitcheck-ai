import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { MeasurementsPanel } from "../components/app/MeasurementsPanel";
import { ProductIntakePanel } from "../components/app/ProductIntakePanel";
import { RecommendationLabelCard } from "../components/app/RecommendationLabelCard";
import { TryOnStudio } from "../components/app/TryOnStudio";
import {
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

  // Bootstrap session + optional URL / sample query parameters
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const sess = await v1Api.getSession();
        if (cancelled) return;
        setAuthenticated(sess.authenticated);
        if (sess.authenticated) {
          const [profList, wishList] = await Promise.all([
            v1Api.listProfiles(),
            v1Api.getWishlist(),
          ]);
          if (!cancelled) {
            setProfiles(profList);
            setWishlistIds(new Set(wishList.map((p) => p.product_id)));
          }
        }
      } catch {
        // Defer error messaging to explicit actions.
      }

      const paramUrl = searchParams.get("url");
      const paramSample = searchParams.get("sample");
      const paramRec = searchParams.get("rec");

      if (paramRec) {
        try {
          const loadedRec = await v1Api.getRecommendation(paramRec);
          if (!cancelled) setRecommendation(loadedRec);
        } catch (err) {
          if (!cancelled)
            setErrorMsg(
              err instanceof Error ? err.message : "Could not load saved recommendation."
            );
        }
      }

      if (paramUrl) {
        try {
          const resolved = await v1Api.resolveProduct(paramUrl);
          if (!cancelled) {
            setProduct(resolved);
            setUrlValue(paramUrl);
          }
        } catch (err) {
          if (!cancelled)
            setErrorMsg(err instanceof Error ? err.message : "Could not resolve product URL.");
        }
        return;
      }

      if (paramSample === "sample-tee-a" || paramSample === "sample-tee-b") {
        try {
          const samples = await v1Api.getSampleProducts();
          const chosen = samples.find((s) => s.product_id === paramSample) ?? samples[0];
          if (chosen && !cancelled) {
            setProduct(chosen);
            setUrlValue(`https://sample.fitcheck.example/items/${chosen.product_id}`);
          }
        } catch (err) {
          if (!cancelled)
            setErrorMsg(err instanceof Error ? err.message : "Failed to load sample product.");
        }
        return;
      }

      // If workspace starts empty, pre-load Sample Tee A so shoppers can test immediately
      if (!initialDraft.product) {
        try {
          const samples = await v1Api.getSampleProducts();
          if (samples[0] && !cancelled) {
            setProduct(samples[0]);
            setUrlValue(`https://sample.fitcheck.example/items/${samples[0].product_id}`);
          }
        } catch (err) {
          if (!cancelled) setErrorMsg(err instanceof Error ? err.message : "Backend unreachable.");
        }
      }
    };
    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleProductReady = (nextProduct: ProductSummary) => {
    setProduct(nextProduct);
    setShareUrl(null);
    setShowTryOn(false);
    setErrorMsg(null);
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
          className="mb-5 rounded-[12px] border border-[var(--danger-text)]/30 bg-[var(--danger-bg)] px-4 py-3 text-[14px] font-medium text-[var(--danger-text)]"
        >
          {errorMsg}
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
            onError={setErrorMsg}
          />

          <MeasurementsPanel
            product={product}
            chest={chest}
            onChestChange={handleChestChange}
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

          {showTryOn && recommendation && <TryOnStudio recommendationId={recommendation.id} />}
        </div>
      </div>
    </AppShell>
  );
}
