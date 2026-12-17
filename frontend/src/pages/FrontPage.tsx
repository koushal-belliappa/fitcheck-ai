import { Link } from "react-router-dom";
import { FaqAccordion } from "../components/FaqAccordion";
import { FrontHeader } from "../components/FrontHeader";
import { FrontHero } from "../components/FrontHero";
import {
  CompareSizesIcon,
  FindSizeIcon,
  FitProfileIcon,
  MeasurementsIcon,
  TryOnIcon,
  WishlistBookmarkIcon,
} from "../components/icons/FitCheckIcons";
import { LinkDemoForm } from "../components/LinkDemoForm";
import { Logo } from "../components/Logo";
import { SampleComparisonRuler } from "../components/SampleComparisonRuler";
import { ThemeToggle } from "../components/ThemeToggle";
import { TryOnIllustration } from "../components/TryOnIllustration";

const STEPS = [
  {
    num: "01",
    Icon: FindSizeIcon,
    title: "Paste the link or scan the chart",
    body: "We extract structured size tables first. If a retailer hides or omits its chart, upload a screenshot or edit the table directly.",
  },
  {
    num: "02",
    Icon: MeasurementsIcon,
    title: "Confirm chest and fit preference",
    body: "Switch freely between cm and inches without rounding drift. Choose Snug, Regular, or Relaxed ease before we score every row.",
  },
  {
    num: "03",
    Icon: TryOnIcon,
    title: "Optional: preview it on your photo",
    body: "Size always comes from the chart math. Virtual try-on is an optional visual preview whose temporary photo deletes automatically.",
  },
];

const FEATURE_CARDS = [
  {
    Icon: MeasurementsIcon,
    title: "Deterministic fit math",
    body: "Garment laid-flat measurements automatically double and adjust for Snug, Regular, or Relaxed ease before comparing.",
  },
  {
    Icon: FindSizeIcon,
    title: "Itemized evidence breakdown",
    body: "Every recommendation shows High, Medium, or Low confidence alongside exact chart ranges, units, review counts, and brand memory.",
  },
  {
    Icon: FitProfileIcon,
    title: "Profiles and brand memory",
    body: "Save measurements for yourself or family members and store sizes you already wear reliably in specific brands.",
  },
  {
    Icon: CompareSizesIcon,
    title: "Side-by-side comparison",
    body: "Compare two recommendations side by side with clear tag labels, chart bounds, units, and trade-offs.",
  },
  {
    Icon: TryOnIcon,
    title: "Optional try-on preview",
    body: "See real queue and rendering stages, compare Original and Preview with slider or keyboard buttons, and delete previews immediately.",
  },
  {
    Icon: WishlistBookmarkIcon,
    title: "Privacy center & revocable links",
    body: "Export your account JSON, share size summaries with zero personal measurements or photos attached, or delete everything cleanly.",
  },
];

