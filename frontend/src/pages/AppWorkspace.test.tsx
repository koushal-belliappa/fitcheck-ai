import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "../lib/theme";
import { createV1Client, v1Api } from "../lib/v1Api";
import { encodeImportHashPayload } from "../lib/browserImport";
import AppHomePage from "./AppHomePage";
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
    getSampleProducts: mock.getSampleProducts.bind(mock),
    getProduct: mock.getProduct.bind(mock),
    resolveProduct: mock.resolveProduct.bind(mock),
    importProductPage: mock.importProductPage.bind(mock),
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

function renderWorkspace(initialEntry = "/app") {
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
          <Route path="/app" element={<AppHomePage />} />
          <Route path="/signin" element={<SignInPage />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("AppHomePage end-to-end flows", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.location.hash = "";
    bindMockApiToSingleton();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("handles unit switching, evidence display, wishlist persistence gating, and login return", async () => {
    renderWorkspace("/app?sample=sample-tee-a&chest=100");

    await waitFor(() => {
      expect(screen.getByText(/Sample Tee A — Evergreen Cotton Crew/)).toBeInTheDocument();
    });

    // Unit switch cm <-> in preserves underlying number cleanly
    const chestInput = screen.getByLabelText(/Chest circumference/) as HTMLInputElement;
    expect(chestInput.value).toBe("100");
    fireEvent.click(screen.getByRole("button", { name: /^in$/ }));
    expect(chestInput.value).toBe("39.4");
    fireEvent.click(screen.getByRole("button", { name: /^cm$/ }));
    expect(chestInput.value).toBe("100");

    // Calculate recommendation & inspect evidence sources
    fireEvent.click(screen.getByRole("button", { name: "Calculate my size" }));
    await waitFor(() => {
      expect(screen.getByTestId("recommended-size-badge")).toHaveTextContent("M");
    });
    expect(
      screen.getByText(/Body chart \(cm, circumference, normalized 97–101 cm chest\): M covers/)
    ).toBeInTheDocument();

    // Liquid capsule preference switch -> Relaxed also widens the waist silhouette
    const relaxedRadio = screen.getByRole("radio", { name: /Relaxed/ });
    fireEvent.click(relaxedRadio);
    expect(relaxedRadio).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("fit-waist-outline")).toHaveAttribute(
      "data-fit-preference",
      "relaxed"
    );

    // Wishlist button DOES NOT mark Saved while guest; instead shows sign-in prompt
    const wishBtn = screen.getByRole("button", { name: "Save item to wishlist" });
    fireEvent.click(wishBtn);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sign in & return here" })).toBeInTheDocument();
    });
    expect(wishBtn).toHaveAttribute("aria-pressed", "false");

    // Navigate to Sign in, register, and verify return restores workspace inputs & wishlist now persists
    fireEvent.click(screen.getByRole("link", { name: "Sign in & return here" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    const regHeading = await screen.findByRole("heading", { name: "Create account" });
    await waitFor(() => {
      expect(regHeading).toBeInTheDocument();
    });
    fireEvent.input(screen.getByLabelText("Full name"), { target: { value: "Shopper Alex" } });
    fireEvent.input(screen.getByLabelText("Username"), { target: { value: "shopper.alex" } });
    fireEvent.input(screen.getByLabelText("Date of birth"), { target: { value: "1996-05-12" } });
    fireEvent.input(screen.getByLabelText("Email address"), {
      target: { value: "shopper@example.com" },
    });
    fireEvent.input(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Fitting Table Workspace" })).toBeInTheDocument();
    });
    expect((screen.getByLabelText(/Chest circumference/) as HTMLInputElement).value).toBe("100");
    expect(screen.getByTestId("recommended-size-badge")).toHaveTextContent("L");

    // Now signed in -> wishlist button transitions to Saved ONLY after API resolves & announces cleanly
    fireEvent.click(screen.getByRole("button", { name: "Save item to wishlist" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("status")).toHaveTextContent("Saved to wishlist.");
    });
  });

  it("supports missing-chart intake, try-on preview stages, keyboard Original/Preview toggle, and caption", async () => {
    renderWorkspace("/app?sample=sample-tee-b&chest=100");

    await waitFor(() => {
      expect(screen.getByText(/Sample Tee B — Boxy Heavyweight Tee/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate my size" }));
    await waitFor(() => {
      expect(screen.getByTestId("recommended-size-badge")).toHaveTextContent("S");
    });

    // Open optional Try-On Studio and generate happy fixture preview
    fireEvent.click(screen.getByRole("button", { name: /See it on me/ }));
    expect(await screen.findByText("SAMPLE DEMO MODE")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run sample preview" }));

    await waitFor(
      () => {
        expect(screen.getByText("State: ready")).toBeInTheDocument();
      },
      { timeout: 2500 }
    );

    expect(
      screen.getByText("Visual preview. Your size recommendation comes from the chart.")
    ).toBeInTheDocument();

    const origBtn = screen.getByRole("button", { name: "Original" });
    const prevBtn = screen.getByRole("button", { name: "Preview" });
    fireEvent.click(origBtn);
    expect(origBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(prevBtn);
    expect(prevBtn).toHaveAttribute("aria-pressed", "true");

    // Request optional style notes
    fireEvent.click(screen.getByRole("button", { name: "Get optional style notes" }));
    await waitFor(() => {
      expect(screen.getByText(/Style suggestions/)).toBeInTheDocument();
    });
  });

  it("shows a visible Retry action when the backend is unreachable and recovers on retry", async () => {
    const sampleStub = {
      product_id: "sample-tee-a",
      title: "Sample Tee A — Evergreen Cotton Crew",
      brand: "Sample Loom Co.",
      variant: "Evergreen / Regular Crew",
      image_url: "/brand/sample-shirt-a.svg",
      chart_status: "ready" as const,
      required_measurements: ["chest" as const],
      source_kind: "sample" as const,
      tryon_supported: true,
      is_sample: true,
      chart_preview: {
        chart_kind: "body" as const,
        unit: "cm" as const,
        measurement_basis: "circumference" as const,
        source: "sample_seed",
        rows: [
          { size_label: "S", chest_min: 92, chest_max: 96 },
          { size_label: "M", chest_min: 97, chest_max: 101 },
          { size_label: "L", chest_min: 102, chest_max: 106 },
        ],
      },
    };
    const spy = vi
      .spyOn(v1Api, "getSampleProducts")
      .mockRejectedValueOnce(new Error("Could not reach the FitCheck server."))
      .mockResolvedValue([sampleStub]);

    renderWorkspace("/app");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not reach the FitCheck server.");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText(/Sample Tee A — Evergreen Cotton Crew/)).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("supports creating a Dress or Shoes garment, entering category dimensions, and live dress try-on upload", async () => {
    const capSpy = vi.spyOn(v1Api, "getTryOnCapabilities").mockResolvedValue({
      mode: "live",
      provider_name: "FitCheck Studio Preview (Garment & Dress Overlay)",
      consent_version: "2026-12-v1",
      retention_summary: "Auto-deleted within 1 hour.",
      accepted_file_limits: {
        max_bytes: 8 * 1024 * 1024,
        min_width: 512,
        min_height: 768,
        mime_types: ["image/jpeg", "image/png", "image/webp"],
      },
    });

    renderWorkspace("/app?sample=sample-tee-a");
    await screen.findByText(/Sample Tee A — Evergreen Cotton Crew/);

    // Switch to manual entry and create a Dress
    fireEvent.click(screen.getByRole("button", { name: /Or add a garment without a URL/i }));
    fireEvent.change(screen.getByLabelText("Brand"), { target: { value: "Verdant" } });
    fireEvent.change(screen.getByLabelText("Garment title"), {
      target: { value: "Midi Wrap Dress" },
    });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "dress" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(screen.getByText("Midi Wrap Dress")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm chart & continue/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Bust \/ Chest circumference/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Waist circumference/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Hip circumference/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Bust \/ Chest circumference/i), {
      target: { value: "91" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate my size" }));

    await waitFor(() => {
      expect(screen.getByTestId("recommended-size-badge")).toHaveTextContent("M");
      expect(screen.getAllByText(/89–94 cm chest/).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /See it on me/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Upload your front-facing photo")).toBeInTheDocument();
      expect(screen.getByLabelText("Upload dress or garment photo")).toBeInTheDocument();
    });

    capSpy.mockRestore();
  });

  it("renders full imported product details card, image gallery, and all 5 liquid navigation destinations", async () => {
    const resolveSpy = vi.spyOn(v1Api, "resolveProduct").mockResolvedValue({
      product_id: "prod-rich-1",
      title: "Garment-Washed Linen Overshirt",
      brand: "North Loom",
      variant: "Deep Moss",
      category: "shirt",
      image_url: "/brand/sample-tee-a.svg",
      chart_status: "needs_chart",
      required_measurements: ["chest"],
      source_kind: "retailer_import",
      tryon_supported: true,
      is_sample: false,
      stock_by_size: { S: true, M: true, L: false },
      chart_preview: null,
      details: {
        source_url: "https://northloom.example/products/linen-overshirt",
        retailer_name: "North Loom",
        price_text: "$78.00",
        description: "Breathable European flax overshirt with matte buttons.",
        material: "100% Organic Linen",
        rating_text: "4.7 / 5 (86 reviews)",
        colour_images: { Grey: "/photos/3" },
        attributes: { Colours: "Blue, Grey", Discount: "20%" },
        gallery_urls: [
          "/brand/sample-tee-a.svg",
          "/brand/sample-tee-b.svg",
          ...Array.from({ length: 6 }, (_, i) => "/photos/" + i),
        ],
        fetch_note: null,
      },
    });

    renderWorkspace("/app");
    await screen.findByText(/Sample Tee A — Evergreen Cotton Crew/);

    fireEvent.change(screen.getByLabelText("Shopping product link"), {
      target: { value: "https://northloom.example/products/linen-overshirt" },
    });
    fireEvent.submit(screen.getByLabelText("Shopping product link").closest("form")!);

    await screen.findByText("Garment-Washed Linen Overshirt");
    const card = screen.getByTestId("imported-product-card");
    expect(card).toHaveTextContent("Garment-Washed Linen Overshirt");
    expect(card).toHaveTextContent("$78.00");
    expect(card).toHaveTextContent("100% Organic Linen");
    expect(card).toHaveTextContent("4.7 / 5 (86 reviews)");
    expect(card).toHaveTextContent("Breathable European flax overshirt");

    expect(card).toHaveTextContent("Blue, Grey");
    expect(card).toHaveTextContent("20%");
    fireEvent.click(screen.getByRole("button", { name: "Preview Grey" }));
    expect(screen.getByAltText("Garment-Washed Linen Overshirt")).toHaveAttribute(
      "src",
      "/photos/3"
    );
    fireEvent.click(screen.getByRole("button", { name: "View item photo 8" }));
    expect(screen.getByAltText("Garment-Washed Linen Overshirt")).toHaveAttribute(
      "src",
      "/photos/5"
    );

    // Gallery switcher switches displayed item photo cleanly
    fireEvent.click(screen.getByRole("button", { name: "View item photo 2" }));
    expect(
      (screen.getByAltText("Garment-Washed Linen Overshirt") as HTMLImageElement).getAttribute(
        "src"
      )
    ).toBe("/brand/sample-tee-b.svg");

    // Broken image falls back cleanly to remaining valid gallery photo without losing preview
    fireEvent.error(screen.getByAltText("Garment-Washed Linen Overshirt"));
    await waitFor(() => {
      expect(
        (screen.getByAltText("Garment-Washed Linen Overshirt") as HTMLImageElement).getAttribute(
          "src"
        )
      ).toBe("/brand/sample-tee-a.svg");
    });

    // All 5 custom navigation symbols / links present
    expect(screen.getAllByRole("link", { name: "Workspace" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: "Personal tools" }).length).toBeGreaterThanOrEqual(
      1
    );
    expect(screen.getAllByRole("link", { name: "Settings" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: "Privacy Policy" }).length).toBeGreaterThanOrEqual(
      1
    );
    expect(screen.getAllByRole("link", { name: "Account details" }).length).toBeGreaterThanOrEqual(
      1
    );

    resolveSpy.mockRestore();
  });

  it("extracts full product details and chart from browser HTML / hash import", async () => {
    const htmlHash = encodeImportHashPayload({
      url: "https://www.amazon.in/dp/B0CLDBWC24",
      extracted: {
        title: "DUDEME Bleach Hollow Mask Hoodie",
        brand: "DUDEME",
        variant: "Black",
        category: "outerwear",
        price_text: "₹900",
        material: "100% Cotton",
        rating_text: "5.0 / 5 (2 reviews)",
        image_url: "/brand/sample-tee-a.svg",
        gallery_urls: ["/brand/sample-tee-a.svg"],
        available_sizes: ["S", "M", "L"],
        chart_rows: [
          { size_label: "S", chest_min: 38, chest_max: 38 },
          { size_label: "M", chest_min: 40, chest_max: 40 },
          { size_label: "L", chest_min: 42, chest_max: 42 },
        ],
        chart_unit: "in",
        chart_kind: "body",
        measurement_basis: "circumference",
      },
    });

    window.location.hash = `#import=${htmlHash}`;
    renderWorkspace("/app");

    await screen.findByText("DUDEME Bleach Hollow Mask Hoodie");
    const card = screen.getByTestId("imported-product-card");
    expect(card).toHaveTextContent("₹900");
    expect(card).toHaveTextContent("100% Cotton");
    expect(card).toHaveTextContent("5.0 / 5 (2 reviews)");
    expect(card).toHaveTextContent("Chart ready");

    // Also open browser/HTML importer drawer and paste a Reader JSON snippet
    fireEvent.click(screen.getByRole("button", { name: /Import directly from open tab/i }));
    const drawer = screen.getByTestId("browser-import-drawer");
    expect(drawer).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Or paste Page Source/i), {
      target: {
        value:
          'FITCHECK_IMPORT:{"url":"https://www.amazon.in/dp/TEST2","extracted":{"title":"Heavyweight Graphic Tee","brand":"TestLabel","price_text":"₹799","available_sizes":["M","L"],"chart_rows":[{"size_label":"M","chest_min":98,"chest_max":102}]}}',
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract all item info" }));

    await screen.findByText("Heavyweight Graphic Tee");
    expect(screen.getByTestId("imported-product-card")).toHaveTextContent("₹799");
  });

  it("extracts URL from share text, keeps browser importer collapsed on fetch note, and allows dismissing the note", async () => {
    const resolveSpy = vi.spyOn(v1Api, "resolveProduct").mockResolvedValue({
      product_id: "prod-sync-note",
      title: "Amzn 06P9Vzii",
      brand: "Amazon",
      variant: "Standard",
      category: "tshirt",
      image_url: null,
      chart_status: "needs_chart",
      required_measurements: ["chest"],
      source_kind: "retailer_import",
      tryon_supported: true,
      is_sample: false,
      chart_preview: null,
      details: {
        source_url: "https://amzn.in/d/06P9VZiI",
        retailer_name: "Amazon",
        fetch_note:
          "Amazon did not allow direct cloud sync (HTTP 503). Upload the item photo or chart screenshot below, or use Import from open tab.",
      },
    });

    renderWorkspace("/app");
    await screen.findByText(/Sample Tee A — Evergreen Cotton Crew/);

    fireEvent.change(screen.getByLabelText("Shopping product link"), {
      target: { value: "Check this tee on Amazon! https://amzn.in/d/06P9VZiI)" },
    });
    fireEvent.submit(screen.getByLabelText("Shopping product link").closest("form")!);

    await screen.findByTestId("product-fetch-note");
    expect(resolveSpy).toHaveBeenCalledWith("https://amzn.in/d/06P9VZiI");
    expect(screen.queryByTestId("browser-import-drawer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss store sync note" }));
    await waitFor(() => {
      expect(screen.queryByTestId("product-fetch-note")).not.toBeInTheDocument();
    });
    resolveSpy.mockRestore();
  });
});
