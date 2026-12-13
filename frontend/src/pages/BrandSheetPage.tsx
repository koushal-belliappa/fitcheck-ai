import { useState } from "react";
import { AppShell } from "../components/AppShell";
import { Logo } from "../components/Logo";
import {
  VerificationCodePanel,
  type VerifyCodeResult,
} from "../components/auth/VerificationCodePanel";
import {
  CompareSizesIcon,
  FindSizeIcon,
  FitProfileIcon,
  MeasurementsIcon,
  PixelThemeIcon,
  TryOnIcon,
  WishlistBookmarkIcon,
} from "../components/icons/FitCheckIcons";

const SWATCHES = [
  { name: "Forest", varName: "--forest", hex: "#0F6B5C / #4FB8A3" },
  { name: "Deep", varName: "--deep", hex: "#0B3D35" },
  { name: "Mist", varName: "--mist", hex: "#DDEEE9" },
  { name: "Paper", varName: "--paper", hex: "#F6F4EF / #101412" },
  { name: "Surface", varName: "--surface", hex: "#FFFFFF / #181D1B" },
  { name: "Ink", varName: "--ink", hex: "#1B1B1F / #ECEFEA" },
];

export default function BrandSheetPage() {
  const [iconsActive, setIconsActive] = useState(false);
  const [simulateExpired, setSimulateExpired] = useState(false);
  const [codeEpoch, setCodeEpoch] = useState(1);

  const handlePreviewVerify = async (code: string): Promise<VerifyCodeResult> => {
    if (simulateExpired) {
      return {
        ok: false,
        reason: "expired",
        message: "This preview code expired. Send a fresh code to continue.",
      };
    }
    if (code === "482910") {
      return {
        ok: true,
        message: "Verified in preview mode (code 482910 accepted).",
      };
    }
    return {
      ok: false,
      reason: "invalid",
      message: "Enter sample code 482910 or switch scenarios above.",
    };
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-[28px] font-bold text-[var(--ink)]">FitCheck AI Brand Sheet</h1>
          <p className="mt-1 text-[15px] text-[var(--muted)]">
            Find the size that actually fits. Minimum logo size 16 px; clear space at least one
            quarter of mark width.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2">
          <div
            data-theme="light"
            className="rounded-[16px] border border-[#E3DED3] bg-[#F6F4EF] p-6 text-[#1B1B1F]"
          >
            <h2 className="mb-4 text-[16px] font-bold text-[#1B1B1F]">Standard (light paper)</h2>
            <div className="flex flex-wrap items-center gap-4">
              <Logo variant="lockup" size={36} />
              <Logo variant="mark" size={40} />
              <Logo variant="mark" size={16} />
            </div>
          </div>

          <div className="rounded-[16px] bg-[var(--deep)] p-6 text-white">
            <h2 className="mb-4 text-[16px] font-bold text-white">Reverse (deep hero)</h2>
            <div className="flex flex-wrap items-center gap-4">
              <Logo variant="lockup" reverse size={36} />
              <Logo variant="mark" reverse size={40} />
              <Logo variant="mark" reverse size={16} />
            </div>
          </div>
        </section>

        <section className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-bold text-[var(--ink)]">FitCheck Icon Family</h2>
              <p className="text-[13px] text-[var(--muted)]">
                24×24 outline grid with rounded ends, readable at 20 px, plus focused micro-motion.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIconsActive((v) => !v)}
              aria-pressed={iconsActive}
              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-4 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
            >
              {iconsActive ? "Reset icon state" : "Preview active state"}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <FindSizeIcon size={20} active={iconsActive} className="text-[var(--forest)]" />
              <span className="text-[14px] font-semibold">Find my size</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <MeasurementsIcon size={20} active={iconsActive} className="text-[var(--forest)]" />
              <span className="text-[14px] font-semibold">Measurements</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <TryOnIcon size={20} active={iconsActive} className="text-[var(--forest)]" />
              <span className="text-[14px] font-semibold">Virtual try-on</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <CompareSizesIcon size={20} active={iconsActive} className="text-[var(--forest)]" />
              <span className="text-[14px] font-semibold">Compare sizes</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <WishlistBookmarkIcon
                size={20}
                saved={iconsActive}
                className="text-[var(--forest)]"
              />
              <span className="text-[14px] font-semibold">Wishlist</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <FitProfileIcon size={20} className="text-[var(--forest)]" />
              <span className="text-[14px] font-semibold">Fit profile</span>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <PixelThemeIcon
                size={20}
                mode={iconsActive ? "dark" : "light"}
                className="text-[var(--forest)]"
              />
              <span className="text-[14px] font-semibold">Theme (pixel sun/moon)</span>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="verification-preview-heading"
          className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="rounded-[6px] bg-[var(--marigold)] px-2 py-0.5 text-[11px] font-bold text-[var(--marigold-ink)] uppercase">
                DESIGN PREVIEW
              </span>
              <h2
                id="verification-preview-heading"
                className="mt-1 text-[18px] font-bold text-[var(--ink)]"
              >
                Verification Code — Black Glass &amp; Gold
              </h2>
              <p className="text-[13px] text-[var(--muted)]">
                FitCheck login runs directly with email + password; this component preview
                demonstrates one-time code paste (<code className="font-mono">482910</code>) and
                expired-code recovery.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSimulateExpired(false)}
                aria-pressed={!simulateExpired}
                className={`min-h-[40px] cursor-pointer rounded-[10px] border px-3 text-[12px] font-semibold ${
                  !simulateExpired
                    ? "border-[var(--forest)] bg-[var(--mist)] text-[var(--forest)]"
                    : "border-[var(--line)] bg-[var(--paper)]"
                }`}
              >
                Valid scenario (482910)
              </button>
              <button
                type="button"
                onClick={() => setSimulateExpired(true)}
                aria-pressed={simulateExpired}
                className={`min-h-[40px] cursor-pointer rounded-[10px] border px-3 text-[12px] font-semibold ${
                  simulateExpired
                    ? "border-[var(--danger-text)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
                    : "border-[var(--line)] bg-[var(--paper)]"
                }`}
              >
                Simulate expired code
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-[440px]">
            <VerificationCodePanel
              key={codeEpoch}
              codeLength={6}
              maskedDestination="k***@example.com"
              initialResendSeconds={simulateExpired ? 0 : 25}
              onVerify={handlePreviewVerify}
              onResend={async () => {
                setSimulateExpired(false);
                setCodeEpoch((n) => n + 1);
              }}
            />
          </div>
        </section>

        <section className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6">
          <h2 className="mb-4 text-[18px] font-bold text-[var(--ink)]">Design tokens</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {SWATCHES.map((swatch) => (
              <div
                key={swatch.name}
                className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3"
              >
                <span
                  className="h-10 w-10 shrink-0 rounded-[10px] border border-[var(--line)]"
                  style={{ backgroundColor: `var(${swatch.varName})` }}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-[14px] font-semibold text-[var(--ink)]">{swatch.name}</p>
                  <p className="text-[13px] text-[var(--muted)]">{swatch.hex}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
