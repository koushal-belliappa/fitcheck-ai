import { forwardRef, type CSSProperties } from "react";

export interface OrbitalSphereProps {
  size: number;
  variant?: "central" | "oversized" | "small";
  className?: string;
  style?: CSSProperties;
  reducedMotion?: boolean;
  parallaxOffset?: { x: number; y: number };
  testId?: string;
}

/**
 * Photorealistic 3D royal-blue orbital sphere with specular lighting,
 * latitude/longitude geodesic grid curves, Fresnel rim glow, and soft shadow.
 */
export const OrbitalSphere = forwardRef<HTMLDivElement, OrbitalSphereProps>(function OrbitalSphere(
  {
    size,
    variant = "central",
    className = "",
    style,
    reducedMotion = false,
    parallaxOffset = { x: 0, y: 0 },
    testId,
  },
  ref
) {
  const uid = `${variant}-${size}`;
  const factor = variant === "central" ? 1 : variant === "oversized" ? 0.55 : 1.25;
  const tx = parallaxOffset.x * factor;
  const ty = parallaxOffset.y * factor;

  return (
    <div
      ref={ref}
      data-testid={testId}
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        ...style,
      }}
      className={`pointer-events-none select-none will-change-transform ${className}`}
    >
      <div
        className={
          !reducedMotion ? "sphere-idle-float relative h-full w-full" : "relative h-full w-full"
        }
        style={{
          animationDelay: variant === "oversized" ? "-2.2s" : variant === "small" ? "-4.1s" : "0s",
        }}
      >
        {/* Outer atmospheric contact / ambient shadow */}
        <div
          className="absolute inset-[6%] rounded-full"
          style={{
            transform: `translate3d(${tx * 0.4}px, ${ty * 0.4 + Math.max(8, size * 0.08)}px, 0) scale(0.95)`,
            background:
              "radial-gradient(circle, rgba(7, 25, 20, 0.52) 0%, rgba(7, 25, 20, 0.16) 58%, transparent 76%)",
            filter: `blur(${Math.max(8, Math.round(size * 0.08))}px)`,
          }}
        />

        {/* Core 3D shaded evergreen-mint sphere body */}
        <div
          className="relative h-full w-full overflow-hidden rounded-full"
          style={{
            transform: `translate3d(${tx}px, ${ty}px, 0)`,
            background:
              "radial-gradient(circle at 31% 26%, #E3F9F1 0%, #8FE3C8 14%, #3D9B7E 40%, #1C5849 66%, #123D32 86%, #0B2720 100%)",
            boxShadow:
              "inset -14px -18px 34px rgba(7, 25, 20, 0.65), inset 10px 10px 24px rgba(221, 238, 233, 0.35), 0 18px 36px rgba(7, 25, 20, 0.34)",
          }}
        >
          {/* Soft secondary subsurface bounce highlight */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "radial-gradient(circle at 76% 80%, rgba(167, 243, 208, 0.34) 0%, transparent 45%)",
            }}
          />

          {/* Crisp 3D latitude and longitude orbital wireframe arcs */}
          <svg
            viewBox="0 0 200 200"
            className="sphere-orbit-svg absolute inset-0 h-full w-full"
            style={{ opacity: variant === "oversized" ? 0.34 : 0.44 }}
          >
            <defs>
              <radialGradient id={`rim-${uid}`} cx="32%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                <stop offset="55%" stopColor="#8FE3C8" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#123D32" stopOpacity="0.06" />
              </radialGradient>
            </defs>

            <g transform="rotate(-22 100 100)" fill="none" stroke={`url(#rim-${uid})`}>
              {/* Latitude parallels */}
              <ellipse cx="100" cy="48" rx="68" ry="18" strokeWidth="1.05" />
              <ellipse cx="100" cy="74" rx="90" ry="25" strokeWidth="1.15" />
              <ellipse cx="100" cy="100" rx="99" ry="30" strokeWidth="1.35" />
              <ellipse cx="100" cy="126" rx="90" ry="25" strokeWidth="1.15" />
              <ellipse cx="100" cy="152" rx="68" ry="18" strokeWidth="1.05" />

              {/* Longitude meridians */}
              <ellipse cx="100" cy="100" rx="28" ry="99" strokeWidth="1.15" />
              <ellipse cx="100" cy="100" rx="64" ry="99" strokeWidth="1.1" />
              <ellipse cx="100" cy="100" rx="88" ry="99" strokeWidth="0.95" strokeDasharray="4 4" />
              <line x1="100" y1="1" x2="100" y2="199" strokeWidth="1.05" />
            </g>

            {/* Diagonal atmospheric orbital satellite ring trace */}
            <ellipse
              cx="100"
              cy="100"
              rx="97"
              ry="22"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.32"
              strokeWidth="1.2"
              transform="rotate(28 100 100)"
            />
          </svg>

          {/* Primary glass specular highlight spot */}
          <div
            className="absolute top-[11%] left-[15%] h-[26%] w-[34%] rotate-[-24deg] rounded-full"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(255, 255, 255, 0.78) 0%, rgba(255, 255, 255, 0.16) 55%, transparent 80%)",
              filter: "blur(2px)",
            }}
          />

          {/* Crisp rim light contour */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              boxShadow: "inset 1.5px 1.5px 3px rgba(255, 255, 255, 0.48)",
            }}
          />
        </div>
      </div>
    </div>
  );
});
