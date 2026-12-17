import type { CSSProperties, RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { AtSign, Calendar, Mail, Phone, User } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";
import { PasswordInput } from "./PasswordInput";

export interface RegisterFormValues {
  fullName: string;
  username: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  password: string;
}

export interface RegisterFormProps {
  form: UseFormReturn<RegisterFormValues>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  savePassword: boolean;
  onSavePasswordChange: (checked: boolean) => void;
  submitState: "idle" | "submitting" | "confirmed";
  serverError: string | null;
  onSubmit: (values: RegisterFormValues) => void;
  onInvalid: () => void;
  onSwitchToLogin: () => void;
  staggerClass?: string;
  staggerStyle?: (slot: number) => CSSProperties | undefined;
}

export function RegisterForm({
  form,
  headingRef,
  savePassword,
  onSavePasswordChange,
  submitState,
  serverError,
  onSubmit,
  onInvalid,
  onSwitchToLogin,
  staggerClass = "",
  staggerStyle,
}: RegisterFormProps) {
  const fullNameValue = form.watch("fullName") || "";
  const usernameValue = form.watch("username") || "";
  const dobValue = form.watch("dateOfBirth") || "";
  const emailValue = form.watch("email") || "";
  const phoneValue = form.watch("phone") || "";
  const passwordValue = form.watch("password") || "";
  const todayIso = new Date().toISOString().slice(0, 10);

  const fullNameField = form.register("fullName");
  const usernameField = form.register("username");
  const dobField = form.register("dateOfBirth");
  const emailField = form.register("email");
  const phoneField = form.register("phone");
  const passwordField = form.register("password");

  return (
    <div className="w-full">
      <div className={staggerClass} style={staggerStyle?.(0)}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[30px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none sm:text-[32px]"
        >
          Create account
        </h1>
        <p className="mt-1 text-[13.5px] text-[var(--auth-muted)]">
          Add your phone or email, username, and date of birth to save your fit profile.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="auth-shake mt-3 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {serverError}
        </div>
      )}

      <form
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        noValidate
        method="post"
        className="mt-4 space-y-3"
      >
        <div className={`grid gap-3 sm:grid-cols-2 ${staggerClass}`} style={staggerStyle?.(1)}>
          <AnimatedInput
            id="auth-phone-register"
            type="tel"
            autoComplete="tel"
            label="Phone number"
            icon={<Phone size={18} strokeWidth={1.9} />}
            valueText={phoneValue}
            error={form.formState.errors.phone?.message}
            {...phoneField}
          />

          <AnimatedInput
            id="auth-email-register"
            type="email"
            autoComplete="email"
            label="Email address"
            icon={<Mail size={18} strokeWidth={1.9} />}
            valueText={emailValue}
            error={form.formState.errors.email?.message}
            {...emailField}
          />
        </div>

        <div className={`grid gap-3 sm:grid-cols-2 ${staggerClass}`} style={staggerStyle?.(2)}>
          <AnimatedInput
            id="auth-username-register"
            type="text"
            autoComplete="username"
            label="Username"
            icon={<AtSign size={18} strokeWidth={1.9} />}
            valueText={usernameValue}
            error={form.formState.errors.username?.message}
            {...usernameField}
          />

          <AnimatedInput
            id="auth-dob-register"
            type="date"
            autoComplete="bday"
            max={todayIso}
            min="1900-01-01"
            label="Date of birth"
            icon={<Calendar size={18} strokeWidth={1.9} />}
            valueText={dobValue}
            error={form.formState.errors.dateOfBirth?.message}
            {...dobField}
          />
        </div>

        <div className={staggerClass} style={staggerStyle?.(3)}>
          <AnimatedInput
            id="auth-fullname-register"
            type="text"
            autoComplete="name"
            label="Full name"
            icon={<User size={18} strokeWidth={1.9} />}
            valueText={fullNameValue}
            error={form.formState.errors.fullName?.message}
            {...fullNameField}
          />
        </div>

        <div className={staggerClass} style={staggerStyle?.(4)}>
          <PasswordInput
            id="auth-password-register"
            autoComplete="new-password"
            label="Password"
            valueText={passwordValue}
            error={form.formState.errors.password?.message}
            showStrength
            {...passwordField}
          />
        </div>

        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--auth-ink)] select-none">
          <input
            type="checkbox"
            checked={savePassword}
            onChange={(e) => onSavePasswordChange(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--auth-input-border)] accent-[#123D32] dark:accent-[#6FD4B8]"
          />
          <span>Save login password on this device</span>
        </label>

        <div className={staggerClass} style={staggerStyle?.(5)}>
          <AuthButton
            type="submit"
            label="Create account"
            loadingLabel="Creating account…"
            confirmedLabel="Account created"
            submitState={submitState}
          />
        </div>

        <div
          className={`flex flex-wrap items-center justify-center gap-1.5 text-[13.5px] ${staggerClass}`}
          style={staggerStyle?.(6)}
        >
          <span className="text-[var(--auth-muted)]">Already have an account?</span>
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[var(--auth-link)] hover:underline"
          >
            Sign in
          </button>
        </div>
      </form>
    </div>
  );
}
