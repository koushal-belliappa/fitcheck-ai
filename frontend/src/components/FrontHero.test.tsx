import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FrontHero } from "./FrontHero";

describe("FrontHero", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Fitting Table hero headline, immediate URL form, CTAs, and 2D fallback when WebGL is unavailable", () => {
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: "",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    render(
      <MemoryRouter>
        <FrontHero />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Same chest. Different tag." })
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste a link from a shopping site")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find my size" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try two sample tees" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue as guest" })).toHaveAttribute(
      "href",
      "/app?guest=1"
    );
    expect(screen.getByTestId("tshirt-scene-2d")).toBeInTheDocument();
    expect(screen.getByText("Static 2D preview")).toBeInTheDocument();

    // Viewer rotation controls operate outside role="img" in 2D fallback too
    const rotateLeft = screen.getByRole("button", { name: "Rotate left" });
    const resetBtn = screen.getByRole("button", { name: "Reset" });
    const pauseBtn = screen.getByRole("button", { name: "Pause" });
    fireEvent.click(rotateLeft);
    fireEvent.click(resetBtn);
    fireEvent.click(pauseBtn);
    expect(screen.getByRole("button", { name: "Resume motion" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("stays on static 2D fallback when prefers-reduced-motion is enabled", () => {
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(
      <MemoryRouter>
        <FrontHero />
      </MemoryRouter>
    );

    expect(screen.getByTestId("tshirt-scene-2d")).toBeInTheDocument();
    expect(screen.queryByTestId("hero-scene-3d")).not.toBeInTheDocument();
  });
});
