import { useEffect, useState } from "react";

export type FallbackReason = "reduced-motion" | "low-power" | "no-webgl" | null;

export interface SceneCapabilities {
  use2DFallback: boolean;
  reason: FallbackReason;
  reducedMotion: boolean;
  maxDpr: number;
}

interface NavigatorHints extends Navigator {
  connection?: {
    saveData?: boolean;
  };
  deviceMemory?: number;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const nav = navigator as NavigatorHints;
  if (nav.connection?.saveData === true) {
    return true;
  }
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) {
    return true;
  }
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2) {
    return true;
  }
  return false;
}

export function getRecommendedMaxDpr(): number {
  if (typeof navigator === "undefined") {
    return 1.5;
  }
  const nav = navigator as NavigatorHints;
  if (
    (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) ||
    (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4)
  ) {
    return 1.5;
  }
  return 2;
}

export function supportsWebGL(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}

export function detectSceneCapabilities(): SceneCapabilities {
  const maxDpr = getRecommendedMaxDpr();
  const reducedMotion = prefersReducedMotion();
  if (reducedMotion) {
    return { use2DFallback: true, reason: "reduced-motion", reducedMotion: true, maxDpr };
  }
  if (isLowPowerDevice()) {
    return { use2DFallback: true, reason: "low-power", reducedMotion: false, maxDpr };
  }
  if (!supportsWebGL()) {
    return { use2DFallback: true, reason: "no-webgl", reducedMotion: false, maxDpr };
  }
  return { use2DFallback: false, reason: null, reducedMotion: false, maxDpr };
}

export function useSceneCapabilities(): SceneCapabilities {
  const [caps, setCaps] = useState<SceneCapabilities>(() => detectSceneCapabilities());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setCaps(detectSceneCapabilities());
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return caps;
}
