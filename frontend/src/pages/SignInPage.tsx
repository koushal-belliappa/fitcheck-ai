import { zodResolver } from "@hookform/resolvers/zod";
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { FitBackground } from "../components/FitBackground";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";
import { TShirtScene2D } from "../components/TShirtScene2D";
import {
  VerificationCodePanel,
  type VerifyCodeResult,
} from "../components/auth/VerificationCodePanel";
import {
  BrassKeyIcon,
  EnvelopeFlapIcon,
  FindSizeIcon,
  FitProfileIcon,
  PasswordEyeIcon,
  PhoneCallIcon,
} from "../components/icons/FitCheckIcons";
import {
  classifyAuthIdentifier,
  isPhoneLikeInput,
  normalizeEmailInput,
  normalizePhoneInput,
} from "../lib/authValidation";
import { useTheme } from "../lib/theme";
import { v1Api, V1ApiError } from "../lib/v1Api";
import { detectSceneCapabilities, schedule3DActivation, useSceneCapabilities } from "../lib/webgl";

const TShirtScene3D = lazy(() => import("../components/TShirtScene3D"));

const loginSchema = z.object({
  identifier: z
    .string()
    .refine(
      (val) => classifyAuthIdentifier(val) !== null,
      "Enter a valid email address or phone number."
    ),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const registerSchema = z
  .object({
    email: z.string(),
    phone: z.string(),
    password: z.string().min(8, "Password must be at least 8 characters."),
  })
  .superRefine((vals, ctx) => {
    const email = vals.email.trim();
    const phone = vals.phone.trim();
    if (!email && !phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter an email address or phone number.",
      });
      return;
    }
    if (email && normalizeEmailInput(email) === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter a valid email address.",
      });
    }
    if (phone && normalizePhoneInput(phone) === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "Enter a valid phone number (7–15 digits, optional + country code).",
      });
    }
  });

type LoginFormValues = z.infer<typeof loginSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

interface StrengthEvaluation {
  segments: number;
  label: string;
  barColor: string;
  textColor: string;
}

function evaluatePasswordStrength(password: string): StrengthEvaluation {
  if (!password) {
    return {
      segments: 0,
      label: "Minimum 8 characters required",
      barColor: "bg-[var(--line)]",
      textColor: "text-[var(--muted)]",
    };
  }
  if (password.length < 8) {
    return {
      segments: 1,
      label: `Too short (${password.length}/8 characters)`,
      barColor: "bg-[#D95338]",
      textColor: "text-[#A3321C] dark:text-[#FFB4A2]",
    };
  }
  let score = 2;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password) && /\d|[^A-Za-z0-9]/.test(password)) {
    score += 1;
  }
  if (score >= 4) {
    return {
      segments: 4,
      label: "Strong — exceeds 8-character rule",
      barColor: "bg-[#123D32] dark:bg-[#6FD4B8]",
      textColor: "text-[#123D32] dark:text-[#A7F3D0]",
    };
  }
  if (score === 3) {
    return {
      segments: 3,
      label: "Good — meets 8-character rule",
      barColor: "bg-[#1E6B56] dark:bg-[#4FB8A3]",
      textColor: "text-[#1E6B56] dark:text-[#B8EFE2]",
    };
  }
  return {
    segments: 2,
    label: "Fair — meets 8-character minimum",
    barColor: "bg-[#C86D3B] dark:bg-[#EABC49]",
    textColor: "text-[#8A3B12] dark:text-[#FBE8A6]",
  };
}

interface OutgoingGhost {
  from: "login" | "register";
  emailSnapshot: string;
}

