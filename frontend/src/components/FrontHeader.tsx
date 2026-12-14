import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FindSizeIcon, FitProfileIcon } from "./icons/FitCheckIcons";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

const NAV_LINKS = [
  { href: "#sample-comparison", label: "Two-brand example" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#privacy", label: "Privacy" },
  { href: "#faq", label: "FAQ" },
];

export function FrontHeader() {
  const [compact, setCompact] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setCompact(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const drawer = drawerRef.current;
    const focusables = drawer?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusables?.[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key === "Tab" && focusables && focusables.length > 0) {
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[padding,background-color] duration-200 ${
        compact
          ? "border-[var(--line)] bg-[var(--paper)]/95 py-1.5 backdrop-blur-md"
          : "border-[var(--line)]/70 bg-[var(--paper)]/90 py-2.5 backdrop-blur-sm"
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          to="/"
          aria-label="FitCheck AI home"
          className="inline-flex min-h-[44px] items-center rounded-[12px]"
        >
          <Logo variant="lockup" size={compact ? 26 : 30} />
        </Link>

        <nav aria-label="Primary sections" className="hidden items-center gap-5 lg:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <Link
            to="/tools"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-3 text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--ink)]"
          >
            <FitProfileIcon size={17} />
            <span>Personal tools</span>
          </Link>
          <Link
            to="/settings"
            className="inline-flex min-h-[44px] items-center rounded-[12px] px-3 text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--ink)]"
          >
            Settings
          </Link>
          <Link
            to="/signin"
            className="inline-flex min-h-[44px] items-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
          >
            Sign in
          </Link>
          <Link
            to="/app"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)] hover:bg-[var(--forest-hover)]"
          >
            <FindSizeIcon size={18} />
            <span>Find my size</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMenuOpen(true)}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div
          id="mobile-nav-drawer"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 flex flex-col bg-[var(--paper)] p-5 md:hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <Logo variant="lockup" size={28} />
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => {
                setMenuOpen(false);
                menuButtonRef.current?.focus();
              }}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
            >
              ✕
            </button>
          </div>

          <nav aria-label="Mobile sections" className="mt-5 flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[48px] items-center rounded-[12px] px-3 text-[17px] font-medium text-[var(--ink)] hover:bg-[var(--surface-alt)]"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/tools"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] px-3 text-[17px] font-medium text-[var(--ink)] hover:bg-[var(--surface-alt)]"
            >
              <FitProfileIcon size={19} />
              <span>Personal tools</span>
            </Link>
            <Link
              to="/settings"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[48px] items-center rounded-[12px] px-3 text-[17px] font-medium text-[var(--ink)] hover:bg-[var(--surface-alt)]"
            >
              Settings
            </Link>
            <Link
              to="/privacy-policy"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[48px] items-center rounded-[12px] px-3 text-[17px] font-medium text-[var(--ink)] hover:bg-[var(--surface-alt)]"
            >
              Privacy Policy
            </Link>
          </nav>

          <div className="mt-auto flex flex-col gap-3 border-t border-[var(--line)] pt-5">
            <Link
              to="/app"
              onClick={() => setMenuOpen(false)}
              className="inline-flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-[var(--forest)] px-5 text-[15px] font-semibold text-[var(--forest-ink)]"
            >
              <FindSizeIcon size={19} />
              <span>Find my size</span>
            </Link>
            <Link
              to="/signin"
              onClick={() => setMenuOpen(false)}
              className="inline-flex h-[52px] items-center justify-center rounded-[14px] border border-[var(--line)] bg-[var(--surface)] px-5 text-[15px] font-semibold text-[var(--ink)]"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
