import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Phase 0 Sign-in screen", () => {
  test("passes axe WCAG 2.2 AA checks in light and dark modes on 390 px screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();

    const lightResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(lightResults.violations).toEqual([]);

    // Toggle dark mode and verify accessibility again
    const themeToggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ });
    await themeToggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.waitForTimeout(200);

    const darkResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(darkResults.violations).toEqual([]);
  });

  test("renders 2D SVG fallback when prefers-reduced-motion is set", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await expect(page.getByTestId("tshirt-scene-2d")).toBeVisible();
    await expect(page.getByTestId("tshirt-scene-3d")).toHaveCount(0);
  });

  test("fits cleanly at 320 px width without horizontal overflow and meets 44 px targets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/signin");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    // Ensure keyboard Tab moves smoothly into interactive form controls and never traps in the scene
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(["BUTTON", "INPUT", "A"]).toContain(activeTag);

    const signInBtnBox = await page.getByRole("button", { name: "Sign in" }).boundingBox();
    expect(signInBtnBox?.height).toBeGreaterThanOrEqual(50);

    const guestBtnBox = await page.getByRole("button", { name: "Continue as guest" }).boundingBox();
    expect(guestBtnBox?.height).toBeGreaterThanOrEqual(50);
  });

  test("allows continuing as guest to the app shell", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page.getByRole("heading", { name: "Check an item's size" })).toBeVisible();
  });

  test("lazy-loads 3D scene without runtime errors and keeps form usable immediately", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    // Sign-in form controls are immediately enabled
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    await expect(page.getByLabel("Email", { exact: true })).toBeEnabled();

    // Wait briefly for lazy 3D scene (or 2D fallback if WebGL disabled in headless GPU)
    await page.waitForTimeout(400);
    const has3D = await page.getByTestId("tshirt-scene-3d").count();
    const has2D = await page.getByTestId("tshirt-scene-2d").count();
    expect(has3D + has2D).toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
