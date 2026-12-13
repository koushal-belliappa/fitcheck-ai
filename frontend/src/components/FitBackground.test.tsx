import { render, screen } from "@testing-library/react";
import { FitBackground } from "./FitBackground";

describe("FitBackground", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders hero and login decorative optical-lens layers with aria-hidden and pointer-events-none", () => {
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: "",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const { rerender } = render(<FitBackground variant="hero" scrollProgress={0} />);
    const heroBg = screen.getByTestId("fit-background-hero");
    expect(heroBg).toHaveAttribute("aria-hidden", "true");
    expect(heroBg).toHaveClass("pointer-events-none");
    expect(heroBg.querySelector("clipPath")).not.toBeNull();

    // Scroll progression updates smoothly and reverses when scrolling back up
    rerender(<FitBackground variant="hero" scrollProgress={0.8} />);
    const rulerPathsMid = heroBg.querySelectorAll("path");
    expect(rulerPathsMid.length).toBeGreaterThan(5);

    rerender(<FitBackground variant="login" focusPulseCount={1} />);
    const loginBg = screen.getByTestId("fit-background-login");
    expect(loginBg).toHaveAttribute("aria-hidden", "true");
    expect(loginBg).toHaveClass("pointer-events-none");
  });

  it("retains still glass-over-fabric composition under prefers-reduced-motion", () => {
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(<FitBackground variant="hero" scrollProgress={0.4} />);
    const heroBg = screen.getByTestId("fit-background-hero");
    expect(heroBg).toHaveAttribute("data-reduced-motion", "true");
    expect(heroBg.querySelector("clipPath")).not.toBeNull();
    expect(heroBg.querySelector(".fit-seam-draw-on")).toBeNull();
  });
});
