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
    const gl = (canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext("experimental-webgl", {
        failIfMajorPerformanceCaveat: true,
      })) as WebGLRenderingContext | null;
    if (!gl) {
      return false;
    }
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "")
      : String(gl.getParameter(gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    if (/swiftshader|llvmpipe|software|mesa offscreen|lavapipe|subzero/i.test(renderer)) {
      return false;
    }
    return true;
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

const SSR_SAFE_CAPABILITIES: SceneCapabilities = {
  use2DFallback: true,
  reason: null,
  reducedMotion: false,
  maxDpr: 1.5,
};

export function useSceneCapabilities(): SceneCapabilities {
  const [caps, setCaps] = useState<SceneCapabilities>(SSR_SAFE_CAPABILITIES);

  useEffect(() => {
    setCaps(detectSceneCapabilities());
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

/**
 * Defer lazy WebGL mount past first paint so hero text, form controls, and LCP settle cleanly.
 */
export function schedule3DActivation(
  onActivate: () => void,
  { includeScroll = false }: { includeScroll?: boolean } = {}
): () => void {
  let activated = false;
  let loadTimerId: number | undefined;

  const activate = () => {
    if (activated) return;
    activated = true;
    onActivate();
    cleanup();
  };

  const scheduleAfterLoad = () => {
    // Wait until well past initial load/TTI quiet window unless the user interacts sooner.
    loadTimerId = window.setTimeout(activate, 6000);
  };

  const cleanup = () => {
    window.removeEventListener("pointerdown", activate);
    window.removeEventListener("pointermove", activate);
    window.removeEventListener("touchstart", activate);
    window.removeEventListener("keydown", activate);
    window.removeEventListener("load", scheduleAfterLoad);
    if (includeScroll) {
      window.removeEventListener("scroll", activate);
    }
    if (loadTimerId !== undefined) {
      window.clearTimeout(loadTimerId);
    }
  };

  window.addEventListener("pointerdown", activate, { passive: true, once: true });
  window.addEventListener("pointermove", activate, { passive: true, once: true });
  window.addEventListener("touchstart", activate, { passive: true, once: true });
  window.addEventListener("keydown", activate, { passive: true, once: true });
  if (includeScroll) {
    window.addEventListener("scroll", activate, { passive: true, once: true });
  }

  if (document.readyState === "complete") {
    scheduleAfterLoad();
  } else {
    window.addEventListener("load", scheduleAfterLoad, { once: true });
  }

  return cleanup;
}
