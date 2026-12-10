import { useTheme } from "../lib/theme";

export function ThemeToggle({ onDarkSurface = false }: { onDarkSurface?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-[12px] border px-3 text-[13px] font-semibold transition-colors ${
        onDarkSurface
          ? "border-[#DDEEE9]/30 bg-[#0F6B5C]/40 text-[#FFFFFF] hover:bg-[#0F6B5C]/65"
          : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--mist-surface)]"
      }`}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {isDark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </>
        ) : (
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        )}
      </svg>
      <span>{isDark ? "Light" : "Dark"}</span>
    </button>
  );
}
