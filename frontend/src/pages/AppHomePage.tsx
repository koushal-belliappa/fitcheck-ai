import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { apiClient, type AuthUser } from "../lib/api";

export default function AppHomePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const navUser = (location.state as { user?: AuthUser } | null)?.user;

  const { data: sessionUser } = useQuery({
    queryKey: ["me"],
    queryFn: apiClient.me,
    retry: false,
    initialData: navUser,
  });

  const handleSignOut = async () => {
    try {
      await apiClient.logout();
    } catch {
      // Ignore offline logout failures.
    }
    navigate("/signin");
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <section className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold tracking-wide text-[var(--forest)] uppercase">
                Phase 0 Shell
              </p>
              <h1 className="mt-1 text-[24px] font-bold text-[var(--ink)]">
                Check an item&apos;s size
              </h1>
              <p className="mt-2 max-w-xl text-[15px] text-[var(--muted)]">
                The deterministic fit engine, SAMPLE size charts, and measurement screens arrive in
                Phase 1.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[var(--field-border)] px-4 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--mist-surface)]"
            >
              Sign out
            </button>
          </div>

          <div className="mt-5 rounded-[12px] bg-[var(--mist-surface)] p-4 text-[14px] text-[var(--ink)]">
            {sessionUser ? (
              <p>
                Signed in as <strong>{sessionUser.is_guest ? "Guest" : sessionUser.email}</strong>
                {sessionUser.is_guest
                  ? " — guest mode lets you check sizes and preview try-on, without saving profiles or history."
                  : " (Phase 0 mock session)."}
              </p>
            ) : (
              <p>
                No active backend session detected.{" "}
                <Link to="/signin" className="font-semibold text-[var(--forest)] underline">
                  Return to sign in
                </Link>
                .
              </p>
            )}
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5">
            <h2 className="text-[18px] font-bold text-[var(--ink)]">Next up: Phase 1</h2>
            <p className="mt-1.5 text-[14px] text-[var(--muted)]">
              Two SAMPLE T-shirts with verified charts, measurement entry, fit preference ease, and
              confidence breakdown.
            </p>
          </div>

          <div className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-5">
            <h2 className="text-[18px] font-bold text-[var(--ink)]">Brand &amp; Design System</h2>
            <p className="mt-1.5 text-[14px] text-[var(--muted)]">
              Inspect all logo lockups, reverse variants, light/dark tokens, and typography scales.
            </p>
            <Link
              to="/brand"
              className="mt-3 inline-flex min-h-[44px] items-center font-semibold text-[var(--forest)] underline"
            >
              Open brand sheet
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
