import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import type { FitPreference, ProductSummary, Profile, UnitSystem } from "../../lib/v1Api";

export interface MeasurementsPanelProps {
  product: ProductSummary | null;
  chest: string;
  onChestChange: (val: string) => void;
  unit: UnitSystem;
  onUnitSwitch: (nextUnit: UnitSystem) => void;
  preference: FitPreference;
  onPreferenceChange: (pref: FitPreference) => void;
  profiles: Profile[];
  selectedProfileId: string | null;
  onProfileSelect: (profileId: string | null) => void;
  authenticated: boolean;
  calculating: boolean;
  onSubmit: () => void;
}

const PREF_OPTIONS: Array<{ id: FitPreference; label: string; hint: string }> = [
  { id: "snug", label: "Snug", hint: "Closer to body" },
  { id: "regular", label: "Regular", hint: "Everyday ease" },
  { id: "relaxed", label: "Relaxed", hint: "Extra drape" },
];

export function MeasurementsPanel({
  product,
  chest,
  onChestChange,
  unit,
  onUnitSwitch,
  preference,
  onPreferenceChange,
  profiles,
  selectedProfileId,
  onProfileSelect,
  authenticated,
  calculating,
  onSubmit,
}: MeasurementsPanelProps) {
  const [showGuide, setShowGuide] = useState(false);
  const reducedMotion = useReducedMotion();

  const reqDims = product?.required_measurements ?? ["chest"];
  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <section
      aria-labelledby="measurements-heading"
      className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--card-shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-bold tracking-wider text-[var(--forest)] uppercase">
            2. Measurements &amp; Fit Preference
          </p>
          <h2
            id="measurements-heading"
            className="font-display text-[26px] font-bold text-[var(--ink)]"
          >
            Match your body to this chart
          </h2>
        </div>

        {/* Unit switcher preserving numerical equivalence */}
        <div
          role="group"
          aria-label="Measurement unit"
          className="inline-flex rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-1"
        >
          {(["cm", "in"] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onUnitSwitch(u)}
              aria-pressed={unit === u}
              className={`min-h-[40px] cursor-pointer rounded-[9px] px-3.5 text-[13px] font-bold transition-colors ${
                unit === u
                  ? "bg-[var(--forest)] text-[var(--forest-ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Signed-in profile selector */}
      <div className="mt-4 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-3.5">
        {authenticated && profiles.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="profile-select" className="text-[13px] font-semibold text-[var(--ink)]">
              Saved profile:
            </label>
            <select
              id="profile-select"
              value={selectedProfileId ?? ""}
              onChange={(e) => onProfileSelect(e.target.value || null)}
              className="h-[44px] min-w-[200px] rounded-[10px] border border-[var(--field-border)] bg-[var(--surface)] px-3 text-[14px]"
            >
              <option value="">Custom numbers below</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.brand_sizes.length} brand sizes)
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--muted)]">
              {authenticated
                ? "Save measurements and known brand sizes in Personal tools."
                : "Sign in to load saved profiles and known brand sizes."}
            </span>
            <Link
              to={authenticated ? "/tools" : "/signin?next=%2Fapp"}
              className="font-semibold text-[var(--forest)] underline underline-offset-4"
            >
              {authenticated ? "Manage profiles" : "Sign in"}
            </Link>
          </div>
        )}
      </div>

      <form onSubmit={handleFormSubmit} className="mt-4 space-y-5">
        {reqDims.includes("chest") && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="chest-input" className="text-[14px] font-semibold text-[var(--ink)]">
                Chest circumference ({unit})
              </label>
              <button
                type="button"
                aria-expanded={showGuide}
                onClick={() => setShowGuide((v) => !v)}
                className="inline-flex min-h-[36px] cursor-pointer items-center text-[13px] font-semibold text-[var(--forest)] underline underline-offset-4"
              >
                {showGuide ? "Hide guide" : "How to measure"}
              </button>
            </div>

            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="chest-input"
                type="number"
                step="0.1"
                min={unit === "cm" ? 50 : 20}
                max={unit === "cm" ? 180 : 72}
                value={chest}
                onChange={(e) => onChestChange(e.target.value)}
                placeholder={unit === "cm" ? "100" : "39.4"}
                className="tabular-nums h-[52px] flex-1 rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[16px] font-semibold text-[var(--ink)]"
              />
              <span className="inline-flex h-[52px] min-w-[52px] items-center justify-center rounded-[12px] border border-[var(--line)] bg-[var(--paper)] text-[14px] font-bold text-[var(--muted)]">
                {unit}
              </span>
            </div>

            {showGuide && (
              <div className="mt-3 flex items-center gap-4 rounded-[12px] border border-[var(--line)] bg-[var(--mist)] p-3.5 text-[13px] text-[var(--ink)]">
                <svg
                  width="64"
                  height="64"
                  viewBox="0 0 64 64"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M20 12 L10 20 L14 28 L20 25 L20 52 L44 52 L44 25 L50 28 L54 20 L44 12 Q32 18 20 12 Z"
                    fill="#123D32"
                  />
                  <rect x="19" y="29" width="26" height="6" rx="2" fill="#EABC49" />
                </svg>
                <p>
                  Wrap a soft tape horizontally around the fullest part of your chest under the
                  arms. Keep the tape level and snug without compressing.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Smoked-glass liquid capsule selector for Snug / Regular / Relaxed */}
        <div>
          <p id="fit-pref-label" className="text-[14px] font-semibold text-[var(--ink)]">
            Fit preference
          </p>
          <div
            role="radiogroup"
            aria-labelledby="fit-pref-label"
            className="liquid-capsule relative mt-2 grid grid-cols-3 gap-1 rounded-[16px] p-1.5"
          >
            {PREF_OPTIONS.map((opt) => {
              const active = preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onPreferenceChange(opt.id)}
                  className={`relative z-10 flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-[12px] px-2 py-1.5 text-center transition-colors ${
                    active
                      ? "text-[var(--capsule-active-ink)]"
                      : "text-[var(--ink)] hover:opacity-80"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : "fit-pref-pill"}
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-[12px] bg-[var(--capsule-active-bg)] shadow-sm"
                    />
                  )}
                  <span className="text-[14px] font-bold">{opt.label}</span>
                  <span className="text-[11px] opacity-85">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={!product || product.chart_status !== "ready" || calculating}
          className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] bg-[var(--forest)] px-6 text-[15px] font-semibold text-[var(--forest-ink)] transition-colors hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {calculating
            ? "Calculating size…"
            : product && product.chart_status !== "ready"
              ? "Confirm chart first to calculate size"
              : "Calculate my size"}
        </button>
      </form>
    </section>
  );
}
