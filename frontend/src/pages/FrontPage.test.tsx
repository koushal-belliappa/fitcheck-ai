import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "../lib/theme";
import FrontPage from "./FrontPage";

function renderFrontPage() {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false,
    media: "",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/"]}>
        <FrontPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("FrontPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("renders Fitting Table landing sections, interactive 100cm two-brand demo, SAMPLE labels, and zero placeholders", () => {
    renderFrontPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Same chest. Different tag." })
    ).toBeInTheDocument();

    // Interactive 100 cm Sample Tee A -> M, Sample Tee B -> S switch (keyboard & click)
    expect(
      screen.getByText(/Showing Sample Tee A — Evergreen Cotton Crew: 100 cm chest maps to tag M/)
    ).toBeInTheDocument();

    const teeBRadio = screen.getByRole("radio", { name: /Sample Tee B — Boxy Heavyweight Tee/ });
    fireEvent.click(teeBRadio);
    expect(
      screen.getByText(/Showing Sample Tee B — Boxy Heavyweight Tee: 100 cm chest maps to tag S/)
    ).toBeInTheDocument();

    // Try-on illustration keyboard buttons + required caption
    const originalBtn = screen.getByRole("button", { name: "Original" });
    const previewBtn = screen.getByRole("button", { name: "Preview" });
    fireEvent.click(previewBtn);
    expect(previewBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(originalBtn);
    expect(originalBtn).toHaveAttribute("aria-pressed", "true");

    expect(
      screen.getByText("Visual preview. Your size recommendation comes from the chart.")
    ).toBeInTheDocument();
    expect(screen.getByText(/Sample data is labelled SAMPLE\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("[PLACEHOLDER");
  });

  it("toggles theme and FAQ accordion cleanly", () => {
    renderFrontPage();

    const initialTheme = document.documentElement.dataset.theme;
    const toggleButtons = screen.getAllByRole("button", {
      name: initialTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
    });
    fireEvent.click(toggleButtons[0]!);
    expect(document.documentElement.dataset.theme).not.toBe(initialTheme);

    const photoFaq = screen.getByRole("button", { name: /What happens to my photo\?/ });
    expect(photoFaq).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(photoFaq);
    expect(photoFaq).toHaveAttribute("aria-expanded", "true");
  });
});
