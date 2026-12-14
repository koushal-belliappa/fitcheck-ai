import { useState, type FormEvent, type RefObject } from "react";
import { AtSign, Calendar } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";

export interface CompleteProfileFormProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  initialUsername: string;
  initialDob: string;
  email: string | null;
  submitState: "idle" | "submitting" | "confirmed";
  serverError: string | null;
  onSubmit: (values: { username: string; dateOfBirth: string }) => void;
  onSkip: () => void;
}

export function CompleteProfileForm({
  headingRef,
  initialUsername,
  initialDob,
  email,
  submitState,
  serverError,
  onSubmit,
  onSkip,
}: CompleteProfileFormProps) {
  const [username, setUsername] = useState(initialUsername);
  const [dateOfBirth, setDateOfBirth] = useState(initialDob);
  const [localError, setLocalError] = useState<string | null>(null);
  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanUname = username.trim().replace(/^@+/, "");
    if (cleanUname.length < 3) {
      setLocalError("Choose a username with at least 3 characters.");
      return;
    }
    if (!dateOfBirth.trim()) {
      setLocalError("Enter your date of birth to finish setting up your account.");
      return;
    }
    onSubmit({ username: cleanUname, dateOfBirth: dateOfBirth.trim() });
  };

  return (
    <div className="w-full">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-[30px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)] focus:outline-none sm:text-[32px]"
      >
        Finish your profile
      </h1>
      <p className="mt-1.5 text-[14px] text-[var(--auth-muted)]">
        {email ? `Signed in as ${email}. ` : ""}
        Add your username and date of birth so your saved profiles stay identifiable.
      </p>

      {(localError || serverError) && (
        <div
          role="alert"
          className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {localError || serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <AnimatedInput
          id="auth-complete-username"
          type="text"
          autoComplete="username"
          label="Username"
          icon={<AtSign size={18} strokeWidth={1.9} />}
          value={username}
          valueText={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setLocalError(null);
          }}
        />

        <AnimatedInput
          id="auth-complete-dob"
          type="date"
          autoComplete="bday"
          max={todayIso}
          min="1900-01-01"
          label="Date of birth"
          icon={<Calendar size={18} strokeWidth={1.9} />}
          value={dateOfBirth}
          valueText={dateOfBirth}
          onChange={(e) => {
            setDateOfBirth(e.target.value);
            setLocalError(null);
          }}
        />

        <div className="pt-1">
          <AuthButton
            type="submit"
            label="Save and continue"
            loadingLabel="Saving profile…"
            confirmedLabel="Saved"
            submitState={submitState}
          />
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[12px] text-[13.5px] font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
        >
          Skip for now
        </button>
      </form>
    </div>
  );
}
