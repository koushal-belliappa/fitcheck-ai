import type { ReactNode } from "react";

export interface IconProps {
  size?: number;
  className?: string;
  active?: boolean;
}

function SvgFrame({
  size = 20,
  className = "",
  children,
}: {
  size?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

/**
 * Find my size: coiled measuring tape whose tail unrolls one graduation when active/hovered.
 */
export function FindSizeIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <circle cx="9.5" cy="11.5" r="5.5" />
      <circle cx="9.5" cy="11.5" r="2" />
      <path d="M9.5 17H19.5" />
      <g
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "translate-x-0.5" : "group-hover:translate-x-0.5"
        }`}
      >
        <path d="M13 17V14.75M16 17V15.25M19 17V14.25" />
        <path
          d="M21.5 17V14.25"
          className={`transition-opacity duration-200 motion-reduce:transition-none ${
            active ? "opacity-100" : "opacity-45 group-hover:opacity-100"
          }`}
        />
      </g>
    </SvgFrame>
  );
}

/**
 * Measurements: horizontal scale bar whose caliper markers slide to the selected span.
 */
export function MeasurementsIcon({
  size = 20,
  className = "",
  active = false,
  spread = 0,
}: IconProps & { spread?: -1 | 0 | 1 }) {
  const delta = spread !== 0 ? spread : active ? 1 : 0;
  const leftOffset = delta === -1 ? "translate-x-[1.2px]" : delta === 1 ? "-translate-x-[1px]" : "";
  const rightOffset =
    delta === -1 ? "-translate-x-[1.2px]" : delta === 1 ? "translate-x-[1px]" : "";

  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <path d="M3 12H21" />
      <path d="M9 12V10M12 12V9.5M15 12V10" />
      <g
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          leftOffset || "group-hover:-translate-x-0.5"
        }`}
      >
        <path d="M6 7.5V16.5" />
        <path d="M4.5 7.5H7.5" />
      </g>
      <g
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          rightOffset || "group-hover:translate-x-0.5"
        }`}
      >
        <path d="M18 7.5V16.5" />
        <path d="M16.5 7.5H19.5" />
      </g>
    </SvgFrame>
  );
}

/**
 * Virtual try-on: T-shirt outline appearing inside four mirror corner brackets.
 */
export function TryOnIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8" />
      <path d="M16 4H18.5A1.5 1.5 0 0 1 20 5.5V8" />
      <path d="M20 16V18.5A1.5 1.5 0 0 1 18.5 20H16" />
      <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
      <path
        d="M9.5 7.5L7 9.5L8.2 12L9.5 11.4V16.5H14.5V11.4L15.8 12L17 9.5L14.5 7.5C13.6 8.6 10.4 8.6 9.5 7.5Z"
        className={`origin-center transition-all duration-200 ease-out motion-reduce:transition-none ${
          active
            ? "scale-105 opacity-100"
            : "opacity-85 group-hover:scale-105 group-hover:opacity-100"
        }`}
      />
    </SvgFrame>
  );
}

/**
 * Compare sizes: two sewn garment tags sliding cleanly beside each other.
 */
export function CompareSizesIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <g
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "-translate-x-0.5" : "group-hover:-translate-x-0.5"
        }`}
      >
        <path d="M4.5 6.5A1.5 1.5 0 0 1 6 5H10.5A1.5 1.5 0 0 1 12 6.5V17.5A1.5 1.5 0 0 1 10.5 19H6A1.5 1.5 0 0 1 4.5 17.5Z" />
        <circle cx="8.25" cy="8" r="0.75" fill="currentColor" stroke="none" />
      </g>
      <g
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "translate-x-0.5" : "group-hover:translate-x-0.5"
        }`}
      >
        <path d="M12.5 5.5A1.5 1.5 0 0 1 14 4H18A1.5 1.5 0 0 1 19.5 5.5V16.5A1.5 1.5 0 0 1 18 18H14A1.5 1.5 0 0 1 12.5 16.5Z" />
        <circle cx="16" cy="7" r="0.75" fill="currentColor" stroke="none" />
      </g>
    </SvgFrame>
  );
}

/**
 * Wishlist: fabric bookmark whose top corner folds cleanly into place after a save.
 */
export function WishlistBookmarkIcon({
  size = 20,
  className = "",
  saved = false,
}: IconProps & { saved?: boolean }) {
  return (
    <SvgFrame size={size} className={className}>
      <path
        d="M6.5 4.5A1.5 1.5 0 0 1 8 3H15L17.5 5.5V20.5L12 16.5L6.5 20.5Z"
        fill={saved ? "currentColor" : "none"}
        fillOpacity={saved ? 0.16 : 0}
        className="transition-all duration-200 ease-out motion-reduce:transition-none"
      />
      <path
        d="M14.5 3V6H17.5"
        className={`origin-top-right transition-transform duration-200 ease-out motion-reduce:transition-none ${
          saved ? "scale-100 opacity-100" : "scale-75 opacity-60"
        }`}
      />
    </SvgFrame>
  );
}

/**
 * Fit profile: stitched outline of a person framed inside a woven garment label.
 */
export function FitProfileIcon({ size = 20, className = "" }: IconProps) {
  return (
    <SvgFrame size={size} className={className}>
      <rect x="4" y="3.5" width="16" height="17" rx="3" strokeDasharray="2.5 2" />
      <circle cx="12" cy="9.5" r="2.25" />
      <path d="M8 16.5C8.5 14.2 10 13.25 12 13.25C14 13.25 15.5 14.2 16 16.5" />
    </SvgFrame>
  );
}

/**
 * Theme: crisp 24x24 pixel-art crescent moon and sun reserved for the theme switch.
 */
export function PixelThemeIcon({
  size = 18,
  mode,
  className = "",
}: {
  size?: number;
  mode: "light" | "dark";
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {mode === "dark" ? (
        <>
          {/* Pixel crescent moon + two tiny pixel stars */}
          <rect x="8" y="4" width="6" height="2" />
          <rect x="6" y="6" width="4" height="2" />
          <rect x="4" y="8" width="4" height="8" />
          <rect x="6" y="16" width="4" height="2" />
          <rect x="8" y="18" width="8" height="2" />
          <rect x="14" y="16" width="4" height="2" />
          <rect x="17" y="6" width="2" height="2" opacity="0.8" />
          <rect x="19" y="10" width="2" height="2" opacity="0.65" />
        </>
      ) : (
        <>
          {/* Pixel sun */}
          <rect x="11" y="3" width="2" height="3" />
          <rect x="11" y="18" width="2" height="3" />
          <rect x="3" y="11" width="3" height="2" />
          <rect x="18" y="11" width="3" height="2" />
          <rect x="5" y="5" width="2" height="2" />
          <rect x="17" y="5" width="2" height="2" />
          <rect x="5" y="17" width="2" height="2" />
          <rect x="17" y="17" width="2" height="2" />
          <rect x="9" y="8" width="6" height="8" />
          <rect x="8" y="9" width="8" height="6" />
        </>
      )}
    </svg>
  );
}

/**
 * Auth folded envelope whose flap lifts smoothly when focused or autofilled.
 */
export function EnvelopeFlapIcon({
  size = 20,
  open = false,
  className = "",
}: IconProps & { open?: boolean }) {
  return (
    <SvgFrame size={size} className={className}>
      <rect x="3.5" y="6.5" width="17" height="12" rx="2" />
      <path
        d={open ? "M4.5 7L12 11L19.5 7" : "M4.5 7.5L12 13L19.5 7.5"}
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          open ? "-translate-y-0.5" : ""
        }`}
      />
    </SvgFrame>
  );
}

