import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "../lib/theme";
import { createV1Client, v1Api } from "../lib/v1Api";
import AppHomePage from "./AppHomePage";
import PersonalToolsPage from "./PersonalToolsPage";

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

function renderTools(initialEntry = "/tools") {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: true,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/tools" element={<PersonalToolsPage />} />
          <Route path="/app" element={<AppHomePage />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("PersonalToolsPage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    bindMockApiToSingleton();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows sign-in card for guests cleanly without flashing private forms", async () => {
    renderTools();
    expect(
      await screen.findByRole("heading", { name: "Sign in to access saved tools" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Saved Profiles/ })).not.toBeInTheDocument();
  });

  it("creates, edits, converts units on profiles, logs feedback with area, compares, and clears on Sign out", async () => {
    await v1Api.register("tools-tester@example.com", "strongpassword123");
    await v1Api.recommendSize({
      product_id: "sample-tee-a",
      measurements: { chest: 100 },
      unit: "cm",
      preference: "regular",
    });
    await v1Api.recommendSize({
      product_id: "sample-tee-b",
      measurements: { chest: 100 },
      unit: "cm",
      preference: "regular",
    });
    await v1Api.addWishlist("sample-tee-a");

    renderTools();

    expect(await screen.findByRole("heading", { name: /Saved Profiles/ })).toBeInTheDocument();

    // Unit conversion in profile form & create profile
    const chestInput = screen.getByLabelText(/Chest \(/) as HTMLInputElement;
    expect(chestInput.value).toBe("100");
    fireEvent.change(screen.getByLabelText("Profile unit"), { target: { value: "in" } });
    expect(chestInput.value).toBe("39.4");
    fireEvent.change(screen.getByLabelText("Profile unit"), { target: { value: "cm" } });
    expect(chestInput.value).toBe("100");

    fireEvent.change(screen.getByLabelText("Profile name"), { target: { value: "Dad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "Dad" })).toBeInTheDocument();

    // Edit saved profile
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Profile name"), { target: { value: "Dad Updated" } });
    fireEvent.click(screen.getByRole("button", { name: "Update profile" }));
    expect(await screen.findByRole("heading", { name: "Dad Updated" })).toBeInTheDocument();

    // Select Shoulders feedback area and save "Just right"
    const areaSelect = screen.getAllByLabelText(/Fit feedback area/)[0];
    fireEvent.change(areaSelect, { target: { value: "shoulders" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Just right" })[0]);
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Just right" })[0]).toHaveClass(
        "text-[var(--forest)]"
      );
    });

    // Side-by-side compare
    fireEvent.click(screen.getAllByRole("button", { name: "Compare sizes" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Compare sizes" })[0]);
    expect(
      await screen.findByRole("heading", { name: "Compare sizes — Side-by-Side" })
    ).toBeInTheDocument();

    // Wishlist visible
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      "/app?sample=sample-tee-a"
    );

    // Account & Password: change password while signed in
    expect(screen.getByRole("heading", { name: /Account & Password/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "strongpassword123" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "UpdatedPass99!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Mismatch99!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("New passwords do not match.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "UpdatedPass99!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(
      await screen.findByText("Password updated. Other active sessions were signed out.")
    ).toBeInTheDocument();

    // Header Sign out immediately transitions PersonalToolsPage back to guest state
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByRole("heading", { name: "Sign in to access saved tools" })
    ).toBeInTheDocument();
  });
});
