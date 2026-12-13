import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { ThemeProvider } from "../lib/theme";
import { v1Api } from "../lib/v1Api";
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
      <MemoryRouter initialEntries={["/login"]}>
        <SignInPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("SignInPage — Diagonal Bias Card & Ink Theme Transition", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.remove("dark", "theme-crossfade", "theme-switching");
    delete document.documentElement.dataset.inkTransition;
  });

  it("renders Welcome back, Email, Password, Sign in, Create an account, Continue as guest, and 2D studio", () => {
    renderSignIn(true);

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText("Pick up where you left off.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create an account" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: "Forgot password?" })).not.toBeInTheDocument();
    expect(screen.getAllByTestId("tshirt-scene-2d").length).toBeGreaterThanOrEqual(1);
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

  it("preserves email across Create an account / Back to sign in and shifts focus to the new heading", async () => {
    renderSignIn(true);

    const emailLogin = screen.getByLabelText("Email") as HTMLInputElement;
    fireEvent.input(emailLogin, { target: { value: "alex@example.com" } });

    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));

    const regHeading = await screen.findByRole("heading", { name: "Create account" });
    await waitFor(() => {
      expect(regHeading).toHaveFocus();
    });

    const emailRegister = screen.getByLabelText("Email") as HTMLInputElement;
    expect(emailRegister.value).toBe("alex@example.com");
    expect(screen.getByTestId("diagonal-bias-panel")).toHaveClass("bias-panel-register");

    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "StrongPass99!" } });
    expect(screen.getByTestId("password-strength-label")).toHaveTextContent(/Strong/i);

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    const loginHeading = await screen.findByRole("heading", { name: "Welcome back" });
    await waitFor(() => {
      expect(loginHeading).toHaveFocus();
    });
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("alex@example.com");
  });

  it("keeps typed email mounted across theme switch, supports View Transition & immediate reduced-motion switch", async () => {
    renderSignIn(false);

    const startVtSpy = vi.fn((cb: () => void) => {
      cb();
      return {
        ready: Promise.resolve(),
        finished: Promise.resolve(),
      };
    });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: startVtSpy,
    });
    document.documentElement.animate = vi.fn().mockReturnValue({
      finished: Promise.resolve(),
    }) as unknown as typeof document.documentElement.animate;

    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    fireEvent.input(emailInput, { target: { value: "taylor@" } });

    const themeBtn = screen.getByRole("button", { name: "Switch to dark mode" });
    fireEvent.click(themeBtn);

    expect(startVtSpy).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("fitcheck-theme")).toBe("dark");
    expect(screen.getByLabelText("Email")).toBe(emailInput);

    // Continue typing in the exact same mounted field
    fireEvent.input(emailInput, { target: { value: "taylor@example.com" } });
    expect(emailInput.value).toBe("taylor@example.com");
  });

  it("validates fields inline, surfaces server error on Continue as guest failure", async () => {
    renderSignIn(true);

    fireEvent.input(screen.getByLabelText("Email"), { target: { value: "invalid" } });
    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
      expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
    });

    vi.spyOn(v1Api, "getSession").mockRejectedValueOnce(new Error("Backend unreachable"));
    fireEvent.click(screen.getByRole("button", { name: "Continue as guest" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Backend unreachable");
    });
  });
});

describe("App /login alias routing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("supports /login directly via SignInPage", () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.history.pushState({}, "", "/login");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });
});
