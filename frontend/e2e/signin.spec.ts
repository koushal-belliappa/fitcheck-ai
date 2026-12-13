import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Fitting Room After Dark Sign-in Screen", () => {
  test("passes axe WCAG 2.2 AA checks and persists tactile theme across refresh on 360px and desktop", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/signin");

      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
      await expect(page.getByText("Pick up where you left off.")).toBeVisible();
      await expect(page.getByLabel("Email or phone", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    }

    // Theme switch persistence across reload
    const toggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ }).first();
    const beforeTheme = await page.locator("html").getAttribute("data-theme");
    const expectedAfter = beforeTheme === "dark" ? "light" : "dark";
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", expectedAfter);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", expectedAfter);
  });

  test("renders static garment illustration when prefers-reduced-motion is set and skips 3D", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");

    await expect(
      page.getByTestId("mobile-angled-header").getByTestId("tshirt-scene-2d")
    ).toBeVisible();
    await expect(page.getByTestId("signin-scene-3d")).toHaveCount(0);

    // Reduced motion switches theme immediately and skips diagonal panel sweep
    await page.getByRole("button", { name: /Switch to dark mode/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).not.toHaveAttribute("data-ink-transition", "active");
    await page.getByRole("button", { name: "Create an account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
  });

  test("meets touch targets at 320px width and toggles password eye visibility", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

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
    expect(guestBtnBox?.height).toBeGreaterThanOrEqual(50);
  });

  test("handles wrong credentials with retained email + password focus, registration, login, and guest", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto("/signin");

    const testEmail = `dusk-${Date.now()}@example.com`;
    const identifierInput = page.getByLabel("Email or phone", { exact: true });
    const passwordInput = page.getByLabel("Password", { exact: true });

    // Incorrect credentials fail cleanly, keep identifier, and focus password
    await identifierInput.fill(testEmail);
    await passwordInput.fill("wrongpass1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("did not match");
    await expect(identifierInput).toHaveValue(testEmail);
    await expect(passwordInput).toBeFocused();

    // Register a new account via diagonal panel sweep -> spinner/checkmark/flip -> returns cleanly to /app
    await page.getByRole("button", { name: "Create an account" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
    await expect(page.locator("#auth-email-register")).toHaveValue(testEmail);
    await page.locator("#auth-password-register").fill("ValidPass99!");
    await expect(page.getByTestId("password-strength-label")).toContainText(/Strong/i);
    await page.getByRole("button", { name: "Create account & return" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Fitting Table Workspace" })).toBeVisible();

    // Sign out and verify real login succeeds
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByLabel("Email or phone", { exact: true }).fill(testEmail);
    await page.getByLabel("Password", { exact: true }).fill("ValidPass99!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Guest continuation works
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

  test("FitBackground login layer stays non-blocking across 360px/desktop and light/dark themes", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/signin");

      for (const expectedTheme of ["light", "dark"] as const) {
        await expect(page.locator("html")).toHaveAttribute("data-theme", expectedTheme);

        const bg = page.getByTestId("fit-background-login");
        await expect(bg).toBeAttached();
        await expect(bg).toHaveAttribute("aria-hidden", "true");
        const pointerEvents = await bg.evaluate((el) => getComputedStyle(el).pointerEvents);
        expect(pointerEvents).toBe("none");

        const identifierInput = page.getByLabel("Email or phone", { exact: true });
        await identifierInput.click();
        await expect(identifierInput).toBeFocused();

        const signInBtn = page.getByRole("button", { name: "Sign in" });
        await signInBtn.focus();
        await expect(signInBtn).toBeFocused();

        if (expectedTheme === "light") {
          await page
            .getByRole("button", { name: /Switch to dark mode/ })
            .first()
            .click();
        } else {
          await page
            .getByRole("button", { name: /Switch to light mode/ })
            .first()
            .click();
        }
      }
    }
  });

  test("complete Login <-> Sign up diagonal sweep, ink theme switch while typing, and product return at 360px and desktop", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/login?next=%2Fapp%3Fsample%3Dsample-tee-b");

      const email = `flow-${width}-${Date.now()}@example.com`;
      const [localPart, domainPart] = email.split("@");

      // 1. Type partial email, switch to dark theme via ink transition, continue typing in same field
      const loginIdentifier = page.getByLabel("Email or phone", { exact: true });
      await loginIdentifier.fill(`${localPart}@`);
      await page
        .getByRole("button", { name: /Switch to dark mode/ })
        .first()
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(page.locator("html")).toHaveClass(/dark/);
      await loginIdentifier.press("End");
      await page.keyboard.type(domainPart);
      await expect(loginIdentifier).toHaveValue(email);

      // 2. Switch to Sign up -> diagonal panel sweeps left, focus moves to heading, email preserved
      await page.getByRole("button", { name: "Create an account" }).click();
      await expect(page.getByRole("heading", { name: "Create account" })).toBeFocused();
      await expect(page.locator("#auth-email-register")).toHaveValue(email);

      // Tabbing enters active registration Email directly (inactive login inputs excluded from tab order)
      await page.keyboard.press("Tab");
      await expect(page.locator("#auth-email-register")).toBeFocused();

      // 3. Return to Login -> reverse sweep, focus returns to Welcome back, identifier still preserved
      await page.getByRole("button", { name: "Back to sign in" }).click();
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeFocused();
      await expect(page.locator("#auth-identifier-login")).toHaveValue(email);

      // 4. Register then sign out & sign in via FastAPI -> returns to active sample-tee-b workspace
      await page.getByRole("button", { name: "Create an account" }).click();
      await page.locator("#auth-password-register").fill("FabricInk99!");
      await page.getByRole("button", { name: "Create account & return" }).click();
      await expect(page).toHaveURL(/\/app\?sample=sample-tee-b$/);
      await expect(page.getByText(/Sample Tee B — Boxy Heavyweight Tee/)).toBeVisible();

      // Theme persisted after full navigation + reload
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

      // Sign out and sign in back on /login
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.goto("/login?next=%2Fapp%3Fsample%3Dsample-tee-b");
      await page.getByLabel("Email or phone", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill("FabricInk99!");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/app\?sample=sample-tee-b$/);

      // Clean reset to light mode for next viewport loop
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

    // Create phone-only account
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.locator("#auth-phone-register").fill(formattedPhone);
    await page.locator("#auth-password-register").fill("InitialPhone9!");
    await page.getByRole("button", { name: "Create account & return" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Sign in with phone number cleanly after signing out
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/signin");
    await page.getByLabel("Email or phone", { exact: true }).fill(formattedPhone);
    await page.getByLabel("Password", { exact: true }).fill("InitialPhone9!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Change password while signed in on /tools
    await page.goto("/tools");
    await expect(page.getByRole("heading", { name: /Account & Password/ })).toBeVisible();
    await page.getByLabel("Current password").fill("InitialPhone9!");
    await page.getByLabel("New password", { exact: true }).fill("ChangedTools9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("ChangedTools9!");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(
      page.getByText("Password updated. Other active sessions were signed out.")
    ).toBeVisible();

    // Sign out, use Forgot password? -> OTP -> Change password -> verify new login works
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

    await page.getByLabel("Password", { exact: true }).fill("RecoveredPass9!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app$/);
  });
});
