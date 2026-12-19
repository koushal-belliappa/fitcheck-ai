import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft } from "lucide-react";
import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { AnimatedBackground } from "../components/auth/AnimatedBackground";
import { AuthContainer } from "../components/auth/AuthContainer";
import { LoginForm, type LoginFormValues } from "../components/auth/LoginForm";
import { RegisterForm, type RegisterFormValues } from "../components/auth/RegisterForm";
import type { VerifyCodeResult } from "../components/auth/VerificationCodePanel";
import {
  preloadGsapMorph,
  runLiquidAuthTransition,
  type AuthMode,
} from "../components/auth/authTransition";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  classifyAuthIdentifier,
  isPhoneLikeInput,
  normalizeEmailInput,
  normalizePhoneInput,
} from "../lib/authValidation";
import { clientEnv } from "../lib/env";
import {
  normalizeUsernameInput,
  validateDateOfBirthInput,
  validateUsernameInput,
} from "../lib/profileValidation";
import {
  clearSavedLoginHint,
  externalAuthRedirect,
  getBrowserPasswordCredential,
  readSavedLoginHint,
  storeBrowserPasswordCredential,
  writeSavedLoginHint,
  type SavedLoginHint,
} from "../lib/savedCredentials";
import { v1Api, V1ApiError } from "../lib/v1Api";
import { useSceneCapabilities } from "../lib/webgl";

const ForgotPasswordForm = lazy(() =>
  import("../components/auth/ForgotPasswordForm").then((m) => ({
    default: m.ForgotPasswordForm,
  }))
);

const CompleteProfileForm = lazy(() =>
  import("../components/auth/CompleteProfileForm").then((m) => ({
    default: m.CompleteProfileForm,
  }))
);

const GoogleDemoForm = lazy(() =>
  import("../components/auth/GoogleDemoForm").then((m) => ({
    default: m.GoogleDemoForm,
  }))
);

const loginSchema = z.object({
  identifier: z
    .string()
    .refine(
      (val) => classifyAuthIdentifier(val) !== null,
      "Enter a valid phone number or email address."
    ),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const registerSchema = z
  .object({
    fullName: z.string().max(100, "Name must be under 100 characters."),
    username: z.string(),
    dateOfBirth: z.string(),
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
        path: ["phone"],
        message: "Enter a phone number or email address.",
      });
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
    const unameErr = validateUsernameInput(vals.username);
    if (unameErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["username"],
        message: unameErr,
      });
    }
    const dobErr = validateDateOfBirthInput(vals.dateOfBirth);
    if (dobErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateOfBirth"],
        message: dobErr,
      });
    }
  });

