import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { AnimatedInput } from "./AnimatedInput";

export interface StrengthInfo {
  segments: number;
  label: string;
  barColor: string;
  textColor: string;
}

export function evaluatePasswordStrength(password: string): StrengthInfo {
  if (!password) {
    return {
      segments: 0,
      label: "Minimum 8 characters required",
      barColor: "bg-[var(--auth-input-border)]",
      textColor: "text-[var(--auth-muted)]",
    };
  }
  if (password.length < 8) {
    return {
      segments: 1,
      label: `Too short (${password.length}/8 characters)`,
      barColor: "bg-[#D92D20]",
      textColor: "text-[var(--auth-danger)]",
    };
  }
  let score = 2;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password) && /\d|[^A-Za-z0-9]/.test(password)) {
    score += 1;
  }
  if (score >= 4) {
    return {
      segments: 4,
      label: "Strong — exceeds 8-character rule",
      barColor: "bg-[#174DA1] dark:bg-[#8DBEFF]",
      textColor: "text-[#174DA1] dark:text-[#8DBEFF]",
    };
  }
  if (score === 3) {
    return {
      segments: 3,
      label: "Good — meets 8-character rule",
      barColor: "bg-[#205DB8] dark:bg-[#4388E8]",
      textColor: "text-[#205DB8] dark:text-[#8DBEFF]",
    };
  }
  return {
    segments: 2,
    label: "Fair — meets 8-character minimum",
    barColor: "bg-[#4388E8]",
    textColor: "text-[var(--auth-muted)]",
  };
}

export interface PasswordInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "size"
> {
  label: string;
  valueText?: string;
  error?: string | null;
  showStrength?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    { label, valueText = "", error, showStrength = false, onVisibilityChange, ...rest },
    ref
  ) {
    const [visible, setVisible] = useState(false);
    const strength = evaluatePasswordStrength(valueText);

    const toggle = () => {
      const next = !visible;
      setVisible(next);
      onVisibilityChange?.(next);
    };

    return (
      <div>
        <AnimatedInput
          ref={ref}
          label={label}
          type={visible ? "text" : "password"}
          icon={<Lock size={18} strokeWidth={1.9} />}
          valueText={valueText}
          error={error}
          rightSlot={
            <button
              type="button"
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
              onClick={toggle}
              className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[10px] text-[var(--auth-muted)] transition-colors duration-150 hover:bg-[#205DB8]/10 hover:text-[#205DB8] dark:hover:bg-white/10 dark:hover:text-[#8DBEFF]"
            >
              {visible ? (
                <EyeOff size={18} strokeWidth={1.9} />
              ) : (
                <Eye size={18} strokeWidth={1.9} />
              )}
            </button>
          }
          {...rest}
        />

        {showStrength && valueText.length > 0 && (
          <div className="mt-2" aria-live="polite">
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    idx <= strength.segments ? strength.barColor : "bg-[var(--auth-input-bg)]"
                  }`}
                />
              ))}
            </div>
            <p
              data-testid="password-strength-label"
              className={`mt-1 text-[12px] font-medium ${strength.textColor}`}
            >
              {strength.label}
            </p>
          </div>
        )}
      </div>
    );
  }
);
