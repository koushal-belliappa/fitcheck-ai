import { useEffect, useId, useRef, useState } from "react";
import { prefersReducedMotion } from "../lib/webgl";

export interface FitBackgroundProps {
  variant: "hero" | "login";
  /**
   * Increments when the first login field receives focus so the smoked lens
   * sends a single crisp reflection across its rim and settles while typing.
   */
  focusPulseCount?: number;
  /**
   * Optional normalized scroll progress (0..1) from the landing hero toward the size chart,
   * aligning with native scroll without blocking scrolling.
   */
  scrollProgress?: number;
}

interface Vec2 {
  x: number;
  y: number;
}

interface LensSpringState {
  target: Vec2;
  highlight: Vec2;
  glass: Vec2;
  glassVel: Vec2;
  shadow: Vec2;
}

// Curved tailor's French-curve ruler lens silhouette centered around (0, 0)
const LENS_PATH_LOCAL =
  "M -126 -38 C -132 -88, -62 -114, 18 -94 C 92 -76, 142 -28, 126 32 C 110 92, 22 108, -54 88 C -106 74, -122 12, -126 -38 Z";

// Shared canonical T-shirt garment geometry inside 1000x620 stage so flat outer pattern
// and dimensional sleeve/shoulder inside the lens align cleanly across the glass rim.
const SHIRT_OUTER_PATH =
  "M 738 118 L 656 154 L 620 242 L 688 268 L 704 232 L 704 494 L 876 494 L 876 232 L 892 268 L 960 242 L 924 154 L 842 118 Q 790 156 738 118 Z";
const SHIRT_ALLOWANCE_PATH =
  "M 733 108 L 648 147 L 609 247 L 693 279 L 695 504 L 885 504 L 887 279 L 971 247 L 932 147 L 847 108";
const SLEEVE_OPENING_PATH = "M 692 162 Q 674 202 688 266";
const SHOULDER_CUFF_SEAM_PATH = "M 738 122 Q 696 154 640 232";
const SHOULDER_FOLD_PATH = "M 738 122 Q 718 164 704 232";
const SLEEVE_DRAPE_FOLD_1 = "M 696 178 Q 664 206 646 244";
const SLEEVE_DRAPE_FOLD_2 = "M 702 198 Q 678 220 668 256";
const NECK_BINDING_PATH = "M 736 120 Q 790 162 844 120 Q 828 148 790 154 Q 752 148 736 120 Z";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Reusable interactive 2D tailor's cutting-table pattern + smoked optical curved-ruler lens.
 * Decoratively frames both the hero and login screens with zero pointer interception and
 * automatic static fallback when prefers-reduced-motion is set or while offscreen.
 */
