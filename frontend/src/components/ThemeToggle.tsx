import { useEffect, useState } from "react";
import { useTheme } from "../lib/theme";
import { PixelThemeIcon } from "./icons/FitCheckIcons";

export function ThemeToggle({ onDarkSurface = false }: { onDarkSurface?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && theme === "dark";

  return (
    <button
      type="button"
      onClick={(e) => toggleTheme(e.currentTarget)}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      data-testid="theme-toggle-pill"
      className={`group relative inline-flex h-[44px] w-[78px] shrink-0 cursor-pointer items-center rounded-full border p-[5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
        onDarkSurface
          ? "border-white/20 bg-[#07110F] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]"
          : isDark
            ? "border-[#8B5CF6]/40 bg-[#0D1412] shadow-[inset_0_2px_5px_rgba(0,0,0,0.55),0_4px_14px_-4px_rgba(139,92,246,0.45)]"
            : "border-[#C7B996] bg-[#E8E0CE] shadow-[inset_0_2px_5px_rgba(24,33,30,0.14),0_4px_12px_-4px_rgba(234,188,73,0.48)]"
      }`}
    >
      {/* Subtle cool violet (dark) / warm amber (light) bottom track rim */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-2.5 bottom-0.5 h-[2px] rounded-full transition-colors ${
          isDark
            ? "bg-[#A78BFA]/75 shadow-[0_0_8px_rgba(139,92,246,0.85)]"
            : "bg-[#D99B16]/75 shadow-[0_0_6px_rgba(234,188,73,0.75)]"
        }`}
      />

      {/* Ambient opposite-side hint icons inside recessed track */}
      <span
        aria-hidden="true"
        className="pointer-events-none flex w-full items-center justify-between px-1.5 opacity-45"
      >
        <PixelThemeIcon
          size={13}
          mode="light"
          className={onDarkSurface || isDark ? "text-[#A4B0AC]" : "text-[#5C3D00]"}
        />
        <PixelThemeIcon
          size={13}
          mode="dark"
          className={onDarkSurface || isDark ? "text-[#C4B5FD]" : "text-[#515C58]"}
        />
      </span>

      {/* Raised square thumb sliding cleanly via CSS across the recessed pill */}
      <span
        aria-hidden="true"
        style={{ transform: `translateX(${isDark ? 34 : 0}px)` }}
        className={`absolute left-[5px] flex h-[32px] w-[32px] items-center justify-center rounded-[10px] border transition-[transform,box-shadow,background-color] duration-200 ease-out motion-reduce:transition-none ${
          isDark
            ? "border-[#A78BFA]/55 bg-[#1B222B] text-[#DDD6FE] shadow-[0_3px_10px_-1px_rgba(139,92,246,0.65),inset_0_1px_0_rgba(255,255,255,0.14)]"
            : "border-[#EABC49] bg-[#FFFFFF] text-[#7A5100] shadow-[0_3px_9px_-1px_rgba(217,155,22,0.55),inset_0_1px_0_rgba(255,255,255,0.9)]"
        }`}
      >
        <PixelThemeIcon size={17} mode={isDark ? "dark" : "light"} />
      </span>
    </button>
  );
}
