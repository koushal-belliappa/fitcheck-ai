import type { RefObject } from "react";
import { Logo } from "../Logo";
import { DESKTOP_PATHS, MOBILE_PATHS, type AuthMode } from "./authTransition";
import { OrbitalSphere } from "./OrbitalSphere";

export interface LiquidMorphPanelProps {
  mode: AuthMode;
  desktopPathRef: RefObject<SVGPathElement | null>;
  mobilePathRef: RefObject<SVGPathElement | null>;
  promoContentRef: RefObject<HTMLDivElement | null>;
  centralSphereRef: RefObject<HTMLDivElement | null>;
  oversizedSphereRef: RefObject<HTMLDivElement | null>;
  smallSphereRef: RefObject<HTMLDivElement | null>;
  reducedMotion?: boolean;
  parallax?: { x: number; y: number };
}

/**
 * Layer 3 (Full-Container Liquid SVG Membrane) +
 * Layer 4 (Promotional Branding: WELCOME BACK / HELLO, FRIEND) +
 * Layer 5 (Three Clipped 3D Orbital Spheres).
 */
export function LiquidMorphPanel({
  mode,
  desktopPathRef,
  mobilePathRef,
  promoContentRef,
  centralSphereRef,
  oversizedSphereRef,
  smallSphereRef,
  reducedMotion = false,
  parallax = { x: 0, y: 0 },
}: LiquidMorphPanelProps) {
  const isRegister = mode === "register";

  return (
    <div
      data-testid="liquid-morph-panel"
      data-auth-mode={mode}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* LAYER 3A: Desktop Horizontal Liquid SVG Membrane */}
      <svg
        viewBox="0 0 1100 650"
        preserveAspectRatio="none"
        className="absolute inset-0 z-20 hidden h-full w-full md:block"
      >
        <defs>
          <linearGradient id="fitcheck-liquid-grad-desktop" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B2720" />
            <stop offset="48%" stopColor="#123D32" />
            <stop offset="100%" stopColor="#1C5A49" />
          </linearGradient>
          <radialGradient
            id="fitcheck-liquid-glow-desktop"
            cx={isRegister ? "78%" : "22%"}
            cy="24%"
            r="68%"
          >
            <stop offset="0%" stopColor="#6FD4B8" stopOpacity="0.44" />
            <stop offset="65%" stopColor="#1D6351" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#0B2720" stopOpacity="0" />
          </radialGradient>
          <filter id="liquid-membrane-shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow
              dx="0"
              dy="10"
              stdDeviation="16"
              floodColor="#071914"
              floodOpacity="0.34"
            />
          </filter>
        </defs>

        <path
          id="fitcheck-liquid-membrane-path"
          ref={desktopPathRef}
          data-testid="liquid-svg-path-desktop"
          d={isRegister ? DESKTOP_PATHS.registerRest : DESKTOP_PATHS.loginRest}
          fill="url(#fitcheck-liquid-grad-desktop)"
          filter="url(#liquid-membrane-shadow)"
        />
        <use
          href="#fitcheck-liquid-membrane-path"
          fill="url(#fitcheck-liquid-glow-desktop)"
          style={{ mixBlendMode: "screen" }}
        />
      </svg>

      {/* LAYER 3B: Mobile Vertical Liquid SVG Membrane */}
      <svg
        viewBox="0 0 400 760"
        preserveAspectRatio="none"
        className="absolute inset-0 z-20 block h-full w-full md:hidden"
      >
        <defs>
          <linearGradient id="fitcheck-liquid-grad-mobile" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B2720" />
            <stop offset="52%" stopColor="#123D32" />
            <stop offset="100%" stopColor="#1E614E" />
          </linearGradient>
        </defs>
        <path
          ref={mobilePathRef}
          data-testid="liquid-svg-path-mobile"
          d={isRegister ? MOBILE_PATHS.registerRest : MOBILE_PATHS.loginRest}
          fill="url(#fitcheck-liquid-grad-mobile)"
        />
      </svg>

      {/* LAYER 5: Decorative Clipped 3D Orbital Spheres (z-25 sits above liquid wave, behind promo copy) */}
      <div className="absolute inset-0 z-[25] hidden overflow-hidden md:block">
        {/* 1. Medium-sized central orbital sphere near the curved boundary */}
        <OrbitalSphere
          ref={centralSphereRef}
          testId="orbital-sphere-central"
          size={156}
          variant="central"
          reducedMotion={reducedMotion}
          parallaxOffset={parallax}
          className="absolute"
          style={{
            left: "41%",
            top: "52%",
            marginLeft: "-78px",
            marginTop: "-78px",
          }}
        />

        {/* 2. Oversized corner sphere partially clipped by the card boundary */}
        <OrbitalSphere
          ref={oversizedSphereRef}
          testId="orbital-sphere-oversized"
          size={280}
          variant="oversized"
          reducedMotion={reducedMotion}
          parallaxOffset={parallax}
          className="absolute"
          style={{
            left: "-76px",
            bottom: "-98px",
          }}
        />

        {/* 3. Small sphere in opposite bottom corner */}
        <OrbitalSphere
          ref={smallSphereRef}
          testId="orbital-sphere-small"
          size={78}
          variant="small"
          reducedMotion={reducedMotion}
          parallaxOffset={parallax}
          className="absolute"
          style={{
            right: "34px",
            bottom: "28px",
          }}
        />
      </div>

      {/* Compact Mobile Orbital Spheres inside Top Curved Header */}
      <div
        data-testid="mobile-curved-header-spheres"
        className="absolute inset-x-0 top-0 z-[25] h-[200px] overflow-hidden md:hidden"
      >
        <OrbitalSphere
          size={86}
          variant="central"
          reducedMotion={reducedMotion}
          className="absolute -right-4 top-6"
        />
        <OrbitalSphere
          size={130}
          variant="oversized"
          reducedMotion={reducedMotion}
          className="absolute -bottom-16 -left-10 opacity-85"
        />
      </div>

      {/* LAYER 4: Promotional Branding Content over the Evergreen Panel */}
      <div ref={promoContentRef} className="relative z-30 h-full w-full text-white">
        {/* Desktop Left Promo (Sign In mode) / Right Promo (Register mode) */}
        <div className="hidden h-full md:grid md:grid-cols-2">
          {/* LEFT HALF: Active in Sign In */}
          <div
            className={`flex flex-col justify-between p-10 pr-16 transition-opacity duration-200 ${
              !isRegister ? "opacity-100" : "opacity-0"
            }`}
          >
            <div className="-ml-2">
              <Logo variant="lockup" reverse size={32} decorative />
            </div>

            <div className="max-w-[330px] pb-16">
              <p className="text-[11px] font-semibold tracking-[0.22em] text-[#A7F3D0] uppercase">
                Tailored Size Intelligence
              </p>
              <h2 className="mt-2.5 text-[42px] leading-[1.03] font-semibold tracking-[-0.02em] text-white">
                WELCOME BACK
              </h2>
              <p className="mt-3 text-[14px] leading-relaxed text-[#DDEEE9]">
                Pick up right where you left off with your measurements, verified charts, and brand
                fit notes.
              </p>
            </div>

            <div className="h-6" />
          </div>

          {/* RIGHT HALF: Active in Register */}
          <div
            className={`flex flex-col justify-between p-10 pl-20 text-left transition-opacity duration-200 ${
              isRegister ? "opacity-100" : "opacity-0"
            }`}
          >
            <div className="-ml-2">
              <Logo variant="lockup" reverse size={32} decorative />
            </div>

            <div className="max-w-[340px] pb-16">
              <p className="text-[11px] font-semibold tracking-[0.22em] text-[#A7F3D0] uppercase">
                FitCheck Studio Profile
              </p>
              <h2 className="mt-2.5 text-[42px] leading-[1.03] font-semibold tracking-[-0.02em] text-white">
                HELLO, FRIEND
              </h2>
              <p className="mt-3 text-[14px] leading-relaxed text-[#DDEEE9]">
                Save household body dimensions, track what fits across brands, and unlock virtual
                try-on previews.
              </p>
            </div>

            <div className="h-6" />
          </div>
        </div>

        {/* Mobile Compact Evergreen Promo Header */}
        <div className="flex flex-col justify-between px-6 pt-5 pb-12 md:hidden">
          <div className="-ml-1.5">
            <Logo variant="lockup" reverse size={26} decorative />
          </div>
          <div className="mt-3 max-w-[270px]">
            <p className="text-[10px] font-semibold tracking-[0.2em] text-[#A7F3D0] uppercase">
              {isRegister ? "FitCheck Studio Profile" : "Tailored Size Intelligence"}
            </p>
            <h2 className="mt-1 text-[28px] leading-tight font-semibold tracking-[-0.02em] text-white">
              {isRegister ? "HELLO, FRIEND" : "WELCOME BACK"}
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-[#DDEEE9]">
              {isRegister
                ? "Save measurements and known brand sizes."
                : "Sign in to access your fit profiles and saved charts."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
