export type AuthMode = "login" | "register";

/**
 * Compatible 4-edge cubic-Bezier SVG path descriptors on a 1100x650 coordinate space.
 * Top and bottom straight edges stay aligned with the card bounds while both lateral
 * edges each use 3 continuous cubic Beziers so GSAP MorphSVGPlugin and fallback
 * interpolators morph smoothly Left -> Full Flood -> Right (and in reverse) with zero seams.
 */
export const DESKTOP_PATHS = {
  loginRest:
    "M -40 0 L 542 0 C 594 72 486 146 502 215 C 518 286 592 362 562 435 C 534 504 484 576 528 650 L -40 650 C -40 578 -40 506 -40 435 C -40 362 -40 288 -40 215 C -40 144 -40 72 -40 0 Z",
  waveToRegister:
    "M -40 0 L 845 0 C 1035 66 935 144 1068 215 C 1155 288 1030 364 1098 435 C 1038 512 872 586 815 650 L -40 650 C -40 578 -40 506 -40 435 C -40 362 -40 288 -40 215 C -40 144 -40 72 -40 0 Z",
  fullCover:
    "M -40 0 L 1140 0 C 1140 72 1140 144 1140 215 C 1140 288 1140 362 1140 435 C 1140 506 1140 578 1140 650 L -40 650 C -40 578 -40 506 -40 435 C -40 362 -40 288 -40 215 C -40 144 -40 72 -40 0 Z",
  recedeToRegister:
    "M 278 0 L 1140 0 C 1140 72 1140 144 1140 215 C 1140 288 1140 362 1140 435 C 1140 506 1140 578 1140 650 L 325 650 C 202 580 398 506 232 435 C 138 362 346 288 308 215 C 266 144 214 72 278 0 Z",
  recedeToLogin:
    "M -40 0 L 792 0 C 908 72 720 144 855 215 C 942 288 738 362 798 435 C 858 506 704 578 758 650 L -40 650 C -40 578 -40 506 -40 435 C -40 362 -40 288 -40 215 C -40 144 -40 72 -40 0 Z",
  waveToLogin:
    "M 245 0 L 1140 0 C 1140 72 1140 144 1140 215 C 1140 288 1140 362 1140 435 C 1140 506 1140 578 1140 650 L 295 650 C 175 586 35 512 22 435 C -45 364 82 288 18 215 C 155 144 74 66 245 0 Z",
  registerRest:
    "M 568 0 L 1140 0 C 1140 72 1140 144 1140 215 C 1140 288 1140 362 1140 435 C 1140 506 1140 578 1140 650 L 558 650 C 606 576 544 504 516 435 C 488 362 568 286 584 215 C 600 142 518 70 568 0 Z",
} as const;

/**
 * Compatible mobile vertical membrane paths on 400x760 coordinate space.
 * Top stays pinned at -30 while the organic bottom wave swells down to full cover and pulls back up.
 */
export const MOBILE_PATHS = {
  loginRest: "M -20 -30 L 420 -30 L 420 202 C 335 232 252 178 195 204 C 122 234 52 218 -20 198 Z",
  expandWave: "M -20 -30 L 420 -30 L 420 560 C 312 630 225 495 148 610 C 80 682 25 572 -20 520 Z",
  fullCover: "M -20 -30 L 420 -30 L 420 800 C 310 800 220 800 140 800 C 65 800 15 800 -20 800 Z",
  contractWave:
    "M -20 -30 L 420 -30 L 420 420 C 332 490 250 355 182 440 C 102 522 36 452 -20 415 Z",
  registerRest:
    "M -20 -30 L 420 -30 L 420 194 C 344 176 266 232 188 206 C 110 180 42 226 -20 206 Z",
} as const;

export interface LiquidTransitionTargets {
  containerEl: HTMLElement | null;
  desktopPathEl: SVGPathElement | null;
  mobilePathEl: SVGPathElement | null;
  promoContentEl: HTMLElement | null;
  activeFormWrapEl: HTMLElement | null;
  centralSphereEl: HTMLElement | null;
  oversizedSphereEl: HTMLElement | null;
  smallSphereEl: HTMLElement | null;
}

export interface LiquidTransitionOptions {
  toMode: AuthMode;
  isDesktop: boolean;
  reducedMotion: boolean;
  targets: LiquidTransitionTargets;
  onMidpointSwap: () => void;
  onRevealStart: () => void;
  onComplete: () => void;
}

