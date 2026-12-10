import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "../lib/theme";
import SignInPage from "./SignInPage";

function renderSignIn(reducedMotion = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reducedMotion && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/signin"]}>
        <SignInPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("SignInPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("renders immediately usable form controls, legal links, and 2D fallback", () => {
    renderSignIn(true);

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute(
      "href",
      "/forgot-password"
    );
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/create-account"
    );
    expect(screen.getByTestId("tshirt-scene-2d")).toBeInTheDocument();
  });

  it("toggles password visibility with accessible state", () => {
    renderSignIn(true);

    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    const toggleBtn = screen.getByRole("button", { name: "Show password" });

    expect(passwordInput.type).toBe("password");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("validates email and password fields before submitting", async () => {
    renderSignIn(true);

    fireEvent.input(screen.getByLabelText("Email"), { target: { value: "invalid" } });
    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
      expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
    });
  });

  it("toggles light and dark theme on the document root", () => {
    renderSignIn(true);
    const initialTheme = document.documentElement.dataset.theme;
    const themeBtn = screen.getByRole("button", {
      name: initialTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
    });

    fireEvent.click(themeBtn);
    expect(document.documentElement.dataset.theme).not.toBe(initialTheme);
  });
});
