import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";

interface LegalPageProps {
  kind: "terms" | "privacy" | "forgot" | "signup";
}

const CONTENT: Record<LegalPageProps["kind"], { title: string; body: string }> = {
  terms: {
    title: "Terms of Use",
    body: "FitCheck AI provides size recommendations from deterministic size-chart rules and optional virtual try-on previews. Try-on images are previews only and do not show real physical fit.",
  },
  privacy: {
    title: "Privacy Policy",
    body: "Photos uploaded for virtual try-on are temporary, stripped of EXIF data, never used for model training, and deleted when the job completes or within 1 hour. Account data export and deletion controls are built into the Privacy Center (Phase 3).",
  },
  forgot: {
    title: "Reset password",
    body: "Password reset with single-use expiring tokens is wired in Phase 3. In Phase 0, you can test any valid email and 8+ character password or continue as guest.",
  },
  signup: {
    title: "Create account",
    body: "Account registration with Argon2id password hashing and onboarding is scheduled for Phase 3. In Phase 0, use Sign in or Continue as guest.",
  },
};

export default function LegalPage({ kind }: LegalPageProps) {
  const { title, body } = CONTENT[kind];

  return (
    <div className="min-h-dvh bg-[var(--paper)] px-4 py-6 text-[var(--ink)]">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 flex items-center justify-between">
          <Link to="/signin" className="inline-flex min-h-[44px] items-center rounded-[12px]">
            <Logo variant="lockup" size={30} />
          </Link>
          <ThemeToggle />
        </header>

        <main className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6">
          <h1 className="text-[24px] font-bold text-[var(--ink)]">{title}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--muted)]">{body}</p>
          <div className="mt-6">
            <Link
              to="/signin"
              className="inline-flex min-h-[44px] items-center rounded-[14px] bg-[var(--forest)] px-5 font-semibold text-[var(--on-forest)] hover:bg-[var(--forest-hover)]"
            >
              Back to sign in
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}
