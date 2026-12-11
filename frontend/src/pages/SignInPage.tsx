import { zodResolver } from "@hookform/resolvers/zod";
import { lazy, Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";
import { TShirtScene2D } from "../components/TShirtScene2D";
import { v1Api } from "../lib/v1Api";
import { detectSceneCapabilities } from "../lib/webgl";

const TShirtScene3D = lazy(() => import("../components/TShirtScene3D"));

const authSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

type AuthFormValues = z.infer<typeof authSchema>;

function StitchUnderline({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 320 6"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-1 h-[6px] w-full overflow-visible"
    >
      <path
        d="M 2 3 L 318 3"
        fill="none"
        stroke={active ? "var(--forest)" : "var(--line)"}
        strokeWidth={active ? "2.4" : "1"}
        strokeDasharray="7 5"
        strokeLinecap="round"
        style={{
          strokeDashoffset: active ? 0 : 28,
          transition: "stroke-dashoffset 260ms ease, stroke 180ms ease",
        }}
      />
    </svg>
  );
}

export default function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get("next")?.startsWith("/") ? searchParams.get("next")! : "/app";

  const [mode, setMode] = useState<"login" | "register">(() =>
    searchParams.get("mode") === "register" ? "register" : "login"
  );
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [canRender3D, setCanRender3D] = useState(false);

  useEffect(() => {
    const cap = detectSceneCapabilities();
    setCanRender3D(!cap.use2DFallback);
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: AuthFormValues) => {
    setServerError(null);
    try {
      if (mode === "register") {
        await v1Api.register(values.email, values.password);
      } else {
        await v1Api.login(values.email, values.password);
      }
      navigate(returnTo, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Authentication failed. Please try again."
      );
    }
  };

  const handleContinueGuest = async () => {
    setServerError(null);
    try {
      await v1Api.getSession();
      navigate(returnTo, { replace: true });
    } catch {
      navigate(returnTo, { replace: true });
    }
  };

  const emailField = register("email");
  const passwordField = register("password");

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] lg:grid lg:grid-cols-12">
      {/* Beat 4 Garment Hanger Stage behind panel (hidden behind or above on mobile) */}
      <div className="relative flex flex-col justify-between overflow-hidden border-b border-[var(--line)] bg-[var(--surface-alt)] px-5 py-6 lg:col-span-5 lg:border-r lg:border-b-0 lg:p-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            aria-label="FitCheck AI landing page"
            className="inline-flex min-h-[44px] items-center"
          >
            <Logo variant="lockup" size={28} />
          </Link>
          <ThemeToggle />
        </div>

        <div
          role="img"
          aria-label="Evergreen cotton T-shirt hanging on a studio hanger settling into view"
          className="my-4 h-[210px] w-full sm:h-[260px] lg:my-8 lg:h-[340px]"
        >
          {canRender3D ? (
            <Suspense fallback={<TShirtScene2D compact />}>
              <TShirtScene3D />
            </Suspense>
          ) : (
            <TShirtScene2D compact />
          )}
        </div>

        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)]/85 p-3.5 text-[13px] text-[var(--muted)]">
          Your active link, chest measurement, and fit preference stay waiting for you right after
          sign in.
        </div>
      </div>

      {/* Side Sheet Form — mounts immediately before lazy 3D scene */}
      <main className="flex items-center justify-center px-5 py-8 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-[440px] rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-[36px] leading-none font-bold text-[var(--ink)]">
              {mode === "login" ? "Sign in" : "Create account"}
            </h1>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setServerError(null);
              }}
              className="inline-flex min-h-[40px] cursor-pointer items-center text-[13px] font-semibold text-[var(--forest)] underline underline-offset-4"
            >
              {mode === "login" ? "Need an account?" : "Already have an account?"}
            </button>
          </div>

          <p className="mt-2 text-[14px] text-[var(--muted)]">
            {mode === "login"
              ? "Save size profiles, brand memory, fit history, and return directly to your garment."
              : "Create an account to upgrade your current guest session without losing your active item."}
          </p>

          {serverError && (
            <p
              role="alert"
              className="mt-4 rounded-[12px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
            >
              {serverError}
            </p>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="signin-email"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                Email
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                {...emailField}
                onFocus={() => setFocusedField("email")}
                onBlur={(e) => {
                  emailField.onBlur(e);
                  setFocusedField(null);
                }}
                aria-invalid={errors.email ? "true" : "false"}
                className="mt-1.5 h-[52px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-4 text-[15px] text-[var(--ink)]"
              />
              <StitchUnderline active={focusedField === "email"} />
              {errors.email && (
                <p className="mt-1 text-[13px] font-medium text-[var(--danger-text)]">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-[14px] font-semibold text-[var(--ink)]"
              >
                Password
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="signin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  {...passwordField}
                  onFocus={() => setFocusedField("password")}
                  onBlur={(e) => {
                    passwordField.onBlur(e);
                    setFocusedField(null);
                  }}
                  aria-invalid={errors.password ? "true" : "false"}
                  className="h-[52px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] pr-20 pl-4 text-[15px] text-[var(--ink)]"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 inline-flex min-h-[38px] cursor-pointer items-center rounded-[8px] px-2.5 text-[12px] font-bold text-[var(--forest)] hover:bg-[var(--mist)]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <StitchUnderline active={focusedField === "password"} />
              {errors.password && (
                <p className="mt-1 text-[13px] font-medium text-[var(--danger-text)]">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] bg-[var(--forest)] px-5 text-[15px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)] disabled:opacity-60"
            >
              {isSubmitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account & return"}
            </button>

            <button
              type="button"
              onClick={handleContinueGuest}
              className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-5 text-[15px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
            >
              Continue as guest
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <Link
              to="/forgot-password"
              className="font-medium text-[var(--muted)] underline underline-offset-4 hover:text-[var(--ink)]"
            >
              Forgot password?
            </Link>
            <Link
              to="/create-account"
              className="font-medium text-[var(--forest)] underline underline-offset-4"
            >
              Create account
            </Link>
          </div>

          <p className="mt-5 border-t border-[var(--line)] pt-4 text-[12px] leading-relaxed text-[var(--muted)]">
            By continuing, you agree to the FitCheck AI{" "}
            <Link to="/terms" className="underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className="underline">
              Privacy Policy
            </Link>
            . Temporary try-on photos are never used for training.
          </p>
        </div>
      </main>
    </div>
  );
}