export default function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get("next")?.startsWith("/") ? searchParams.get("next")! : "/app";
  const { theme } = useTheme();
  const { reducedMotion } = useSceneCapabilities();

  const [mode, setMode] = useState<"login" | "register">(() =>
    searchParams.get("mode") === "register" ? "register" : "login"
  );
  const [sweepDir, setSweepDir] = useState<"idle" | "to-register" | "to-login">("idle");
  const [staggerActive, setStaggerActive] = useState(false);
  const [outgoingGhost, setOutgoingGhost] = useState<OutgoingGhost | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<
    "identifier" | "email" | "phone" | "password" | null
  >(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [coralEdgeActive, setCoralEdgeActive] = useState(false);
  const [canRender3D, setCanRender3D] = useState(false);
  const [focusPulseCount, setFocusPulseCount] = useState(0);
  const [guestLoading, setGuestLoading] = useState(false);
  const [submitState, setSubmitState] = useState<"idle" | "submitting" | "confirmed" | "flipped">(
    "idle"
  );

  // Forgot password -> 6-digit OTP -> Set new password state
  const [forgotStep, setForgotStep] = useState<"request" | "verify" | "reset" | null>(() =>
    searchParams.get("mode") === "forgot" ? "request" : null
  );
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [forgotFieldError, setForgotFieldError] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotChallenge, setForgotChallenge] = useState<{
    maskedDestination: string;
    deliveryChannel: "email" | "phone";
    codeLength: number;
    devPreviewCode: string | null;
  } | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newResetPassword, setNewResetPassword] = useState("");
  const [confirmResetPassword, setConfirmResetPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetFieldError, setResetFieldError] = useState<string | null>(null);

  const hasSentFocusReflectionRef = useRef(false);
  const loginHeadingRef = useRef<HTMLHeadingElement>(null);
  const registerHeadingRef = useRef<HTMLHeadingElement>(null);
  const forgotHeadingRef = useRef<HTMLHeadingElement>(null);
  const resetHeadingRef = useRef<HTMLHeadingElement>(null);
  const coralTimerRef = useRef<number | undefined>(undefined);
  const navTimerRef = useRef<number | undefined>(undefined);
  const sweepTimerRef = useRef<number | undefined>(undefined);
  const ghostTimerRef = useRef<number | undefined>(undefined);
  const staggerTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const cap = detectSceneCapabilities();
    if (cap.use2DFallback) return;
    return schedule3DActivation(() => setCanRender3D(true));
  }, []);

  useEffect(() => {
    return () => {
      if (coralTimerRef.current !== undefined) window.clearTimeout(coralTimerRef.current);
      if (navTimerRef.current !== undefined) window.clearTimeout(navTimerRef.current);
      if (sweepTimerRef.current !== undefined) window.clearTimeout(sweepTimerRef.current);
      if (ghostTimerRef.current !== undefined) window.clearTimeout(ghostTimerRef.current);
      if (staggerTimerRef.current !== undefined) window.clearTimeout(staggerTimerRef.current);
    };
  }, []);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", phone: "", password: "" },
  });

  const identifierValue = loginForm.watch("identifier") || "";
  const registerEmailValue = registerForm.watch("email") || "";
  const registerPhoneValue = registerForm.watch("phone") || "";
  const registerPasswordValue = registerForm.watch("password") || "";
  const passwordStrength = evaluatePasswordStrength(registerPasswordValue);
  const resetStrength = evaluatePasswordStrength(newResetPassword);
  const loginIdentifierIsPhone = isPhoneLikeInput(identifierValue);

  const handleFieldFocus = (field: "identifier" | "email" | "phone" | "password") => {
    setFocusedField(field);
    if (!hasSentFocusReflectionRef.current) {
      hasSentFocusReflectionRef.current = true;
      setFocusPulseCount((n) => n + 1);
    }
  };

  const triggerCoralFeedback = () => {
    setCoralEdgeActive(true);
    if (coralTimerRef.current !== undefined) window.clearTimeout(coralTimerRef.current);
    coralTimerRef.current = window.setTimeout(() => {
      setCoralEdgeActive(false);
    }, 1500);
  };

  const switchMode = (nextMode: "login" | "register") => {
    if (nextMode === mode && forgotStep === null) return;
    setForgotStep(null);
    setForgotChallenge(null);
    setResetToken(null);
    setServerError(null);
    setStatusMessage(null);
    setCoralEdgeActive(false);
    loginForm.clearErrors();
    registerForm.clearErrors();

    const preservedSnapshot =
      mode === "login"
        ? loginForm.getValues("identifier") || ""
        : registerForm.getValues("email") || registerForm.getValues("phone") || "";

    if (mode === "login" && nextMode === "register") {
      const idVal = (loginForm.getValues("identifier") || "").trim();
      const pwVal = loginForm.getValues("password") || "";
      if (idVal) {
        if (isPhoneLikeInput(idVal)) {
          registerForm.setValue("phone", idVal);
          registerForm.setValue("email", "");
        } else {
          registerForm.setValue("email", idVal);
        }
      }
      if (pwVal && !registerForm.getValues("password")) {
        registerForm.setValue("password", pwVal);
      }
    } else if (mode === "register" && nextMode === "login") {
      const regEmail = (registerForm.getValues("email") || "").trim();
      const regPhone = (registerForm.getValues("phone") || "").trim();
      const pwVal = registerForm.getValues("password") || "";
      if (regEmail || regPhone) {
        loginForm.setValue("identifier", regEmail || regPhone);
      }
      if (pwVal && !loginForm.getValues("password")) {
        loginForm.setValue("password", pwVal);
      }
    }

    if (sweepTimerRef.current !== undefined) window.clearTimeout(sweepTimerRef.current);
    if (ghostTimerRef.current !== undefined) window.clearTimeout(ghostTimerRef.current);
    if (staggerTimerRef.current !== undefined) window.clearTimeout(staggerTimerRef.current);

    if (reducedMotion) {
      setOutgoingGhost(null);
      setSweepDir("idle");
      setStaggerActive(false);
      setMode(nextMode);
      window.requestAnimationFrame(() => {
        const target =
          nextMode === "register" ? registerHeadingRef.current : loginHeadingRef.current;
        target?.focus({ preventScroll: true });
      });
      return;
    }

    setOutgoingGhost({ from: mode, emailSnapshot: preservedSnapshot });
    setSweepDir(nextMode === "register" ? "to-register" : "to-login");
    setStaggerActive(true);
    setMode(nextMode);

    ghostTimerRef.current = window.setTimeout(() => {
      setOutgoingGhost(null);
    }, 240);

    window.requestAnimationFrame(() => {
      const target = nextMode === "register" ? registerHeadingRef.current : loginHeadingRef.current;
      target?.focus({ preventScroll: true });
    });

    staggerTimerRef.current = window.setTimeout(() => {
      setStaggerActive(false);
    }, 520);

    sweepTimerRef.current = window.setTimeout(() => {
      setSweepDir("idle");
    }, 620);
  };

  const openForgotFlow = () => {
    const prefill =
      (loginForm.getValues("identifier") || "").trim() ||
      (registerForm.getValues("email") || "").trim() ||
      (registerForm.getValues("phone") || "").trim();
    setForgotIdentifier(prefill);
    setForgotFieldError(null);
    setResetFieldError(null);
    setServerError(null);
    setStatusMessage(null);
    setCoralEdgeActive(false);
    setForgotChallenge(null);
    setResetToken(null);
    setNewResetPassword("");
    setConfirmResetPassword("");
    setForgotStep("request");
    window.requestAnimationFrame(() => {
      forgotHeadingRef.current?.focus({ preventScroll: true });
    });
  };

  const exitForgotFlow = () => {
    setForgotStep(null);
    setForgotChallenge(null);
    setResetToken(null);
    setForgotFieldError(null);
    setResetFieldError(null);
    setServerError(null);
    if (forgotIdentifier.trim()) {
      loginForm.setValue("identifier", forgotIdentifier.trim());
    }
    window.requestAnimationFrame(() => {
      loginHeadingRef.current?.focus({ preventScroll: true });
    });
  };

  const completeSignIn = () => {
    setSubmitState("confirmed");
    if (reducedMotion) {
      navigate(returnTo, { replace: true });
      return;
    }
    window.setTimeout(() => {
      setSubmitState("flipped");
    }, 240);
    navTimerRef.current = window.setTimeout(() => {
      navigate(returnTo, { replace: true });
    }, 780);
  };

  const onInvalidLogin = (fieldErrors: typeof loginForm.formState.errors) => {
    triggerCoralFeedback();
    if (fieldErrors.identifier) {
      loginForm.setFocus("identifier");
    } else if (fieldErrors.password) {
      loginForm.setFocus("password");
    }
  };

  const onInvalidRegister = (fieldErrors: typeof registerForm.formState.errors) => {
    triggerCoralFeedback();
    if (fieldErrors.email) {
      registerForm.setFocus("email");
    } else if (fieldErrors.phone) {
      registerForm.setFocus("phone");
    } else if (fieldErrors.password) {
      registerForm.setFocus("password");
    }
  };

  const onSubmitLogin = async (values: LoginFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    setCoralEdgeActive(false);
    setSubmitState("submitting");
    try {
      await v1Api.login(values.identifier, values.password);
      completeSignIn();
    } catch (err) {
      setSubmitState("idle");
      triggerCoralFeedback();
      const message =
        err instanceof Error ? err.message : "Authentication failed. Please try again.";
      setServerError(message);

      const errCode = err instanceof V1ApiError ? err.code : "";
      const errField = err instanceof V1ApiError ? err.field : null;
      if (errField === "identifier" || errCode === "INVALID_IDENTIFIER") {
        loginForm.setFocus("identifier");
      } else {
        loginForm.setFocus("password");
      }
    }
  };

  const onSubmitRegister = async (values: RegisterFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    setCoralEdgeActive(false);
    setSubmitState("submitting");
    try {
      await v1Api.register({
        email: values.email.trim() || null,
        phone: values.phone.trim() || null,
        password: values.password,
      });
      completeSignIn();
    } catch (err) {
      setSubmitState("idle");
      triggerCoralFeedback();
      const message =
        err instanceof Error ? err.message : "Could not create account. Please try again.";
      setServerError(message);

      const errCode = err instanceof V1ApiError ? err.code : "";
      const errField = err instanceof V1ApiError ? err.field : null;
      if (errField === "phone" || errCode === "INVALID_PHONE") {
        registerForm.setFocus("phone");
      } else if (
        errField === "email" ||
        errCode === "ACCOUNT_EXISTS" ||
        errCode === "INVALID_EMAIL"
      ) {
        registerForm.setFocus("email");
      } else {
        registerForm.setFocus("password");
      }
    }
  };

  const handleRequestResetCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setForgotFieldError(null);
    setServerError(null);
    const parsed = classifyAuthIdentifier(forgotIdentifier);
    if (!parsed) {
      setForgotFieldError("Enter a valid email address or phone number.");
      return;
    }
    setForgotBusy(true);
    try {
      const res = await v1Api.requestPasswordReset(forgotIdentifier.trim());
      setForgotChallenge({
        maskedDestination: res.masked_destination,
        deliveryChannel: res.delivery_channel,
        codeLength: res.code_length,
        devPreviewCode: res.dev_preview_code ?? null,
      });
      setForgotStep("verify");
    } catch (err) {
      setForgotFieldError(
        err instanceof Error ? err.message : "Could not send password reset code."
      );
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResendResetCode = async () => {
    const res = await v1Api.requestPasswordReset(forgotIdentifier.trim());
    setForgotChallenge({
      maskedDestination: res.masked_destination,
      deliveryChannel: res.delivery_channel,
      codeLength: res.code_length,
      devPreviewCode: res.dev_preview_code ?? null,
    });
  };

  const handleVerifyResetCode = async (code: string): Promise<VerifyCodeResult> => {
    try {
      const res = await v1Api.verifyResetCode(forgotIdentifier.trim(), code);
      setResetToken(res.reset_token);
      setResetFieldError(null);
      setForgotStep("reset");
      window.requestAnimationFrame(() => {
        resetHeadingRef.current?.focus({ preventScroll: true });
      });
      return { ok: true, message: "Code verified. Choose a new password." };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Verification code did not match.";
      const isExpired =
        err instanceof V1ApiError &&
        (err.code === "OTP_EXPIRED" || err.status === 410 || err.status === 429);
      return { ok: false, reason: isExpired ? "expired" : "invalid", message: msg };
    }
  };

  const handleCompletePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setResetFieldError(null);
    if (newResetPassword.length < 8) {
      setResetFieldError("New password must be at least 8 characters.");
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setResetFieldError("Passwords do not match.");
      return;
    }
    if (!resetToken) {
      setResetFieldError("Verification session expired. Request a new code.");
      return;
    }
    setForgotBusy(true);
    try {
      const res = await v1Api.resetPassword({
        reset_token: resetToken,
        new_password: newResetPassword,
      });
      setForgotStep(null);
      setForgotChallenge(null);
      setResetToken(null);
      setNewResetPassword("");
      setConfirmResetPassword("");
      setMode("login");
      loginForm.setValue("identifier", forgotIdentifier.trim());
      loginForm.setValue("password", "");
      setStatusMessage(res.message);
      window.requestAnimationFrame(() => {
        loginHeadingRef.current?.focus({ preventScroll: true });
      });
    } catch (err) {
      setResetFieldError(
        err instanceof Error ? err.message : "Could not update password. Request a fresh code."
      );
    } finally {
      setForgotBusy(false);
    }
  };

  const handleContinueGuest = async () => {
    setServerError(null);
    setStatusMessage(null);
    setCoralEdgeActive(false);
    setGuestLoading(true);
    try {
      await v1Api.getSession();
      const guestTarget = returnTo.startsWith("/tools") ? "/app" : returnTo;
      navigate(guestTarget, { replace: true });
    } catch (err) {
      triggerCoralFeedback();
      setServerError(
        err instanceof Error
          ? err.message
          : "Could not reach the FitCheck server to start a guest session. Please retry."
      );
    } finally {
      setGuestLoading(false);
    }
  };

  const identifierField = loginForm.register("identifier");
  const loginPasswordField = loginForm.register("password");
  const regEmailField = registerForm.register("email");
  const regPhoneField = registerForm.register("phone");
  const regPasswordField = registerForm.register("password");
  const isRegister = mode === "register";

  // Stagger active form heading first, then fields ~40 ms apart as diagonal sweep clears
  const staggerClass = staggerActive && !reducedMotion ? "auth-stagger-in" : "";
  const staggerStyle = (slot: number) =>
    staggerActive && !reducedMotion
      ? {
          animationDelay: `${140 + slot * 40}ms`,
        }
      : undefined;

  const seamShiftClass = mode === "register" ? "translate-x-[2.8%]" : "translate-x-0";

  return (
    <div
      style={
        {
          "--auth-card-bg": theme === "dark" ? "#161B1A" : "#FBF8F1",
        } as React.CSSProperties
      }
      className="cutting-table-grid relative flex min-h-screen flex-col overflow-x-clip bg-[var(--paper)] text-[var(--ink)]"
    >
      {/* Interactive cutting-table 2D pattern + optical glass background */}
      <FitBackground variant="login" focusPulseCount={focusPulseCount} />

      {/* Top Navigation with logo lockup on left and ink-spreading ThemeToggle in top-right */}
      <header className="relative z-30 border-b border-[var(--line)]/80 bg-[var(--paper)]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            to="/"
            aria-label="FitCheck AI landing page"
            className="inline-flex min-h-[44px] items-center rounded-[12px]"
          >
            <Logo variant="lockup" reverse={theme === "dark"} size={26} />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/app"
              className="hidden min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--ink)] sm:inline-flex"
            >
              Workspace
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main wide authentication card stage */}
      <main className="relative z-20 flex flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="w-full max-w-[940px]" style={{ perspective: 1100 }}>
          {forgotStep === "verify" && forgotChallenge ? (
            <div className="mx-auto max-w-[460px]">
              {forgotChallenge.devPreviewCode && (
                <div
                  role="note"
                  data-testid="mock-reset-code-banner"
                  className="mb-3 rounded-[14px] border border-[#EABC49]/50 bg-[#14201C] px-4 py-3 text-[13px] text-[#F6E2A2]"
                >
                  Offline delivery preview ({forgotChallenge.deliveryChannel}): enter verification
                  code{" "}
                  <strong className="font-mono text-[15px] tracking-wider text-white">
                    {forgotChallenge.devPreviewCode}
                  </strong>
                </div>
              )}
              <VerificationCodePanel
                codeLength={forgotChallenge.codeLength}
                maskedDestination={forgotChallenge.maskedDestination}
                onVerify={handleVerifyResetCode}
                onResend={handleResendResetCode}
                onCancel={exitForgotFlow}
                cancelLabel="Back to sign in"
              />
            </div>
          ) : forgotStep === "request" ? (
            <div
              data-testid="forgot-password-card"
              className="mx-auto max-w-[480px] rounded-[24px] border border-[#18211E]/15 bg-[#FBF8F1] p-6 shadow-[0_24px_64px_rgba(24,33,30,0.12)] sm:p-8 dark:border-[#6FD4B8]/25 dark:bg-[#161B1A]"
            >
              <div className="flex items-start gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#123D32]/25 bg-[#E2ECE8] text-[#123D32] dark:border-[#6FD4B8]/40 dark:bg-[#101E1A] dark:text-[#6FD4B8]">
                  <BrassKeyIcon size={20} />
                </div>
                <div>
                  <h1
                    ref={forgotHeadingRef}
                    tabIndex={-1}
                    className="font-display text-[32px] leading-none font-bold text-[#18211E] focus:outline-none dark:text-[#F4F7F5]"
                  >
                    Reset your password
                  </h1>
                  <p className="mt-1.5 text-[14px] text-[#515C58] dark:text-[#A4B0AC]">
                    Enter your email address or phone number to receive a 6-digit verification code.
                  </p>
                </div>
              </div>

              {forgotFieldError && (
                <div
                  role="alert"
                  className="mt-4 rounded-[12px] border border-[#D95338]/50 bg-[#FCE9E7] px-3.5 py-2.5 text-[13px] font-semibold text-[#7A1E17] dark:border-[#F98B72]/70 dark:bg-[#3C1A17] dark:text-[#FFDCD4]"
                >
                  {forgotFieldError}
                </div>
              )}

              <form onSubmit={handleRequestResetCode} noValidate className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="forgot-identifier"
                    className="flex items-center gap-2 text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                  >
                    {isPhoneLikeInput(forgotIdentifier) ? (
                      <PhoneCallIcon size={16} open={forgotIdentifier.length > 0} />
                    ) : (
                      <EnvelopeFlapIcon size={16} open={forgotIdentifier.length > 0} />
                    )}
                    <span>Email or phone</span>
                  </label>
                  <input
                    id="forgot-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="you@example.com or +1 555 123 4567"
                    value={forgotIdentifier}
                    onChange={(e) => {
                      setForgotIdentifier(e.target.value);
                      setForgotFieldError(null);
                    }}
                    className="auth-underline-input h-[48px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent px-0 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] bg-[#123D32] px-5 text-[15px] font-bold text-white transition-colors hover:bg-[#0B2A22] disabled:opacity-60 dark:bg-[#6FD4B8] dark:text-[#071A15]"
                >
                  {forgotBusy ? "Sending code…" : "Send reset code"}
                </button>

                <button
                  type="button"
                  onClick={exitForgotFlow}
                  className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[#9E411C] underline underline-offset-4 dark:text-[#EABC49]"
                >
                  Back to sign in
                </button>
              </form>
            </div>
          ) : forgotStep === "reset" ? (
            <div
              data-testid="reset-password-card"
              className="mx-auto max-w-[480px] rounded-[24px] border border-[#18211E]/15 bg-[#FBF8F1] p-6 shadow-[0_24px_64px_rgba(24,33,30,0.12)] sm:p-8 dark:border-[#6FD4B8]/25 dark:bg-[#161B1A]"
            >
              <div className="flex items-start gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#123D32]/25 bg-[#E2ECE8] text-[#123D32] dark:border-[#6FD4B8]/40 dark:bg-[#101E1A] dark:text-[#6FD4B8]">
                  <BrassKeyIcon size={20} />
                </div>
                <div>
                  <h1
                    ref={resetHeadingRef}
                    tabIndex={-1}
                    className="font-display text-[32px] leading-none font-bold text-[#18211E] focus:outline-none dark:text-[#F4F7F5]"
                  >
                    Change your password
                  </h1>
                  <p className="mt-1.5 text-[14px] text-[#515C58] dark:text-[#A4B0AC]">
                    Choose a new password for{" "}
                    <strong>{forgotChallenge?.maskedDestination ?? forgotIdentifier}</strong>.
                  </p>
                </div>
              </div>

              {resetFieldError && (
                <div
                  role="alert"
                  className="mt-4 rounded-[12px] border border-[#D95338]/50 bg-[#FCE9E7] px-3.5 py-2.5 text-[13px] font-semibold text-[#7A1E17] dark:border-[#F98B72]/70 dark:bg-[#3C1A17] dark:text-[#FFDCD4]"
                >
                  {resetFieldError}
                </div>
              )}

              <form onSubmit={handleCompletePasswordReset} noValidate className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                  >
                    New password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reset-new-password"
                      type={showResetPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newResetPassword}
                      onChange={(e) => {
                        setNewResetPassword(e.target.value);
                        setResetFieldError(null);
                      }}
                      className="auth-underline-input h-[48px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent pr-12 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                    />
                    <button
                      type="button"
                      aria-label={showResetPassword ? "Hide new password" : "Show new password"}
                      aria-pressed={showResetPassword}
                      onClick={() => setShowResetPassword((prev) => !prev)}
                      className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[10px] text-[#3C4642] hover:bg-black/5 dark:text-[#DDEEE9] dark:hover:bg-white/10"
                    >
                      <PasswordEyeIcon size={20} open={showResetPassword} />
                    </button>
                  </div>
                  <div className="mt-2" aria-live="polite">
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 rounded-full transition-colors ${
                            idx <= resetStrength.segments
                              ? resetStrength.barColor
                              : "bg-[#18211E]/12 dark:bg-white/15"
                          }`}
                        />
                      ))}
                    </div>
                    <p className={`mt-1 text-[12px] font-medium ${resetStrength.textColor}`}>
                      {resetStrength.label}
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="reset-confirm-password"
                    type={showResetPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmResetPassword}
                    onChange={(e) => {
                      setConfirmResetPassword(e.target.value);
                      setResetFieldError(null);
                    }}
                    className="auth-underline-input h-[48px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent px-0 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] bg-[#123D32] px-5 text-[15px] font-bold text-white transition-colors hover:bg-[#0B2A22] disabled:opacity-60 dark:bg-[#6FD4B8] dark:text-[#071A15]"
                >
                  {forgotBusy ? "Updating password…" : "Change password"}
                </button>

                <button
                  type="button"
                  onClick={exitForgotFlow}
                  className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[#9E411C] underline underline-offset-4 dark:text-[#EABC49]"
                >
                  Back to sign in
                </button>
              </form>
            </div>
          ) : (
            <div
              data-testid="auth-diagonal-card"
              data-auth-mode={mode}
              style={{
                transformStyle: "preserve-3d",
                transform:
                  submitState === "flipped" && !reducedMotion ? "rotateY(180deg)" : "rotateY(0deg)",
              }}
              className={`relative overflow-hidden rounded-[24px] border transition-[transform,border-color,box-shadow] duration-500 ease-out motion-reduce:transition-none ${
                coralEdgeActive
                  ? "border-[#D95338] bg-[#FBF8F1] shadow-[0_0_0_1px_rgba(217,83,56,0.45),0_24px_56px_rgba(217,83,56,0.16)] dark:border-[#F98B72] dark:bg-[#161B1A]"
                  : "border-[#18211E]/15 bg-[#FBF8F1] shadow-[0_24px_64px_rgba(24,33,30,0.12)] dark:border-[#6FD4B8]/25 dark:bg-[#161B1A] dark:shadow-[0_0_0_1px_rgba(111,212,184,0.12),0_26px_64px_rgba(0,0,0,0.55)]"
              }`}
            >
              {/* Thin illuminated top rim */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-8 top-0 z-30 h-[1px] ${
                  coralEdgeActive
                    ? "bg-[#D95338] dark:bg-[#F98B72]"
                    : "bg-gradient-to-r from-transparent via-[#C86D3B]/65 to-transparent dark:via-[#A9E5D4]/65"
                }`}
              />

              {submitState === "flipped" && !reducedMotion ? (
                <div
                  style={{ transform: "rotateY(180deg)" }}
                  className="flex min-h-[420px] flex-col items-center justify-center p-8 text-center"
                >
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[#123D32]/30 bg-[#E2ECE8] text-[#123D32] dark:border-[#6FD4B8]/60 dark:bg-[#123D32] dark:text-[#A7F3D0]">
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="3 2"
                      aria-hidden="true"
                    >
                      <path d="M5 12.5L10 17.5L19 7.5" />
                    </svg>
                  </span>
                  <h2 className="font-display mt-4 text-[34px] font-bold text-[var(--ink)]">
                    Welcome back.
                  </h2>
                  <p className="mt-1 text-[14px] text-[var(--muted)]">
                    Returning to your fitting workspace…
                  </p>
                </div>
              ) : (
                <div className="relative md:min-h-[580px]">
                  {/* Mobile Shallow Angled Copper-to-Burnt-Orange Header */}
                  <div
                    data-testid="mobile-angled-header"
                    style={{
                      background: "linear-gradient(135deg, #CA6E3B 0%, #B44D23 55%, #842D14 100%)",
                      clipPath: "polygon(0 0, 100% 0, 100% 80%, 0 100%)",
                    }}
                    className="relative px-5 pt-5 pb-9 text-white md:hidden"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 400 120"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <line
                        x1="0"
                        y1="112"
                        x2="400"
                        y2="88"
                        stroke="#FFF4EB"
                        strokeOpacity="0.48"
                        strokeWidth="1.35"
                        strokeDasharray="7 6"
                      />
                    </svg>
                    <div className="relative z-10 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold tracking-[0.14em] text-[#FFE8D6] uppercase">
                          {isRegister ? "New FitCheck profile" : "Tailor-fit sizing"}
                        </p>
                        <p className="font-display mt-0.5 text-[24px] leading-tight font-bold text-white">
                          {isRegister
                            ? "Save measurements & brand notes."
                            : "Same chest. Different tag."}
                        </p>
                      </div>
                      <div className="h-[74px] w-[74px] shrink-0 overflow-hidden rounded-[12px] bg-[#0B221C]/35 p-1">
                        <TShirtScene2D compact studio="dusk" />
                      </div>
                    </div>
                  </div>

                  {/* Desktop Two-Column Underlying Form Grid */}
                  <div className="md:grid md:min-h-[580px] md:grid-cols-2">
                    {/* LEFT HALF — LOGIN FORM */}
                    <div
                      inert={isRegister ? true : undefined}
                      aria-hidden={isRegister}
                      className={`relative flex flex-col justify-center px-5 pt-4 pb-7 sm:px-8 md:px-10 md:py-10 ${
                        isRegister ? "hidden md:flex md:pointer-events-none" : "flex"
                      }`}
                    >
                      {/* Outgoing Login ghost slides out & fades right as the diagonal panel passes over it */}
                      {outgoingGhost?.from === "login" && !reducedMotion && (
                        <div
                          aria-hidden="true"
                          inert
                          className="auth-ghost-out-left pointer-events-none absolute inset-0 flex flex-col justify-center px-10"
                        >
                          <p className="font-display text-[36px] font-bold text-[var(--ink)]">
                            Welcome back
                          </p>
                          <p className="mt-1 text-[14px] text-[var(--muted)]">
                            Pick up where you left off.
                          </p>
                          <div className="mt-6 space-y-5">
                            <div className="border-b border-[var(--field-border)] pb-2 text-[15px] text-[var(--ink)]">
                              {outgoingGhost.emailSnapshot || "Email"}
                            </div>
                            <div className="border-b border-[var(--field-border)] pb-2 text-[15px] text-[var(--muted)]">
                              ••••••••
                            </div>
                          </div>
                        </div>
                      )}

                      {!isRegister && (
                        <div className="w-full">
                          <div className={staggerClass} style={staggerStyle(0)}>
                            <p className="text-[12px] font-bold tracking-[0.12em] text-[#9E411C] uppercase dark:text-[#6FD4B8]">
                              Member Sign In
                            </p>
                            <h1
                              ref={loginHeadingRef}
                              tabIndex={-1}
                              className="font-display mt-1 text-[38px] leading-none font-bold text-[#18211E] focus:outline-none dark:text-[#F4F7F5]"
                            >
                              Welcome back
                            </h1>
                            <p className="mt-1.5 text-[14px] text-[#515C58] dark:text-[#A4B0AC]">
                              Pick up where you left off.
                            </p>
                          </div>

                          {statusMessage && (
                            <div
                              role="status"
                              className="mt-4 rounded-[12px] border border-[#123D32]/30 bg-[#E2ECE8] px-3.5 py-2.5 text-[13px] font-semibold text-[#123D32] dark:border-[#6FD4B8]/40 dark:bg-[#102620] dark:text-[#A7F3D0]"
                            >
                              {statusMessage}
                            </div>
                          )}

                          {serverError && (
                            <div
                              role="alert"
                              className="mt-4 rounded-[12px] border border-[#D95338]/50 bg-[#FCE9E7] px-3.5 py-2.5 text-[13px] font-semibold text-[#7A1E17] dark:border-[#F98B72]/70 dark:bg-[#3C1A17] dark:text-[#FFDCD4]"
                            >
                              {serverError}
                            </div>
                          )}

                          <form
                            onSubmit={loginForm.handleSubmit(onSubmitLogin, onInvalidLogin)}
                            noValidate
                            className="mt-6 space-y-5"
                          >
                            {/* Slim underlined Email or phone field */}
                            <div className={staggerClass} style={staggerStyle(1)}>
                              <label
                                htmlFor="auth-identifier-login"
                                className="flex items-center gap-2 text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                              >
                                {loginIdentifierIsPhone || focusedField === "phone" ? (
                                  <PhoneCallIcon
                                    size={16}
                                    open={
                                      focusedField === "identifier" || identifierValue.length > 0
                                    }
                                  />
                                ) : (
                                  <EnvelopeFlapIcon
                                    size={16}
                                    open={
                                      focusedField === "identifier" || identifierValue.length > 0
                                    }
                                  />
                                )}
                                <span>Email or phone</span>
                              </label>
                              <input
                                id="auth-identifier-login"
                                type="text"
                                autoComplete="username"
                                placeholder="you@example.com or +1 555 123 4567"
                                {...identifierField}
                                onFocus={() => handleFieldFocus("identifier")}
                                onBlur={(e) => {
                                  identifierField.onBlur(e);
                                  setFocusedField(null);
                                }}
                                aria-invalid={
                                  loginForm.formState.errors.identifier ? "true" : "false"
                                }
                                className="auth-underline-input h-[48px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent px-0 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                              />
                              {loginForm.formState.errors.identifier && (
                                <p className="mt-1 text-[13px] font-medium text-[#8E1F16] dark:text-[#FFB4A2]">
                                  {loginForm.formState.errors.identifier.message}
                                </p>
                              )}
                            </div>

                            {/* Slim underlined Password field + eye toggle + Forgot password */}
                            <div className={staggerClass} style={staggerStyle(2)}>
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="auth-password-login"
                                  className="block text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                                >
                                  Password
                                </label>
                                <button
                                  type="button"
                                  onClick={openForgotFlow}
                                  className="-my-2 inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 text-[13px] font-bold text-[#9E411C] underline underline-offset-4 hover:opacity-80 dark:text-[#EABC49]"
                                >
                                  Forgot password?
                                </button>
                              </div>
                              <div className="relative flex items-center">
                                <input
                                  id="auth-password-login"
                                  type={showPassword ? "text" : "password"}
                                  autoComplete="current-password"
                                  placeholder="Enter your password"
                                  {...loginPasswordField}
                                  onFocus={() => handleFieldFocus("password")}
                                  onBlur={(e) => {
                                    loginPasswordField.onBlur(e);
                                    setFocusedField(null);
                                  }}
                                  aria-invalid={
                                    loginForm.formState.errors.password ? "true" : "false"
                                  }
                                  className="auth-underline-input h-[48px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent pr-12 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                                />
                                <button
                                  type="button"
                                  aria-label={showPassword ? "Hide password" : "Show password"}
                                  aria-pressed={showPassword}
                                  onClick={() => setShowPassword((prev) => !prev)}
                                  className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[10px] text-[#3C4642] hover:bg-black/5 dark:text-[#DDEEE9] dark:hover:bg-white/10"
                                >
                                  <PasswordEyeIcon size={20} open={showPassword} />
                                </button>
                              </div>
                              {loginForm.formState.errors.password && (
                                <p className="mt-1 text-[13px] font-medium text-[#8E1F16] dark:text-[#FFB4A2]">
                                  {loginForm.formState.errors.password.message}
                                </p>
                              )}
                            </div>

                            {/* Sign in button */}
                            <div
                              className={`flex justify-center pt-1 ${staggerClass}`}
                              style={staggerStyle(3)}
                            >
                              <button
                                type="submit"
                                disabled={submitState !== "idle"}
                                className={`flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-[#123D32] text-[15px] font-bold text-white transition-all duration-200 hover:bg-[#0B2A22] disabled:cursor-default dark:bg-[#6FD4B8] dark:text-[#071A15] dark:hover:bg-[#84DFC6] ${
                                  submitState === "submitting" || submitState === "confirmed"
                                    ? "w-[56px] rounded-full px-0"
                                    : "w-full px-5"
                                }`}
                              >
                                {submitState === "submitting" ? (
                                  <span className="inline-flex items-center justify-center">
                                    <span
                                      aria-hidden="true"
                                      className="h-5 w-5 animate-spin rounded-full border-2 border-current/30 border-t-current motion-reduce:animate-none"
                                    />
                                    <span className="sr-only">Signing in…</span>
                                  </span>
                                ) : submitState === "confirmed" ? (
                                  <span className="inline-flex items-center justify-center">
                                    <svg
                                      width="22"
                                      height="22"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.4"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeDasharray="3 2"
                                      aria-hidden="true"
                                    >
                                      <path d="M5 12.5L10 17.5L19 7.5" />
                                    </svg>
                                    <span className="sr-only">Signed in</span>
                                  </span>
                                ) : (
                                  "Sign in"
                                )}
                              </button>
                            </div>

                            {/* Secondary actions: Continue as guest + Create an account */}
                            <div className={`space-y-2.5 ${staggerClass}`} style={staggerStyle(4)}>
                              <button
                                type="button"
                                disabled={guestLoading || submitState === "submitting"}
                                onClick={handleContinueGuest}
                                className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-[#18211E]/20 bg-white/80 px-5 text-[15px] font-semibold text-[#18211E] transition-colors hover:bg-[#E2ECE8] disabled:opacity-60 dark:border-white/20 dark:bg-[#101E1A] dark:text-[#EEF2F0] dark:hover:bg-white/10"
                              >
                                <FindSizeIcon size={18} />
                                <span>
                                  {guestLoading ? "Starting guest session…" : "Continue as guest"}
                                </span>
                              </button>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[13px]">
                                <span className="text-[#515C58] dark:text-[#A4B0AC]">
                                  New to FitCheck AI?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => switchMode("register")}
                                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] px-2 font-bold text-[#9E411C] underline underline-offset-4 hover:opacity-80 dark:text-[#EABC49]"
                                >
                                  <FitProfileIcon size={15} />
                                  <span>Create an account</span>
                                </button>
                              </div>
                            </div>
                          </form>
                        </div>
                      )}
                    </div>

                    {/* RIGHT HALF — REGISTRATION FORM */}
                    <div
                      inert={!isRegister ? true : undefined}
                      aria-hidden={!isRegister}
                      className={`relative flex flex-col justify-center px-5 pt-4 pb-7 sm:px-8 md:px-10 md:py-10 ${
                        !isRegister ? "hidden md:flex md:pointer-events-none" : "flex"
                      }`}
                    >
                      {/* Outgoing Register ghost slides out & fades right on reverse sweep */}
                      {outgoingGhost?.from === "register" && !reducedMotion && (
                        <div
                          aria-hidden="true"
                          inert
                          className="auth-ghost-out-right pointer-events-none absolute inset-0 flex flex-col justify-center px-10"
                        >
                          <p className="font-display text-[36px] font-bold text-[var(--ink)]">
                            Create account
                          </p>
                          <p className="mt-1 text-[14px] text-[var(--muted)]">
                            Save size profiles and keep your current garment intact.
                          </p>
                          <div className="mt-6 space-y-5">
                            <div className="border-b border-[var(--field-border)] pb-2 text-[15px] text-[var(--ink)]">
                              {outgoingGhost.emailSnapshot || "Email"}
                            </div>
                            <div className="border-b border-[var(--field-border)] pb-2 text-[15px] text-[var(--muted)]">
                              ••••••••
                            </div>
                          </div>
                        </div>
                      )}

                      {isRegister && (
                        <div className="w-full">
                          <div className={staggerClass} style={staggerStyle(0)}>
                            <p className="text-[12px] font-bold tracking-[0.12em] text-[#9E411C] uppercase dark:text-[#6FD4B8]">
                              New Profile Setup
                            </p>
                            <h1
                              ref={registerHeadingRef}
                              tabIndex={-1}
                              className="font-display mt-1 text-[38px] leading-none font-bold text-[#18211E] focus:outline-none dark:text-[#F4F7F5]"
                            >
                              Create account
                            </h1>
                            <p className="mt-1.5 text-[14px] text-[#515C58] dark:text-[#A4B0AC]">
                              Use your email, phone number, or both to save fit profiles.
                            </p>
                          </div>

                          {serverError && (
                            <div
                              role="alert"
                              className="mt-4 rounded-[12px] border border-[#D95338]/50 bg-[#FCE9E7] px-3.5 py-2.5 text-[13px] font-semibold text-[#7A1E17] dark:border-[#F98B72]/70 dark:bg-[#3C1A17] dark:text-[#FFDCD4]"
                            >
                              {serverError}
                            </div>
                          )}

                          <form
                            onSubmit={registerForm.handleSubmit(
                              onSubmitRegister,
                              onInvalidRegister
                            )}
                            noValidate
                            className="mt-5 space-y-4"
                          >
                            {/* Slim underlined Email field */}
                            <div className={staggerClass} style={staggerStyle(1)}>
                              <label
                                htmlFor="auth-email-register"
                                className="flex items-center gap-2 text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                              >
                                <EnvelopeFlapIcon
                                  size={16}
                                  open={focusedField === "email" || registerEmailValue.length > 0}
                                />
                                <span>Email</span>
                              </label>
                              <input
                                id="auth-email-register"
                                type="email"
                                autoComplete="email"
                                placeholder="you@example.com (optional if adding phone)"
                                {...regEmailField}
                                onFocus={() => handleFieldFocus("email")}
                                onBlur={(e) => {
                                  regEmailField.onBlur(e);
                                  setFocusedField(null);
                                }}
                                aria-invalid={
                                  registerForm.formState.errors.email ? "true" : "false"
                                }
                                className="auth-underline-input h-[46px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent px-0 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                              />
                              {registerForm.formState.errors.email && (
                                <p className="mt-1 text-[13px] font-medium text-[#8E1F16] dark:text-[#FFB4A2]">
                                  {registerForm.formState.errors.email.message}
                                </p>
                              )}
                            </div>

                            {/* Slim underlined Phone number field */}
                            <div className={staggerClass} style={staggerStyle(1)}>
                              <label
                                htmlFor="auth-phone-register"
                                className="flex items-center gap-2 text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                              >
                                <PhoneCallIcon
                                  size={16}
                                  open={focusedField === "phone" || registerPhoneValue.length > 0}
                                />
                                <span>Phone number</span>
                              </label>
                              <input
                                id="auth-phone-register"
                                type="tel"
                                autoComplete="tel"
                                placeholder="+1 555 123 4567 (optional if adding email)"
                                {...regPhoneField}
                                onFocus={() => handleFieldFocus("phone")}
                                onBlur={(e) => {
                                  regPhoneField.onBlur(e);
                                  setFocusedField(null);
                                }}
                                aria-invalid={
                                  registerForm.formState.errors.phone ? "true" : "false"
                                }
                                className="auth-underline-input h-[46px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent px-0 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                              />
                              {registerForm.formState.errors.phone && (
                                <p className="mt-1 text-[13px] font-medium text-[#8E1F16] dark:text-[#FFB4A2]">
                                  {registerForm.formState.errors.phone.message}
                                </p>
                              )}
                            </div>

                            {/* Slim underlined Password field + strength indicator */}
                            <div className={staggerClass} style={staggerStyle(2)}>
                              <label
                                htmlFor="auth-password-register"
                                className="block text-[13px] font-semibold text-[#3C4642] dark:text-[#C2D2CC]"
                              >
                                Password
                              </label>
                              <div className="relative flex items-center">
                                <input
                                  id="auth-password-register"
                                  type={showPassword ? "text" : "password"}
                                  autoComplete="new-password"
                                  placeholder="At least 8 characters"
                                  {...regPasswordField}
                                  onFocus={() => handleFieldFocus("password")}
                                  onBlur={(e) => {
                                    regPasswordField.onBlur(e);
                                    setFocusedField(null);
                                  }}
                                  aria-invalid={
                                    registerForm.formState.errors.password ? "true" : "false"
                                  }
                                  className="auth-underline-input h-[46px] w-full rounded-none border-0 border-b-[1.5px] border-[#878070] bg-transparent pr-12 text-[15px] font-medium text-[#18211E] transition-colors placeholder:text-[#7D7A72] focus:border-[#123D32] focus:outline-none dark:border-[#6D7772] dark:text-[#F4F7F5] dark:placeholder:text-[#6E7A76] dark:focus:border-[#6FD4B8]"
                                />
                                <button
                                  type="button"
                                  aria-label={showPassword ? "Hide password" : "Show password"}
                                  aria-pressed={showPassword}
                                  onClick={() => setShowPassword((prev) => !prev)}
                                  className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[10px] text-[#3C4642] hover:bg-black/5 dark:text-[#DDEEE9] dark:hover:bg-white/10"
                                >
                                  <PasswordEyeIcon size={20} open={showPassword} />
                                </button>
                              </div>
                              {registerForm.formState.errors.password && (
                                <p className="mt-1 text-[13px] font-medium text-[#8E1F16] dark:text-[#FFB4A2]">
                                  {registerForm.formState.errors.password.message}
                                </p>
                              )}

                              <div className="mt-2.5" aria-live="polite">
                                <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                                  {[1, 2, 3, 4].map((idx) => (
                                    <span
                                      key={idx}
                                      className={`h-1.5 rounded-full transition-colors ${
                                        idx <= passwordStrength.segments
                                          ? passwordStrength.barColor
                                          : "bg-[#18211E]/12 dark:bg-white/15"
                                      }`}
                                    />
                                  ))}
                                </div>
                                <p
                                  data-testid="password-strength-label"
                                  className={`mt-1 text-[12px] font-medium ${passwordStrength.textColor}`}
                                >
                                  {passwordStrength.label}
                                </p>
                              </div>
                            </div>

                            {/* Registration submit button */}
                            <div
                              className={`flex justify-center pt-1 ${staggerClass}`}
                              style={staggerStyle(3)}
                            >
                              <button
                                type="submit"
                                disabled={submitState !== "idle"}
                                className={`flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-[#123D32] text-[15px] font-bold text-white transition-all duration-200 hover:bg-[#0B2A22] disabled:cursor-default dark:bg-[#6FD4B8] dark:text-[#071A15] dark:hover:bg-[#84DFC6] ${
                                  submitState === "submitting" || submitState === "confirmed"
                                    ? "w-[56px] rounded-full px-0"
                                    : "w-full px-5"
                                }`}
                              >
                                {submitState === "submitting" ? (
                                  <span className="inline-flex items-center justify-center">
                                    <span
                                      aria-hidden="true"
                                      className="h-5 w-5 animate-spin rounded-full border-2 border-current/30 border-t-current motion-reduce:animate-none"
                                    />
                                    <span className="sr-only">Creating account…</span>
                                  </span>
                                ) : submitState === "confirmed" ? (
                                  <span className="inline-flex items-center justify-center">
                                    <svg
                                      width="22"
                                      height="22"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.4"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeDasharray="3 2"
                                      aria-hidden="true"
                                    >
                                      <path d="M5 12.5L10 17.5L19 7.5" />
                                    </svg>
                                    <span className="sr-only">Account created</span>
                                  </span>
                                ) : (
                                  "Create account & return"
                                )}
                              </button>
                            </div>

                            <div
                              style={staggerStyle(4)}
                              className={`flex items-center justify-between gap-2 pt-1 text-[13px] ${staggerClass}`}
                            >
                              <span className="text-[#515C58] dark:text-[#A4B0AC]">
                                Already have an account?
                              </span>
                              <button
                                type="button"
                                onClick={() => switchMode("login")}
                                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] px-2 font-bold text-[#9E411C] underline underline-offset-4 hover:opacity-80 dark:text-[#EABC49]"
                              >
                                Back to sign in
                              </button>
                            </div>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* DESKTOP SWEEPING DIAGONAL COPPER-TO-BURNT-ORANGE BIAS PANEL */}
                  <div
                    data-testid="diagonal-bias-panel"
                    aria-hidden="true"
                    style={{
                      background: "linear-gradient(138deg, #C96A38 0%, #B34820 52%, #7D2912 100%)",
                    }}
                    className={`pointer-events-none absolute inset-0 z-20 hidden text-white md:block ${
                      sweepDir === "to-register"
                        ? "bias-sweep-left"
                        : sweepDir === "to-login"
                          ? "bias-sweep-right"
                          : isRegister
                            ? "bias-panel-register"
                            : "bias-panel-login"
                    }`}
                  >
                    {/* Subtle stitched seam parallel to the diagonal bias cut */}
                    <svg
                      viewBox="0 0 1000 600"
                      preserveAspectRatio="none"
                      className={`pointer-events-none absolute inset-0 h-full w-full transition-transform duration-[600ms] ease-[cubic-bezier(0.25,0.9,0.3,1)] motion-reduce:transition-none ${seamShiftClass}`}
                    >
                      <line
                        x1="538"
                        y1="0"
                        x2="438"
                        y2="600"
                        stroke="#FFF4EB"
                        strokeOpacity="0.46"
                        strokeWidth="1.6"
                        strokeDasharray="10 9"
                      />
                      <line
                        x1="528"
                        y1="0"
                        x2="428"
                        y2="600"
                        stroke="#461406"
                        strokeOpacity="0.28"
                        strokeWidth="1"
                      />
                    </svg>

                    {/* Welcome / Brand Stage aligned inside the active colored half */}
                    <div className="relative z-10 grid h-full grid-cols-2">
                      {/* Colored content when panel rests on LEFT (Register mode) */}
                      <div
                        className={`flex flex-col justify-between p-9 pr-14 transition-opacity duration-300 ${
                          isRegister ? "opacity-100 delay-150" : "opacity-0"
                        }`}
                      >
                        <div>
                          <span className="inline-block rounded-full border border-white/30 bg-black/15 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-[#FFF1E6] uppercase">
                            Bias-Cut Fit Memory
                          </span>
                          <h2 className="font-display mt-3 text-[40px] leading-[1.02] font-bold text-white">
                            One profile across every size tag.
                          </h2>
                          <p className="mt-2.5 max-w-[300px] text-[14px] leading-relaxed text-[#FFEAD9]">
                            Save household measurements, keep known brand fits, and revisit past
                            recommendations without retyping.
                          </p>
                        </div>

                        <div className="rounded-[16px] border border-white/20 bg-black/20 p-3 backdrop-blur-sm">
                          <div className="h-[190px] w-full overflow-hidden">
                            {isRegister && (
                              <div className="h-full w-full">
                                {canRender3D ? (
                                  <Suspense fallback={<TShirtScene2D compact studio="dusk" />}>
                                    <TShirtScene3D />
                                  </Suspense>
                                ) : (
                                  <TShirtScene2D compact studio="dusk" />
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Colored content when panel rests on RIGHT (Login mode) */}
                      <div
                        className={`flex flex-col justify-between p-9 pl-16 transition-opacity duration-300 ${
                          !isRegister ? "opacity-100 delay-150" : "opacity-0"
                        }`}
                      >
                        <div>
                          <span className="inline-block rounded-full border border-white/30 bg-black/15 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-[#FFF1E6] uppercase">
                            Tailor&rsquo;s Studio
                          </span>
                          <h2 className="font-display mt-3 text-[40px] leading-[1.02] font-bold text-white">
                            Same chest. Different tag.
                          </h2>
                          <p className="mt-2.5 max-w-[300px] text-[14px] leading-relaxed text-[#FFEAD9]">
                            Your pasted product link, chest measurement, and fit preference wait
                            right after sign in.
                          </p>
                        </div>

                        <div className="rounded-[16px] border border-white/20 bg-black/20 p-3 backdrop-blur-sm">
                          <div className="h-[190px] w-full overflow-hidden">
                            {!isRegister && (
                              <div className="h-full w-full">
                                {canRender3D ? (
                                  <Suspense fallback={<TShirtScene2D compact studio="dusk" />}>
                                    <TShirtScene3D />
                                  </Suspense>
                                ) : (
                                  <TShirtScene2D compact studio="dusk" />
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtle legal footer strip across bottom of card */}
              {submitState !== "flipped" && (
                <div className="border-t border-[var(--line)] bg-[var(--surface-alt)]/55 px-5 py-3 text-[12px] text-[var(--muted)] sm:px-10">
                  By continuing, you agree to the FitCheck AI{" "}
                  <Link
                    to="/terms"
                    className="font-semibold text-[var(--ink)] underline underline-offset-2"
                  >
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link
                    to="/privacy"
                    className="font-semibold text-[var(--ink)] underline underline-offset-2"
                  >
                    Privacy Policy
                  </Link>
                  . Temporary try-on photos are never used for training.
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
