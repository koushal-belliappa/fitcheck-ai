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
});