let cachedGsapPromise: Promise<{
  gsap: typeof import("gsap").default;
  MorphSVGPlugin: unknown;
} | null> | null = null;

export function preloadGsapMorph(): void {
  if (typeof window === "undefined" || cachedGsapPromise) return;
  cachedGsapPromise = Promise.all([import("gsap"), import("gsap/MorphSVGPlugin")])
    .then(([gsapMod, morphMod]) => {
      const g = gsapMod.default ?? (gsapMod as unknown as typeof import("gsap").default);
      const plugin = morphMod.MorphSVGPlugin ?? morphMod.default;
      if (g && plugin) {
        g.registerPlugin(plugin as object);
      }
      return { gsap: g, MorphSVGPlugin: plugin };
    })
    .catch(() => null);
}

/**
 * Coordinates the 5-stage (~1.28s) liquid membrane transformation via GSAP + MorphSVGPlugin
 * with smooth instant fallback under reduced-motion or unready async environments.
 */
export function runLiquidAuthTransition(opts: LiquidTransitionOptions): () => void {
  const { toMode, isDesktop, reducedMotion, targets, onMidpointSwap, onRevealStart, onComplete } =
    opts;

  if (reducedMotion || typeof window === "undefined") {
    onMidpointSwap();
    onRevealStart();
    onComplete();
    return () => {};
  }

  let cancelled = false;
  let activeTimeline: { kill: () => void } | null = null;
  const fallbackTimers: number[] = [];

  const runFallbackTimeline = () => {
    const pathEl = isDesktop ? targets.desktopPathEl : targets.mobilePathEl;
    if (pathEl) {
      pathEl.setAttribute(
        "d",
        isDesktop
          ? toMode === "register"
            ? DESKTOP_PATHS.fullCover
            : DESKTOP_PATHS.fullCover
          : MOBILE_PATHS.fullCover
      );
    }
    fallbackTimers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        onMidpointSwap();
        if (pathEl) {
          pathEl.setAttribute(
            "d",
            isDesktop
              ? toMode === "register"
                ? DESKTOP_PATHS.registerRest
                : DESKTOP_PATHS.loginRest
              : toMode === "register"
                ? MOBILE_PATHS.registerRest
                : MOBILE_PATHS.loginRest
          );
        }
        onRevealStart();
      }, 90),
      window.setTimeout(() => {
        if (!cancelled) onComplete();
      }, 240)
    );
  };

  preloadGsapMorph();
  const loader = cachedGsapPromise;
  if (!loader) {
    runFallbackTimeline();
    return () => {
      cancelled = true;
      fallbackTimers.forEach((id) => window.clearTimeout(id));
    };
  }

  // Wait up to 80ms for cached GSAP module; if not loaded yet (or in jsdom unit test), degrade gracefully
  const raceTimeout = window.setTimeout(() => {
    if (!cancelled && !activeTimeline) {
      runFallbackTimeline();
    }
  }, 80);

  void loader.then((loaded) => {
    window.clearTimeout(raceTimeout);
    if (cancelled || activeTimeline || !loaded) {
      if (!cancelled && !activeTimeline && !loaded) runFallbackTimeline();
      return;
    }

    const { gsap } = loaded;
    const easeCurve = "power3.inOut";
    const pathEl = isDesktop ? targets.desktopPathEl : targets.mobilePathEl;

    const tl = gsap.timeline({
      onComplete: () => {
        if (!cancelled) onComplete();
      },
    });
    activeTimeline = tl;

    // STAGE 1 (0 -> 0.15s): Form disappearance + promotional text hide + sphere tuck
    if (targets.activeFormWrapEl) {
      tl.to(targets.activeFormWrapEl, { opacity: 0, y: 12, duration: 0.15, ease: "power2.in" }, 0);
    }
    if (targets.promoContentEl) {
      tl.to(targets.promoContentEl, { opacity: 0, y: 8, duration: 0.14, ease: "power2.in" }, 0);
    }
    if (targets.centralSphereEl) {
      tl.to(
        targets.centralSphereEl,
        {
          scale: 0.86,
          opacity: 0.25,
          rotation: toMode === "register" ? 90 : -90,
          duration: 0.28,
          ease: "power2.inOut",
        },
        0.04
      );
    }
    if (targets.oversizedSphereEl) {
      tl.to(
        targets.oversizedSphereEl,
        { opacity: 0.22, scale: 0.92, duration: 0.26, ease: "power2.in" },
        0.04
      );
    }
    if (targets.smallSphereEl) {
      tl.to(
        targets.smallSphereEl,
        { opacity: 0.15, scale: 0.78, duration: 0.24, ease: "power2.in" },
        0.04
      );
    }

    // STAGE 2 (0.14 -> 0.50s): Liquid wave surges across container
    if (pathEl) {
      const surgePath = isDesktop
        ? toMode === "register"
          ? DESKTOP_PATHS.waveToRegister
          : DESKTOP_PATHS.waveToLogin
        : MOBILE_PATHS.expandWave;
      const fullPath = isDesktop ? DESKTOP_PATHS.fullCover : MOBILE_PATHS.fullCover;
      const recedePath = isDesktop
        ? toMode === "register"
          ? DESKTOP_PATHS.recedeToRegister
          : DESKTOP_PATHS.recedeToLogin
        : MOBILE_PATHS.contractWave;
      const finalPath = isDesktop
        ? toMode === "register"
          ? DESKTOP_PATHS.registerRest
          : DESKTOP_PATHS.loginRest
        : toMode === "register"
          ? MOBILE_PATHS.registerRest
          : MOBILE_PATHS.loginRest;

      tl.to(pathEl, { morphSVG: surgePath, duration: 0.24, ease: "power2.in" }, 0.14);

      // STAGE 3 (0.38 -> 0.64s): Liquid floods entire container cleanly; swap inactive forms & promo underneath
      tl.to(pathEl, { morphSVG: fullPath, duration: 0.16, ease: "sine.out" }, 0.38);
      tl.call(
        () => {
          if (!cancelled) onMidpointSwap();
        },
        [],
        0.56
      );

      // STAGE 4 (0.64 -> 1.02s): Liquid contracts into opposite organic curve
      tl.to(pathEl, { morphSVG: recedePath, duration: 0.2, ease: "power2.inOut" }, 0.64);
      tl.to(pathEl, { morphSVG: finalPath, duration: 0.22, ease: easeCurve }, 0.84);
    } else {
      tl.call(
        () => {
          if (!cancelled) onMidpointSwap();
        },
        [],
        0.56
      );
    }

    // Reposition 3D spheres smoothly during cover + contract
    const cardW = targets.containerEl?.clientWidth || (isDesktop ? 1100 : 390);
    if (targets.centralSphereEl) {
      const centralTargetX = isDesktop ? (toMode === "register" ? cardW * 0.1 : 0) : 0;
      tl.to(
        targets.centralSphereEl,
        {
          x: centralTargetX,
          rotation: toMode === "register" ? 210 : 0,
          duration: 0.55,
          ease: easeCurve,
        },
        0.48
      );
      tl.to(
        targets.centralSphereEl,
        { scale: 1, opacity: 1, duration: 0.36, ease: "back.out(1.2)" },
        0.74
      );
    }
    if (targets.oversizedSphereEl) {
      const cornerShiftX = isDesktop ? (toMode === "register" ? cardW - 210 : 0) : 0;
      tl.to(targets.oversizedSphereEl, { x: cornerShiftX, duration: 0.45, ease: easeCurve }, 0.52);
      tl.to(
        targets.oversizedSphereEl,
        { opacity: 1, scale: 1, duration: 0.36, ease: "power2.out" },
        0.74
      );
    }
    if (targets.smallSphereEl) {
      const smallShiftX = isDesktop ? (toMode === "register" ? -(cardW - 140) : 0) : 0;
      tl.to(targets.smallSphereEl, { x: smallShiftX, duration: 0.45, ease: easeCurve }, 0.52);
      tl.to(
        targets.smallSphereEl,
        { opacity: 0.92, scale: 1, duration: 0.34, ease: "power2.out" },
        0.78
      );
    }

    // Promo text reveals cleanly during contraction
    if (targets.promoContentEl) {
      tl.fromTo(
        targets.promoContentEl,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.34, ease: "power2.out" },
        0.72
      );
    }

    // STAGE 5 (0.98 -> 1.28s): Form wrapper + staggered fields reveal
    tl.call(
      () => {
        if (!cancelled) onRevealStart();
      },
      [],
      0.96
    );
    if (targets.activeFormWrapEl) {
      tl.fromTo(
        targets.activeFormWrapEl,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.28, ease: "power2.out" },
        0.96
      );
    }
  });

  return () => {
    cancelled = true;
    window.clearTimeout(raceTimeout);
    fallbackTimers.forEach((id) => window.clearTimeout(id));
    activeTimeline?.kill();
  };
}
