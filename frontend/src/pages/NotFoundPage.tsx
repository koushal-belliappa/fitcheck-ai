import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--paper)] px-6 text-center text-[var(--ink)]">
      <Logo variant="lockup" size={34} />
      <h1 className="mt-6 text-[24px] font-bold">Page not found</h1>
      <p className="mt-2 max-w-sm text-[15px] text-[var(--muted)]">
        The page you requested does not exist in this Phase 0 build.
      </p>
      <Link
        to="/signin"
        className="mt-6 inline-flex min-h-[44px] items-center rounded-[14px] bg-[var(--forest)] px-6 font-semibold text-[var(--on-forest)]"
      >
        Go to sign in
      </Link>
    </div>
  );
}
