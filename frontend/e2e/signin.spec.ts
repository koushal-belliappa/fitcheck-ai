import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function gotoAuthPage(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() =>
    Boolean((window as Window & { __FITCHECK_HYDRATED__?: boolean }).__FITCHECK_HYDRATED__)
  );
}

test.describe("Liquid Morphing 3D Authentication Interface", () => {
  test("passes axe WCAG 2.2 AA across mobile and desktop viewports and persists theme", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 860 });
      await gotoAuthPage(page, "/signin");

      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await expect(page.getByLabel("Phone number", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();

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
    await page.goto("/signin", { waitUntil: "networkidle" });
    await page.waitForFunction(() =>
      Boolean((window as Window & { __FITCHECK_HYDRATED__?: boolean }).__FITCHECK_HYDRATED__)
    );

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
    await page.goto("/signin", { waitUntil: "networkidle" });
    await page.waitForFunction(() =>
      Boolean((window as Window & { __FITCHECK_HYDRATED__?: boolean }).__FITCHECK_HYDRATED__)
    );
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    const continueBtnBox = await page
      .getByRole("button", { name: "Continue", exact: true })
      .boundingBox();
    expect(continueBtnBox?.height).toBeGreaterThanOrEqual(50);

    await page.getByLabel("Phone number", { exact: true }).fill("+1 555 234 5678");
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    const passwordInput = page.getByLabel("Password", { exact: true });
    await expect(page.getByLabel("Save login password")).toBeChecked();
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

  test("handles phone-first login, registration with username + DOB, saved login hint, and guest continuation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await gotoAuthPage(page, "/signin");

    const phoneDigits = String(Date.now()).slice(-7);
    const formattedPhone = `+1 555 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`;
    const username = `shopper_${phoneDigits}`;

    // Wrong credentials preserve phone identifier and return focus to password
    await page.getByLabel("Phone number", { exact: true }).fill(formattedPhone);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const passwordInput = page.getByLabel("Password", { exact: true });
    await passwordInput.fill("wrongpass1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("did not match");
    await expect(passwordInput).toBeFocused();

    // Liquid transition to Create account -> preserves phone -> fills Username & DOB -> /app
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
    await expect(page.locator("#auth-phone-register")).toHaveValue(formattedPhone);
    await page.locator("#auth-username-register").fill(username);
    await page.locator("#auth-dob-register").fill("1997-04-18");
    await page.locator("#auth-fullname-register").fill("Aarav Patel");
    await page.locator("#auth-password-register").fill("ValidPass99!");
    await expect(page.getByTestId("password-strength-label")).toContainText(/Strong/i);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Fitting Table Workspace" })).toBeVisible();

    // Sign out -> Saved login chip allows quick fill -> Step 2 sign in
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoAuthPage(page, "/signin");
    await expect(page.getByRole("button", { name: "Use saved login" })).toBeVisible();
    await page.getByRole("button", { name: "Use saved login" }).click();
    await page.getByLabel("Password", { exact: true }).fill("ValidPass99!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Guest continuation
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoAuthPage(page, "/signin");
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
      await gotoAuthPage(page, "/login?next=%2Fapp%3Fsample%3Dsample-tee-b");

      const digits = String(Date.now()).slice(-7);
      const partialPhone = `+1 555 ${digits.slice(0, 3)}`;
      const fullPhone = `+1 555 ${digits.slice(0, 3)} ${digits.slice(3)}`;

      // 1. Type partial phone -> switch theme -> keep typing in mounted field
      const phoneInput = page.getByLabel("Phone number", { exact: true });
      await phoneInput.fill(partialPhone);
      await page
        .getByRole("button", { name: /Switch to dark mode/ })
        .first()
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await phoneInput.press("End");
      await page.keyboard.type(` ${digits.slice(3)}`);
      await expect(phoneInput).toHaveValue(fullPhone);

      // 2. Forward liquid morph Login -> Create account (preserving phone)
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused({
        timeout: 4000,
      });
      await expect(page.locator("#auth-phone-register")).toHaveValue(fullPhone);
      await expect(page.getByTestId("liquid-morph-panel")).toHaveAttribute(
        "data-auth-mode",
        "register"
      );

      // Tab moves cleanly into active Phone number field (inactive login inputs excluded via inert)
      await page.keyboard.press("Tab");
      await expect(page.locator("#auth-phone-register")).toBeFocused();

      // 3. Reverse liquid morph Create account -> Sign in
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeFocused({
        timeout: 4000,
      });
      await expect(page.locator("#auth-identifier-login")).toHaveValue(fullPhone);

      // 4. Morph forward once more and submit registration -> returns to sample-tee-b workspace
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused({
        timeout: 4000,
      });
      await page.locator("#auth-username-register").fill(`liquid_${width}_${digits}`);
      await page.locator("#auth-dob-register").fill("1998-07-04");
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

  test("supports Google demo onboarding with username/DOB, Settings profile + password change, forgot-password OTP reset, and Privacy Policy", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await gotoAuthPage(page, "/signin");

    // Continue with Google -> explicit demo sandbox -> complete Username & DOB
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByText("Google OAuth Sandbox")).toBeVisible();
    await page.getByLabel("Google email address").fill(`g-${Date.now()}@example.com`);
    await page.getByRole("button", { name: "Continue as demo Google user" }).click();

    await expect(page.getByRole("heading", { name: "Finish your profile" })).toBeVisible();
    await page.locator("#auth-complete-username").fill(`guser_${String(Date.now()).slice(-6)}`);
    await page.locator("#auth-complete-dob").fill("1995-03-19");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Open Settings -> Set initial local password & verify username/DOB editable -> Change password
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Set a password" })).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill("GoogleSet99!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("GoogleSet99!");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText(/Local password set/)).toBeVisible();

    await page.getByLabel("Current password", { exact: true }).fill("GoogleSet99!");
    await page.getByLabel("New password", { exact: true }).fill("ChangedSettings9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("ChangedSettings9!");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText(/Password changed cleanly/)).toBeVisible();

    // Open Privacy Policy page & verify headings + WCAG 2.2 AA
    await page.goto("/privacy-policy");
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /2\. Passwords, Google Sign-In/ })
    ).toBeVisible();
    const policyAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(policyAxe.violations).toEqual([]);

    // Sign out & verify phone-first forgot-password OTP flow
    await page.getByRole("button", { name: "Sign out" }).click();
    const phoneDigits = String(Date.now()).slice(-7);
    const formattedPhone = `+1 555 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`;
    await gotoAuthPage(page, "/signin");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.locator("#auth-phone-register").fill(formattedPhone);
    await page.locator("#auth-username-register").fill(`otp_${phoneDigits}`);
    await page.locator("#auth-dob-register").fill("1994-09-09");
    await page.locator("#auth-fullname-register").fill("OTP Shopper");
    await page.locator("#auth-password-register").fill("InitialPhone9!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app$/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoAuthPage(page, "/signin");
    await page.getByLabel("Phone number", { exact: true }).fill(formattedPhone);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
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
