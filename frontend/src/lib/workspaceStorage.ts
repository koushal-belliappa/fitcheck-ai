import type { FitPreference, ProductSummary, RecommendationResponse, UnitSystem } from "./v1Api";

export interface WorkspaceSnapshot {
  url: string;
  productId: string | null;
  product: ProductSummary | null;
  chest: string;
  unit: UnitSystem;
  preference: FitPreference;
  profileId: string | null;
  recommendation: RecommendationResponse | null;
}

const STORAGE_KEY = "fitcheck.workspace.v1";

export const DEFAULT_WORKSPACE: WorkspaceSnapshot = {
  url: "",
  productId: "sample-tee-a",
  product: null,
  chest: "100",
  unit: "cm",
  preference: "regular",
  profileId: null,
  recommendation: null,
};

export function loadWorkspaceSnapshot(): WorkspaceSnapshot {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WORKSPACE;
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    return { ...DEFAULT_WORKSPACE, ...parsed };
  } catch {
    return DEFAULT_WORKSPACE;
  }
}

export function saveWorkspaceSnapshot(snapshot: Partial<WorkspaceSnapshot>): WorkspaceSnapshot {
  const merged = { ...loadWorkspaceSnapshot(), ...snapshot };
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage unavailability (private browsing or SSR).
  }
  return merged;
}

export function convertMeasurementInput(
  rawValue: string,
  fromUnit: UnitSystem,
  toUnit: UnitSystem
): string {
  if (fromUnit === toUnit) return rawValue;
  const num = Number(rawValue);
  if (!rawValue.trim() || !Number.isFinite(num) || num <= 0) return rawValue;
  const converted = toUnit === "in" ? num / 2.54 : num * 2.54;
  return converted.toFixed(1).replace(/\.0$/, "");
}
