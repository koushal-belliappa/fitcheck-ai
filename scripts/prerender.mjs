import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");
const SSR_DIR = path.join(FRONTEND_DIR, "dist-ssr");
const CANONICAL_ORIGIN = (
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "https://fitcheck-ai.example")
).replace(/\/+$/, "");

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
      url: `${CANONICAL_ORIGIN}/`,
      description:
        "FitCheck AI recommends clothing sizes using deterministic size-chart rules and optional virtual try-on previews.",
      logo: `${CANONICAL_ORIGIN}/brand/icon-512.png`,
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

let template = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
// Move module entry before the synchronous theme-init script, and inline the Vite stylesheet on prerendered routes so first paint avoids a blocking CSS round-trip.
const themeScriptTag = '    <script src="/theme-init.js"></script>\n';
if (template.includes(themeScriptTag)) {
  template = template
    .replace(themeScriptTag, "")
    .replace("  </head>", `${themeScriptTag}  </head>`);
}

let prerenderTemplate = template;
const cssMatch = prerenderTemplate.match(
  /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/
);
if (cssMatch) {
  const cssRel = cssMatch[1].replace(/^\/+/, "");
  const cssPath = path.join(DIST_DIR, cssRel);
  if (fs.existsSync(cssPath)) {
    const cssText = fs.readFileSync(cssPath, "utf8");
    prerenderTemplate = prerenderTemplate.replace(cssMatch[0], `<style>${cssText}</style>`);
  }
}

// Move the main module script to the end of <body> on prerendered routes so JS download doesn't contend with fonts and theme-init before first paint.
const moduleScriptMatch = prerenderTemplate.match(
  /[ \t]*<script type="module"[^>]*src="\/assets\/[^"]+\.js"[^>]*><\/script>\r?\n?/
);
if (moduleScriptMatch) {
  prerenderTemplate = prerenderTemplate
    .replace(moduleScriptMatch[0], "")
    .replace("  </body>", `${moduleScriptMatch[0]}  </body>`);
}

const landingHeadTags =
  `    <link rel="canonical" href="${CANONICAL_ORIGIN}/" />\n` +
  `    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n  </head>`;

const landingHtml = prerenderTemplate
  .replace("  </head>", landingHeadTags)
  .replace('<div id="root"></div>', `<div id="root" data-prerendered="/">${appHtml}</div>`);

const signInHeadTags = `    <link rel="canonical" href="${CANONICAL_ORIGIN}/signin" />\n  </head>`;
const signInPageHtml = prerenderTemplate
  .replace("  </head>", signInHeadTags)
  .replace(
    '<div id="root"></div>',
    `<div id="root" data-prerendered="/signin">${signInHtml}</div>`
  );

fs.writeFileSync(path.join(DIST_DIR, "index.html"), template, "utf8");

fs.writeFileSync(path.join(DIST_DIR, "landing.html"), landingHtml, "utf8");
fs.writeFileSync(path.join(DIST_DIR, "signin.html"), signInPageHtml, "utf8");
fs.rmSync(SSR_DIR, { recursive: true, force: true });
console.log("Prerendered / -> landing.html and /signin -> signin.html.");
