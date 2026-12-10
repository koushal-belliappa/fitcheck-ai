import { detectSceneCapabilities } from "./webgl";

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
    expect(caps).toEqual({
      use2DFallback: true,
      reason: "reduced-motion",
      reducedMotion: true,
    });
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
});
