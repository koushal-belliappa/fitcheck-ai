import type { CSSProperties, RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Mail, Phone } from "lucide-react";
import { isPhoneLikeInput } from "../../lib/authValidation";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";
import { PasswordInput } from "./PasswordInput";

export interface LoginFormValues {
  identifier: string;
  password: string;
}

export interface LoginFormProps {
  form: UseFormReturn<LoginFormValues>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  rememberMe: boolean;
  onRememberMeChange: (checked: boolean) => void;
  submitState: "idle" | "submitting" | "confirmed";
  guestLoading: boolean;
  serverError: string | null;
  statusMessage: string | null;
  onSubmit: (values: LoginFormValues) => void;
  onInvalid: () => void;
  onContinueGuest: () => void;
  onForgotPassword: () => void;
  onSwitchToRegister: () => void;
  staggerClass?: string;
  staggerStyle?: (slot: number) => CSSProperties | undefined;
}

export function LoginForm({
  form,
  headingRef,
  rememberMe,
  onRememberMeChange,
  submitState,
  guestLoading,
  serverError,
  statusMessage,
  onSubmit,
  onInvalid,
  onContinueGuest,
  onForgotPassword,
  onSwitchToRegister,
  staggerClass = "",
  staggerStyle,
}: LoginFormProps) {
  const identifierValue = form.watch("identifier") || "";
  const passwordValue = form.watch("password") || "";
  const isPhone = isPhoneLikeInput(identifierValue);

  const identifierField = form.register("identifier");
  const passwordField = form.register("password");

  return (
    <div className="w-full">
      <div className={staggerClass} style={staggerStyle?.(0)}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[32px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none sm:text-[34px]"
        >
          Sign in
        </h1>
        <p className="mt-1 text-[14px] text-[var(--auth-muted)]">
          Use your email or phone number to access your fit profiles.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 rounded-[12px] border border-[#205DB8]/25 bg-[#E7EDF5] px-3.5 py-2.5 text-[13px] font-medium text-[#174DA1] dark:border-[#8DBEFF]/30 dark:bg-[#182742] dark:text-[#C5DEFF]"
        >
          {statusMessage}
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} noValidate className="mt-6 space-y-4">
        <div className={staggerClass} style={staggerStyle?.(1)}>
          <AnimatedInput
            id="auth-identifier-login"
            type="text"
            autoComplete="username"
            label="Email or phone"
            icon={
              isPhone ? <Phone size={18} strokeWidth={1.9} /> : <Mail size={18} strokeWidth={1.9} />
            }
            valueText={identifierValue}
            error={form.formState.errors.identifier?.message}
            {...identifierField}
          />
        </div>

        <div className={staggerClass} style={staggerStyle?.(2)}>
          <PasswordInput
            id="auth-password-login"
            autoComplete="current-password"
            label="Password"
            valueText={passwordValue}
            error={form.formState.errors.password?.message}
            {...passwordField}
          />
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 text-[13px] ${staggerClass}`}
          style={staggerStyle?.(2)}
        >
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-medium text-[var(--auth-ink)] select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => onRememberMeChange(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--auth-input-border)] accent-[#205DB8]"
            />
            <span>Remember me</span>
          </label>

          <button
            type="button"
            onClick={onForgotPassword}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[#174DA1] hover:underline focus-visible:underline dark:text-[#8DBEFF]"
          >
            Forgot password?
          </button>
        </div>

        <div className={staggerClass} style={staggerStyle?.(3)}>
          <AuthButton
            type="submit"
            label="Sign in"
            loadingLabel="Signing in…"
            confirmedLabel="Signed in"
            submitState={submitState}
          />
        </div>

        <div
          className={`flex items-center gap-3 py-0.5 text-[12px] font-medium text-[var(--auth-muted)] ${staggerClass}`}
          style={staggerStyle?.(4)}
        >
          <span className="h-px flex-1 bg-[var(--auth-input-border)]" aria-hidden="true" />
          <span>or</span>
          <span className="h-px flex-1 bg-[var(--auth-input-border)]" aria-hidden="true" />
        </div>

        <div className={staggerClass} style={staggerStyle?.(4)}>
          <button
            type="button"
            disabled={guestLoading || submitState !== "idle"}
            onClick={onContinueGuest}
            className="flex h-[48px] w-full cursor-pointer items-center justify-center rounded-[14px] border border-[var(--auth-input-border)] bg-transparent px-4 text-[14px] font-semibold text-[var(--auth-ink)] transition-colors duration-150 hover:bg-[var(--auth-input-bg)] disabled:opacity-60"
          >
            {guestLoading ? "Starting guest session…" : "Continue as guest"}
          </button>
        </div>

        <div
          className={`flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[13.5px] ${staggerClass}`}
          style={staggerStyle?.(5)}
        >
          <span className="text-[var(--auth-muted)]">Don&rsquo;t have an account?</span>
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
          >
            Create account
          </button>
        </div>
      </form>
    </div>
  );
}
