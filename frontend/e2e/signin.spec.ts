import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Beat 4 Sign-in Screen", () => {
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

    const themeToggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ }).first();
    await themeToggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.waitForTimeout(150);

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
    await expect(page.getByTestId("signin-scene-3d")).toHaveCount(0);
  });

  test("fits cleanly at 320 px width without horizontal overflow and meets 50+ px primary targets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    const signInBtnBox = await page.getByRole("button", { name: "Sign in" }).boundingBox();
    expect(signInBtnBox?.height).toBeGreaterThanOrEqual(50);

    const guestBtnBox = await page.getByRole("button", { name: "Continue as guest" }).boundingBox();
    expect(guestBtnBox?.height).toBeGreaterThanOrEqual(50);
  });

  test("allows continuing as guest to the workspace", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Fitting Table Workspace" })).toBeVisible();
  });
});
