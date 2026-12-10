import { Suspense, lazy, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";
import { TShirtScene2D } from "../components/TShirtScene2D";
import { ApiClientError, apiClient } from "../lib/api";
import { clientEnv } from "../lib/env";
import { useSceneCapabilities } from "../lib/webgl";

const LazyTShirtScene3D = lazy(() => import("../components/TShirtScene3D"));

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

type SignInValues = z.infer<typeof signInSchema>;

export default function SignInPage() {
  const navigate = useNavigate();
  const sceneCaps = useSceneCapabilities();
  const [enable3D, setEnable3D] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [guestPending, setGuestPending] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  // Defer loading the 3D chunk until after the initial form paint so the form is usable immediately.
  useEffect(() => {
    if (sceneCaps.use2DFallback) {
      setEnable3D(false);
      return;
    }
    let cancelled = false;
    const start3D = () => {
      if (!cancelled) {
        setEnable3D(true);
      }
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start3D, { timeout: 600 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }
    const timer = globalThis.setTimeout(start3D, 80);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [sceneCaps.use2DFallback]);

  const onSubmit = async (values: SignInValues) => {
    setServerError(null);
    try {
      const user = await apiClient.login(values.email, values.password);
      navigate("/check", { state: { user } });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError("Sign in failed. Check your connection and try again.");
      }
    }
  };

  const handleGuest = async () => {
    setServerError(null);
    setGuestPending(true);
    try {
      const user = await apiClient.guestSession();
      navigate("/check", { state: { user } });
    } catch {
      // Allow offline Phase 0 preview navigation even if API server is offline.
      navigate("/check", {
        state: {
          user: {
            id: "guest-local",
            email: null,
            is_guest: true,
            display_name: "Guest",
            auth_mode: "phase0_local_fallback",
          },
        },
      });
    } finally {
      setGuestPending(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--deep)] md:flex md:items-center md:justify-center md:bg-[var(--paper)] md:p-6">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[var(--deep)] md:min-h-0 md:overflow-hidden md:rounded-[24px] md:border md:border-[var(--line)] md:shadow-lg">
        {/* Top half: deep-green hero with reverse logo lockup and 3D/2D scene */}
        <header className="relative flex flex-col px-4 pt-3 pb-4 text-[var(--on-deep)]">
          <div className="flex items-center justify-between gap-2">
            <Logo variant="lockup" reverse size={32} />
            <ThemeToggle onDarkSurface />
          </div>

          <p className="mt-1 px-2 text-[14px] font-medium text-[var(--on-deep-muted)]">
            Find the size that actually fits.
          </p>

          <div
            role="img"
            aria-label="Illustration of a T-shirt with a chest measuring tape and size M badge"
            className="mt-2 h-[196px] w-full"
          >
            {enable3D && !sceneCaps.use2DFallback ? (
              <Suspense fallback={<TShirtScene2D />}>
                <LazyTShirtScene3D reducedMotion={sceneCaps.reducedMotion} />
              </Suspense>
            ) : (
              <TShirtScene2D />
            )}
          </div>
        </header>

        {/* Bottom half: paper-colored sheet with rounded top corners holding the sign-in form */}
        <main className="flex flex-1 flex-col rounded-t-[24px] bg-[var(--paper)] px-6 pt-6 pb-8 text-[var(--ink)]">
          <div className="mb-5">
            <h1 className="text-[24px] leading-[1.2] font-bold text-[var(--ink)]">Sign in</h1>
            <p className="mt-1 text-[14px] text-[var(--muted)]">
              Use your account to keep saved measurements, or continue as a guest.
            </p>
          </div>

          {serverError && (
            <div
              role="alert"
              className="mb-4 rounded-[12px] border border-[var(--error-border)] bg-[var(--error-bg)] px-4 py-3 text-[14px] text-[var(--error-text)]"
            >
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="signin-email"
                className="mb-1.5 block text-[14px] font-semibold text-[var(--ink)]"
              >
                Email
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                aria-invalid={errors.email ? "true" : "false"}
                aria-describedby={errors.email ? "signin-email-error" : undefined}
                {...register("email")}
                className="h-[52px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--surface)] px-4 text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)]"
              />
              {errors.email && (
                <p
                  id="signin-email-error"
                  role="alert"
                  className="mt-1.5 text-[13px] text-[var(--error-text)]"
                >
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="mb-1.5 block text-[14px] font-semibold text-[var(--ink)]"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="signin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="At least 8 characters"
                  aria-invalid={errors.password ? "true" : "false"}
                  aria-describedby={errors.password ? "signin-password-error" : undefined}
                  {...register("password")}
                  className="h-[52px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--surface)] pr-16 pl-4 text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] px-2 text-[13px] font-semibold text-[var(--forest)] hover:bg-[var(--mist-surface)]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {errors.password && (
                <p
                  id="signin-password-error"
                  role="alert"
                  className="mt-1.5 text-[13px] text-[var(--error-text)]"
                >
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[14px]">
              <Link
                to="/forgot-password"
                className="inline-flex min-h-[44px] items-center font-medium text-[var(--forest)] underline-offset-4 hover:underline"
              >
                Forgot password?
              </Link>
              <Link
                to="/create-account"
                className="inline-flex min-h-[44px] items-center font-medium text-[var(--forest)] underline-offset-4 hover:underline"
              >
                Create account
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || guestPending}
              className="h-[52px] w-full cursor-pointer rounded-[14px] bg-[var(--forest)] px-5 text-[16px] font-semibold text-[var(--on-forest)] transition-colors hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? "Signing in..." : "Sign in"}
            </button>

            <button
              type="button"
              onClick={handleGuest}
              disabled={isSubmitting || guestPending}
              className="h-[52px] w-full cursor-pointer rounded-[14px] border border-[var(--field-border)] bg-[var(--surface)] px-5 text-[16px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--mist-surface)] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {guestPending ? "Starting guest session..." : "Continue as guest"}
            </button>

            {clientEnv.enableGoogleSignIn && (
              <button
                type="button"
                disabled
                className="h-[52px] w-full rounded-[14px] border border-[var(--line)] bg-[var(--surface)] px-5 text-[15px] font-medium text-[var(--muted)]"
              >
                Google sign-in (enabled in Phase 3)
              </button>
            )}
          </form>

          <div className="mt-5 flex flex-col items-center text-center text-[13px] text-[var(--muted)]">
            <p>By continuing, you agree to our</p>
            <p className="flex items-center justify-center gap-1">
              <Link
                to="/terms"
                className="inline-flex min-h-[44px] items-center px-1.5 font-medium text-[var(--forest)] underline"
              >
                Terms
              </Link>
              <span aria-hidden="true">and</span>
              <span>
                <Link
                  to="/privacy"
                  className="inline-flex min-h-[44px] items-center px-1.5 font-medium text-[var(--forest)] underline"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
