import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");
const SSR_DIR = path.join(FRONTEND_DIR, "dist-ssr");

const ssrEntry = path.join(SSR_DIR, "entry-prerender.js");
if (!fs.existsSync(ssrEntry)) {
  console.error(`SSR prerender entry not found at ${ssrEntry}. Run vite build --ssr first.`);
  process.exit(1);
}

const { renderLandingHtml, renderSignInHtml } = await import(pathToFileURL(ssrEntry).href);
const appHtml = renderLandingHtml();
const signInHtml = renderSignInHtml();

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "FitCheck AI",
      description:
        "FitCheck AI recommends clothing sizes using deterministic size-chart rules and optional virtual try-on previews.",
      logo: "/brand/icon-512.png",
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "Which shops work?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "The demo runs on SAMPLE products. Any online shop works when you upload a screenshot of the size chart or enter measurements manually.",
          },
        },
        {
          "@type": "Question",
          name: "What if there is no size chart?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "FitCheck AI asks for a chart screenshot or manual entry, or offers a clearly marked tentative suggestion when you provide a known size in that brand.",
          },
        },
        {
          "@type": "Question",
          name: "How accurate is it?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Recommendations use deterministic chart math and report High, Medium, or Low confidence with the exact reasons.",
          },
        },
        {
          "@type": "Question",
          name: "What happens to my photo?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Photos are stripped of EXIF data, stored temporarily, never used for training, and deleted on completion or within 1 hour.",
          },
        },
        {
          "@type": "Question",
          name: "Is the try-on a size guarantee?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. Preview only. It does not show real fit. Size comes from the size advisor.",
          },
        },
      ],
    },
  ],
};

const template = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");

const landingHeadTags =
  `    <link rel="canonical" href="/" />\n` +
  `    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n  </head>`;

const landingHtml = template
  .replace("</head>", landingHeadTags)
  .replace('<div id="root"></div>', `<div id="root" data-prerendered="/">${appHtml}</div>`);

const signInHeadTags = `    <link rel="canonical" href="/signin" />\n  </head>`;
const signInPageHtml = template
  .replace("</head>", signInHeadTags)
  .replace('<div id="root"></div>', `<div id="root" data-prerendered="/signin">${signInHtml}</div>`);

fs.writeFileSync(path.join(DIST_DIR, "landing.html"), landingHtml, "utf8");
fs.writeFileSync(path.join(DIST_DIR, "signin.html"), signInPageHtml, "utf8");
fs.rmSync(SSR_DIR, { recursive: true, force: true });
console.log("Prerendered / -> landing.html and /signin -> signin.html.");