export default function FrontPage() {
  const scrollToSamples = () => {
    document.getElementById("sample-comparison")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--paper)] text-[var(--ink)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[12px] focus:bg-[var(--forest)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--forest-ink)]"
      >
        Skip to content
      </a>

      <FrontHeader />

      <main id="main-content" className="flex-1">
        <FrontHero onTrySamples={scrollToSamples} />

        {/* Beat 3: Interactive 100 cm Two-Brand Comparison */}
        <SampleComparisonRuler />

        {/* 4. How It Works */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="defer-section border-b border-[var(--line)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-[13px] font-bold tracking-wider text-[var(--forest)] uppercase">
                How FitCheck Works
              </p>
              <h2
                id="how-heading"
                className="font-display mt-1 text-[36px] leading-tight font-bold text-[var(--ink)] sm:text-[42px]"
              >
                Chart first. Preview second.
              </h2>
            </div>

            <ol className="mt-8 grid gap-5 md:grid-cols-3">
              {STEPS.map((step) => {
                const StepIcon = step.Icon;
                return (
                  <li
                    key={step.num}
                    className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular-nums inline-flex rounded-[8px] bg-[var(--mist)] px-2.5 py-1 text-[13px] font-bold text-[var(--forest)]">
                        Step {step.num}
                      </span>
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--line)] bg-[var(--paper)] text-[var(--forest)]">
                        <StepIcon size={20} />
                      </span>
                    </div>
                    <h3 className="mt-4 text-[19px] font-bold text-[var(--ink)]">{step.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">
                      {step.body}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* 5. Six Core Features */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="defer-section border-b border-[var(--line)] bg-[var(--surface-alt)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-[13px] font-bold tracking-wider text-[var(--forest)] uppercase">
                Features
              </p>
              <h2
                id="features-heading"
                className="font-display mt-1 text-[36px] leading-tight font-bold text-[var(--ink)] sm:text-[42px]"
              >
                Built for confident buying decisions
              </h2>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURE_CARDS.map((card) => {
                const CardIcon = card.Icon;
                return (
                  <article
                    key={card.title}
                    className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)]"
                  >
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--mist)] text-[var(--forest)]">
                      <CardIcon size={20} />
                    </span>
                    <h3 className="mt-3 text-[18px] font-bold text-[var(--ink)]">{card.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">
                      {card.body}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Try-On Preview Showcase */}
        <section
          id="try-on"
          aria-labelledby="tryon-heading"
          className="defer-section border-b border-[var(--line)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="text-[13px] font-bold tracking-wider text-[var(--forest)] uppercase">
                Optional Try-On
              </p>
              <h2
                id="tryon-heading"
                className="font-display mt-1 text-[36px] leading-tight font-bold text-[var(--ink)] sm:text-[42px]"
              >
                See the silhouette, never guess the size
              </h2>
              <p className="mt-2 text-[16px] text-[var(--muted)]">
                Explore the adjustable Original / Preview seam using the slider or keyboard toggle
                buttons.
              </p>
            </div>

            <TryOnIllustration />
          </div>
        </section>

        {/* 7. Privacy & Trust */}
        <section
          id="privacy"
          aria-labelledby="privacy-heading"
          className="defer-section border-b border-[var(--line)] bg-[var(--surface)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-[18px] border border-[var(--line)] bg-[var(--paper)] p-6 sm:p-8">
              <p className="text-[13px] font-bold tracking-wider text-[var(--forest)] uppercase">
                Privacy by Default
              </p>
              <h2
                id="privacy-heading"
                className="font-display mt-1 text-[34px] leading-tight font-bold text-[var(--ink)] sm:text-[40px]"
              >
                Your measurements and photos stay under your control
              </h2>
              <ul className="mt-5 grid gap-3 text-[15px] text-[var(--ink)] sm:grid-cols-2">
                <li className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4">
                  Photos in live mode are stripped of EXIF data, never used for model training, and
                  deleted within 1 hour.
                </li>
                <li className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4">
                  Guest sessions keep product checks flowing immediately; sign in only when you want
                  saved profiles or history.
                </li>
                <li className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4">
                  Shared size links show only the item, chart range, and recommended tag — zero
                  photos or body measurements.
                </li>
                <li className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4">
                  Export your JSON record or permanently delete your account from{" "}
                  <Link
                    to="/privacy"
                    className="font-semibold text-[var(--forest)] underline underline-offset-4"
                  >
                    Privacy &amp; Data Rights
                  </Link>
                  .
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 8. FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="defer-section border-b border-[var(--line)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2
              id="faq-heading"
              className="font-display text-[36px] font-bold text-[var(--ink)] sm:text-[42px]"
            >
              Frequently asked questions
            </h2>
            <div className="mt-6">
              <FaqAccordion />
            </div>
          </div>
        </section>

        {/* 9. Final Call to Action */}
        <section
          aria-labelledby="cta-heading"
          className="defer-section bg-[var(--surface-alt)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <h2
              id="cta-heading"
              className="font-display text-[38px] font-bold text-[var(--ink)] sm:text-[46px]"
            >
              Ready to check a garment before you buy?
            </h2>
            <p className="mt-2 text-[16px] text-[var(--muted)]">
              Paste a shopping link below or open the fitting workspace directly with the sample
              tees.
            </p>
            <div className="mx-auto mt-6 max-w-2xl rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-4 text-left shadow-[var(--card-shadow)] sm:p-5">
              <LinkDemoForm variant="strip" onTrySamples={scrollToSamples} />
            </div>
          </div>
        </section>

        {/* Mobile thumb-reach sticky bottom CTA inside main (never hides desktop hero CTA) */}
        <div className="pb-safe sticky bottom-0 z-30 border-t border-[var(--line)] bg-[var(--paper)]/95 px-3 pt-3 backdrop-blur-md md:hidden">
          <Link
            to="/app"
            className="liquid-btn liquid-btn-primary flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] px-5 text-[15px] font-semibold shadow-sm"
          >
            <FindSizeIcon size={18} />
            <span>Find my size</span>
          </Link>
        </div>
      </main>

      <footer className="defer-section border-t border-[var(--line)] bg-[var(--surface)] py-10">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <Logo variant="lockup" size={28} />
            <p className="mt-2 text-[13px] text-[var(--muted)]">
              Sample data is labelled SAMPLE. Charts and preview simulations on this page are
              clearly marked.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[14px]">
            <Link to="/app" className="font-medium text-[var(--ink)] hover:text-[var(--forest)]">
              Workspace
            </Link>
            <Link to="/tools" className="font-medium text-[var(--ink)] hover:text-[var(--forest)]">
              Personal tools
            </Link>
            <Link
              to="/settings"
              className="font-medium text-[var(--ink)] hover:text-[var(--forest)]"
            >
              Settings
            </Link>
            <Link
              to="/privacy-policy"
              className="font-medium text-[var(--ink)] hover:text-[var(--forest)]"
            >
              Privacy Policy
            </Link>
            <Link to="/terms" className="font-medium text-[var(--ink)] hover:text-[var(--forest)]">
              Terms
            </Link>
            <Link
              to="/contact"
              className="font-medium text-[var(--ink)] hover:text-[var(--forest)]"
            >
              Contact
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
