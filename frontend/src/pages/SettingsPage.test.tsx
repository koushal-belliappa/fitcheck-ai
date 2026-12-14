import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "../lib/theme";
import { writeSavedLoginHint } from "../lib/savedCredentials";
import { createV1Client, v1Api } from "../lib/v1Api";
import LegalPage from "./LegalPage";
import SettingsPage from "./SettingsPage";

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
    getSampleProducts: mock.getSampleProducts.bind(mock),
    getProduct: mock.getProduct.bind(mock),
    resolveProduct: mock.resolveProduct.bind(mock),
    createManualProduct: mock.createManualProduct.bind(mock),
    scanProductChart: mock.scanProductChart.bind(mock),
    confirmProductChart: mock.confirmProductChart.bind(mock),
    recommendSize: mock.recommendSize.bind(mock),
    getRecommendation: mock.getRecommendation.bind(mock),
    getTryOnCapabilities: mock.getTryOnCapabilities.bind(mock),
    createTryOnJob: mock.createTryOnJob.bind(mock),
    getTryOnJob: mock.getTryOnJob.bind(mock),
    deleteTryOnJob: mock.deleteTryOnJob.bind(mock),
    getStyleFeedback: mock.getStyleFeedback.bind(mock),
    listProfiles: mock.listProfiles.bind(mock),
    createProfile: mock.createProfile.bind(mock),
    updateProfile: mock.updateProfile.bind(mock),
    deleteProfile: mock.deleteProfile.bind(mock),
    getHistory: mock.getHistory.bind(mock),
    getWishlist: mock.getWishlist.bind(mock),
    addWishlist: mock.addWishlist.bind(mock),
    removeWishlist: mock.removeWishlist.bind(mock),
    saveRecommendationFeedback: mock.saveRecommendationFeedback.bind(mock),
    createShare: mock.createShare.bind(mock),
    revokeShare: mock.revokeShare.bind(mock),
    getPublicShare: mock.getPublicShare.bind(mock),
    exportPrivacyData: mock.exportPrivacyData.bind(mock),
    deleteAccount: mock.deleteAccount.bind(mock),
  });
}

function renderSettings(initialEntry = "/settings") {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: true,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/privacy-policy" element={<LegalPage kind="privacy" />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("SettingsPage & PrivacyPolicy", () => {
  beforeEach(() => {
    window.localStorage.clear();
    bindMockApiToSingleton();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows sign-in CTA to guests and allows clearing saved login hint", async () => {
    writeSavedLoginHint({
      identifier: "+15551234567",
      method: "phone",
      hasBrowserCredential: false,
    });
    renderSettings();
    expect(
      await screen.findByRole("heading", { name: "Sign in to edit account settings" })
    ).toBeInTheDocument();
    expect(screen.getByText("+15551234567")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear saved login" }));
    expect(screen.queryByText("+15551234567")).not.toBeInTheDocument();
  });

  it("updates username, DOB, and password in Settings, then navigates to Privacy Policy", async () => {
    await v1Api.register({
      phone: "+15553334444",
      username: "initial_user",
      date_of_birth: "1996-04-12",
      full_name: "Casey Kim",
      password: "OldPassword9!",
    });

    renderSettings();

    expect(
      await screen.findByRole("heading", { name: /Identity & Birthdate/ })
    ).toBeInTheDocument();
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("initial_user");
    expect((screen.getByLabelText("Date of birth (DOB)") as HTMLInputElement).value).toBe(
      "1996-04-12"
    );

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "casey.fit" } });
    fireEvent.change(screen.getByLabelText("Date of birth (DOB)"), {
      target: { value: "1995-10-20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save account details" }));
    expect(await screen.findByText("Account details updated.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPassword9!" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "RotatedSecret9!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "RotatedSecret9!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    await waitFor(() => {
      expect(screen.getByText(/Password changed cleanly/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole("link", { name: "Privacy Policy" })[0]);
    expect(await screen.findByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /2\. Passwords, Google Sign-In/ })
    ).toBeInTheDocument();
  });

  it("allows Google-signed-in account to set an initial local password without current password", async () => {
    await v1Api.googleDemoSignIn({
      email: "google.user@example.com",
      full_name: "Jordan Lee",
      username: "jordan.lee",
      date_of_birth: "1994-03-08",
    });

    renderSettings();

    expect(await screen.findByRole("heading", { name: "Set a password" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "FirstLocalPass9!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "FirstLocalPass9!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText("Local password set. You can now sign in with your password too.")
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Change password" })).toBeInTheDocument();
  });
});
