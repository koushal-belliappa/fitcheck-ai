import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Liquid Morphing 3D Authentication Interface", () => {
  test("passes axe WCAG 2.2 AA across mobile and desktop viewports and persists theme", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto("/signin");

      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await expect(page.getByLabel("Email or phone", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Remember me")).toBeChecked();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    }

    const toggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ }).first();
    const beforeTheme = await page.locator("html").getAttribute("data-theme");
    const expectedAfter = beforeTheme === "dark" ? "light" : "dark";
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", expectedAfter);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", expectedAfter);
  });

  test("respects prefers-reduced-motion with instant liquid state switch and focus transfer", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await expect(page.getByTestId("liquid-svg-path-mobile")).toBeVisible();
    await page.getByRole("button", { name: /Switch to dark mode/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).not.toHaveAttribute("data-ink-transition", "active");

    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
    await expect(page.getByTestId("liquid-morph-panel")).toHaveAttribute(
      "data-auth-mode",
      "register"
    );
  });

  test("meets touch target height and prevents horizontal overflow at 320px width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    const passwordInput = page.getByLabel("Password", { exact: true });
    await passwordInput.fill("mysecret99");
    await expect(passwordInput).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "password");

    const signInBtnBox = await page.getByRole("button", { name: "Sign in" }).boundingBox();
    expect(signInBtnBox?.height).toBeGreaterThanOrEqual(50);

    const guestBtnBox = await page.getByRole("button", { name: "Continue as guest" }).boundingBox();
    expect(guestBtnBox?.height).toBeGreaterThanOrEqual(48);
  });

  test("handles wrong credentials, registration with full name, login, and guest continuation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/signin");

    const testEmail = `orb-${Date.now()}@example.com`;
    const identifierInput = page.getByLabel("Email or phone", { exact: true });
    const passwordInput = page.getByLabel("Password", { exact: true });

    // Failed login preserves identifier and returns focus to password
    await identifierInput.fill(testEmail);
    await passwordInput.fill("wrongpass1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("did not match");
    await expect(identifierInput).toHaveValue(testEmail);
    await expect(passwordInput).toBeFocused();

    // Liquid transition to Sign up -> preserves email -> registers with Full name -> /app
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
    await expect(page.locator("#auth-email-register")).toHaveValue(testEmail);
    await page.locator("#auth-fullname-register").fill("Aarav Patel");
    await page.locator("#auth-password-register").fill("ValidPass99!");
    await expect(page.getByTestId("password-strength-label")).toContainText(/Strong/i);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Fitting Table Workspace" })).toBeVisible();

    // Sign out and verify real login succeeds
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByLabel("Email or phone", { exact: true }).fill(testEmail);
    await page.getByLabel("Password", { exact: true }).fill("ValidPass99!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Guest continuation
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test("supports full code paste and expired code recovery in Verification Code design preview", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/brand");

    const otpInput = page.getByLabel("Verification code, 6 digits");
    await page.getByRole("button", { name: "Simulate expired code" }).click();
    await otpInput.fill("482910");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByRole("alert")).toContainText("expired");

    await page.getByRole("button", { name: "Send fresh code" }).click();
    await expect(otpInput).toHaveValue("");
    await otpInput.fill("482910");
    await otpInput.press("Enter");
    await expect(page.getByText("Verified in preview mode (code 482910 accepted).")).toBeVisible();
  });

  test("complete forward + reverse SVG liquid morphing transition, ink theme switch, and workspace return on 360px and 1280px", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto("/login?next=%2Fapp%3Fsample%3Dsample-tee-b");

      const email = `liquid-${width}-${Date.now()}@example.com`;
      const [localPart, domainPart] = email.split("@");

      // 1. Type partial email -> switch theme -> keep typing in mounted field
      const loginIdentifier = page.getByLabel("Email or phone", { exact: true });
      await loginIdentifier.fill(`${localPart}@`);
      await page
        .getByRole("button", { name: /Switch to dark mode/ })
        .first()
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await loginIdentifier.press("End");
      await page.keyboard.type(domainPart);
      await expect(loginIdentifier).toHaveValue(email);

      // 2. Forward liquid morph Login -> Create account (with overlapping double-click guard)
      const createBtn = page.getByRole("button", { name: "Create account" });
      await createBtn.click();
      await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused({
        timeout: 4000,
      });
      await expect(page.locator("#auth-email-register")).toHaveValue(email);
      await expect(page.getByTestId("liquid-morph-panel")).toHaveAttribute(
        "data-auth-mode",
        "register"
      );

      // Tab moves cleanly into active Full name field (inactive login inputs excluded via inert)
      await page.keyboard.press("Tab");
      await expect(page.locator("#auth-fullname-register")).toBeFocused();

      // 3. Reverse liquid morph Create account -> Sign in
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeFocused({
        timeout: 4000,
      });
      await expect(page.locator("#auth-identifier-login")).toHaveValue(email);

      // 4. Morph forward once more and submit registration -> returns to sample-tee-b workspace
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused({
        timeout: 4000,
      });
      await page.locator("#auth-fullname-register").fill("Liquid Tester");
      await page.locator("#auth-password-register").fill("LiquidMorph99!");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page).toHaveURL(/\/app\?sample=sample-tee-b$/);
      await expect(page.getByText(/Sample Tee B — Boxy Heavyweight Tee/)).toBeVisible();

      // Reset theme for next viewport iteration
      await page.getByRole("button", { name: "Sign out" }).click();
      await page
        .getByRole("button", { name: /Switch to light mode/ })
        .first()
        .click();
    }
  });

  test("supports phone number registration/login, forgot password OTP reset, and password change in Tools", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/signin");

    const phoneDigits = String(Date.now()).slice(-7);
    const formattedPhone = `+1 555 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`;

    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused({
      timeout: 4000,
    });
    await page.locator("#auth-fullname-register").fill("Mobile User");
    await page.locator("#auth-phone-register").fill(formattedPhone);
    await page.locator("#auth-password-register").fill("InitialPhone9!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app$/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByLabel("Email or phone", { exact: true }).fill(formattedPhone);
    await page.getByLabel("Password", { exact: true }).fill("InitialPhone9!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);

    await page.goto("/tools");
    await expect(page.getByRole("heading", { name: /Account & Password/ })).toBeVisible();
    await page.getByLabel("Current password").fill("InitialPhone9!");
    await page.getByLabel("New password", { exact: true }).fill("ChangedTools9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("ChangedTools9!");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(
      page.getByText("Password updated. Other active sessions were signed out.")
    ).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByLabel("Email or phone", { exact: true }).fill(formattedPhone);
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    await page.getByRole("button", { name: "Send reset code" }).click();

    const banner = page.getByTestId("mock-reset-code-banner");
    await expect(banner).toBeVisible();
    const bannerText = (await banner.textContent()) || "";
    const code = bannerText.match(/\b(\d{6})\b/)?.[1] || "";
    expect(code).toHaveLength(6);

    await page.getByLabel("Verification code, 6 digits").fill(code);
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByRole("heading", { name: "Change your password" })).toBeVisible();

    await page.getByLabel("New password", { exact: true }).fill("RecoveredPass9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("RecoveredPass9!");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(
      page.getByText("Password updated. You can now sign in with your new password.")
    ).toBeVisible();
  });
});
