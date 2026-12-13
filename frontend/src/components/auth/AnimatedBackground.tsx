import { useEffect, useRef } from "react";

export interface AnimatedBackgroundProps {
  reducedMotion?: boolean;
}

export function AnimatedBackground({ reducedMotion = false }: AnimatedBackgroundProps) {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reducedMotion || typeof window === "undefined") return;
    const node = layerRef.current;
    if (!node) return;

    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const nx = (e.clientX / window.innerWidth - 0.5) * 2;
        const ny = (e.clientY / window.innerHeight - 0.5) * 2;
        node.style.setProperty("--bg-px", `${(nx * 18).toFixed(1)}px`);
        node.style.setProperty("--bg-py", `${(ny * 14).toFixed(1)}px`);
      });
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <div
      ref={layerRef}
      data-testid="auth-animated-background"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{
        background: "linear-gradient(135deg, #082653 0%, #0E3572 48%, #174DA1 100%)",
      }}
    >
      {/* Subtle atmospheric royal-blue depth glow */}
      <div
        className="absolute -top-32 left-[-10%] h-[58vw] max-h-[680px] w-[58vw] max-w-[680px] rounded-full opacity-35"
        style={{
          background:
            "radial-gradient(circle, rgba(67, 136, 232, 0.34) 0%, rgba(23, 77, 161, 0.08) 55%, transparent 72%)",
          transform: "translate3d(calc(var(--bg-px, 0px) * 0.7), calc(var(--bg-py, 0px) * 0.7), 0)",
        }}
      />

      {/* Oversized translucent ambient circles */}
      <div
        className="auth-bg-halo-a absolute -bottom-44 -left-24 h-[540px] w-[540px] rounded-full border border-white/[0.06] bg-white/[0.025]"
        style={{
          marginLeft: "calc(var(--bg-px, 0px) * -0.55)",
          marginBottom: "calc(var(--bg-py, 0px) * -0.55)",
        }}
      />

      <div
        className="auth-bg-halo-b absolute top-[-18%] right-[-8%] h-[620px] w-[620px] rounded-full border border-[#8DBEFF]/10"
        style={{
          background:
            "radial-gradient(circle at 35% 35%, rgba(141, 190, 255, 0.14) 0%, rgba(32, 93, 184, 0.04) 60%, transparent 75%)",
          marginRight: "calc(var(--bg-px, 0px) * 0.65)",
          marginTop: "calc(var(--bg-py, 0px) * 0.65)",
        }}
      />

      <div
        className="absolute bottom-[-12%] right-[16%] h-[360px] w-[360px] rounded-full border border-white/[0.05] bg-[#4388E8]/[0.06]"
        style={{
          transform:
            "translate3d(calc(var(--bg-px, 0px) * 0.35), calc(var(--bg-py, 0px) * 0.35), 0)",
        }}
      />
    </div>
  );
}
