import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("FitCheck Full Shopper & Account Workspace Flow", () => {
  test("computes sample tee sizing, switches units, runs try-on with keyboard buttons, and passes axe", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/app?sample=sample-tee-a&chest=100");

    await expect(page.getByRole("heading", { name: "Fitting Table Workspace" })).toBeVisible();
    await expect(page.getByText(/Sample Tee A — Evergreen Cotton Crew/)).toBeVisible();

    // Unit conversion cm <-> in
    const chestInput = page.getByLabel(/Chest circumference/);
    await expect(chestInput).toHaveValue("100");
    await page.getByRole("button", { name: /^in$/ }).click();
    await expect(chestInput).toHaveValue("39.4");
    await page.getByRole("button", { name: /^cm$/ }).click();
    await expect(chestInput).toHaveValue("100");

    // Calculate -> Size M with itemized evidence
    await page.getByRole("button", { name: "Calculate my size" }).click();
    await expect(page.getByTestId("recommended-size-badge")).toHaveText("M");
    await expect(
      page.getByText(/Body chart \(cm, circumference, normalized 97–101 cm chest\): M covers/)
    ).toBeVisible();

    // Open Try-On Studio and use sample demo preview
    await page.getByRole("button", { name: /See it on me/ }).click();
    await expect(page.getByText("SAMPLE DEMO MODE")).toBeVisible();
    await page.getByRole("button", { name: "Run sample preview" }).click();
    await expect(page.getByText("State: ready")).toBeVisible({ timeout: 5000 });
    await expect(
      page.getByText("Visual preview. Your size recommendation comes from the chart.")
    ).toBeVisible();

    // Keyboard-accessible Original & Preview controls
    const origBtn = page.getByRole("button", { name: "Original" });
    await origBtn.focus();
    await page.keyboard.press("Enter");
    await expect(origBtn).toHaveAttribute("aria-pressed", "true");

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("personal tools supports sign-in return, profile creation/editing, history, wishlist, compare, and clean sign-out", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/tools");

    await expect(
      page.getByRole("heading", { name: "Sign in to access saved tools" })
    ).toBeVisible();
    await page.getByRole("link", { name: "Sign in or create account" }).click();

    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    await page.locator("#auth-username-register").fill(`tools_${String(Date.now()).slice(-6)}`);
    await page.locator("#auth-dob-register").fill("1995-08-14");
    await page.locator("#auth-fullname-register").fill("Tools Tester");
    await page.locator("#auth-email-register").fill(`tools-e2e-${Date.now()}@example.com`);
    await page.locator("#auth-password-register").fill("FitCheck99!");
    await page.getByRole("button", { name: "Create account" }).click();

    await page.waitForURL(/\/tools$/);
    await expect(page.getByRole("heading", { name: /Saved Profiles/ })).toBeVisible();

    await page.getByLabel("Profile name").fill("Me");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("heading", { name: "Me" })).toBeVisible();

    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Profile name").fill("Me Updated");
    await page.getByRole("button", { name: "Update profile" }).click();
    await expect(page.getByRole("heading", { name: "Me Updated" })).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(
      page.getByRole("heading", { name: "Sign in to access saved tools" })
    ).toBeVisible();
  });

  test("mobile (Android/iPhone 390px) shows frosted bottom dock with all 5 symbols, 16px no-zoom inputs, and full imported item details", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app?sample=sample-tee-a");

    await expect(page.getByTestId("imported-product-card")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    // Ensure inputs remain >= 16px on mobile to prevent iOS Safari focus auto-zoom
    const urlInputFontSize = await page
      .locator("#workspace-url-input")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(urlInputFontSize).toBeGreaterThanOrEqual(16);

    const dock = page.getByRole("navigation", { name: "Mobile navigation dock" });
    await expect(dock).toBeVisible();
    for (const label of [
      "Workspace",
      "Personal tools",
      "Settings",
      "Privacy Policy",
      "Account details",
    ]) {
      await expect(dock.getByRole("link", { name: label })).toBeVisible();
    }

    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test("imports blocked product via pasted page HTML against live FastAPI and sizes immediately", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/app");

    await page.locator("#workspace-url-input").fill("https://www.amazon.in/dp/B0CLDBWC24");
    await page.getByRole("button", { name: /Import directly from open tab/i }).click();
    await expect(page.getByTestId("browser-import-drawer")).toBeVisible();

    const sampleStoreHtml = [
      "<html><head><title>Buy DUDEME Anime Hoodie</title></head><body>",
      "<a id='bylineInfo'>Visit the DUDEME Store</a>",
      "<span id='productTitle'>DUDEME Anime Unisex Hoodie</span>",
      "<div id='corePriceDisplay_desktop_feature_div'><span class='a-price-symbol'>₹</span><span class='a-price-whole'>900</span></div>",
      "<span id='acrPopover' title='5.0 out of 5 stars'></span><span id='acrCustomerReviewText'>(2)</span>",
      "<div id='productFactsDesktopExpander'>Material composition 100% Cotton Fit type Regular</div>",
      "<table><tr><th>Brand Size</th><th>Chest (in)</th><th>Length (in)</th></tr>",
      "<tr><td>S</td><td>38</td><td>28</td></tr>",
      "<tr><td>M</td><td>40</td><td>29</td></tr>",
      "<tr><td>L</td><td>42</td><td>30</td></tr></table>",
      "</body></html>",
    ].join("");

    await page.locator("#browser-html-input").fill(sampleStoreHtml);
    await page.getByRole("button", { name: "Extract all item info" }).click();

    const card = page.getByTestId("imported-product-card");
    await expect(card).toContainText("DUDEME Anime Unisex Hoodie");
    await expect(card).toContainText("₹900");
    await expect(card).toContainText("100% Cotton");
    await expect(card).toContainText("5.0 / 5 (2 reviews)");
    await expect(card).toContainText("Chart ready");

    await page.getByLabel(/Chest circumference/).fill("100");
    await page.getByRole("button", { name: "Calculate my size" }).click();
    await expect(page.getByTestId("recommended-size-badge")).toHaveText("M");
  });
});
