import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getRecommendedMaxDpr,
  isLowPowerDevice,
  prefersReducedMotion,
  schedule3DActivation,
  supportsWebGL,
} from "../lib/webgl";
import { FitBackground } from "./FitBackground";
import { LinkDemoForm } from "./LinkDemoForm";
import { TShirtScene2D } from "./TShirtScene2D";

const FittingTableScene3D = lazy(() => import("./FittingTableScene3D"));

export interface FrontHeroProps {
  onTrySamples?: () => void;
}

export function FrontHero({ onTrySamples }: FrontHeroProps) {
  const [canRender3D, setCanRender3D] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [yawDeg, setYawDeg] = useState(-14);
  const [paused, setPaused] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const rm = prefersReducedMotion();
    const lp = isLowPowerDevice();
    setLowPower(lp || getRecommendedMaxDpr() <= 1.5);
    setReducedMotion(rm);
    if (rm || lp) return;
    return schedule3DActivation(
      () => {
        if (supportsWebGL()) {
          setCanRender3D(true);
        }
      },
      { includeScroll: true }
    );
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const updateScroll = () => {
      const span = Math.max(360, window.innerHeight * 0.72);
      const next = Math.max(0, Math.min(1, window.scrollY / span));
      setScrollProgress(next);
    };
    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateScroll);
  }, [reducedMotion]);

  const badgeLabel = scrollProgress > 0.55 ? "M" : "M";
  const chestTapeProgress = canRender3D ? 1 : 0.45 + scrollProgress * 0.55;

  return (
    <section
      aria-labelledby="hero-heading"
      className="cutting-table-grid relative overflow-hidden border-b border-[var(--line)] pt-8 pb-10 sm:pt-12 sm:pb-14 lg:py-16"
    >
      <FitBackground variant="hero" scrollProgress={scrollProgress} />

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Buying decision & immediate URL form come first visually and in tab order */}
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-[12px] font-semibold tracking-wide text-[var(--forest)] uppercase">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--marigold)]"
                aria-hidden="true"
              />
              <span>The Fitting Table · T-shirts &amp; tops</span>
            </div>

            <h1
              id="hero-heading"
              className="font-display mt-4 text-[46px] leading-[0.98] font-bold tracking-tight text-[var(--ink)] sm:text-[62px] lg:text-[72px]"
            >
              Same chest. Different tag.
            </h1>

            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-[var(--muted)] sm:text-[18px]">
              Paste a product link to find your size in this brand. We compare the garment chart and
              shopper notes against your measurements before you buy.
            </p>

            <div className="mt-6 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--card-shadow)] sm:p-5">
              <LinkDemoForm variant="hero" onTrySamples={onTrySamples} />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 text-[14px]">
              <Link
                to="/app?guest=1"
                className="inline-flex min-h-[44px] items-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-4 font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
              >
                Continue as guest
              </Link>
              <Link
                to="/signin"
                className="inline-flex min-h-[44px] items-center font-medium text-[var(--muted)] underline underline-offset-4 hover:text-[var(--ink)]"
              >
                Sign in to saved profiles
              </Link>
            </div>
          </div>

          {/* Interactive Tailor Cutting Table 3D stage with guaranteed 2D poster & fallback */}
          <div className="lg:col-span-6">
            <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface-alt)] p-3 shadow-[var(--card-shadow)] sm:p-4">
              <div
                role="img"
                aria-label="Evergreen cotton T-shirt hanging above a tailor cutting table with a curled yellow measuring tape and paper size tag M"
                className="relative h-[280px] w-full overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--paper)] sm:h-[360px]"
              >
                {canRender3D ? (
                  <Suspense fallback={<TShirtScene2D yawDeg={yawDeg} badgeLabel={badgeLabel} />}>
                    <FittingTableScene3D
                      externalYawRad={(yawDeg * Math.PI) / 180}
                      paused={paused}
                      badgeLabel={badgeLabel}
                      scrollProgress={scrollProgress}
                      lowPower={lowPower}
                    />
                  </Suspense>
                ) : (
                  <TShirtScene2D
                    yawDeg={yawDeg}
                    chestTapeProgress={chestTapeProgress}
                    badgeLabel={badgeLabel}
                  />
                )}

                <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
                  <span className="rounded-[8px] border border-[var(--line)] bg-[var(--surface)]/90 px-2.5 py-1 text-[12px] font-semibold text-[var(--ink)]">
                    {canRender3D ? "3D Cutting Table" : "Static 2D preview"}
                  </span>
                </div>
              </div>

              {/* Accessible viewer controls kept strictly outside role="img" */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Garment view controls"
                >
                  <button
                    type="button"
                    onClick={() => setYawDeg((prev) => prev - 20)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                  >
                    Rotate left
                  </button>
                  <button
                    type="button"
                    onClick={() => setYawDeg((prev) => prev + 20)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                  >
                    Rotate right
                  </button>
                  <button
                    type="button"
                    onClick={() => setYawDeg(0)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                  >
                    Reset
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-pressed={paused}
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                >
                  {paused ? "Resume motion" : "Pause"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Visual vertical stitch/tape guide leading straight into Beat 3's 2D ruler */}
        <div className="mt-6 hidden flex-col items-center lg:flex" aria-hidden="true">
          <div className="h-8 w-0.5 bg-[var(--marigold)]" />
          <div className="h-2.5 w-2.5 rounded-full border-2 border-[var(--forest)] bg-[var(--marigold)]" />
        </div>
      </div>
    </section>
  );
}
