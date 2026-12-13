import type { CSSProperties, RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Mail, Phone, User } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";
import { PasswordInput } from "./PasswordInput";

export interface RegisterFormValues {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

export interface RegisterFormProps {
  form: UseFormReturn<RegisterFormValues>;
  headingRef: RefObject<HTMLHeadingElement | null>;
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
  submitState,
  serverError,
  onSubmit,
  onInvalid,
  onSwitchToLogin,
  staggerClass = "",
  staggerStyle,
}: RegisterFormProps) {
  const fullNameValue = form.watch("fullName") || "";
  const emailValue = form.watch("email") || "";
  const phoneValue = form.watch("phone") || "";
  const passwordValue = form.watch("password") || "";

  const fullNameField = form.register("fullName");
  const emailField = form.register("email");
  const phoneField = form.register("phone");
  const passwordField = form.register("password");

  return (
    <div className="w-full">
      <div className={staggerClass} style={staggerStyle?.(0)}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[32px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none sm:text-[34px]"
        >
          Create account
        </h1>
        <p className="mt-1 text-[14px] text-[var(--auth-muted)]">
          Set up your profile with your email, phone number, or both.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {serverError}
        </div>
      )}

      <form
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        noValidate
        className="mt-5 space-y-3.5"
      >
        <div className={staggerClass} style={staggerStyle?.(1)}>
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

        <div className={`grid gap-3.5 sm:grid-cols-2 ${staggerClass}`} style={staggerStyle?.(2)}>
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
        </div>

        <div className={staggerClass} style={staggerStyle?.(3)}>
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

        <div className={`pt-1 ${staggerClass}`} style={staggerStyle?.(4)}>
          <AuthButton
            type="submit"
            label="Create account"
            loadingLabel="Creating account…"
            confirmedLabel="Account created"
            submitState={submitState}
          />
        </div>

        <div
          className={`flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[13.5px] ${staggerClass}`}
          style={staggerStyle?.(5)}
        >
          <span className="text-[var(--auth-muted)]">Already have an account?</span>
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[8px] px-1.5 font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
          >
            Sign in
          </button>
        </div>
      </form>
    </div>
  );
}
