import type { FormEvent, RefObject } from "react";
import { Mail, Phone } from "lucide-react";
import { isPhoneLikeInput } from "../../lib/authValidation";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";
import { PasswordInput } from "./PasswordInput";
import { VerificationCodePanel, type VerifyCodeResult } from "./VerificationCodePanel";

export interface ForgotPasswordFormProps {
  step: "request" | "verify" | "reset";
  forgotHeadingRef: RefObject<HTMLHeadingElement | null>;
  resetHeadingRef: RefObject<HTMLHeadingElement | null>;
  identifier: string;
  onIdentifierChange: (val: string) => void;
  fieldError: string | null;
  busy: boolean;
  challenge: {
    maskedDestination: string;
    deliveryChannel: "email" | "phone";
    codeLength: number;
    devPreviewCode: string | null;
  } | null;
  newPassword: string;
  onNewPasswordChange: (val: string) => void;
  confirmPassword: string;
  onConfirmPasswordChange: (val: string) => void;
  resetError: string | null;
  onRequestCode: (e: FormEvent) => void;
  onVerifyCode: (code: string) => Promise<VerifyCodeResult>;
  onResendCode: () => Promise<void>;
  onCompleteReset: (e: FormEvent) => void;
  onExit: () => void;
}

export function ForgotPasswordForm({
  step,
  forgotHeadingRef,
  resetHeadingRef,
  identifier,
  onIdentifierChange,
  fieldError,
  busy,
  challenge,
  newPassword,
  onNewPasswordChange,
  confirmPassword,
  onConfirmPasswordChange,
  resetError,
  onRequestCode,
  onVerifyCode,
  onResendCode,
  onCompleteReset,
  onExit,
}: ForgotPasswordFormProps) {
  if (step === "verify" && challenge) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] font-semibold tracking-[0.14em] text-[#174DA1] uppercase dark:text-[#8DBEFF]">
            Verification Required
          </p>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] cursor-pointer items-center text-[13px] font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
          >
            Back to sign in
          </button>
        </div>

        {challenge.devPreviewCode && (
          <div
            role="status"
            data-testid="mock-reset-code-banner"
            className="rounded-[12px] border border-[#205DB8]/30 bg-[#E7EDF5] px-3.5 py-2.5 text-[13px] font-medium text-[#101828] dark:border-[#8DBEFF]/35 dark:bg-[#182742] dark:text-[#EAF2FF]"
          >
            Preview {challenge.deliveryChannel === "phone" ? "SMS" : "email"} code:{" "}
            <strong className="font-mono tracking-[0.18em]">{challenge.devPreviewCode}</strong>
          </div>
        )}

        <VerificationCodePanel
          maskedDestination={challenge.maskedDestination}
          codeLength={challenge.codeLength}
          onVerify={onVerifyCode}
          onResend={onResendCode}
        />
      </div>
    );
  }

  if (step === "reset") {
    return (
      <div className="w-full">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-[#174DA1] uppercase dark:text-[#8DBEFF]">
          Password Reset
        </p>
        <h1
          ref={resetHeadingRef}
          tabIndex={-1}
          className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none"
        >
          Change your password
        </h1>
        <p className="mt-1 text-[14px] text-[var(--auth-muted)]">
          Set a new password (minimum 8 characters) for your account.
        </p>

        {resetError && (
          <div
            role="alert"
            className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
          >
            {resetError}
          </div>
        )}

        <form onSubmit={onCompleteReset} noValidate className="mt-5 space-y-4">
          <PasswordInput
            id="auth-reset-new-password"
            autoComplete="new-password"
            label="New password"
            value={newPassword}
            valueText={newPassword}
            onChange={(e) => onNewPasswordChange(e.target.value)}
            showStrength
          />

          <PasswordInput
            id="auth-reset-confirm-password"
            autoComplete="new-password"
            label="Confirm new password"
            value={confirmPassword}
            valueText={confirmPassword}
            onChange={(e) => onConfirmPasswordChange(e.target.value)}
          />

          <AuthButton
            type="submit"
            label="Change password"
            loadingLabel="Updating password…"
            submitState={busy ? "submitting" : "idle"}
          />

          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] cursor-pointer items-center text-[13.5px] font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
          >
            Back to sign in
          </button>
        </form>
      </div>
    );
  }

  const isPhone = isPhoneLikeInput(identifier);
  return (
    <div className="w-full">
      <p className="text-[12px] font-semibold tracking-[0.14em] text-[#174DA1] uppercase dark:text-[#8DBEFF]">
        Account Recovery
      </p>
      <h1
        ref={forgotHeadingRef}
        tabIndex={-1}
        className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none"
      >
        Reset your password
      </h1>
      <p className="mt-1 text-[14px] text-[var(--auth-muted)]">
        Enter the email address or phone number on your account for a 6-digit verification code.
      </p>

      {fieldError && (
        <div
          role="alert"
          className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {fieldError}
        </div>
      )}

      <form onSubmit={onRequestCode} noValidate className="mt-5 space-y-4">
        <AnimatedInput
          id="auth-forgot-identifier"
          type="text"
          autoComplete="username"
          label="Email or phone"
          icon={
            isPhone ? <Phone size={18} strokeWidth={1.9} /> : <Mail size={18} strokeWidth={1.9} />
          }
          value={identifier}
          valueText={identifier}
          onChange={(e) => onIdentifierChange(e.target.value)}
        />

        <AuthButton
          type="submit"
          label="Send reset code"
          loadingLabel="Sending reset code…"
          submitState={busy ? "submitting" : "idle"}
        />

        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-[44px] cursor-pointer items-center text-[13.5px] font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
        >
          Back to sign in
        </button>
      </form>
    </div>
  );
}