/**
 * Auth password visibility eye: closed when hidden, open with iris when visible.
 */
export function PasswordEyeIcon({
  size = 20,
  open = false,
  className = "",
}: IconProps & { open?: boolean }) {
  return (
    <SvgFrame size={size} className={className}>
      {open ? (
        <>
          <path d="M2.5 12C4.6 8.3 8 6.5 12 6.5C16 6.5 19.4 8.3 21.5 12C19.4 15.7 16 17.5 12 17.5C8 17.5 4.6 15.7 2.5 12Z" />
          <circle cx="12" cy="12" r="2.25" />
        </>
      ) : (
        <>
          <path d="M3 10.5C5.2 14 8.2 15.5 12 15.5C15.8 15.5 18.8 14 21 10.5" />
          <path d="M7.5 14.7L6.5 17M12 15.6V18M16.5 14.7L17.5 17" />
        </>
      )}
    </SvgFrame>
  );
}

/**
 * Slim brass key icon for the Black Glass & Gold verification panel.
 */
export function BrassKeyIcon({ size = 20, className = "" }: IconProps) {
  return (
    <SvgFrame size={size} className={className}>
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12H20.5" />
      <path d="M16.5 12V15M19.5 12V14.5" />
    </SvgFrame>
  );
}

/**
 * Auth phone icon whose subtle signal arc brightens when focused or filled.
 */
