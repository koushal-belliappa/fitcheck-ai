import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { externalAuthRedirect } from "../lib/savedCredentials";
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
    updateAccount: mock.updateAccount.bind(mock),
    getGoogleStartUrl: mock.getGoogleStartUrl.bind(mock),
    googleDemoSignIn: mock.googleDemoSignIn.bind(mock),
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

describe("SignInPage — Liquid Morphing Fitting Table Auth Experience", () => {
  beforeEach(() => {
    localStorage.clear();
    bindMockApiToSingleton();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.remove("dark", "theme-crossfade", "theme-switching");
    delete document.documentElement.dataset.inkTransition;
  });

  it("renders WELCOME BACK promo, phone-first Step 1, Continue with Google, orbital spheres, SVG liquid panel, and Continue as guest", async () => {
    window.localStorage.setItem(
      "fitcheck.saved_login_v1",
      JSON.stringify({ method: "email", identifier: "legacy@example.com", savedAt: "2026-01-01" })
    );
    renderSignIn(true);
    await waitFor(() => {
      expect(window.localStorage.getItem("fitcheck.saved_login_v1")).toBeNull();
    });

    expect(screen.getByTestId("auth-liquid-container")).toBeInTheDocument();
    expect(screen.getByTestId("liquid-morph-panel")).toHaveAttribute("data-auth-mode", "login");
    expect(screen.getByTestId("orbital-sphere-central")).toBeInTheDocument();
    expect(screen.getByTestId("orbital-sphere-oversized")).toBeInTheDocument();
    expect(screen.getByTestId("orbital-sphere-small")).toBeInTheDocument();

    expect(screen.getAllByText("WELCOME BACK").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Phone number")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy-policy"
    );
  });

  it("advances from phone number to Password step, toggles password visibility, and remembers saved login hint", async () => {
    await v1Api.register({
      full_name: "Priya Sharma",
      username: "priya.fit",
      date_of_birth: "1996-06-15",
      phone: "+15553334444",
      password: "OldPassword9!",
    });
    await v1Api.logout();

    renderSignIn(true);

    fireEvent.input(screen.getByLabelText("Phone number"), {
      target: { value: "+1 555-333-4444" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const passwordInput = (await screen.findByLabelText("Password")) as HTMLInputElement;
    expect(screen.getByLabelText("Save login password")).toBeChecked();
    expect(screen.getByRole("button", { name: "Forgot password?" })).toBeEnabled();

    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    expect(passwordInput.type).toBe("password");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.input(passwordInput, { target: { value: "OldPassword9!" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      const saved = window.localStorage.getItem("fitcheck.saved_login_v2");
      expect(saved).toContain("+1 555-333-4444");
      expect(saved).not.toContain("OldPassword9!");
    });
  });

  it("morphs cleanly between Sign in and Create account, preserves phone/email, includes username and DOB, and manages focus", async () => {
    renderSignIn(true);

    fireEvent.input(screen.getByLabelText("Phone number"), {
      target: { value: "+1 555 234 5678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const regHeading = await screen.findByRole("heading", { name: "Create account" });
    await waitFor(() => {
      expect(regHeading).toHaveFocus();
    });

    expect(screen.getAllByText("HELLO, FRIEND").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("liquid-morph-panel")).toHaveAttribute("data-auth-mode", "register");
    expect((screen.getByLabelText("Phone number") as HTMLInputElement).value).toBe(
      "+1 555 234 5678"
    );
    expect(screen.getByLabelText("Username")).toBeEnabled();
    expect(screen.getByLabelText("Date of birth")).toBeEnabled();
    expect(screen.getByLabelText("Full name")).toBeEnabled();
    expect(screen.getByLabelText("Save login password on this device")).toBeChecked();

    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "StrongPass99!" } });
    expect(screen.getByTestId("password-strength-label")).toHaveTextContent(/Strong/i);

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const loginHeading = await screen.findByRole("heading", { name: "Sign in" });
    await waitFor(() => {
      expect(loginHeading).toHaveFocus();
    });
    expect((screen.getByLabelText("Phone number") as HTMLInputElement).value).toBe(
      "+1 555 234 5678"
    );

    // Toggle to email channel cleanly
    fireEvent.click(screen.getByRole("button", { name: "Use email instead" }));
    fireEvent.input(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Create account" });
    expect((screen.getByLabelText("Email address") as HTMLInputElement).value).toBe(
      "alex@example.com"
    );
  });

  it("keeps typed phone mounted across theme switch and supports View Transition", () => {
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

    const phoneInput = screen.getByLabelText("Phone number") as HTMLInputElement;
    fireEvent.input(phoneInput, { target: { value: "+1 555" } });

    const themeBtn = screen.getByRole("button", { name: "Switch to dark mode" });
    fireEvent.click(themeBtn);

    expect(startVtSpy).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("fitcheck-theme")).toBe("dark");
    expect(screen.getByLabelText("Phone number")).toBe(phoneInput);

    fireEvent.input(phoneInput, { target: { value: "+1 555 987 6543" } });
    expect(phoneInput.value).toBe("+1 555 987 6543");
  });

  it("supports Continue with Google demo onboarding with username and DOB completion", async () => {
    renderSignIn(true);

    const googleBtn = await screen.findByRole("button", { name: "Continue with Google" });
    fireEvent.click(googleBtn);

    expect(await screen.findByText("Google OAuth Sandbox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue as demo Google user" }));

    expect(await screen.findByRole("heading", { name: "Finish your profile" })).toBeInTheDocument();
    fireEvent.input(screen.getByLabelText("Username"), { target: { value: "google_sam" } });
    fireEvent.input(screen.getByLabelText("Date of birth"), { target: { value: "1997-02-14" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));

    await waitFor(async () => {
      const s = await v1Api.getSession();
      expect(s.user.username).toBe("google_sam");
      expect(s.user.date_of_birth).toBe("1997-02-14");
    });
  });

  it("shows explicit Google OAuth setup guidance when unconfigured and launches OAuth when configured", async () => {
    const getSessSpy = vi.spyOn(v1Api, "getSession").mockResolvedValue({
      authenticated: false,
      user: { id: "sess-g", email: null, display_name: "Guest", is_guest: true },
      csrf_token: "csrf-g",
      google_signin_mode: "unconfigured",
      google_client_configured: false,
    });

    renderSignIn(true);
    const googleBtn = await screen.findByRole("button", { name: "Continue with Google" });
    await waitFor(() => {
      expect(getSessSpy).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(googleBtn);
    expect(
      await screen.findByRole("heading", { name: "Connect your Google OAuth app" })
    ).toBeInTheDocument();
    expect(screen.getByText(/\/api\/v1\/auth\/google\/callback/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue as demo Google user" })).toBeNull();

    cleanup();
    getSessSpy.mockResolvedValue({
      authenticated: false,
      user: { id: "sess-g2", email: null, display_name: "Guest", is_guest: true },
      csrf_token: "csrf-g2",
      google_signin_mode: "oauth",
      google_client_configured: true,
    });
    const startSpy = vi.spyOn(v1Api, "getGoogleStartUrl");
    const assignSpy = vi.spyOn(externalAuthRedirect, "assign").mockImplementation(() => {});

    renderSignIn(true);
    const oauthBtn = await screen.findByRole("button", { name: "Continue with Google" });
    await waitFor(() => {
      expect(getSessSpy).toHaveBeenCalledTimes(2);
    });
    fireEvent.click(oauthBtn);
    expect(startSpy).toHaveBeenCalledWith("/signin?next=%2Fapp");
    expect(assignSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/google/start?return_to=")
    );
  });

  it("validates phone step, handles guest error, and supports forgot-password OTP reset", async () => {
    await v1Api.register({
      full_name: "Priya Sharma",
      username: "priya.sharma",
      date_of_birth: "1996-06-15",
      phone: "+15553334444",
      password: "OldPassword9!",
    });
    await v1Api.logout();

    renderSignIn(true);

    // Invalid phone number on Step 1
    fireEvent.input(screen.getByLabelText("Phone number"), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("Enter a valid phone number (7–15 digits, optional + country code).")
    ).toBeInTheDocument();

    // Guest error surface check
    const getSessSpy = vi
      .spyOn(v1Api, "getSession")
      .mockRejectedValueOnce(new Error("Backend unreachable"));
    fireEvent.click(screen.getByRole("button", { name: "Continue as guest" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Backend unreachable");
    });
    getSessSpy.mockRestore();

    // Valid phone -> Step 2 -> Forgot password OTP -> reset password -> back to Step 2 Password
    fireEvent.input(screen.getByLabelText("Phone number"), {
      target: { value: "+1 555-333-4444" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByLabelText("Password")).toBeInTheDocument();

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

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "ResetSuccess99!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "ResetSuccess99!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByText("Password updated. You can now sign in with your new password.")
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });
});

describe("App /login alias routing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("supports /login directly via SignInPage", async () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.history.pushState({}, "", "/login");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});
