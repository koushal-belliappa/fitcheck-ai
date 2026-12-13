import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import {
  BrassKeyIcon,
  CompareSizesIcon,
  FindSizeIcon,
  FitProfileIcon,
  PasswordEyeIcon,
  WishlistBookmarkIcon,
} from "../components/icons/FitCheckIcons";
import {
  V1ApiError,
  v1Api,
  type BrandSizeEntry,
  type FeedbackArea,
  type FeedbackOutcome,
  type FitPreference,
  type ProductSummary,
  type Profile,
  type RecommendationResponse,
  type ShareSummaryResponse,
  type UnitSystem,
  type UserSummary,
} from "../lib/v1Api";
import { convertMeasurementInput } from "../lib/workspaceStorage";

const EMPTY_BRAND_ENTRY: BrandSizeEntry = { brand: "", size_label: "" };

export default function PersonalToolsPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [sessionUser, setSessionUser] = useState<UserSummary | null>(null);
  const [ephemeralStorage, setEphemeralStorage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  // Account password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showChangePasswords, setShowChangePasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [history, setHistory] = useState<RecommendationResponse[]>([]);
  const [wishlist, setWishlist] = useState<ProductSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Profile create / edit state
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profName, setProfName] = useState("");
  const [profChest, setProfChest] = useState("100");
  const [profUnit, setProfUnit] = useState<UnitSystem>("cm");
  const canonicalChestCmRef = useRef<number | null>(100);
  const [profPref, setProfPref] = useState<FitPreference>("regular");
  const [brandSizes, setBrandSizes] = useState<BrandSizeEntry[]>([
    { brand: "Sample Heritage Studio", size_label: "L" },
  ]);

  // Side-by-side comparison selection & feedback area per recommendation
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareDetails, setCompareDetails] = useState<RecommendationResponse[]>([]);
  const [feedbackAreas, setFeedbackAreas] = useState<Record<string, FeedbackArea>>({});

  // Active shares map
  const [shares, setShares] = useState<Record<string, ShareSummaryResponse>>({});

  const resetPrivateState = useCallback(() => {
    setSessionUser(null);
    setProfiles([]);
    setHistory([]);
    setWishlist([]);
    setCompareIds([]);
    setCompareDetails([]);
    setShares({});
    setEditingProfileId(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordError(null);
    setPasswordNotice(null);
  }, []);

  const resetProfileForm = useCallback(() => {
    setEditingProfileId(null);
    setProfName("");
    setProfChest("100");
    setProfUnit("cm");
    canonicalChestCmRef.current = 100;
    setProfPref("regular");
    setBrandSizes([{ brand: "Sample Heritage Studio", size_label: "L" }]);
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof V1ApiError && err.status === 401) {
        setAuthenticated(false);
        resetPrivateState();
        setError(null);
        return;
      }
      setError(err instanceof Error ? err.message : fallbackMessage);
    },
    [resetPrivateState]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sess = await v1Api.getSession();
      setEphemeralStorage(Boolean(sess.ephemeral_storage));
      setAuthenticated(sess.authenticated);
      setSessionUser(sess.authenticated ? sess.user : null);
      if (!sess.authenticated) {
        resetPrivateState();
        return;
      }
      const [p, h, w] = await Promise.all([
        v1Api.listProfiles(),
        v1Api.getHistory(),
        v1Api.getWishlist(),
      ]);
      setProfiles(p);
      setHistory(h);
      setWishlist(w);
    } catch (err) {
      handleApiError(err, "Could not load account data.");
      setAuthenticated((prev) => (prev === null ? false : prev));
    } finally {
      setLoading(false);
    }
  }, [handleApiError, resetPrivateState]);

  useEffect(() => {
    void loadAll();
    const unsub = v1Api.onSessionChange((nextSess) => {
      setEphemeralStorage(Boolean(nextSess.ephemeral_storage));
      setAuthenticated(nextSess.authenticated);
      setSessionUser(nextSess.authenticated ? nextSess.user : null);
      if (!nextSess.authenticated) {
        resetPrivateState();
        setStatusNotice(null);
        setError(null);
      } else {
        void loadAll();
      }
    });
    return unsub;
  }, [loadAll, resetPrivateState]);

  const handleProfileChestChange = (nextVal: string) => {
    setProfChest(nextVal);
    const num = Number(nextVal);
    canonicalChestCmRef.current =
      nextVal.trim() && Number.isFinite(num) && num > 0
        ? profUnit === "in"
          ? num * 2.54
          : num
        : null;
  };

  const handleProfileUnitChange = (nextUnit: UnitSystem) => {
    if (nextUnit === profUnit) return;
    if (canonicalChestCmRef.current !== null) {
      const target =
        nextUnit === "in" ? canonicalChestCmRef.current / 2.54 : canonicalChestCmRef.current;
      setProfChest(target.toFixed(1).replace(/\.0$/, ""));
    } else {
      setProfChest((prev) => convertMeasurementInput(prev, profUnit, nextUnit));
    }
    setProfUnit(nextUnit);
  };

  const handleStartEditProfile = (p: Profile) => {
    const chestVal = p.measurements.chest ?? (p.unit === "in" ? 39.4 : 100);
    setEditingProfileId(p.id);
    setProfName(p.name);
    setProfChest(String(chestVal));
    setProfUnit(p.unit);
    canonicalChestCmRef.current = p.unit === "in" ? chestVal * 2.54 : chestVal;
    setProfPref(p.default_preference);
    setBrandSizes(
      p.brand_sizes.length > 0 ? p.brand_sizes.map((b) => ({ ...b })) : [{ ...EMPTY_BRAND_ENTRY }]
    );
    setStatusNotice(null);
    setError(null);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) return;
    setError(null);
    setStatusNotice(null);
    setSavingProfile(true);
    const chestNum = Number(profChest);
    const cleanedChest =
      Number.isFinite(chestNum) && chestNum > 0 ? chestNum : profUnit === "in" ? 39.4 : 100;
    const cleanedBrands = brandSizes
      .map((b) => ({ brand: b.brand.trim(), size_label: b.size_label.trim() }))
      .filter((b) => b.brand && b.size_label);

    const payload = {
      name: profName.trim(),
      unit: profUnit,
      default_preference: profPref,
      measurements: { chest: cleanedChest },
      brand_sizes: cleanedBrands,
    };

    try {
      if (editingProfileId) {
        const updated = await v1Api.updateProfile(editingProfileId, payload);
        setProfiles((prev) => prev.map((p) => (p.id === editingProfileId ? updated : p)));
        setStatusNotice(`Updated profile "${updated.name}".`);
      } else {
        const created = await v1Api.createProfile(payload);
        setProfiles((prev) => [...prev, created]);
        setStatusNotice(`Saved profile "${created.name}".`);
      }
      resetProfileForm();
    } catch (err) {
      handleApiError(
        err,
        editingProfileId ? "Could not update profile." : "Could not create profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    setError(null);
    setStatusNotice(null);
    try {
      await v1Api.deleteProfile(id);
      setProfiles((prev) => prev.filter((p) => p.id !== id));
      if (editingProfileId === id) {
        resetProfileForm();
      }
    } catch (err) {
      handleApiError(err, "Could not delete profile.");
    }
  };

  const handleFeedback = async (recId: string, outcome: FeedbackOutcome) => {
    setError(null);
    const area: FeedbackArea = feedbackAreas[recId] ?? "chest";
    try {
      const updated = await v1Api.saveRecommendationFeedback(recId, { outcome, area });
      setHistory((prev) => prev.map((r) => (r.id === recId ? updated : r)));
    } catch (err) {
      handleApiError(err, "Could not save feedback.");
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
        handleApiError(err, "Could not load comparison.");
      }
    } else {
      setCompareDetails([]);
    }
  };

  const handleCreateShare = async (recId: string) => {
    setError(null);
    try {
      const created = await v1Api.createShare(recId);
      setShares((prev) => ({ ...prev, [recId]: created }));
    } catch (err) {
      handleApiError(err, "Could not create share link.");
    }
  };

  const handleRevokeShare = async (recId: string, token: string) => {
    setError(null);
    try {
      await v1Api.revokeShare(token);
      setShares((prev) => {
        const copy = { ...prev };
        delete copy[recId];
        return copy;
      });
    } catch (err) {
      handleApiError(err, "Could not revoke share link.");
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setChangingPassword(true);
    try {
      await v1Api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordNotice("Password updated. Other active sessions were signed out.");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[36px] font-bold text-[var(--ink)] sm:text-[42px]">
            Personal Fit Tools
          </h1>
          <p className="text-[15px] text-[var(--muted)]">
            Manage saved profiles, brand size memory, side-by-side comparisons, wishlist, fit
            feedback, and share links.
          </p>
        </div>
        <Link
          to="/privacy"
          className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
        >
          Privacy Center (export &amp; delete)
        </Link>
      </div>

      {ephemeralStorage && (
        <div
          role="note"
          className="mb-5 rounded-[12px] border border-[var(--line)] bg-[var(--warn-bg)] px-4 py-3 text-[13px] text-[var(--warn-text)]"
        >
          Running on temporary serverless SQLite storage (no external database configured). Saved
          profiles, wishlist items, and fit history are synced locally in this browser for
          continuity; connect Postgres (<code className="font-mono">DATABASE_URL</code>) for
          cross-device persistence.
        </div>
      )}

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

      {statusNotice && (
        <div
          role="status"
          className="mb-5 rounded-[12px] border border-[var(--forest)]/30 bg-[var(--mist)] px-4 py-3 text-[14px] font-semibold text-[var(--forest)]"
        >
          {statusNotice}
        </div>
      )}

      {loading && authenticated === null ? (
        <div
          role="status"
          className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 text-[15px] text-[var(--muted)] shadow-[var(--card-shadow)]"
        >
          Loading your personal fit tools…
        </div>
      ) : !authenticated ? (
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="profiles-heading"
                className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
              >
                <FitProfileIcon size={22} className="text-[var(--forest)]" />
                <span>Saved Profiles &amp; Brand Memory</span>
              </h2>
              {editingProfileId && (
                <button
                  type="button"
                  onClick={resetProfileForm}
                  className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] px-3 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="mt-4 space-y-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4"
            >
              <div className="grid gap-3 lg:grid-cols-2">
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
                      step="0.1"
                      min={profUnit === "cm" ? 50 : 20}
                      max={profUnit === "cm" ? 180 : 72}
                      value={profChest}
                      onChange={(e) => handleProfileChestChange(e.target.value)}
                      className="tabular-nums h-[44px] min-w-[76px] flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                    />
                    <select
                      aria-label="Profile unit"
                      value={profUnit}
                      onChange={(e) => handleProfileUnitChange(e.target.value as UnitSystem)}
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
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold uppercase text-[var(--muted)]">
                    Known brand sizes
                  </span>
                  <button
                    type="button"
                    onClick={() => setBrandSizes((prev) => [...prev, { ...EMPTY_BRAND_ENTRY }])}
                    className="inline-flex min-h-[32px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--forest)] hover:bg-[var(--mist)]"
                  >
                    + Add brand
                  </button>
                </div>

                <div className="mt-2 space-y-2">
                  {brandSizes.map((entry, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <input
                        id={idx === 0 ? "prof-brand" : `prof-brand-${idx}`}
                        aria-label={idx === 0 ? "Known brand name" : `Known brand ${idx + 1}`}
                        value={entry.brand}
                        onChange={(e) =>
                          setBrandSizes((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, brand: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Brand name"
                        className="h-[44px] min-w-[140px] flex-1 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[13px]"
                      />
                      <input
                        aria-label={idx === 0 ? "Known size label" : `Known size label ${idx + 1}`}
                        value={entry.size_label}
                        onChange={(e) =>
                          setBrandSizes((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, size_label: e.target.value } : item
                            )
                          )
                        }
                        placeholder="M / L"
                        className="h-[44px] w-20 shrink-0 rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-2 text-center font-bold"
                      />
                      {brandSizes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setBrandSizes((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove brand entry ${idx + 1}`}
                          className="min-h-[36px] cursor-pointer rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--muted)]"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="h-[44px] shrink-0 cursor-pointer rounded-[10px] bg-[var(--forest)] px-5 text-[13px] font-semibold text-[var(--forest-ink)] disabled:opacity-60"
                >
                  {savingProfile ? "Saving…" : editingProfileId ? "Update profile" : "Save"}
                </button>
              </div>
            </form>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {profiles.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:flex-row sm:items-start"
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
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/app?profile=${encodeURIComponent(p.id)}`}
                      className="inline-flex min-h-[36px] items-center rounded-[8px] bg-[var(--mist)] px-3 text-[12px] font-semibold text-[var(--forest)]"
                    >
                      Use in Workspace
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleStartEditProfile(p)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[12px] font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProfile(p.id)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] px-3 text-[12px] font-semibold"
                    >
                      Remove
                    </button>
                  </div>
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="compare-heading"
                  className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
                >
                  <CompareSizesIcon size={22} active className="text-[var(--forest)]" />
                  <span>Compare sizes — Side-by-Side</span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setCompareIds([]);
                    setCompareDetails([]);
                  }}
                  className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[var(--line)] px-3 text-[12px] font-semibold"
                >
                  Clear comparison
                </button>
              </div>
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
                const selectedArea =
                  feedbackAreas[rec.id] ?? (rec.feedback_area as FeedbackArea) ?? "chest";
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
                        <Link
                          to={`/app?rec=${encodeURIComponent(rec.id)}`}
                          className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                        >
                          Open in Workspace
                        </Link>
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

                    {/* "Did it fit?" buttons + area */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3 text-[12px]">
                      <span className="font-semibold text-[var(--muted)]">Did it fit?</span>
                      <select
                        aria-label={`Fit feedback area for ${rec.product_title}`}
                        value={selectedArea}
                        onChange={(e) =>
                          setFeedbackAreas((prev) => ({
                            ...prev,
                            [rec.id]: e.target.value as FeedbackArea,
                          }))
                        }
                        className="h-[36px] rounded-[8px] border border-[var(--field-border)] bg-[var(--surface)] px-2 text-[12px] font-semibold"
                      >
                        <option value="chest">Chest</option>
                        <option value="shoulders">Shoulders</option>
                        <option value="length">Length</option>
                      </select>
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
                          .catch((err) => handleApiError(err, "Could not remove wishlist item."))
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

          {/* Account & Password Security */}
          <section
            aria-labelledby="account-security-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="account-security-heading"
                  className="font-display inline-flex items-center gap-2 text-[26px] font-bold"
                >
                  <BrassKeyIcon size={22} className="text-[var(--forest)]" />
                  <span>Account &amp; Password</span>
                </h2>
                <p className="mt-1 text-[13px] text-[var(--muted)]">
                  Signed in via{" "}
                  {[sessionUser?.email, sessionUser?.phone].filter(Boolean).join(" · ") ||
                    sessionUser?.display_name ||
                    "Account"}
                </p>
              </div>
              <Link
                to="/signin?mode=forgot"
                className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[var(--line)] px-3.5 text-[13px] font-semibold text-[var(--forest)] hover:bg-[var(--mist)]"
              >
                Forgot current password?
              </Link>
            </div>

            {passwordError && (
              <p
                role="alert"
                className="mt-4 rounded-[12px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
              >
                {passwordError}
              </p>
            )}
            {passwordNotice && (
              <p
                role="status"
                className="mt-4 rounded-[12px] bg-[var(--mist)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--forest)]"
              >
                {passwordNotice}
              </p>
            )}

            <form
              onSubmit={handleChangePassword}
              noValidate
              className="mt-4 grid gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-4 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor="tools-current-password"
                  className="block text-[13px] font-semibold text-[var(--ink)]"
                >
                  Current password
                </label>
                <div className="relative mt-1 flex items-center">
                  <input
                    id="tools-current-password"
                    type={showChangePasswords ? "text" : "password"}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="h-[46px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 pr-10 text-[14px]"
                  />
                  <button
                    type="button"
                    aria-label={showChangePasswords ? "Hide passwords" : "Show passwords"}
                    aria-pressed={showChangePasswords}
                    onClick={() => setShowChangePasswords((prev) => !prev)}
                    className="absolute right-1 inline-flex h-[40px] w-[40px] cursor-pointer items-center justify-center rounded-[8px] text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <PasswordEyeIcon size={18} open={showChangePasswords} />
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tools-new-password"
                  className="block text-[13px] font-semibold text-[var(--ink)]"
                >
                  New password
                </label>
                <input
                  id="tools-new-password"
                  type={showChangePasswords ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="mt-1 h-[46px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                />
              </div>

              <div>
                <label
                  htmlFor="tools-confirm-new-password"
                  className="block text-[13px] font-semibold text-[var(--ink)]"
                >
                  Confirm new password
                </label>
                <input
                  id="tools-confirm-new-password"
                  type={showChangePasswords ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="mt-1 h-[46px] w-full rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
                />
              </div>

              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[12px] text-[var(--muted)]">
                  Minimum 8 characters. Updating signs out other active devices.
                </span>
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="h-[46px] cursor-pointer rounded-[10px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)] disabled:opacity-60"
                >
                  {changingPassword ? "Updating…" : "Change password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
