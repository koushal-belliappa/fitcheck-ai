import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from "react";

export interface AuthButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  loadingLabel?: string;
  confirmedLabel?: string;
  submitState?: "idle" | "submitting" | "confirmed";
}

interface RippleItem {
  id: number;
  x: number;
  y: number;
}

/**
 * Primary royal-blue authentication CTA featuring hover elevation, click ripple,
 * compact spinner during submission, and animated stroke-draw checkmark confirmation.
 */
export function AuthButton({
  label,
  loadingLabel = "Please wait…",
  confirmedLabel = "Success",
  submitState = "idle",
  disabled,
  className = "",
  onClick,
  ...rest
}: AuthButtonProps) {
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const tid of timersRef.current) {
        window.clearTimeout(tid);
      }
      timersRef.current = [];
    };
  }, []);

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-2), { id, x, y }]);
    const tid = window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 520);
    timersRef.current.push(tid);
    onClick?.(e);
  };

  return (
    <button
      disabled={disabled || submitState !== "idle"}
      onClick={handleClick}
      className={`relative flex h-[52px] w-full cursor-pointer items-center justify-center overflow-hidden rounded-[14px] px-5 text-[15px] font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(32,93,184,0.34)] active:translate-y-0 disabled:cursor-default disabled:opacity-75 disabled:hover:translate-y-0 motion-reduce:hover:translate-y-0 ${className}`}
      style={{
        background:
          submitState === "confirmed"
            ? "linear-gradient(135deg, #123E85 0%, #174DA1 100%)"
            : "linear-gradient(135deg, #14438F 0%, #1D55AD 58%, #205DB8 100%)",
        boxShadow: "0 8px 20px rgba(23, 77, 161, 0.28)",
      }}
      {...rest}
    >
      {ripples.map((rp) => (
        <span
          key={rp.id}
          aria-hidden="true"
          style={{ left: rp.x, top: rp.y }}
          className="auth-ripple-circle pointer-events-none absolute h-20 w-20 rounded-full bg-white/30"
        />
      ))}

      {submitState === "submitting" ? (
        <span className="relative z-10 inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-5 w-5 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none"
          />
          <span className="sr-only">{loadingLabel}</span>
        </span>
      ) : submitState === "confirmed" ? (
        <span className="relative z-10 inline-flex items-center gap-2">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5L10 17.5L19 7.5" className="auth-check-stroke" />
          </svg>
          <span className="sr-only">{confirmedLabel}</span>
        </span>
      ) : (
        <span className="relative z-10">{label}</span>
      )}
    </button>
  );
}
