export interface TShirtScene2DProps {
  yawDeg?: number;
  chestTapeProgress?: number;
  badgeLabel?: string;
  compact?: boolean;
  studio?: "table" | "dusk";
}

/**
 * Fallback 2D Tailor's Fitting Table or Dusk Brass Rail illustration matching the 3D evergreen tee.
 * Respects reduced motion and supports the exact same yaw/reset controls cleanly.
 */
export function TShirtScene2D({
  yawDeg = 0,
  chestTapeProgress = 1,
  badgeLabel = "M",
  compact = false,
  studio = "table",
}: TShirtScene2DProps) {
  const clampedScaleX = Math.max(0.76, Math.cos((yawDeg * Math.PI) / 180));
  const shiftX = Math.sin((yawDeg * Math.PI) / 180) * 14;
  const tapeWidth = Math.max(0, Math.min(1, chestTapeProgress)) * 78;
  const isDusk = studio === "dusk";

  return (
    <div
      className="flex h-full w-full items-center justify-center select-none"
      aria-hidden="true"
      data-testid="tshirt-scene-2d"
    >
      <svg
        viewBox="0 0 320 260"
        className={
          compact
            ? "h-full max-h-[220px] w-full max-w-[280px]"
            : "h-full max-h-[300px] w-full max-w-[340px]"
        }
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="cutting-table-shadow" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={isDusk ? "#000000" : "#18211E"}
              stopOpacity={isDusk ? "0.52" : "0.24"}
            />
            <stop offset="100%" stopColor="#18211E" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="brass-rail-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8E6C2A" />
            <stop offset="45%" stopColor="#F0C965" />
            <stop offset="100%" stopColor="#9A7632" />
          </linearGradient>
          <linearGradient id="dusk-floor-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#4FB8A3" stopOpacity="0.22" />
            <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#4FB8A3" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {isDusk ? (
          <>
            {/* Dusk fitting room floor reflection & slim brass rail */}
            <rect
              x="16"
              y="186"
              width="288"
              height="58"
              rx="12"
              fill="url(#dusk-floor-sheen)"
              stroke="#4FB8A3"
              strokeOpacity="0.18"
            />
            <rect x="24" y="6" width="272" height="5" rx="2.5" fill="url(#brass-rail-grad)" />
            <ellipse cx="160" cy="212" rx="82" ry="12" fill="url(#cutting-table-shadow)" />
          </>
        ) : (
          <>
            {/* Cream tailor's cutting table surface & faint rule */}
            <rect x="16" y="186" width="288" height="58" rx="12" fill="#EFE9DC" stroke="#DFD8CA" />
            <line
              x1="28"
              y1="215"
              x2="292"
              y2="215"
              stroke="#18211E"
              strokeOpacity="0.12"
              strokeWidth="1"
            />
            <ellipse cx="160" cy="212" rx="76" ry="11" fill="url(#cutting-table-shadow)" />
          </>
        )}

        {/* Brass / wooden hanger */}
        <path
          d={
            isDusk
              ? "M160 18 L160 9 Q152 6 146 14 M160 18 L112 42 L208 42 Z"
              : "M160 18 Q160 8 152 8 Q144 8 144 16 M160 18 L112 42 L208 42 Z"
          }
          fill="none"
          stroke={isDusk ? "#D7AF4B" : "#7A5D3A"}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Evergreen cotton T-shirt group */}
        <g
          transform={`translate(${160 + shiftX}, 0) scale(${clampedScaleX}, 1) translate(-160, 0)`}
        >
          {/* Shirt body & sleeves */}
          <path
            d="M132 40 L78 72 L96 112 L119 102 L119 198 L201 198 L201 102 L224 112 L242 72 L188 40 Q160 56 132 40 Z"
            fill="#123D32"
            stroke="#0B2720"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Subtle fabric fold shading */}
          <path d="M160 56 L119 102 L119 197 L160 197 Z" fill="#194E40" opacity="0.55" />
          <path d="M132 40 L78 72 L96 112 L119 102 Z" fill="#0F352B" opacity="0.6" />

          {/* Ribbed collar & stitched hem */}
          <path
            d="M130 41 Q160 61 190 41 Q184 53 160 62 Q136 53 130 41 Z"
            fill="#0B2720"
            stroke="#E2ECE8"
            strokeOpacity="0.32"
            strokeWidth="1.2"
          />
          <line
            x1="121"
            y1="191"
            x2="199"
            y2="191"
            stroke="#E2ECE8"
            strokeOpacity="0.45"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />

          {/* Marigold chest measuring tape + sleeve curl */}
          <path
            d="M214 96 C236 108 242 132 222 146 C206 156 196 144 202 128"
            fill="none"
            stroke="#EABC49"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <rect
            x="121"
            y="108"
            width={tapeWidth}
            height="14"
            rx="3"
            fill="#EABC49"
            stroke="#8A6814"
            strokeWidth="1"
          />
          {tapeWidth > 20 && (
            <g stroke="#18211E" strokeWidth="1.4" strokeLinecap="round">
              <line x1="130" y1="109" x2="130" y2="115" />
              <line x1="141" y1="109" x2="141" y2="118" />
              <line x1="152" y1="109" x2="152" y2="115" />
              <line x1="163" y1="109" x2="163" y2="119" />
              <line x1="174" y1="109" x2="174" y2="115" />
              <line x1="185" y1="109" x2="185" y2="118" />
            </g>
          )}
        </g>

        {/* Cutting table swatches */}
        <g transform="translate(36, 174)">
          <rect
            x="0"
            y="0"
            width="24"
            height="18"
            rx="3"
            fill="#123D32"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
          <rect
            x="14"
            y="6"
            width="24"
            height="18"
            rx="3"
            fill="#2B5247"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
        </g>

        {/* Paper size tag hanging on side */}
        <g transform="translate(242, 48)">
          <rect
            x="0"
            y="0"
            width="46"
            height="58"
            rx="8"
            fill="#FFFFFF"
            stroke="#DFD8CA"
            strokeWidth="2"
          />
          <circle cx="23" cy="10" r="3.5" fill="#EFE9DC" stroke="#878070" />
          <text
            x="23"
            y="43"
            textAnchor="middle"
            fontFamily="'Barlow Condensed', 'DM Sans', sans-serif"
            fontWeight="700"
            fontSize="26"
            fill="#18211E"
          >
            {badgeLabel}
          </text>
        </g>
      </svg>
    </div>
  );
}
