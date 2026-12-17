import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { AuthMode } from "./authTransition";
import { LiquidMorphPanel } from "./LiquidMorphPanel";

export interface AuthContainerProps {
  mode: AuthMode;
  forgotActive: boolean;
  isTransitioning: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  desktopPathRef: RefObject<SVGPathElement | null>;
  mobilePathRef: RefObject<SVGPathElement | null>;
  promoContentRef: RefObject<HTMLDivElement | null>;
  activeFormWrapRef: RefObject<HTMLDivElement | null>;
  centralSphereRef: RefObject<HTMLDivElement | null>;
  oversizedSphereRef: RefObject<HTMLDivElement | null>;
  smallSphereRef: RefObject<HTMLDivElement | null>;
  reducedMotion: boolean;
  loginSlot: ReactNode;
  registerSlot: ReactNode;
  forgotSlot: ReactNode;
}

/**
 * 1100x650 split-screen container (stacked vertically on mobile) hosting:
 * Layer 1: Base form surface (Home paper/surface ivory in light, charcoal in dark)
 * Layer 2: Independent sign-in and registration forms (only active form focusable)
 * Layer 3-5: Full-container SVG liquid morphing membrane + promo copy + 3D orbital spheres
 */
export function AuthContainer({
  mode,
  forgotActive,
  isTransitioning,
  containerRef,
  desktopPathRef,
  mobilePathRef,
  promoContentRef,
  activeFormWrapRef,
  centralSphereRef,
  oversizedSphereRef,
  smallSphereRef,
  reducedMotion,
  loginSlot,
  registerSlot,
  forgotSlot,
}: AuthContainerProps) {
  const isRegister = mode === "register";
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const rafRef = useRef(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || isTransitioning || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      setParallax({ x: Number((nx * 10).toFixed(1)), y: Number((ny * 8).toFixed(1)) });
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    setParallax({ x: 0, y: 0 });
  };

  return (
    <div
      ref={containerRef}
      data-testid="auth-liquid-container"
      data-auth-mode={mode}
      data-transitioning={isTransitioning ? "true" : "false"}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative w-full max-w-[1100px] overflow-hidden rounded-[24px] border border-[var(--auth-border)] bg-[var(--auth-form-surface)] shadow-[0_28px_72px_rgba(18,61,50,0.16),0_8px_24px_rgba(11,39,32,0.1)] dark:shadow-[0_32px_84px_rgba(0,0,0,0.58)] md:min-h-[650px]"
    >
      {/* LAYER 1-2: Responsive Two-Column Form Base */}
      <div
        ref={activeFormWrapRef}
        className="relative z-10 pt-[198px] md:grid md:min-h-[650px] md:grid-cols-2 md:pt-0"
      >
        {/* LEFT COLUMN: Registration in Register mode */}
        <div
          inert={!isRegister || isTransitioning ? true : undefined}
          aria-hidden={!isRegister}
          className={`flex-col justify-center px-5 pb-8 sm:px-9 md:px-12 md:py-10 md:pr-20 ${
            isRegister ? "flex" : "hidden md:flex md:pointer-events-none md:opacity-0"
          }`}
        >
          {isRegister && (forgotActive ? forgotSlot : registerSlot)}
        </div>

        {/* RIGHT COLUMN: Sign In in Login mode */}
        <div
          inert={isRegister || isTransitioning ? true : undefined}
          aria-hidden={isRegister}
          className={`flex-col justify-center px-5 pb-8 sm:px-9 md:px-12 md:py-10 md:pl-20 ${
            !isRegister ? "flex" : "hidden md:flex md:pointer-events-none md:opacity-0"
          }`}
        >
          {!isRegister && (forgotActive ? forgotSlot : loginSlot)}
        </div>
      </div>

      {/* LAYER 3-5: Animated SVG Liquid Membrane, Promo Copy & Clipped 3D Orbital Spheres */}
      <LiquidMorphPanel
        mode={mode}
        desktopPathRef={desktopPathRef}
        mobilePathRef={mobilePathRef}
        promoContentRef={promoContentRef}
        centralSphereRef={centralSphereRef}
        oversizedSphereRef={oversizedSphereRef}
        smallSphereRef={smallSphereRef}
        reducedMotion={reducedMotion}
        parallax={parallax}
      />
    </div>
  );
}
