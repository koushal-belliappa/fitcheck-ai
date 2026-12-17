import type { CSSProperties, RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Mail, Phone } from "lucide-react";
import type { SavedLoginHint } from "../../lib/savedCredentials";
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
  loginStep: "identifier" | "password";
  identifierChannel: "phone" | "email";
  onToggleIdentifierChannel: () => void;
  onAdvanceIdentifier: () => void;
  onEditIdentifier: () => void;
  savePassword: boolean;
  onSavePasswordChange: (checked: boolean) => void;
  savedHint: SavedLoginHint | null;
  onUseSavedHint: (hint: SavedLoginHint) => void;
  onClearSavedHint: () => void;
  googleMode: "oauth" | "demo" | "unconfigured" | "disabled";
  onContinueGoogle: () => void;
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

function GoogleMarkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.57-5.14 3.57-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function LoginForm({
  form,
  headingRef,
  loginStep,
  identifierChannel,
  onToggleIdentifierChannel,
  onAdvanceIdentifier,
  onEditIdentifier,
  savePassword,
  onSavePasswordChange,
  savedHint,
  onUseSavedHint,
  onClearSavedHint,
  googleMode,
  onContinueGoogle,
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
  const isPhoneMode = identifierChannel === "phone";

  const identifierField = form.register("identifier");
  const passwordField = form.register("password");

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (loginStep === "identifier") {
      e.preventDefault();
      onAdvanceIdentifier();
      return;
    }
    void form.handleSubmit(onSubmit, onInvalid)(e);
  };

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
          {loginStep === "identifier"
            ? "Enter your phone number first, or continue with Google."
            : "Enter your password to unlock your saved fit profiles."}
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 rounded-[12px] border border-[var(--forest)]/25 bg-[var(--mist)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ink)] dark:border-[#6FD4B8]/30 dark:bg-[#1B2B26] dark:text-[#EEF2F0]"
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

      {loginStep === "identifier" && savedHint && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--forest)]/25 bg-[var(--mist)]/75 px-3.5 py-2 text-[12.5px] dark:border-[#6FD4B8]/30 dark:bg-[#1B2B26]">
          <div className="min-w-0">
            <span className="font-semibold text-[var(--auth-ink)]">
              Saved {savedHint.method === "email" ? "email" : "phone"}:{" "}
            </span>
            <span className="font-mono text-[var(--auth-muted)]">{savedHint.identifier}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUseSavedHint(savedHint)}
              className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] bg-[#123D32] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0B2720] dark:bg-[#6FD4B8] dark:text-[#0B2720] dark:hover:bg-[#8FE3C8]"
            >
              Use saved login
            </button>
            <button
              type="button"
              onClick={onClearSavedHint}
              aria-label="Forget saved login on this device"
              className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] px-2 text-[12px] font-medium text-[var(--auth-muted)] hover:underline"
            >
              Forget
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleFormSubmit} noValidate method="post" className="mt-5 space-y-3.5">
        {loginStep === "identifier" ? (
          <>
            <div className={staggerClass} style={staggerStyle?.(1)}>
              <AnimatedInput
                id="auth-identifier-login"
                type={isPhoneMode ? "tel" : "email"}
                autoComplete={isPhoneMode ? "tel" : "email"}
                label={isPhoneMode ? "Phone number" : "Email address"}
                icon={
                  isPhoneMode ? (
                    <Phone size={18} strokeWidth={1.9} />
                  ) : (
                    <Mail size={18} strokeWidth={1.9} />
                  )
                }
                valueText={identifierValue}
                error={form.formState.errors.identifier?.message}
                {...identifierField}
              />

              <div className="mt-1 flex items-center justify-between px-0.5 text-[12.5px]">
                <span className="text-[var(--auth-muted)]">
                  {isPhoneMode ? "Include country code e.g. +1" : "Using your account email"}
                </span>
                <button
                  type="button"
                  onClick={onToggleIdentifierChannel}
                  className="inline-flex min-h-[36px] cursor-pointer items-center font-semibold text-[var(--auth-link)] hover:underline"
                >
                  {isPhoneMode ? "Use email instead" : "Use phone number"}
                </button>
              </div>
            </div>

            <div className={staggerClass} style={staggerStyle?.(2)}>
              <AuthButton
                type="submit"
                label="Continue"
                loadingLabel="Continuing…"
                submitState="idle"
              />
            </div>

            {googleMode !== "disabled" && (
              <div className={staggerClass} style={staggerStyle?.(3)}>
                <button
                  type="button"
                  onClick={onContinueGoogle}
                  disabled={guestLoading || submitState !== "idle"}
                  className="flex h-[48px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[14px] border border-[var(--auth-input-border)] bg-[var(--auth-form-surface)] px-4 text-[14px] font-semibold text-[var(--auth-ink)] transition-colors duration-150 hover:bg-[var(--auth-input-bg)] disabled:opacity-60"
                >
                  <GoogleMarkIcon />
                  <span>Continue with Google</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Hidden readonly username input helps password managers associate phone/email with password */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={identifierValue}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />

            <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--auth-input-border)] bg-[var(--auth-input-bg)] px-3.5 py-2">
              <div className="flex min-w-0 items-center gap-2 text-[13.5px]">
                <span className="text-[var(--auth-link)]" aria-hidden="true">
                  {isPhoneMode ? <Phone size={15} /> : <Mail size={15} />}
                </span>
                <span className="truncate font-medium text-[var(--auth-ink)]">
                  {identifierValue}
                </span>
              </div>
              <button
                type="button"
                onClick={onEditIdentifier}
                className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center rounded-[8px] px-2 text-[12.5px] font-semibold text-[var(--auth-link)] hover:underline"
              >
                Change
              </button>
            </div>

            <div className={staggerClass} style={staggerStyle?.(1)}>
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
                  checked={savePassword}
                  onChange={(e) => onSavePasswordChange(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--auth-input-border)] accent-[#123D32] dark:accent-[#6FD4B8]"
                />
                <span>Save login password</span>
              </label>

              <button
                type="button"
                onClick={onForgotPassword}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[var(--auth-link)] hover:underline focus-visible:underline"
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
          </>
        )}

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
          className={`flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-[13.5px] ${staggerClass}`}
          style={staggerStyle?.(5)}
        >
          <span className="text-[var(--auth-muted)]">Don&rsquo;t have an account?</span>
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[var(--auth-link)] hover:underline"
          >
            Create account
          </button>
        </div>
      </form>
    </div>
  );
}
