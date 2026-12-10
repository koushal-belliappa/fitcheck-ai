export function TShirtScene2D() {
  return (
    <div
      className="flex h-full w-full items-center justify-center select-none"
      aria-hidden="true"
      data-testid="tshirt-scene-2d"
    >
      <svg
        viewBox="0 0 280 210"
        className="h-full max-h-[210px] w-full max-w-[280px]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="fitcheck-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#041915" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#041915" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft contact shadow */}
        <ellipse cx="136" cy="188" rx="74" ry="13" fill="url(#fitcheck-shadow)" />

        {/* Low-poly T-shirt facets */}
        <g transform="translate(10, 4)">
          {/* Back collar depth */}
          <path d="M102 22 Q126 36 150 22 L144 33 Q126 42 108 33 Z" fill="#0F6B5C" />

          {/* Main T-shirt body */}
          <path
            d="M102 22 L58 46 L74 86 L95 77 L95 168 L157 168 L157 77 L178 86 L194 46 L150 22 Q126 39 102 22 Z"
            fill="#DDEEE9"
            stroke="#B6D7CD"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Subtle low-poly facet planes */}
          <path d="M126 39 L95 77 L95 168 L126 168 Z" fill="#CDE5DD" opacity="0.55" />
          <path d="M102 22 L58 46 L74 86 L95 77 Z" fill="#B6D7CD" opacity="0.5" />
          <path d="M150 22 L194 46 L178 86 L157 77 Z" fill="#EDF7F4" opacity="0.7" />

          {/* Measuring-tape ribbon wrapping the chest */}
          <path
            d="M92 92 Q126 102 160 92 L160 109 Q126 119 92 109 Z"
            fill="#0F6B5C"
            stroke="#4FB8A3"
            strokeWidth="1.2"
          />
          {/* Tape tick marks */}
          <g stroke="#F6F4EF" strokeWidth="1.6" strokeLinecap="round">
            <line x1="100" y1="95" x2="100" y2="102" />
            <line x1="108" y1="97" x2="108" y2="102" />
            <line x1="117" y1="98" x2="117" y2="106" />
            <line x1="126" y1="99" x2="126" y2="104" />
            <line x1="135" y1="98" x2="135" y2="106" />
            <line x1="144" y1="97" x2="144" y2="102" />
            <line x1="152" y1="95" x2="152" y2="102" />
          </g>
        </g>

        {/* Floating "M" size badge */}
        <g transform="translate(198, 34)">
          <rect
            x="0"
            y="0"
            width="46"
            height="46"
            rx="12"
            fill="#F6F4EF"
            stroke="#4FB8A3"
            strokeWidth="2"
          />
          <text
            x="23"
            y="31"
            textAnchor="middle"
            fontFamily="'Space Grotesk', system-ui, sans-serif"
            fontWeight="700"
            fontSize="24"
            fill="#0B3D35"
          >
            M
          </text>
        </g>
      </svg>
    </div>
  );
}