export function PhoneCallIcon({
  size = 20,
  open = false,
  className = "",
}: IconProps & { open?: boolean }) {
  return (
    <SvgFrame size={size} className={className}>
      <rect x="6.5" y="3.5" width="11" height="17" rx="2.5" />
      <path d="M10.5 17H13.5" />
      <path
        d="M10 6.5H14"
        className={`transition-opacity duration-200 motion-reduce:transition-none ${
          open ? "opacity-100" : "opacity-55"
        }`}
      />
    </SvgFrame>
  );
}

/**
 * Workspace: cutting mat frame holding a tailored garment silhouette that snaps brighter when active.
 */
export function WorkspaceIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <rect x="3" y="3.5" width="18" height="17" rx="3" />
      <path
        d="M9 7.5L6.5 9.5L7.8 12.2L9.2 11.5V17H14.8V11.5L16.2 12.2L17.5 9.5L15 7.5Q12 9.2 9 7.5Z"
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "scale-[1.03]" : "group-hover:scale-[1.03]"
        }`}
        style={{ transformOrigin: "12px 12px" }}
      />
    </SvgFrame>
  );
}

/**
 * Personal tools: dual tailor ruler & stitched profile tag that shifts cleanly on hover/active.
 */
export function PersonalToolsIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <rect x="3.5" y="4" width="6.5" height="16" rx="1.75" />
      <path d="M7.5 8H10M7.5 12H10M7.5 16H10" />
      <path
        d="M13 6H19.5C20.05 6 20.5 6.45 20.5 7V18.5L16.75 16L13 18.5V7C13 6.45 13.45 6 14 6Z"
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "-translate-y-0.5" : "group-hover:-translate-y-0.5"
        }`}
      />
    </SvgFrame>
  );
}

/**
 * Settings: dial cog that rotates gently on hover or when active.
 */
export function SettingsIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <g
        className={`transition-transform duration-300 ease-out motion-reduce:transition-none ${
          active ? "rotate-30" : "group-hover:rotate-30"
        }`}
        style={{ transformOrigin: "12px 12px" }}
      >
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 3.2V5.2M12 18.8V20.8M3.2 12H5.2M18.8 12H20.8M5.8 5.8L7.2 7.2M16.8 16.8L18.2 18.2M18.2 5.8L16.8 7.2M7.2 16.8L5.8 18.2" />
      </g>
    </SvgFrame>
  );
}

/**
 * Privacy Policy: stitched fabric shield with integrated security lock check.
 */
export function PrivacyPolicyIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <path d="M12 3L4.5 6.2V11.6C4.5 16.1 7.7 20 12 21.2C16.3 20 19.5 16.1 19.5 11.6V6.2L12 3Z" />
      <path
        d="M9.2 12.1L11.2 14.1L15 10.1"
        className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? "scale-105" : "group-hover:scale-105"
        }`}
        style={{ transformOrigin: "12px 12px" }}
      />
    </SvgFrame>
  );
}

/**
 * Account details: stitched identity card with shopper silhouette & verified profile lines.
 */
export function AccountDetailsIcon({ size = 20, className = "", active = false }: IconProps) {
  return (
    <SvgFrame size={size} className={`group ${className}`}>
      <rect x="3" y="4.5" width="18" height="15" rx="3" />
      <circle cx="9.2" cy="10.2" r="2.1" />
      <path d="M6.2 15.5C6.8 13.7 11.6 13.7 12.2 15.5" />
      <path
        d="M14.5 10H18M14.5 13.5H17.2"
        className={`transition-opacity duration-200 motion-reduce:transition-none ${
          active ? "opacity-100" : "opacity-65 group-hover:opacity-100"
        }`}
      />
    </SvgFrame>
  );
}
