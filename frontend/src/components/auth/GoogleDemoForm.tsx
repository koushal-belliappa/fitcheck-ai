import { useState, type FormEvent } from "react";
import { Mail, User } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";

export interface GoogleDemoFormProps {
  busy: boolean;
  serverError: string | null;
  onSubmit: (values: { email: string; fullName: string }) => void;
  onCancel: () => void;
}

export function GoogleDemoForm({ busy, serverError, onSubmit, onCancel }: GoogleDemoFormProps) {
  const [email, setEmail] = useState("shopper.demo@gmail.com");
  const [fullName, setFullName] = useState("Demo Google Shopper");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ email: email.trim(), fullName: fullName.trim() });
  };

  return (
    <div className="w-full">
      <div className="inline-flex items-center gap-2 rounded-full border border-[#205DB8]/30 bg-[#E7EDF5] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#174DA1] uppercase dark:border-[#8DBEFF]/35 dark:bg-[#182742] dark:text-[#C5DEFF]">
        Google OAuth Sandbox
      </div>
      <h1 className="mt-2.5 text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)]">
        Continue with Google
      </h1>
      <p className="mt-1.5 text-[13.5px] text-[var(--auth-muted)]">
        Live Google OAuth credentials (<code>GOOGLE_CLIENT_ID</code> /{" "}
        <code>GOOGLE_CLIENT_SECRET</code>) are not configured on this server, so you can sign in
        with an explicit local demo Google identity instead.
      </p>

      {serverError && (
        <div
          role="alert"
          className="auth-shake mt-4 rounded-[12px] border border-[#D92D20]/35 bg-[var(--auth-danger-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--auth-danger)]"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
        <AnimatedInput
          id="auth-google-demo-email"
          type="email"
          label="Google email address"
          icon={<Mail size={18} strokeWidth={1.9} />}
          value={email}
          valueText={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <AnimatedInput
          id="auth-google-demo-name"
          type="text"
          label="Display name"
          icon={<User size={18} strokeWidth={1.9} />}
          value={fullName}
          valueText={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />

        <AuthButton
          type="submit"
          label="Continue as demo Google user"
          loadingLabel="Connecting Google…"
          submitState={busy ? "submitting" : "idle"}
        />

        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[12px] text-[13.5px] font-semibold text-[#174DA1] hover:underline dark:text-[#8DBEFF]"
        >
          Back to sign in
        </button>
      </form>
    </div>
  );
}