export function FitBackground({
  variant,
  focusPulseCount = 0,
  scrollProgress = 0,
}: FitBackgroundProps) {
  const uid = useId().replace(/:/g, "");
  const clipId = `fit-lens-clip-${uid}`;
  const weaveId = `fit-weave-${uid}`;
  const maskId = `fit-quiet-mask-${uid}`;
  const rimGradId = `fit-rim-grad-${uid}`;
  const glassFillId = `fit-glass-fill-${uid}`;
  const cottonLightId = `fit-cotton-light-${uid}`;
  const sweepClipId = `fit-sweep-clip-${uid}`;

  const rootRef = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  const [inView, setInView] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [rimSweepKey, setRimSweepKey] = useState(0);

  // Reduced-motion query only (avoids probing WebGL context during initial paint)
  useEffect(() => {
    setReducedMotion(prefersReducedMotion());
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Separate layered offsets so highlight leads first, glass springs with 1 gentle overshoot, and shadow settles last
  const [offsets, setOffsets] = useState<{
    highlight: Vec2;
    glass: Vec2;
    shadow: Vec2;
  }>({
    highlight: { x: 0, y: 0 },
    glass: { x: 0, y: 0 },
    shadow: { x: 0, y: 0 },
  });

  const springRef = useRef<LensSpringState>({
    target: { x: 0, y: 0 },
    highlight: { x: 0, y: 0 },
    glass: { x: 0, y: 0 },
    glassVel: { x: 0, y: 0 },
    shadow: { x: 0, y: 0 },
  });

  // Track viewport size for mobile vs desktop motion behavior cleanly without layout thrashing
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Pause rendering / rAF completely whenever offscreen or tab hidden
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.02 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Mobile entry light sweep once (no pointer tracking on mobile)
  useEffect(() => {
    if (reducedMotion || !isMobileViewport) return;
    setRimSweepKey((k) => k + 1);
  }, [isMobileViewport, reducedMotion]);

  // Login first-focus rim reflection sweep (triggers once when focusPulseCount hits >= 1)
  useEffect(() => {
    if (reducedMotion || variant !== "login" || focusPulseCount < 1) return;
    setRimSweepKey((k) => k + 1);
  }, [focusPulseCount, reducedMotion, variant]);

  // Desktop pointer tracking up to ±18 px + three-layer damped rAF spring loop
  useEffect(() => {
    if (reducedMotion || !inView || isMobileViewport || typeof window === "undefined") {
      return;
    }

    let rafId = 0;
    let mounted = true;

    const tick = () => {
      if (!mounted) return;
      const s = springRef.current;

      // 1. Highlight leads responsively
      s.highlight.x += (s.target.x - s.highlight.x) * 0.28;
      s.highlight.y += (s.target.y - s.highlight.y) * 0.28;

      // 2. Optical glass follows with light damped spring producing 1 gentle overshoot
      const k = 0.14;
      const damp = 0.72;
      s.glassVel.x = (s.glassVel.x + (s.target.x - s.glass.x) * k) * damp;
      s.glassVel.y = (s.glassVel.y + (s.target.y - s.glass.y) * k) * damp;
      s.glass.x += s.glassVel.x;
      s.glass.y += s.glassVel.y;

      // 3. Soft contact shadow lags gently and settles last
      s.shadow.x += (s.target.x - s.shadow.x) * 0.08;
      s.shadow.y += (s.target.y - s.shadow.y) * 0.08;

      const settled =
        Math.abs(s.target.x - s.glass.x) < 0.05 &&
        Math.abs(s.target.y - s.glass.y) < 0.05 &&
        Math.abs(s.glassVel.x) < 0.04 &&
        Math.abs(s.glassVel.y) < 0.04 &&
        Math.abs(s.target.x - s.shadow.x) < 0.05 &&
        Math.abs(s.target.y - s.shadow.y) < 0.05;

      setOffsets({
        highlight: { x: s.highlight.x, y: s.highlight.y },
        glass: { x: s.glass.x, y: s.glass.y },
        shadow: { x: s.shadow.x, y: s.shadow.y },
      });

      if (!settled) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const nx = clamp((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
      const ny = clamp((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
      springRef.current.target = { x: nx * 18, y: ny * 18 };
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      mounted = false;
      window.removeEventListener("pointermove", onPointerMove);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [inView, isMobileViewport, reducedMotion]);

  // Landing-page native scroll progression: glides the curved ruler along chest seam & straightens ticks into ruler
  const sp = variant === "hero" ? clamp(scrollProgress, 0, 1) : 0;
  const baseLensX = variant === "hero" ? 688 + sp * 96 : 368;
  const baseLensY = variant === "hero" ? 202 + sp * 116 : 264;
  const baseLensRot = variant === "hero" ? -14 + sp * 14 : -10;

  const activeGlassX = reducedMotion || isMobileViewport ? 0 : offsets.glass.x;
  const activeGlassY = reducedMotion || isMobileViewport ? 0 : offsets.glass.y;
  const activeShadowX = reducedMotion || isMobileViewport ? 0 : offsets.shadow.x;
  const activeShadowY = reducedMotion || isMobileViewport ? 0 : offsets.shadow.y;
  const activeHighlightX = reducedMotion || isMobileViewport ? 0 : offsets.highlight.x;
  const activeHighlightY = reducedMotion || isMobileViewport ? 0 : offsets.highlight.y;

  const lensX = baseLensX + activeGlassX;
  const lensY = baseLensY + activeGlassY;
  const shadowX = baseLensX + 10 + activeShadowX;
  const shadowY = baseLensY + 18 + activeShadowY;
  const highlightX = baseLensX - 3 + activeHighlightX;
  const highlightY = baseLensY - 4 + activeHighlightY;

  // Chest seam straightens cleanly toward the ruler line as user scrolls
  const chestCurveControlY = 266 - sp * 12;
  const chestSeamPath = `M 704 254 Q 790 ${chestCurveControlY} 876 254`;
  const rulerRevealOpacity = clamp((sp - 0.12) * 1.4, 0.25, 0.95);
  const chestDashArray = sp > 0.68 ? undefined : `${6 - sp * 4} ${Math.max(0.5, 5 - sp * 5)}`;

  const isLogin = variant === "login";

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-testid={`fit-background-${variant}`}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1000 620"
        preserveAspectRatio={isMobileViewport ? "xMaxYMin slice" : "xMidYMid slice"}
        className={`h-full w-full ${
          isMobileViewport && !isLogin
            ? "translate-x-8 -translate-y-4 scale-105 opacity-75 sm:translate-x-0 sm:translate-y-0 sm:scale-100 sm:opacity-100"
            : ""
        }`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Quiet vignette keeping left hero headline / URL form & login form area calm */}
          <linearGradient id={maskId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="white" stopOpacity={isLogin ? "0.85" : "0.18"} />
            <stop offset="44%" stopColor="white" stopOpacity={isLogin ? "0.7" : "0.35"} />
            <stop offset="68%" stopColor="white" stopOpacity="0.96" />
            <stop offset="100%" stopColor="white" stopOpacity="1" />
          </linearGradient>

          <mask id={`${maskId}-alpha`}>
            <rect width="1000" height="620" fill={`url(#${maskId})`} />
          </mask>

          {/* Subtle cotton knit texture pattern inside the dimensional lens view */}
          <pattern id={weaveId} width="6" height="6" patternUnits="userSpaceOnUse">
            <path
              d="M 0 3 H 6 M 3 0 V 6"
              stroke={isLogin ? "#A7F3D0" : "var(--forest)"}
              strokeOpacity="0.1"
              strokeWidth="0.7"
            />
          </pattern>

          {/* Upper-left key lighting across dimensional shoulder & sleeve */}
          <linearGradient id={cottonLightId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isLogin ? "#1F6351" : "#1D594A"} stopOpacity="0.48" />
            <stop offset="55%" stopColor={isLogin ? "#123D32" : "#123D32"} stopOpacity="0.62" />
            <stop offset="100%" stopColor="#081C17" stopOpacity="0.76" />
          </linearGradient>

          {/* Translucent smoked optical glass center */}
          <linearGradient id={glassFillId} x1="12%" y1="0%" x2="88%" y2="100%">
            <stop
              offset="0%"
              stopColor={isLogin ? "#182824" : "#10201C"}
              stopOpacity={isLogin ? "0.42" : "0.26"}
            />
            <stop
              offset="55%"
              stopColor={isLogin ? "#091311" : "#0C1815"}
              stopOpacity={isLogin ? "0.3" : "0.18"}
            />
            <stop
              offset="100%"
              stopColor={isLogin ? "#261E3B" : "#17342C"}
              stopOpacity={isLogin ? "0.34" : "0.22"}
            />
          </linearGradient>

          {/* Crisp specular highlight concentrated along upper rim of curved ruler */}
          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="32%" stopColor="#DDEEE9" stopOpacity="0.55" />
            <stop offset="68%" stopColor={isLogin ? "#A78BFA" : "#EABC49"} stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.1" />
          </linearGradient>

          {/* Optical lens clip aligned strictly to the curved ruler transform */}
          <clipPath id={clipId}>
            <path
              d={LENS_PATH_LOCAL}
              transform={`translate(${lensX}, ${lensY}) rotate(${baseLensRot})`}
            />
          </clipPath>

          <clipPath id={sweepClipId}>
            <path d={LENS_PATH_LOCAL} />
          </clipPath>
        </defs>

        <g
          mask={`url(#${maskId}-alpha)`}
          transform={isLogin ? "translate(-415, 34) scale(0.92)" : undefined}
        >
          {/* 1. Flat 2D sewing pattern on cutting table surface (outside lens) */}
          <g fill="none" stroke="var(--forest)" strokeLinecap="round" strokeLinejoin="round">
            {/* Outer cut seam allowance */}
            <path
              d={SHIRT_ALLOWANCE_PATH}
              strokeWidth="1"
              strokeOpacity={isLogin ? "0.22" : "0.28"}
              strokeDasharray="5 5"
            />
            {/* Garment outline + neckline + curved sleeve opening */}
            <path
              d={SHIRT_OUTER_PATH}
              strokeWidth="1.45"
              strokeOpacity={isLogin ? "0.34" : "0.45"}
            />
            <path
              d={SLEEVE_OPENING_PATH}
              strokeWidth="1.2"
              strokeOpacity={isLogin ? "0.28" : "0.36"}
              strokeDasharray="4 4"
            />
            <path
              d={NECK_BINDING_PATH}
              strokeWidth="1.1"
              strokeOpacity={isLogin ? "0.28" : "0.36"}
            />

            {/* Chest seam that straightens cleanly into a ruler on scroll */}
            <path
              d={chestSeamPath}
              stroke={sp > 0.4 ? "var(--marigold)" : "var(--forest)"}
              strokeWidth={1.25 + sp * 0.75}
              strokeOpacity={isLogin ? 0.32 : 0.45 + sp * 0.45}
              strokeDasharray={chestDashArray}
            />
            <g
              stroke="var(--forest)"
              strokeWidth="1.1"
              strokeOpacity={isLogin ? 0.3 : rulerRevealOpacity}
            >
              {[718, 736, 754, 772, 790, 808, 826, 844, 862].map((x, idx) => (
                <line
                  key={x}
                  x1={x}
                  y1={254}
                  x2={x}
                  y2={idx % 2 === 0 ? 254 - (6 + sp * 6) : 254 - (4 + sp * 3)}
                />
              ))}
            </g>

            {/* First-load animated seam draw from shoulder to cuff over 900 ms */}
            <path
              d={SHOULDER_CUFF_SEAM_PATH}
              pathLength={100}
              stroke="var(--forest)"
              strokeWidth="1.8"
              strokeOpacity={isLogin ? "0.48" : "0.62"}
              className={reducedMotion ? undefined : "fit-seam-draw-on"}
            />

            {/* Short pattern grain & sleeve measuring ticks */}
            <g strokeWidth="1.15" strokeOpacity={isLogin ? "0.35" : "0.42"}>
              <line x1="612" y1="266" x2="674" y2="290" />
              <line x1="622" y1="270" x2="619" y2="278" />
              <line x1="636" y1="275" x2="633" y2="285" />
              <line x1="650" y1="281" x2="647" y2="289" />
              <line x1="664" y1="286" x2="660" y2="296" />
            </g>
          </g>

          {/* 2. Contact shadow underneath curved-ruler optical lens (lags gently & settles last) */}
          <path
            d={LENS_PATH_LOCAL}
            transform={`translate(${shadowX}, ${shadowY}) rotate(${baseLensRot})`}
            fill={isLogin ? "#000000" : "#18211E"}
            fillOpacity={isLogin ? "0.44" : "0.14"}
          />

          {/* 3. Refracted / magnified dimensional garment revealed INSIDE the optical glass lens */}
          <g clipPath={`url(#${clipId})`}>
            {/* Subtle smoked optical tint */}
            <rect width="1000" height="620" fill={`url(#${glassFillId})`} />

            {/* Magnified + slightly curved refraction around lens center (aligned with outside outline) */}
            <g
              transform={`translate(${lensX}, ${lensY}) scale(1.075, 1.055) translate(${-lensX}, ${-lensY})`}
            >
              {/* Dimensional cotton garment filled with upper-left lighting & woven texture */}
              <path d={SHIRT_OUTER_PATH} fill={`url(#${cottonLightId})`} />
              <path d={SHIRT_OUTER_PATH} fill={`url(#${weaveId})`} />
              <path d={NECK_BINDING_PATH} fill="#091E19" fillOpacity="0.6" />

              {/* Shoulder seam, curved armhole & folded sleeve pleats lit cleanly */}
              <path
                d={SHIRT_OUTER_PATH}
                fill="none"
                stroke={isLogin ? "#9BE8D4" : "#0D3329"}
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <path
                d={SHOULDER_FOLD_PATH}
                fill="none"
                stroke="#E2ECE8"
                strokeOpacity="0.55"
                strokeWidth="1.6"
              />
              <path
                d={SHOULDER_CUFF_SEAM_PATH}
                fill="none"
                stroke="#EABC49"
                strokeOpacity="0.88"
                strokeWidth="1.9"
              />
              <path
                d={SLEEVE_DRAPE_FOLD_1}
                fill="none"
                stroke="#DFF4EC"
                strokeOpacity="0.45"
                strokeWidth="1.45"
              />
              <path
                d={SLEEVE_DRAPE_FOLD_2}
                fill="none"
                stroke="#071914"
                strokeOpacity="0.58"
                strokeWidth="2"
              />
              <path
                d={SLEEVE_OPENING_PATH}
                fill="none"
                stroke="#D4EDE4"
                strokeOpacity="0.4"
                strokeWidth="1.4"
                strokeDasharray="3 3"
              />
              {/* Chest seam visible through glass */}
              <path
                d={chestSeamPath}
                fill="none"
                stroke="#EABC49"
                strokeOpacity="0.72"
                strokeWidth={1.6 + sp * 0.6}
                strokeDasharray={chestDashArray}
              />
            </g>

            {/* Curved optical refraction inner rim sheen concentrating reflections along glass edge */}
            <path
              d={LENS_PATH_LOCAL}
              transform={`translate(${lensX}, ${lensY}) rotate(${baseLensRot})`}
              fill="none"
              stroke="white"
              strokeOpacity="0.22"
              strokeWidth="8"
            />
          </g>

          {/* 4. Smoked optical ruler edge ticks + leading upper specular highlight */}
          <g transform={`translate(${lensX}, ${lensY}) rotate(${baseLensRot})`}>
            <path
              d={LENS_PATH_LOCAL}
              fill="none"
              stroke={isLogin ? "#A9E5D4" : "#FFFFFF"}
              strokeOpacity={isLogin ? "0.42" : "0.65"}
              strokeWidth="1.4"
            />

            {/* Curved French-ruler bevel ticks etched along lower inner arc */}
            <g stroke={isLogin ? "#F6E2A2" : "#FFFFFF"} strokeOpacity="0.52" strokeWidth="1.15">
              <line x1="-88" y1="68" x2="-84" y2="59" />
              <line x1="-64" y1="78" x2="-60" y2="67" />
              <line x1="-40" y1="84" x2="-37" y2="75" />
              <line x1="-16" y1="87" x2="-15" y2="76" />
              <line x1="8" y1="86" x2="7" y2="77" />
              <line x1="32" y1="82" x2="30" y2="71" />
              <line x1="56" y1="74" x2="53" y2="65" />
              <line x1="80" y1="61" x2="74" y2="51" />
            </g>

            {/* One-time rim reflection sweep on mobile entry or first login field focus */}
            {rimSweepKey > 0 && !reducedMotion && (
              <g clipPath={`url(#${sweepClipId})`}>
                <rect
                  key={rimSweepKey}
                  x="-150"
                  y="-130"
                  width="56"
                  height="260"
                  fill="white"
                  fillOpacity="0.28"
                  className="fit-lens-sweep"
                />
              </g>
            )}
          </g>

          {/* Leading specular rim highlight following pointer first */}
          <path
            d="M -114 -44 C -114 -84, -48 -106, 22 -88 C 76 -74, 114 -42, 118 -8"
            transform={`translate(${highlightX}, ${highlightY}) rotate(${baseLensRot})`}
            fill="none"
            stroke={`url(#${rimGradId})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}
