import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import {
  CompareSizesIcon,
  FindSizeIcon,
  FitProfileIcon,
  WishlistBookmarkIcon,
} from "../components/icons/FitCheckIcons";
import {
  v1Api,
  type FeedbackArea,
  type FeedbackOutcome,
  type FitPreference,
  type ProductSummary,
  type Profile,
  type RecommendationResponse,
  type ShareSummaryResponse,
  type UnitSystem,
} from "../lib/v1Api";

export default function PersonalToolsPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [history, setHistory] = useState<RecommendationResponse[]>([]);
  const [wishlist, setWishlist] = useState<ProductSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Profile creation state
  const [profName, setProfName] = useState("");
  const [profChest, setProfChest] = useState("100");
  const [profUnit, setProfUnit] = useState<UnitSystem>("cm");
  const [profPref, setProfPref] = useState<FitPreference>("regular");
  const [brandName, setBrandName] = useState("Sample Heritage Studio");
  const [brandSize, setBrandSize] = useState("L");

  // Side-by-side comparison selection
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareDetails, setCompareDetails] = useState<RecommendationResponse[]>([]);

  // Active shares map
  const [shares, setShares] = useState<Record<string, ShareSummaryResponse>>({});

  const loadAll = async () => {
    try {
      const sess = await v1Api.getSession();
      setAuthenticated(sess.authenticated);
      if (!sess.authenticated) return;
      const [p, h, w] = await Promise.all([
        v1Api.listProfiles(),
        v1Api.getHistory(),
        v1Api.getWishlist(),
      ]);
      setProfiles(p);
      setHistory(h);
      setWishlist(w);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load account data.");
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreateProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) return;
    setError(null);
    try {
      const created = await v1Api.createProfile({
        name: profName.trim(),
        unit: profUnit,
        default_preference: profPref,
        measurements: { chest: Number(profChest) || 100 },
        brand_sizes:
          brandName.trim() && brandSize.trim()
            ? [{ brand: brandName.trim(), size_label: brandSize.trim() }]
            : [],
      });
      setProfiles((prev) => [...prev, created]);
      setProfName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create profile.");
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      await v1Api.deleteProfile(id);
      setProfiles((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete profile.");
    }
  };

  const handleFeedback = async (
    recId: string,
    outcome: FeedbackOutcome,
    area: FeedbackArea = "chest"
  ) => {
    try {
      const updated = await v1Api.saveRecommendationFeedback(recId, { outcome, area });
      setHistory((prev) => prev.map((r) => (r.id === recId ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save feedback.");
    }
  };

  const handleToggleCompare = async (recId: string) => {
    const next = compareIds.includes(recId)
      ? compareIds.filter((id) => id !== recId)
      : [...compareIds.slice(-1), recId];
    setCompareIds(next);
    if (next.length > 0) {
      try {
        const fetched = await Promise.all(next.map((id) => v1Api.getRecommendation(id)));
        setCompareDetails(fetched);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load comparison.");
      }
    } else {
      setCompareDetails([]);
    }
  };

  const handleCreateShare = async (recId: string) => {
    try {
      const created = await v1Api.createShare(recId);
      setShares((prev) => ({ ...prev, [recId]: created }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create share link.");
    }
  };

  const handleRevokeShare = async (recId: string, token: string) => {
    try {
      await v1Api.revokeShare(token);
      setShares((prev) => {
        const copy = { ...prev };
        delete copy[recId];
        return copy;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke share link.");
    }
  };

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="font-display text-[36px] font-bold text-[var(--ink)] sm:text-[42px]">
          Personal Fit Tools
        </h1>
        <p className="text-[15px] text-[var(--muted)]">
          Manage saved profiles, brand size memory, side-by-side comparisons, wishlist, fit
          feedback, and share links.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[var(--danger-bg)] px-4 py-3 text-[14px] text-[var(--danger-text)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              void loadAll();
            }}
            className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-current px-3 text-[12px] font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {authenticated === false ? (
        <div className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)]">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--mist)] text-[var(--forest)]">
            <FitProfileIcon size={22} />
          </div>
          <h2 className="font-display mt-3 text-[28px] font-bold">Sign in to access saved tools</h2>
          <p className="mt-2 max-w-xl text-[15px] text-[var(--muted)]">
            Guest sessions keep links and charts running right away. Sign in or create an account to
            persist saved profiles, wishlist items, comparison history, and revocable share links.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/signin?next=%2Ftools"
              className="inline-flex h-[48px] items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)]"
            >
              Sign in or create account
            </Link>
            <Link
              to="/app"
              className="inline-flex h-[48px] items-center rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-5 text-[14px] font-semibold text-[var(--ink)]"
            >
              Back to Workspace
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Profiles & Brand Memory */}
          <section
            aria-labelledby="profiles-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
          >
            <h2
              id="profiles-heading"
              className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
            >
              <FitProfileIcon size={22} className="text-[var(--forest)]" />
              <span>Saved Profiles &amp; Brand Memory</span>
            </h2>

            <form
              onSubmit={handleCreateProfile}
              className="mt-4 grid gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4 lg:grid-cols-3"
            >
              <div className="min-w-0">
                <label
                  htmlFor="prof-name"
                  className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                >
                  Profile name
                </label>
                <input
                  id="prof-name"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  placeholder="e.g. Me"
                  className="mt-1 h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="prof-chest"
                  className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                >
                  Chest ({profUnit})
                </label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    id="prof-chest"
                    type="number"
                    value={profChest}
                    onChange={(e) => setProfChest(e.target.value)}
                    className="tabular-nums h-[44px] min-w-[76px] flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                  />
                  <select
                    aria-label="Profile unit"
                    value={profUnit}
                    onChange={(e) => setProfUnit(e.target.value as UnitSystem)}
                    className="h-[44px] rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-2 text-[14px]"
                  >
                    <option value="cm">cm</option>
                    <option value="in">in</option>
                  </select>
                  <select
                    aria-label="Default preference"
                    value={profPref}
                    onChange={(e) => setProfPref(e.target.value as FitPreference)}
                    className="h-[44px] rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-2 text-[14px]"
                  >
                    <option value="snug">Snug</option>
                    <option value="regular">Regular</option>
                    <option value="relaxed">Relaxed</option>
                  </select>
                </div>
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="prof-brand"
                  className="block text-[12px] font-bold uppercase text-[var(--muted)]"
                >
                  Known brand size
                </label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    id="prof-brand"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="Brand"
                    className="h-[44px] min-w-[100px] flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[13px]"
                  />
                  <input
                    aria-label="Known size label"
                    value={brandSize}
                    onChange={(e) => setBrandSize(e.target.value)}
                    placeholder="L"
                    className="h-[44px] w-14 shrink-0 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-2 text-center font-bold"
                  />
                  <button
                    type="submit"
                    className="h-[44px] shrink-0 cursor-pointer rounded-[10px] bg-[var(--forest)] px-4 text-[13px] font-semibold text-[var(--forest-ink)]"
                  >
                    Save
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {profiles.map((p) => (
                <div
                  key={p.id}
                  className="flex items-start justify-between rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4"
                >
                  <div>
                    <h3 className="text-[16px] font-bold">{p.name}</h3>
                    <p className="tabular-nums text-[13px] text-[var(--muted)]">
                      Chest {p.measurements.chest ?? "—"} {p.unit} · {p.default_preference}
                    </p>
                    {p.brand_sizes.length > 0 && (
                      <p className="mt-1 text-[13px] font-medium text-[var(--forest)]">
                        Brand memory:{" "}
                        {p.brand_sizes.map((b) => `${b.brand} (${b.size_label})`).join(", ")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteProfile(p.id)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] px-3 text-[12px] font-semibold"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {profiles.length === 0 && (
                <div className="flex items-center gap-2.5 text-[14px] text-[var(--muted)] sm:col-span-2">
                  <FitProfileIcon size={20} className="text-[var(--forest)]" />
                  <p>No saved profiles yet.</p>
                </div>
              )}
            </div>
          </section>

          {/* Side-by-side comparison */}
          {compareDetails.length > 0 && (
            <section
              aria-labelledby="compare-heading"
              className="rounded-[16px] border border-[var(--forest)]/40 bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
            >
              <h2
                id="compare-heading"
                className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
              >
                <CompareSizesIcon size={22} active className="text-[var(--forest)]" />
                <span>Compare sizes — Side-by-Side</span>
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {compareDetails.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4"
                  >
                    <p className="text-[12px] font-bold text-[var(--muted)] uppercase">
                      {rec.brand}
                    </p>
                    <h3 className="text-[17px] font-bold">{rec.product_title}</h3>
                    <div className="mt-3 flex items-baseline gap-3">
                      <span className="font-display text-[36px] font-bold text-[var(--forest)]">
                        {rec.best_size?.size_label ?? "—"}
                      </span>
                      <span className="tabular-nums text-[14px] font-semibold">
                        {rec.best_size?.chart_range_text} ({rec.unit})
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] text-[var(--muted)]">{rec.best_size?.reason}</p>
                    {rec.alternative && (
                      <p className="mt-2 text-[12px] text-[var(--ink)]">
                        Runner-up {rec.alternative.size_label} ({rec.alternative.chart_range_text}):{" "}
                        {rec.alternative.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Recommendation History, Feedback, & Shares */}
          <section
            aria-labelledby="history-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
          >
            <h2
              id="history-heading"
              className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
            >
              <CompareSizesIcon size={22} className="text-[var(--forest)]" />
              <span>History, Compare sizes &amp; &ldquo;Did it fit?&rdquo; Feedback</span>
            </h2>

            <div className="mt-4 space-y-3">
              {history.map((rec) => {
                const activeShare = shares[rec.id];
                const isComparing = compareIds.includes(rec.id);
                return (
                  <div
                    key={rec.id}
                    className="rounded-[14px] border border-[var(--line)] bg-[var(--paper)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-[var(--muted)]">
                          {rec.brand} · {new Date(rec.created_at).toLocaleDateString()}
                        </p>
                        <h3 className="text-[17px] font-bold">
                          {rec.product_title} — Tag {rec.best_size?.size_label ?? rec.status}
                        </h3>
                        <p className="tabular-nums text-[13px] text-[var(--muted)]">
                          Chest {rec.measurements_used.chest ?? "—"} {rec.unit} · {rec.preference}{" "}
                          fit
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleCompare(rec.id)}
                          aria-pressed={isComparing}
                          className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold ${
                            isComparing
                              ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--forest-ink)]"
                              : "border-[var(--line)] bg-[var(--surface)]"
                          }`}
                        >
                          <CompareSizesIcon size={16} active={isComparing} />
                          <span>{isComparing ? "Comparing" : "Compare sizes"}</span>
                        </button>

                        {rec.best_size && !activeShare && (
                          <button
                            type="button"
                            onClick={() => void handleCreateShare(rec.id)}
                            className="min-h-[40px] cursor-pointer rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[12px] font-semibold"
                          >
                            Create share link
                          </button>
                        )}
                      </div>
                    </div>

                    {/* "Did it fit?" buttons */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3 text-[12px]">
                      <span className="font-semibold text-[var(--muted)]">Did it fit?</span>
                      {(
                        [
                          { id: "too_small", label: "Too small" },
                          { id: "just_right", label: "Just right" },
                          { id: "too_large", label: "Too large" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void handleFeedback(rec.id, opt.id)}
                          className={`min-h-[36px] cursor-pointer rounded-[8px] border px-2.5 font-semibold ${
                            rec.feedback_outcome === opt.id
                              ? "border-[var(--forest)] bg-[var(--mist)] text-[var(--forest)]"
                              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {activeShare && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--mist)] px-3 py-2 text-[12px]">
                        <span>
                          Public link:{" "}
                          <Link
                            to={`/share/${activeShare.token}`}
                            className="font-bold text-[var(--forest)] underline"
                          >
                            /share/{activeShare.token}
                          </Link>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRevokeShare(rec.id, activeShare.token)}
                          className="cursor-pointer font-bold text-[var(--danger-text)] underline"
                        >
                          Revoke link
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {history.length === 0 && (
                <div className="flex items-center gap-2.5 text-[14px] text-[var(--muted)]">
                  <FindSizeIcon size={20} className="text-[var(--forest)]" />
                  <p>
                    No recommendations recorded under your account yet. Check a product in the{" "}
                    <Link to="/app" className="font-semibold text-[var(--forest)] underline">
                      Workspace
                    </Link>
                    .
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Wishlist */}
          <section
            aria-labelledby="wishlist-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
          >
            <h2
              id="wishlist-heading"
              className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
            >
              <WishlistBookmarkIcon size={22} saved className="text-[var(--forest)]" />
              <span>Saved Wishlist</span>
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {wishlist.map((prod) => (
                <div
                  key={prod.product_id}
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4"
                >
                  <div>
                    <p className="text-[12px] font-semibold text-[var(--muted)]">{prod.brand}</p>
                    <p className="text-[15px] font-bold">{prod.title}</p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      to={
                        prod.is_sample
                          ? `/app?sample=${prod.product_id}`
                          : `/app?product=${prod.product_id}`
                      }
                      className="inline-flex min-h-[38px] items-center rounded-[10px] bg-[var(--forest)] px-3 text-[12px] font-semibold text-[var(--forest-ink)]"
                    >
                      Open
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        void v1Api
                          .removeWishlist(prod.product_id)
                          .then(() =>
                            setWishlist((prev) =>
                              prev.filter((x) => x.product_id !== prod.product_id)
                            )
                          )
                          .catch((err) =>
                            setError(
                              err instanceof Error ? err.message : "Could not remove wishlist item."
                            )
                          )
                      }
                      className="min-h-[38px] cursor-pointer rounded-[10px] border border-[var(--line)] px-3 text-[12px] font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {wishlist.length === 0 && (
                <div className="flex items-center gap-2.5 text-[14px] text-[var(--muted)] sm:col-span-2">
                  <WishlistBookmarkIcon size={20} className="text-[var(--forest)]" />
                  <p>No garments saved to your wishlist yet.</p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
