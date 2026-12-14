import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { v1Api, type SessionResponse } from "../lib/v1Api";
import { FindSizeIcon, FitProfileIcon } from "./icons/FitCheckIcons";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export interface AppShellProps {
  children: ReactNode;
  title?: string;
}

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const [session, setSession] = useState<SessionResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    v1Api
      .getSession()
      .then((res) => {
        if (!cancelled) setSession(res);
      })
      .catch(() => {
        // Session pill degrades gracefully when backend is unreachable; workspace mutations show errors directly.
      });
    const unsub = v1Api.onSessionChange((next) => {
      if (!cancelled) setSession(next);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [location.pathname]);

  const handleLogout = async () => {
    try {
      const fresh = await v1Api.logout();
      setSession(fresh);
    } catch {
      // Ignore silent logout failure in shell bar.
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--paper)] text-[var(--ink)]">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[12px] focus:bg-[var(--forest)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--forest-ink)]"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--paper)]/95 py-2 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              aria-label="FitCheck AI landing page"
              className="inline-flex min-h-[44px] items-center"
            >
              <Logo variant="lockup" size={26} />
            </Link>
            <span className="hidden rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase sm:inline-block">
              {v1Api.mode === "mock" ? "Fixture Mock" : "Live API"}
            </span>
          </div>

          <nav aria-label="Application navigation" className="flex flex-wrap items-center gap-2">
            <Link
              to="/app"
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-3 text-[14px] font-semibold ${
                location.pathname === "/app"
                  ? "bg-[var(--mist)] text-[var(--forest)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <FindSizeIcon size={17} active={location.pathname === "/app"} />
              <span>Workspace</span>
            </Link>
            <Link
              to="/tools"
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-3 text-[14px] font-semibold ${
                location.pathname === "/tools"
                  ? "bg-[var(--mist)] text-[var(--forest)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <FitProfileIcon size={17} />
              <span>Personal tools</span>
            </Link>
            <Link
              to="/settings"
              className={`inline-flex min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-semibold ${
                location.pathname === "/settings"
                  ? "bg-[var(--mist)] text-[var(--forest)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Settings
            </Link>

            <Link
              to="/privacy-policy"
              className={`inline-flex min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-semibold ${
                location.pathname === "/privacy" || location.pathname === "/privacy-policy"
                  ? "bg-[var(--mist)] text-[var(--forest)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Privacy Policy
            </Link>

            <ThemeToggle />

            {session?.authenticated ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-[13px] font-medium text-[var(--muted)] sm:inline">
                  {session.user.display_name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`}
                className="inline-flex min-h-[44px] items-center rounded-[12px] bg-[var(--forest)] px-4 text-[13px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main id="app-main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
