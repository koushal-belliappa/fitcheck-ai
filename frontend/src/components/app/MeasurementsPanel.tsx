import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import type {
  FitPreference,
  MeasurementDim,
  ProductSummary,
  Profile,
  UnitSystem,
} from "../../lib/v1Api";
import { MeasurementsIcon } from "../icons/FitCheckIcons";

export type ExtraMeasurementDim = Exclude<MeasurementDim, "chest">;

export interface MeasurementsPanelProps {
  product: ProductSummary | null;
  chest: string;
  onChestChange: (val: string) => void;
  extraMeasurements?: Partial<Record<ExtraMeasurementDim, string>>;
  onExtraMeasurementChange?: (dim: ExtraMeasurementDim, val: string) => void;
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

const SECONDARY_DIM_META: Record<
  ExtraMeasurementDim,
  { label: string; placeholderCm: string; placeholderIn: string; minCm: number; maxCm: number }
> = {
  waist: {
    label: "Waist circumference",
    placeholderCm: "78",
    placeholderIn: "30.7",
    minCm: 45,
    maxCm: 160,
  },
  hip: {
    label: "Hip circumference",
    placeholderCm: "98",
    placeholderIn: "38.6",
    minCm: 55,
    maxCm: 180,
  },
  inseam: {
    label: "Inseam / inside leg",
    placeholderCm: "79",
    placeholderIn: "31",
    minCm: 35,
    maxCm: 110,
  },
  foot_length: {
    label: "Foot length (heel to longest toe)",
    placeholderCm: "26.5",
    placeholderIn: "10.4",
    minCm: 12,
    maxCm: 38,
  },
  shoulder: {
    label: "Shoulder width",
    placeholderCm: "46",
    placeholderIn: "18.1",
    minCm: 25,
    maxCm: 75,
  },
  sleeve: {
    label: "Sleeve length",
    placeholderCm: "21",
    placeholderIn: "8.3",
    minCm: 10,
    maxCm: 95,
  },
  length: {
    label: "Garment / torso length",
    placeholderCm: "71",
    placeholderIn: "28",
    minCm: 35,
    maxCm: 165,
  },
};

const EXTRA_DIM_ORDER: readonly ExtraMeasurementDim[] = [
  "waist",
  "hip",
  "inseam",
  "foot_length",
  "shoulder",
  "sleeve",
  "length",
];

export function MeasurementsPanel({
  product,
  chest,
  onChestChange,
  extraMeasurements = {},
  onExtraMeasurementChange,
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
          <p className="inline-flex items-center gap-1.5 text-[12px] font-bold tracking-wider text-[var(--forest)] uppercase">
            <MeasurementsIcon
              size={16}
              spread={preference === "snug" ? -1 : preference === "relaxed" ? 1 : 0}
            />
            <span>2. Measurements &amp; Fit Preference</span>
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
                {product?.category === "dress"
                  ? `Bust / Chest circumference (${unit})`
                  : `Chest circumference (${unit})`}
              </label>
              <button
                type="button"
                aria-expanded={showGuide}
                onClick={() => setShowGuide((v) => !v)}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-[var(--forest)] underline underline-offset-4"
              >
                <MeasurementsIcon size={16} active={showGuide} />
                <span>{showGuide ? "Hide guide" : "How to measure"}</span>
              </button>
            </div>

            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="chest-input"
                type="number"
                inputMode="decimal"
                step="0.1"
                min={unit === "cm" ? 50 : 20}
                max={unit === "cm" ? 180 : 72}
                value={chest}
                onChange={(e) => onChestChange(e.target.value)}
                placeholder={unit === "cm" ? "100" : "39.4"}
                className="tabular-nums h-[52px] min-w-0 flex-1 rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[16px] font-semibold text-[var(--ink)]"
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

        {EXTRA_DIM_ORDER.filter((dim) => reqDims.includes(dim)).map((dim) => {
          const meta = SECONDARY_DIM_META[dim];
          return (
            <div key={dim}>
              <label
                htmlFor={`${dim}-input`}
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                {meta.label} ({unit})
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id={`${dim}-input`}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={unit === "cm" ? meta.minCm : Math.round(meta.minCm / 2.54)}
                  max={unit === "cm" ? meta.maxCm : Math.round(meta.maxCm / 2.54)}
                  value={extraMeasurements[dim] ?? ""}
                  onChange={(e) => onExtraMeasurementChange?.(dim, e.target.value)}
                  placeholder={unit === "cm" ? meta.placeholderCm : meta.placeholderIn}
                  className="tabular-nums h-[48px] flex-1 rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[16px] font-semibold text-[var(--ink)]"
                />
                <span className="inline-flex h-[48px] min-w-[52px] items-center justify-center rounded-[12px] border border-[var(--line)] bg-[var(--paper)] text-[14px] font-bold text-[var(--muted)]">
                  {unit}
                </span>
              </div>
              {dim === "foot_length" && (
                <p className="mt-1 text-[12px] text-[var(--muted)]">
                  Stand with your heel against a wall on paper, mark your longest toe, and measure
                  that distance.
                </p>
              )}
            </div>
          );
        })}

        {/* Smoked-glass liquid capsule selector for Snug / Regular / Relaxed + responsive shirt waist outline */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <p id="fit-pref-label" className="text-[14px] font-semibold text-[var(--ink)]">
              Fit preference
            </p>
            <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--muted)]">
              <svg
                width="30"
                height="30"
                viewBox="0 0 36 36"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                data-testid="fit-waist-outline"
                data-fit-preference={preference}
                className="text-[var(--forest)]"
              >
                <path
                  d={
                    preference === "snug"
                      ? "M13 6 L7 10 L9 15 L12.5 13.5 Q14.5 21 13 30 L23 30 Q21.5 21 23.5 13.5 L27 15 L29 10 L23 6 Q18 9.5 13 6 Z"
                      : preference === "relaxed"
                        ? "M13 6 L6.5 10 L8.5 15.5 L12 14 Q10 22 10.5 30 L25.5 30 Q26 22 24 14 L27.5 15.5 L29.5 10 L23 6 Q18 9.5 13 6 Z"
                        : "M13 6 L7 10 L9 15 L12 13.8 L12 30 L24 30 L24 13.8 L27 15 L29 10 L23 6 Q18 9.5 13 6 Z"
                  }
                  className="transition-all duration-200 motion-reduce:transition-none"
                />
              </svg>
              <span className="capitalize">{preference} cut</span>
            </div>
          </div>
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
                      ? "bg-[var(--capsule-active-bg)] text-[var(--capsule-active-ink)]"
                      : "text-[var(--ink)] hover:opacity-80"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : "fit-pref-pill"}
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="pointer-events-none absolute inset-0 z-0 rounded-[12px] bg-[var(--capsule-active-bg)] shadow-sm"
                    />
                  )}
                  <span className="relative z-10 text-[14px] font-bold">{opt.label}</span>
                  <span className="relative z-10 text-[11px] opacity-90">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={!product || product.chart_status !== "ready" || calculating}
          className="liquid-btn liquid-btn-primary flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] px-6 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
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
