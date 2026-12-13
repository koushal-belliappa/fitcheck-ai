import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { BrassKeyIcon } from "../icons/FitCheckIcons";

export type VerifyCodeResult =
  { ok: true; message?: string } | { ok: false; reason: "expired" | "invalid"; message: string };

export interface VerificationCodePanelProps {
  codeLength?: number;
  maskedDestination: string;
  initialResendSeconds?: number;
  onVerify: (code: string) => Promise<VerifyCodeResult>;
  onResend?: () => Promise<void>;
  onCancel?: () => void;
  cancelLabel?: string;
}

/**
 * Black Glass & Gold one-time verification code panel.
 * Renders visual digit slots over one single accessible OTP input so full-code paste,
 * mobile SMS autofill, individual editing, and Enter submission work uniformly.
 */
export function VerificationCodePanel({
  codeLength = 6,
  maskedDestination,
  initialResendSeconds = 30,
  onVerify,
  onResend,
  onCancel,
  cancelLabel = "Back to sign in",
}: VerificationCodePanelProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(initialResendSeconds);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<"expired" | "invalid" | null>(null);
  const [verifiedMsg, setVerifiedMsg] = useState<string | null>(null);

  useEffect(() => {
    setCode("");
    setErrorMsg(null);
    setErrorReason(null);
    setVerifiedMsg(null);
    setResendSeconds(initialResendSeconds);
  }, [codeLength, maskedDestination, initialResendSeconds]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setResendSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const sanitizeDigits = (raw: string) => raw.replace(/\D/g, "").slice(0, codeLength);

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length < codeLength) {
      setErrorMsg(`Enter all ${codeLength} digits to verify.`);
      setErrorReason("invalid");
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setErrorReason(null);
    try {
      const outcome = await onVerify(code);
      if (outcome.ok) {
        setVerifiedMsg(outcome.message ?? "Code verified.");
      } else {
        setErrorMsg(outcome.message);
        setErrorReason(outcome.reason);
        if (outcome.reason === "expired") {
          setResendSeconds(0);
        }
        inputRef.current?.focus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resending || resendSeconds > 0) return;
    setResending(true);
    setErrorMsg(null);
    setErrorReason(null);
    setVerifiedMsg(null);
    setCode("");
    try {
      await onResend?.();
      setResendSeconds(initialResendSeconds > 0 ? initialResendSeconds : 30);
      inputRef.current?.focus();
    } finally {
      setResending(false);
    }
  };

  const activeSlot = Math.min(code.length, codeLength - 1);

  return (
    <div
      data-dark-surface="true"
      className="relative overflow-hidden rounded-[20px] border border-[#EABC49]/35 bg-[#080F0D]/95 p-6 text-[#F2F6F4] shadow-[0_24px_60px_rgba(0,0,0,0.62)] backdrop-blur-xl sm:p-7"
    >
      {/* Clipped gold corner accents */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-2 h-3.5 w-3.5 border-t-2 border-l-2 border-[#EABC49]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2 right-2 h-3.5 w-3.5 border-t-2 border-r-2 border-[#EABC49]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 border-b-2 border-l-2 border-[#EABC49]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-2 bottom-2 h-3.5 w-3.5 border-r-2 border-b-2 border-[#EABC49]/75"
      />

      <div className="flex items-start gap-3">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#EABC49]/40 bg-[#14201C] text-[#EABC49]">
          <BrassKeyIcon size={20} />
        </div>
        <div>
          <h2 className="font-display text-[30px] leading-none font-bold text-[#F5F8F6]">
            Enter verification code
          </h2>
          <p className="mt-1.5 text-[14px] text-[#B7C7C1]">
            Sent a {codeLength}-digit code to{" "}
            <strong className="font-semibold text-[#F6E2A2]">{maskedDestination}</strong>.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#F98B72]/60 bg-[#3B1815] px-3.5 py-2.5 text-[13px] font-medium text-[#FFDAD2]"
        >
          <span>{errorMsg}</span>
          {errorReason === "expired" && (
            <button
              type="button"
              onClick={() => void handleResend()}
              className="inline-flex min-h-[36px] cursor-pointer items-center rounded-[8px] border border-[#EABC49] px-3 text-[12px] font-bold text-[#FCE9A6]"
            >
              Send fresh code
            </button>
          )}
        </div>
      )}

      {verifiedMsg && (
        <p
          role="status"
          className="mt-4 rounded-[12px] border border-[#6FD4B8]/50 bg-[#0F2F27] px-3.5 py-2.5 text-[13px] font-semibold text-[#A7F3D0]"
        >
          {verifiedMsg}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div>
          <label
            htmlFor={inputId}
            className="block text-[12px] font-bold tracking-wider text-[#B9CAC3] uppercase"
          >
            One-time code ({codeLength} digits)
          </label>

          <div
            onClick={() => inputRef.current?.focus()}
            className="relative mt-2.5 flex items-center justify-between gap-2"
          >
            {Array.from({ length: codeLength }, (_, idx) => {
              const char = code[idx] ?? "";
              const isActive = focused && idx === activeSlot;
              const showCaret = isActive && !char;
              return (
                <div
                  key={idx}
                  aria-hidden="true"
                  className={`tabular-nums relative flex h-[54px] flex-1 items-center justify-center rounded-[10px] border text-[22px] font-bold transition-colors ${
                    isActive
                      ? "border-[#EABC49] bg-[#101C19] text-[#FCE9A6] ring-1 ring-[#EABC49]/55"
                      : char
                        ? "border-[#6FD4B8]/45 bg-[#0E1916] text-[#F2F6F4]"
                        : "border-white/15 bg-[#050A09] text-[#B7C7C1]"
                  }`}
                >
                  {char ||
                    (showCaret && (
                      <span className="h-6 w-[2px] animate-pulse rounded-full bg-[#EABC49] motion-reduce:animate-none" />
                    ))}
                </div>
              );
            })}

            {/* Single accessible native input backing all visual digit slots */}
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={codeLength}
              aria-label={`Verification code, ${codeLength} digits`}
              value={code}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onPaste={(e) => {
                const pasted = sanitizeDigits(e.clipboardData.getData("text"));
                if (pasted) {
                  e.preventDefault();
                  setCode(pasted);
                  setErrorMsg(null);
                  setErrorReason(null);
                }
              }}
              onChange={(e) => {
                setCode(sanitizeDigits(e.target.value));
                setErrorMsg(null);
                setErrorReason(null);
                setVerifiedMsg(null);
              }}
              className="absolute inset-0 h-full w-full cursor-text opacity-0"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || code.length < codeLength}
          className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] bg-[#EABC49] px-5 text-[15px] font-bold text-[#141A18] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Verifying…" : "Verify"}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <button
            type="button"
            disabled={resendSeconds > 0 || resending}
            onClick={() => void handleResend()}
            className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-[#F6E2A2] underline underline-offset-4 disabled:cursor-not-allowed disabled:text-[#8E9E98] disabled:no-underline"
          >
            {resending
              ? "Sending fresh code…"
              : resendSeconds > 0
                ? `Resend code in ${resendSeconds}s`
                : "Resend code"}
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[44px] cursor-pointer items-center font-medium text-[#B7C7C1] underline underline-offset-4 hover:text-white"
            >
              {cancelLabel}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
