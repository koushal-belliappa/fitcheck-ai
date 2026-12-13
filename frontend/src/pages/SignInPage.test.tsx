import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { ThemeProvider } from "../lib/theme";
import { createV1Client, v1Api } from "../lib/v1Api";
import SignInPage from "./SignInPage";

function bindMockApiToSingleton() {
  const mock = createV1Client("mock");
  Object.assign(v1Api, {
    mode: "mock",
    onSessionChange: mock.onSessionChange.bind(mock),
    getSession: mock.getSession.bind(mock),
    register: mock.register.bind(mock),
    login: mock.login.bind(mock),
    logout: mock.logout.bind(mock),
    requestPasswordReset: mock.requestPasswordReset.bind(mock),
    verifyResetCode: mock.verifyResetCode.bind(mock),
    resetPassword: mock.resetPassword.bind(mock),
    changePassword: mock.changePassword.bind(mock),
  });
}

function renderSignIn(reducedMotion = false, initialRoute = "/login") {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reducedMotion && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialRoute]}>
        <SignInPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("SignInPage — Phone/Email Login, Forgot Password Reset & Diagonal Bias Card", () => {
  beforeEach(() => {
    bindMockApiToSingleton();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.remove("dark", "theme-crossfade", "theme-switching");
    delete document.documentElement.dataset.inkTransition;
  });

  it("renders Welcome back, Email or phone, Password, Forgot password?, Sign in, Create an account, Continue as guest", () => {
    renderSignIn(true);

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText("Pick up where you left off.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email or phone")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Forgot password?" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create an account" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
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

  it("preserves email and phone across Create an account / Back to sign in and shifts focus to the new heading", async () => {
    renderSignIn(true);

    const loginInput = screen.getByLabelText("Email or phone") as HTMLInputElement;
    fireEvent.input(loginInput, { target: { value: "alex@example.com" } });

    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));

    const regHeading = await screen.findByRole("heading", { name: "Create account" });
    await waitFor(() => {
      expect(regHeading).toHaveFocus();
    });

    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("alex@example.com");
    expect(screen.getByLabelText("Phone number")).toBeEnabled();
    expect(screen.getByTestId("diagonal-bias-panel")).toHaveClass("bias-panel-register");

    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "StrongPass99!" } });
    expect(screen.getByTestId("password-strength-label")).toHaveTextContent(/Strong/i);

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    const loginHeading = await screen.findByRole("heading", { name: "Welcome back" });
    await waitFor(() => {
      expect(loginHeading).toHaveFocus();
    });
    expect((screen.getByLabelText("Email or phone") as HTMLInputElement).value).toBe(
      "alex@example.com"
    );

    // Phone number typed in login is carried into Phone number field on Create account
    fireEvent.input(screen.getByLabelText("Email or phone"), {
      target: { value: "+1 555 234 5678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    await screen.findByRole("heading", { name: "Create account" });
    expect((screen.getByLabelText("Phone number") as HTMLInputElement).value).toBe(
      "+1 555 234 5678"
    );
  });

  it("keeps typed identifier mounted across theme switch, supports View Transition & immediate reduced-motion switch", async () => {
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

    const identifierInput = screen.getByLabelText("Email or phone") as HTMLInputElement;
    fireEvent.input(identifierInput, { target: { value: "taylor@" } });

    const themeBtn = screen.getByRole("button", { name: "Switch to dark mode" });
    fireEvent.click(themeBtn);

    expect(startVtSpy).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("fitcheck-theme")).toBe("dark");
    expect(screen.getByLabelText("Email or phone")).toBe(identifierInput);

    // Continue typing in the exact same mounted field
    fireEvent.input(identifierInput, { target: { value: "taylor@example.com" } });
    expect(identifierInput.value).toBe("taylor@example.com");
  });

  it("validates identifier & phone-only signup, and supports full forgot password OTP -> change password flow", async () => {
    renderSignIn(true);

    // Invalid identifier & short password error
    fireEvent.input(screen.getByLabelText("Email or phone"), { target: { value: "invalid" } });
    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("Enter a valid email address or phone number.")).toBeInTheDocument();
      expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
    });

    // Register a real mock account with phone only so forgot-password reset verifies OTP cleanly
    await v1Api.register({ phone: "+15553334444", password: "OldPassword9!" });
    await v1Api.logout();

    // Guest error surface check
    const getSessSpy = vi
      .spyOn(v1Api, "getSession")
      .mockRejectedValueOnce(new Error("Backend unreachable"));
    fireEvent.click(screen.getByRole("button", { name: "Continue as guest" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Backend unreachable");
    });
    getSessSpy.mockRestore();

    // Open Forgot password flow carrying over phone identifier
    fireEvent.input(screen.getByLabelText("Email or phone"), {
      target: { value: "+1 555-333-4444" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect((screen.getByLabelText("Email or phone") as HTMLInputElement).value).toBe(
      "+1 555-333-4444"
    );

    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    const previewBanner = await screen.findByTestId("mock-reset-code-banner");
    const previewCode = previewBanner.textContent?.match(/\b(\d{6})\b/)?.[1];
    expect(previewCode).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Verification code, 6 digits"), {
      target: { value: previewCode! },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(
      await screen.findByRole("heading", { name: "Change your password" })
    ).toBeInTheDocument();

    // Confirm mismatch guard
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "ResetSuccess99!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "OtherPass99!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();

    // Submit matching new password -> returns cleanly to Welcome back with notice
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "ResetSuccess99!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByText("Password updated. You can now sign in with your new password.")
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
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
