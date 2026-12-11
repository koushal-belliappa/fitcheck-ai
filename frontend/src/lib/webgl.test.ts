import { detectSceneCapabilities, getRecommendedMaxDpr } from "./webgl";

describe("detectSceneCapabilities", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("selects 2D fallback when prefers-reduced-motion is reduce", () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const caps = detectSceneCapabilities();
    expect(caps.use2DFallback).toBe(true);
    expect(caps.reason).toBe("reduced-motion");
    expect(caps.reducedMotion).toBe(true);
  });

  it("selects 2D fallback when WebGL is unavailable in jsdom", () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    const caps = detectSceneCapabilities();
    expect(caps.use2DFallback).toBe(true);
    expect(["no-webgl", "low-power"]).toContain(caps.reason);
  });

  it("caps DPR at 1.5 on low-end devices and 2 otherwise", () => {
    const originalCores = navigator.hardwareConcurrency;
    Object.defineProperty(navigator, "hardwareConcurrency", {
      configurable: true,
      value: 2,
    });
    expect(getRecommendedMaxDpr()).toBe(1.5);

    Object.defineProperty(navigator, "hardwareConcurrency", {
      configurable: true,
      value: 8,
    });
    expect(getRecommendedMaxDpr()).toBe(2);

    Object.defineProperty(navigator, "hardwareConcurrency", {
      configurable: true,
      value: originalCores,
    });
  });
});
