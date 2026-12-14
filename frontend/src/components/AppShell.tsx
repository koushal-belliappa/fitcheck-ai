import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { v1Api, type SessionResponse } from "../lib/v1Api";
import {
  AccountDetailsIcon,
  PersonalToolsIcon,
  PrivacyPolicyIcon,
  SettingsIcon,
  WorkspaceIcon,
} from "./icons/FitCheckIcons";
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

  const isWorkspace = location.pathname === "/app" || location.pathname === "/check";
  const isTools = location.pathname === "/tools";
  const isAccountHash = location.pathname === "/settings" && location.hash === "#account-details";
  const isSettings = location.pathname === "/settings" && !isAccountHash;
  const isPrivacy = location.pathname === "/privacy" || location.pathname === "/privacy-policy";
  const accountTarget = session?.authenticated
    ? "/settings#account-details"
    : `/signin?next=${encodeURIComponent("/settings#account-details")}`;

  const navItems = [
    {
      key: "workspace",
      to: "/app",
      label: "Workspace",
      mobileLabel: "Workspace",
      active: isWorkspace,
      Icon: WorkspaceIcon,
    },
    {
      key: "tools",
      to: "/tools",
      label: "Personal tools",
      mobileLabel: "Tools",
      active: isTools,
      Icon: PersonalToolsIcon,
    },
    {
      key: "settings",
      to: "/settings",
      label: "Settings",
      mobileLabel: "Settings",
      active: isSettings,
      Icon: SettingsIcon,
    },
    {
      key: "privacy",
      to: "/privacy-policy",
      label: "Privacy Policy",
      mobileLabel: "Privacy",
      active: isPrivacy,
      Icon: PrivacyPolicyIcon,
    },
    {
      key: "account",
      to: accountTarget,
      label: "Account details",
      mobileLabel: "Account",
      active: isAccountHash,
      Icon: AccountDetailsIcon,
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[12px] focus:bg-[var(--forest)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--forest-ink)]"
      >
        Skip to content
      </a>

      <header className="pt-safe sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--paper)]/92 py-2 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              aria-label="FitCheck AI landing page"
              className="inline-flex min-h-[44px] items-center"
            >
              <Logo variant="lockup" size={26} />
            </Link>
            <span className="hidden rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase lg:inline-block">
              {v1Api.mode === "mock" ? "Fixture Mock" : "Live API"}
            </span>
          </div>

          <nav
            aria-label="Application navigation"
            className="liquid-pill-track hidden items-center gap-1 rounded-[16px] p-1 md:flex"
          >
            {navItems.map(({ key, to, label, active, Icon }) => (
              <Link
                key={key}
                to={to}
                aria-label={label}
                title={label}
                data-active={active ? "true" : "false"}
                aria-current={active ? "page" : undefined}
                className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-2.5 text-[13px] font-semibold lg:px-3"
              >
                <Icon size={17} active={active} />
                <span className="hidden lg:inline">{label}</span>
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />

            {session?.authenticated ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/settings#account-details"
                  className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)] xl:inline-flex"
                >
                  <AccountDetailsIcon size={15} active />
                  <span>
                    {session.user.username
                      ? `@${session.user.username}`
                      : session.user.display_name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] px-3.5 text-[13px] font-semibold"
                >
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <Link
                to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`}
                className="liquid-btn liquid-btn-primary inline-flex min-h-[44px] items-center rounded-[12px] px-4 text-[13px] font-semibold"
              >
                <span>Sign in</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        id="app-main"
        className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 pb-28 sm:px-6 sm:py-8 md:pb-8"
      >
        {children}
      </main>

      {/* Android & iPhone frosted liquid bottom navigation dock */}
      <nav
        aria-label="Mobile navigation dock"
        className="liquid-pill-track pb-safe fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 gap-1 border-t border-[var(--line)] px-1.5 pt-1.5 md:hidden"
      >
        {navItems.map(({ key, to, label, mobileLabel, active, Icon }) => (
          <Link
            key={key}
            to={to}
            aria-label={label}
            data-active={active ? "true" : "false"}
            aria-current={active ? "page" : undefined}
            className="liquid-btn liquid-btn-glass flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1 text-[11px] leading-tight font-semibold"
          >
            <Icon size={18} active={active} />
            <span className="max-w-full truncate">{mobileLabel}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