export default function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get("next")?.startsWith("/") ? searchParams.get("next")! : "/app";
  const { reducedMotion } = useSceneCapabilities();

  const [mode, setMode] = useState<AuthMode>(() =>
    searchParams.get("mode") === "register" ? "register" : "login"
  );
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [staggerActive, setStaggerActive] = useState(false);

  // Step 1 (Phone / optional email + Google) -> Step 2 (Password + Save password)
  const [loginStep, setLoginStep] = useState<"identifier" | "password">("identifier");
  const [identifierChannel, setIdentifierChannel] = useState<"phone" | "email">("phone");
  const [savePassword, setSavePassword] = useState(true);
  const [savedHint, setSavedHint] = useState<SavedLoginHint | null>(() =>
    typeof window !== "undefined" ? readSavedLoginHint() : null
  );

  // Google Sign-In state
  const [googleMode, setGoogleMode] = useState<"oauth" | "demo" | "unconfigured" | "disabled">(
    () => (clientEnv.enableGoogleSignIn ? "unconfigured" : "disabled")
  );
  const [googleDemoOpen, setGoogleDemoOpen] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Post-Google / missing profile completion (Username + DOB)
  const [completeProfileOpen, setCompleteProfileOpen] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [completeInitialUsername, setCompleteInitialUsername] = useState("");
  const [completeInitialDob, setCompleteInitialDob] = useState("");

  const [serverError, setServerError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [guestLoading, setGuestLoading] = useState(false);
  const [submitState, setSubmitState] = useState<"idle" | "submitting" | "confirmed">("idle");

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
  const [resetFieldError, setResetFieldError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const desktopPathRef = useRef<SVGPathElement>(null);
  const mobilePathRef = useRef<SVGPathElement>(null);
  const promoContentRef = useRef<HTMLDivElement>(null);
  const activeFormWrapRef = useRef<HTMLDivElement>(null);
  const centralSphereRef = useRef<HTMLDivElement>(null);
  const oversizedSphereRef = useRef<HTMLDivElement>(null);
  const smallSphereRef = useRef<HTMLDivElement>(null);

  const loginHeadingRef = useRef<HTMLHeadingElement>(null);
  const registerHeadingRef = useRef<HTMLHeadingElement>(null);
  const completeHeadingRef = useRef<HTMLHeadingElement>(null);
  const forgotHeadingRef = useRef<HTMLHeadingElement>(null);
  const resetHeadingRef = useRef<HTMLHeadingElement>(null);

  const transitionCancelRef = useRef<(() => void) | null>(null);
  const navTimerRef = useRef<number | undefined>(undefined);
  const staggerTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    let preloadTimer: number | undefined;
    if (!reducedMotion && typeof window !== "undefined") {
      preloadTimer = window.setTimeout(() => preloadGsapMorph(), 4000);
    }
    return () => {
      if (preloadTimer !== undefined) window.clearTimeout(preloadTimer);
      transitionCancelRef.current?.();
      if (navTimerRef.current !== undefined) window.clearTimeout(navTimerRef.current);
      if (staggerTimerRef.current !== undefined) window.clearTimeout(staggerTimerRef.current);
    };
  }, [reducedMotion]);

  useEffect(() => {
    let cancelled = false;
    v1Api
      .getSession()
      .then((sess) => {
        if (cancelled) return;
        if (sess.google_signin_mode) {
          setGoogleMode(sess.google_signin_mode);
        } else {
          setGoogleMode(clientEnv.enableGoogleSignIn ? "unconfigured" : "disabled");
        }
        const gOk = searchParams.get("google") === "ok";
        const gErr = searchParams.get("google_error");
        if (gErr) {
          setServerError(
            "Google sign-in could not be completed. Try again or continue with your phone number."
          );
          return;
        }
        if (gOk && sess.authenticated) {
          if (sess.user.email) {
            const nextHint = writeSavedLoginHint({
              identifier: sess.user.email,
              method: "google",
              displayName: sess.user.display_name,
              hasBrowserCredential: false,
            });
            setSavedHint(nextHint);
          }
          if (sess.profile_incomplete) {
            setSignedInEmail(sess.user.email);
            setCompleteInitialUsername(sess.user.username ?? "");
            setCompleteInitialDob(sess.user.date_of_birth ?? "");
            setCompleteProfileOpen(true);
            window.requestAnimationFrame(() => {
              completeHeadingRef.current?.focus({ preventScroll: true });
            });
          } else {
            navigate(returnTo, { replace: true });
          }
        }
      })
      .catch(() => {
        // Session error surfaces cleanly on form interaction
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, returnTo, searchParams]);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      username: "",
      dateOfBirth: "",
      email: "",
      phone: "",
      password: "",
    },
  });

  const switchMode = (nextMode: AuthMode) => {
    if (isTransitioning || (nextMode === mode && forgotStep === null && !googleDemoOpen)) return;

    setForgotStep(null);
    setForgotChallenge(null);
    setResetToken(null);
    setGoogleDemoOpen(false);
    setCompleteProfileOpen(false);
    setServerError(null);
    setStatusMessage(null);
    loginForm.clearErrors();
    registerForm.clearErrors();

    if (mode === "login" && nextMode === "register") {
      const idVal = (loginForm.getValues("identifier") || "").trim();
      const pwVal = loginForm.getValues("password") || "";
      if (idVal) {
        if (identifierChannel === "phone" || isPhoneLikeInput(idVal)) {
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
      const regPhone = (registerForm.getValues("phone") || "").trim();
      const regEmail = (registerForm.getValues("email") || "").trim();
      const pwVal = registerForm.getValues("password") || "";
      if (regPhone) {
        setIdentifierChannel("phone");
        loginForm.setValue("identifier", regPhone);
      } else if (regEmail) {
        setIdentifierChannel("email");
        loginForm.setValue("identifier", regEmail);
      }
      if (pwVal && !loginForm.getValues("password")) {
        loginForm.setValue("password", pwVal);
      }
      setLoginStep("identifier");
    }

    if (staggerTimerRef.current !== undefined) window.clearTimeout(staggerTimerRef.current);
    transitionCancelRef.current?.();

    const isDesktop =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(min-width: 768px)").matches
        : true;

    setIsTransitioning(true);
    transitionCancelRef.current = runLiquidAuthTransition({
      toMode: nextMode,
      isDesktop,
      reducedMotion,
      targets: {
        containerEl: containerRef.current,
        desktopPathEl: desktopPathRef.current,
        mobilePathEl: mobilePathRef.current,
        promoContentEl: promoContentRef.current,
        activeFormWrapEl: activeFormWrapRef.current,
        centralSphereEl: centralSphereRef.current,
        oversizedSphereEl: oversizedSphereRef.current,
        smallSphereEl: smallSphereRef.current,
      },
      onMidpointSwap: () => {
        setMode(nextMode);
      },
      onRevealStart: () => {
        if (!reducedMotion) {
          setStaggerActive(true);
        }
      },
      onComplete: () => {
        setIsTransitioning(false);
        window.requestAnimationFrame(() => {
          const target =
            nextMode === "register" ? registerHeadingRef.current : loginHeadingRef.current;
          target?.focus({ preventScroll: true });
        });
        if (!reducedMotion) {
          staggerTimerRef.current = window.setTimeout(() => setStaggerActive(false), 380);
        }
      },
    });
  };

  const completeSuccessNavigation = () => {
    setSubmitState("confirmed");
    if (reducedMotion) {
      navigate(returnTo, { replace: true });
      return;
    }
    navTimerRef.current = window.setTimeout(() => {
      navigate(returnTo, { replace: true });
    }, 520);
  };

  const handleToggleIdentifierChannel = () => {
    setServerError(null);
    loginForm.clearErrors("identifier");
    loginForm.setValue("identifier", "");
    setIdentifierChannel((prev) => (prev === "phone" ? "email" : "phone"));
    window.requestAnimationFrame(() => {
      loginForm.setFocus("identifier");
    });
  };

  const handleAdvanceIdentifier = async () => {
    setServerError(null);
    const raw = (loginForm.getValues("identifier") || "").trim();
    if (identifierChannel === "phone") {
      if (!normalizePhoneInput(raw)) {
        loginForm.setError("identifier", {
          type: "manual",
          message: "Enter a valid phone number (7–15 digits, optional + country code).",
        });
        loginForm.setFocus("identifier");
        return;
      }
    } else if (!normalizeEmailInput(raw)) {
      loginForm.setError("identifier", {
        type: "manual",
        message: "Enter a valid email address.",
      });
      loginForm.setFocus("identifier");
      return;
    }
    loginForm.clearErrors("identifier");
    setLoginStep("password");

    const browserCred = await getBrowserPasswordCredential();
    if (browserCred && browserCred.identifier === raw && !loginForm.getValues("password")) {
      loginForm.setValue("password", browserCred.password);
    }

    window.requestAnimationFrame(() => {
      loginForm.setFocus("password");
    });
  };

  const handleUseSavedHint = async (hint: SavedLoginHint) => {
    setServerError(null);
    loginForm.clearErrors();
    setIdentifierChannel(hint.method === "email" ? "email" : "phone");
    loginForm.setValue("identifier", hint.identifier);
    setLoginStep("password");
    const browserCred = await getBrowserPasswordCredential();
    if (browserCred && browserCred.identifier === hint.identifier) {
      loginForm.setValue("password", browserCred.password);
    }
    window.requestAnimationFrame(() => {
      loginForm.setFocus("password");
    });
  };

  const handleClearSavedHint = () => {
    clearSavedLoginHint();
    setSavedHint(null);
  };

  const focusLoginErrorField = () => {
    const errs = loginForm.formState.errors;
    if (errs.identifier) {
      setLoginStep("identifier");
      loginForm.setFocus("identifier");
    } else if (errs.password) {
      loginForm.setFocus("password");
    }
  };

  const focusRegisterErrorField = () => {
    const errs = registerForm.formState.errors;
    if (errs.phone) {
      registerForm.setFocus("phone");
    } else if (errs.email) {
      registerForm.setFocus("email");
    } else if (errs.username) {
      registerForm.setFocus("username");
    } else if (errs.dateOfBirth) {
      registerForm.setFocus("dateOfBirth");
    } else if (errs.fullName) {
      registerForm.setFocus("fullName");
    } else if (errs.password) {
      registerForm.setFocus("password");
    }
  };

  const onSubmitLogin = async (values: LoginFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    setSubmitState("submitting");
    const cleanId = values.identifier.trim();
    try {
      const sess = await v1Api.login(cleanId, values.password, savePassword);
      if (savePassword) {
        const stored = await storeBrowserPasswordCredential({
          identifier: cleanId,
          password: values.password,
          name: sess.user.display_name,
        });
        const nextHint = writeSavedLoginHint({
          identifier: cleanId,
          method: identifierChannel,
          displayName: sess.user.display_name,
          hasBrowserCredential: stored,
        });
        setSavedHint(nextHint);
      } else {
        clearSavedLoginHint();
        setSavedHint(null);
      }
      completeSuccessNavigation();
    } catch (err) {
      setSubmitState("idle");
      const msg =
        err instanceof Error ? err.message : "Email, phone number, or password did not match.";
      setServerError(msg);
      if (err instanceof V1ApiError && err.field === "identifier") {
        setLoginStep("identifier");
        loginForm.setFocus("identifier");
      } else {
        loginForm.setFocus("password");
      }
    }
  };

  const onSubmitRegister = async (values: RegisterFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    setSubmitState("submitting");
    const cleanPhone = values.phone.trim() || null;
    const cleanEmail = values.email.trim() || null;
    try {
      const sess = await v1Api.register({
        full_name: values.fullName.trim() || null,
        username: normalizeUsernameInput(values.username),
        date_of_birth: values.dateOfBirth.trim(),
        email: cleanEmail,
        phone: cleanPhone,
        password: values.password,
      });
      if (savePassword) {
        const preferredId = cleanPhone || cleanEmail || normalizeUsernameInput(values.username);
        const stored = await storeBrowserPasswordCredential({
          identifier: preferredId,
          password: values.password,
          name: sess.user.display_name,
        });
        const nextHint = writeSavedLoginHint({
          identifier: preferredId,
          method: cleanPhone ? "phone" : "email",
          displayName: sess.user.display_name,
          hasBrowserCredential: stored,
        });
        setSavedHint(nextHint);
      }
      completeSuccessNavigation();
    } catch (err) {
      setSubmitState("idle");
      const msg =
        err instanceof Error ? err.message : "Could not create account with those details.";
      setServerError(msg);
      if (err instanceof V1ApiError && err.field === "phone") {
        registerForm.setFocus("phone");
      } else if (err instanceof V1ApiError && err.field === "username") {
        registerForm.setFocus("username");
      } else if (err instanceof V1ApiError && err.field === "date_of_birth") {
        registerForm.setFocus("dateOfBirth");
      } else if (err instanceof V1ApiError && err.field === "password") {
        registerForm.setFocus("password");
      } else {
        registerForm.setFocus("email");
      }
    }
  };

  const handleContinueGoogle = () => {
    setServerError(null);
    setStatusMessage(null);
    if (googleMode === "oauth") {
      const nextTarget = `/signin?next=${encodeURIComponent(returnTo)}`;
      externalAuthRedirect.assign(v1Api.getGoogleStartUrl(nextTarget));
      return;
    }
    if (googleMode === "demo" || googleMode === "unconfigured") {
      setGoogleDemoOpen(true);
    }
  };

  const handleGoogleDemoSubmit = async (values: { email: string; fullName: string }) => {
    setServerError(null);
    setGoogleBusy(true);
    try {
      const sess = await v1Api.googleDemoSignIn({
        email: values.email,
        full_name: values.fullName || null,
      });
      setGoogleDemoOpen(false);
      if (sess.profile_incomplete) {
        setSignedInEmail(sess.user.email);
        setCompleteInitialUsername(sess.user.username ?? "");
        setCompleteInitialDob(sess.user.date_of_birth ?? "");
        setCompleteProfileOpen(true);
        window.requestAnimationFrame(() => {
          completeHeadingRef.current?.focus({ preventScroll: true });
        });
      } else {
        completeSuccessNavigation();
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Could not complete Google sign-in.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleCompleteProfile = async (values: { username: string; dateOfBirth: string }) => {
    const uErr = validateUsernameInput(values.username);
    if (uErr) {
      setServerError(uErr);
      return;
    }
    const dErr = validateDateOfBirthInput(values.dateOfBirth);
    if (dErr) {
      setServerError(dErr);
      return;
    }
    setServerError(null);
    setSubmitState("submitting");
    try {
      await v1Api.updateAccount({
        username: normalizeUsernameInput(values.username),
        date_of_birth: values.dateOfBirth,
      });
      completeSuccessNavigation();
    } catch (err) {
      setSubmitState("idle");
      setServerError(err instanceof Error ? err.message : "Could not save profile details.");
    }
  };

  const openForgotFlow = () => {
    setServerError(null);
    setStatusMessage(null);
    setForgotFieldError(null);
    setResetFieldError(null);
    setForgotChallenge(null);
    setResetToken(null);
    setForgotIdentifier(loginForm.getValues("identifier") || "");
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
    window.requestAnimationFrame(() => {
      loginHeadingRef.current?.focus({ preventScroll: true });
    });
  };

  const handleRequestResetCode = async (e: FormEvent) => {
    e.preventDefault();
    setForgotFieldError(null);
    if (!classifyAuthIdentifier(forgotIdentifier)) {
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
      const trimmedId = forgotIdentifier.trim();
      setIdentifierChannel(isPhoneLikeInput(trimmedId) ? "phone" : "email");
      loginForm.setValue("identifier", trimmedId);
      loginForm.setValue("password", "");
      setLoginStep("password");
      setStatusMessage(res.message);
      window.requestAnimationFrame(() => {
        loginForm.setFocus("password");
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
    setGuestLoading(true);
    try {
      await v1Api.getSession();
      const guestTarget =
        returnTo.startsWith("/tools") || returnTo.startsWith("/settings") ? "/app" : returnTo;
      navigate(guestTarget, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : "Could not reach the FitCheck server to start a guest session. Please retry."
      );
    } finally {
      setGuestLoading(false);
    }
  };

  const staggerClass = staggerActive && !reducedMotion ? "auth-stagger-in" : "";
  const staggerStyle = (slot: number): CSSProperties | undefined =>
    staggerActive && !reducedMotion ? { animationDelay: `${slot * 45}ms` } : undefined;

  return (
    <div className="cutting-table-grid font-auth relative flex min-h-dvh flex-col items-center justify-center overflow-x-clip bg-[var(--paper)] px-3 py-14 text-[var(--ink)] sm:px-6">
      <AnimatedBackground reducedMotion={reducedMotion} />

      <header className="relative z-40 mb-4 flex w-full max-w-[1100px] items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)]/90 px-3.5 text-[13px] font-semibold text-[var(--ink)] shadow-[0_6px_18px_rgba(18,61,50,0.06)] backdrop-blur-md transition-colors hover:bg-[var(--mist)]"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to FitCheck AI</span>
        </Link>

        <ThemeToggle />
      </header>

      <main
        className="relative z-30 flex w-full justify-center"
        onPointerEnter={() => {
          if (!reducedMotion) preloadGsapMorph();
        }}
        onFocusCapture={() => {
          if (!reducedMotion) preloadGsapMorph();
        }}
      >
        <AuthContainer
          mode={mode}
          forgotActive={forgotStep !== null}
          isTransitioning={isTransitioning}
          containerRef={containerRef}
          desktopPathRef={desktopPathRef}
          mobilePathRef={mobilePathRef}
          promoContentRef={promoContentRef}
          activeFormWrapRef={activeFormWrapRef}
          centralSphereRef={centralSphereRef}
          oversizedSphereRef={oversizedSphereRef}
          smallSphereRef={smallSphereRef}
          reducedMotion={reducedMotion}
          loginSlot={
            completeProfileOpen ? (
              <Suspense fallback={null}>
                <CompleteProfileForm
                  headingRef={completeHeadingRef}
                  initialUsername={completeInitialUsername}
                  initialDob={completeInitialDob}
                  email={signedInEmail}
                  submitState={submitState}
                  serverError={serverError}
                  onSubmit={handleCompleteProfile}
                  onSkip={() => navigate(returnTo, { replace: true })}
                />
              </Suspense>
            ) : googleDemoOpen ? (
              <Suspense fallback={null}>
                <GoogleDemoForm
                  mode={googleMode === "unconfigured" ? "unconfigured" : "demo"}
                  busy={googleBusy}
                  serverError={serverError}
                  onSubmit={handleGoogleDemoSubmit}
                  onCancel={() => {
                    setGoogleDemoOpen(false);
                    setServerError(null);
                  }}
                />
              </Suspense>
            ) : (
              <LoginForm
                form={loginForm}
                headingRef={loginHeadingRef}
                loginStep={loginStep}
                identifierChannel={identifierChannel}
                onToggleIdentifierChannel={handleToggleIdentifierChannel}
                onAdvanceIdentifier={() => {
                  void handleAdvanceIdentifier();
                }}
                onEditIdentifier={() => {
                  setServerError(null);
                  setLoginStep("identifier");
                  window.requestAnimationFrame(() => {
                    loginForm.setFocus("identifier");
                  });
                }}
                savePassword={savePassword}
                onSavePasswordChange={setSavePassword}
                savedHint={savedHint}
                onUseSavedHint={(hint) => {
                  void handleUseSavedHint(hint);
                }}
                onClearSavedHint={handleClearSavedHint}
                googleMode={googleMode}
                onContinueGoogle={handleContinueGoogle}
                submitState={submitState}
                guestLoading={guestLoading}
                serverError={serverError}
                statusMessage={statusMessage}
                onSubmit={onSubmitLogin}
                onInvalid={focusLoginErrorField}
                onContinueGuest={handleContinueGuest}
                onForgotPassword={openForgotFlow}
                onSwitchToRegister={() => switchMode("register")}
                staggerClass={staggerClass}
                staggerStyle={staggerStyle}
              />
            )
          }
          registerSlot={
            <RegisterForm
              form={registerForm}
              headingRef={registerHeadingRef}
              savePassword={savePassword}
              onSavePasswordChange={setSavePassword}
              submitState={submitState}
              serverError={serverError}
              onSubmit={onSubmitRegister}
              onInvalid={focusRegisterErrorField}
              onSwitchToLogin={() => switchMode("login")}
              staggerClass={staggerClass}
              staggerStyle={staggerStyle}
            />
          }
          forgotSlot={
            forgotStep ? (
              <Suspense fallback={null}>
                <ForgotPasswordForm
                  step={forgotStep}
                  forgotHeadingRef={forgotHeadingRef}
                  resetHeadingRef={resetHeadingRef}
                  identifier={forgotIdentifier}
                  onIdentifierChange={(v) => {
                    setForgotIdentifier(v);
                    setForgotFieldError(null);
                  }}
                  fieldError={forgotFieldError}
                  busy={forgotBusy}
                  challenge={forgotChallenge}
                  newPassword={newResetPassword}
                  onNewPasswordChange={(v) => {
                    setNewResetPassword(v);
                    setResetFieldError(null);
                  }}
                  confirmPassword={confirmResetPassword}
                  onConfirmPasswordChange={(v) => {
                    setConfirmResetPassword(v);
                    setResetFieldError(null);
                  }}
                  resetError={resetFieldError}
                  onRequestCode={handleRequestResetCode}
                  onVerifyCode={handleVerifyResetCode}
                  onResendCode={handleResendResetCode}
                  onCompleteReset={handleCompletePasswordReset}
                  onExit={exitForgotFlow}
                />
              </Suspense>
            ) : null
          }
        />
      </main>

      <footer className="relative z-30 mt-5 text-center text-[12.5px] text-[var(--muted)]">
        <span>
          FitCheck AI never stores measurements or previews longer than needed.{" "}
          <Link
            to="/privacy-policy"
            className="font-semibold text-[var(--forest)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            Privacy Policy
          </Link>{" "}
          ·{" "}
          <Link
            to="/terms"
            className="font-semibold text-[var(--forest)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            Terms
          </Link>
        </span>
      </footer>
    </div>
  );
}
