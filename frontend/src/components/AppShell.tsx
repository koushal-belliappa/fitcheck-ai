import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[12px] focus:bg-[var(--forest)] focus:px-4 focus:py-2 focus:text-[var(--on-forest)]"
      >
        Skip to content
      </a>

      <header className="border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
          <Link to="/check" className="inline-flex min-h-[44px] items-center rounded-[12px]">
            <Logo variant="lockup" size={28} />
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-2">
            <Link
              to="/check"
              aria-current={pathname === "/check" ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-semibold transition-colors ${
                pathname === "/check"
                  ? "bg-[var(--mist-surface)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Fit check
            </Link>
            <Link
              to="/brand"
              aria-current={pathname === "/brand" ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-semibold transition-colors ${
                pathname === "/brand"
                  ? "bg-[var(--mist-surface)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Brand
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-6">
        {children}
      </main>
    </div>
  );
}
