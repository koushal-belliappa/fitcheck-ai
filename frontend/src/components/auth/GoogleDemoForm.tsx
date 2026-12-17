import { useState, type FormEvent } from "react";
import { Mail, User } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";
import { AuthButton } from "./AuthButton";

export interface GoogleDemoFormProps {
  mode: "demo" | "unconfigured";
  busy: boolean;
  serverError: string | null;
  onSubmit: (values: { email: string; fullName: string }) => void;
  onCancel: () => void;
}

export function GoogleDemoForm({
  mode,
  busy,
  serverError,
  onSubmit,
  onCancel,
}: GoogleDemoFormProps) {
  const [email, setEmail] = useState("shopper.demo@gmail.com");
  const [fullName, setFullName] = useState("Demo Google Shopper");

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/v1/auth/google/callback`
      : "https://fitcheck-ai-tau.vercel.app/api/v1/auth/google/callback";

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ email: email.trim(), fullName: fullName.trim() });
  };

  if (mode === "unconfigured") {
    return (
      <div className="w-full">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#D97706]/35 bg-[#FEF3C7] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#92400E] uppercase dark:border-[#FBBF24]/35 dark:bg-[#3A280A] dark:text-[#FDE68A]">
          Google OAuth Setup Required
        </div>
        <h1 className="mt-2.5 text-[27px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)]">
          Connect your Google OAuth app
        </h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--auth-muted)]">
          Google only displays a user&rsquo;s real Google accounts when this server has a registered
          Google OAuth Client ID and Secret configured.
        </p>

        <div className="mt-4 space-y-2.5 rounded-[12px] border border-[var(--auth-input-border)] bg-[var(--auth-input-bg)] p-3.5 text-[12.5px] text-[var(--auth-ink)]">
          <p className="font-semibold">To enable Google account selection:</p>
          <ol className="list-decimal space-y-1.5 pl-4 text-[var(--auth-muted)]">
            <li>Create an OAuth 2.0 Web Client in Google Cloud Console.</li>
            <li>
              Add this Authorized Redirect URI:
              <code className="mt-1 block rounded-[8px] border border-[var(--auth-input-border)] bg-[var(--auth-form-surface)] px-2.5 py-1.5 font-mono text-[11.5px] break-all text-[var(--auth-ink)] select-all">
                {callbackUrl}
              </code>
            </li>
            <li>
              Set <code className="font-mono font-semibold">GOOGLE_CLIENT_ID</code> and{" "}
              <code className="font-mono font-semibold">GOOGLE_CLIENT_SECRET</code> in your
              environment variables, then redeploy.
            </li>
          </ol>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="mt-5 inline-flex h-[48px] w-full cursor-pointer items-center justify-center rounded-[14px] border border-[var(--auth-input-border)] bg-transparent px-4 text-[14px] font-semibold text-[var(--auth-ink)] transition-colors hover:bg-[var(--auth-input-bg)]"
        >
          Back to phone / email sign in
        </button>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="inline-flex items-center gap-2 rounded-full border border-[var(--forest)]/25 bg-[var(--mist)] px-3 py-1 text-[11px] font-semibold tracking-wider text-[var(--ink)] uppercase dark:border-[#6FD4B8]/30 dark:bg-[#1B2B26] dark:text-[#EEF2F0]">
        Google OAuth Sandbox
      </div>
      <h1 className="mt-2.5 text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[var(--auth-ink)]">
        Continue with Google
      </h1>
      <p className="mt-1.5 text-[13.5px] text-[var(--auth-muted)]">
        Real Google account selection requires <code>GOOGLE_CLIENT_ID</code> &amp;{" "}
        <code>GOOGLE_CLIENT_SECRET</code> (redirect URI:{" "}
        <code className="break-all">{callbackUrl}</code>). In local dev/mock mode you can test with
        an offline Google identity below.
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
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[12px] text-[13.5px] font-semibold text-[var(--auth-link)] hover:underline"
        >
          Back to sign in
        </button>
      </form>
    </div>
  );
}
