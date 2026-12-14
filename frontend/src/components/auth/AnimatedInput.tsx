import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

export interface AnimatedInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  icon: ReactNode;
  error?: string | null;
  rightSlot?: ReactNode;
  valueText?: string;
}

/**
 * Floating-label input with leading icon, animated royal-blue focus ring,
 * horizontal error shake on invalid states, and crisp WCAG contrast.
 */
export const AnimatedInput = forwardRef<HTMLInputElement, AnimatedInputProps>(
  function AnimatedInput(
    { id, label, icon, error, rightSlot, valueText = "", className = "", onFocus, onBlur, ...rest },
    ref
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const errorId = `${inputId}-error`;
    const [focused, setFocused] = useState(false);

    const floated = focused || valueText.length > 0 || rest.type === "date";

    return (
      <div className={error ? "auth-shake" : undefined}>
        <div
          className={`relative flex h-[54px] items-center rounded-[12px] border-[1.5px] bg-[var(--auth-input-bg)] px-3.5 transition-all duration-200 ${
            error
              ? "border-[var(--auth-danger)] ring-2 ring-[#D92D20]/15"
              : focused
                ? "border-[#205DB8] bg-[var(--auth-form-surface)] ring-2 ring-[#4388E8]/22 dark:border-[#8DBEFF]"
                : "border-[var(--auth-input-border)] hover:border-[#4388E8]/60"
          }`}
        >
          <span
            aria-hidden="true"
            className={`mr-3 shrink-0 transition-colors duration-150 ${
              error
                ? "text-[var(--auth-danger)]"
                : focused
                  ? "text-[#205DB8] dark:text-[#8DBEFF]"
                  : "text-[var(--auth-muted)]"
            }`}
          >
            {icon}
          </span>

          <div className="relative h-full min-w-0 flex-1">
            <input
              ref={ref}
              id={inputId}
              placeholder=" "
              aria-invalid={error ? "true" : "false"}
              aria-describedby={error ? errorId : undefined}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
              }}
              className={`orb-input h-full w-full bg-transparent pt-4 pb-1 text-[14.5px] font-medium text-[var(--auth-ink)] focus:outline-none ${
                rightSlot ? "pr-11" : "pr-1"
              } ${className}`}
              {...rest}
            />
            <label
              htmlFor={inputId}
              data-floated={floated ? "true" : "false"}
              className="orb-floating-label pointer-events-none absolute top-[16px] left-0 truncate text-[14px] font-medium text-[#4B5565] dark:text-[#B4C2D6]"
            >
              {label}
            </label>
          </div>

          {rightSlot && <div className="ml-1 flex shrink-0 items-center">{rightSlot}</div>}
        </div>

        {error && (
          <p id={errorId} className="mt-1.5 text-[12.5px] font-medium text-[var(--auth-danger)]">
            {error}
          </p>
        )}
      </div>
    );
  }
);
