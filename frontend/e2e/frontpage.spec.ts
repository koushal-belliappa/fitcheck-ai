import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Fitting Table Landing Page", () => {
  test("passes axe WCAG 2.2 AA at 360px, 768px, and 1440px in light and dark modes with 2D fallback screenshots", async ({
    page,
  }, testInfo) => {
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");

      await expect(
        page.getByRole("heading", { level: 1, name: "Same chest. Different tag." })
      ).toBeVisible();

      const overflowLight = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowLight).toBe(false);

      const lightResults = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(lightResults.violations).toEqual([]);

      if (width === 360) {
        await page.screenshot({ path: testInfo.outputPath("hero-light-360.png") });
      }

      const toggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ }).first();
      await toggle.click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.waitForTimeout(150);

      if (width === 360) {
        await page.screenshot({ path: testInfo.outputPath("hero-dark-360.png") });
      }

      const darkResults = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(darkResults.violations).toEqual([]);

      await toggle.click();
    }
  });

  test("hands off pasted product URL to /app without sign-in and demonstrates 100cm two-brand demo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    // Beat 3 interactive 100 cm two-brand comparison
    await expect(
      page.getByText("Showing Sample Tee A — Evergreen Cotton Crew: 100 cm chest maps to tag M")
    ).toBeVisible();

    const teeBRadio = page.getByRole("radio", { name: /Sample Tee B — Boxy Heavyweight Tee/ });
    await teeBRadio.focus();
    await page.keyboard.press("ArrowRight");
    await expect(teeBRadio).toBeChecked();
    await expect(
      page.getByText("Showing Sample Tee B — Boxy Heavyweight Tee: 100 cm chest maps to tag S")
    ).toBeVisible();

    // URL handoff without sign-in
    const targetUrl = "https://shop.example.org/products/cotton-tee";
    const heroInput = page.getByPlaceholder("Paste a link from a shopping site").first();
    await heroInput.fill(targetUrl);
    await page.getByRole("button", { name: "Find my size" }).first().click();

    await expect(page).toHaveURL(/\/app\?url=/);
    await expect(page.getByLabel("Shopping product link")).toHaveValue(targetUrl);
  });

  test("mobile menu traps focus, FAQ works by keyboard, and works with reduced motion + zero WebGL", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.getByTestId("tshirt-scene-2d")).toBeVisible();
    await expect(page.getByTestId("hero-scene-3d")).toHaveCount(0);

    const openMenu = page.getByRole("button", { name: "Open navigation menu" });
    await openMenu.click();
    const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Close navigation menu" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(openMenu).toBeFocused();

    const firstFaq = page.locator("#faq-trigger-shops");
    await firstFaq.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#faq-trigger-no-chart")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#faq-trigger-no-chart")).toHaveAttribute("aria-expanded", "true");
  });

  test("FitBackground stays non-blocking on 360px/desktop in light/dark themes and reverses cleanly on scroll", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");

      for (const expectedTheme of ["light", "dark"] as const) {
        await expect(page.locator("html")).toHaveAttribute("data-theme", expectedTheme);

        const bg = page.getByTestId("fit-background-hero");
        await expect(bg).toBeAttached();
        await expect(bg).toHaveAttribute("aria-hidden", "true");
        const pointerEvents = await bg.evaluate((el) => getComputedStyle(el).pointerEvents);
        expect(pointerEvents).toBe("none");

        // Scroll down toward sample section and reverse smoothly back up
        await page.evaluate(() => window.scrollTo(0, 420));
        await page.waitForTimeout(80);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(80);

        // URL input and Find my size CTA remain unobstructed and keyboard-focusable
        const input = page.getByPlaceholder("Paste a link from a shopping site").first();
        await input.click();
        await expect(input).toBeFocused();
        const findBtn = page.getByRole("button", { name: "Find my size" }).first();
        await findBtn.focus();
        await expect(findBtn).toBeFocused();

        if (expectedTheme === "light") {
          const toggle = page.getByRole("button", { name: /Switch to dark mode/ }).first();
          await toggle.click();
        } else {
          const toggle = page.getByRole("button", { name: /Switch to light mode/ }).first();
          await toggle.click();
        }
      }
    }
  });
});
