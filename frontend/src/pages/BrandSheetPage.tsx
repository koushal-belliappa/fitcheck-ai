import { AppShell } from "../components/AppShell";
import { Logo } from "../components/Logo";

const SWATCHES = [
  { name: "Forest", varName: "--forest", hex: "#0F6B5C / #4FB8A3" },
  { name: "Deep", varName: "--deep", hex: "#0B3D35" },
  { name: "Mist", varName: "--mist", hex: "#DDEEE9" },
  { name: "Paper", varName: "--paper", hex: "#F6F4EF / #101412" },
  { name: "Surface", varName: "--surface", hex: "#FFFFFF / #181D1B" },
  { name: "Ink", varName: "--ink", hex: "#1B1B1F / #ECEFEA" },
];

export default function BrandSheetPage() {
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
