export interface LogoProps {
  variant?: "mark" | "lockup";
  reverse?: boolean;
  size?: number;
  className?: string;
  decorative?: boolean;
}

const MIN_LOGO_SIZE = 16;

/**
 * Official FitCheck AI logo mark and wordmark lockup.
 * Enforces the >= 16 px minimum size and >= 1/4 mark-width clear space around the logo.
 */
export function Logo({
  variant = "lockup",
  reverse = false,
  size = 36,
  className = "",
  decorative = false,
}: LogoProps) {
  const markSize = Math.max(MIN_LOGO_SIZE, Math.round(size));
  const clearSpace = Math.max(4, Math.ceil(markSize * 0.25));

  const tileFill = reverse ? "#DDEEE9" : "#0F6B5C";
  const shirtFill = reverse ? "#0F6B5C" : "#FFFFFF";
  const tickStroke = reverse ? "#DDEEE9" : "#0F6B5C";

  const fontSize = Math.max(14, Math.round(markSize * 0.54));
  const wordColor = reverse ? "#FFFFFF" : "var(--ink)";
  const aiColor = reverse ? "#4FB8A3" : "var(--forest)";

  return (
    <span
      className={`inline-flex shrink-0 items-center select-none ${className}`}
      style={{ padding: `${clearSpace}px`, gap: `${Math.max(6, Math.round(markSize * 0.28))}px` }}
      aria-hidden={decorative ? true : undefined}
    >
      <svg
        width={markSize}
        height={markSize}
        viewBox="0 0 64 64"
        xmlns="http://www.w3.org/2000/svg"
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : "FitCheck AI"}
        className="shrink-0"
      >
        <rect width="64" height="64" rx="16" fill={tileFill} />
        <g transform="translate(8 8)">
          <path
            d="M14 8 L6 14 L10 22 L15 20 L15 40 L33 40 L33 20 L38 22 L42 14 L34 8 Q24 14 14 8 Z"
            fill={shirtFill}
            stroke={shirtFill}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M15 30 H33 M18 30 V33 M21 30 V31.5 M24 30 V33 M27 30 V31.5 M30 30 V33"
            stroke={tickStroke}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </svg>

      {variant === "lockup" && (
        <span
          className="font-display leading-none tracking-[-0.02em] whitespace-nowrap"
          style={{ fontSize: `${fontSize}px` }}
        >
          <span style={{ fontWeight: 700, color: wordColor }}>FitCheck</span>
          <span style={{ fontWeight: 500, color: aiColor }}> AI</span>
        </span>
      )}
    </span>
  );
}
