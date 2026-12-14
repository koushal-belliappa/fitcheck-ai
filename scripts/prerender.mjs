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

function collectRouteModules(manifest, entryKeys) {
  const seenKeys = new Set();
  const files = [];

  const visit = (key) => {
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    if (Array.isArray(chunk.imports)) {
      for (const dep of chunk.imports) {
        visit(dep);
      }
    }
    if (chunk.file && chunk.file.endsWith(".js") && !files.includes(chunk.file)) {
      files.push(chunk.file);
    }
  };

  for (const key of entryKeys) {
    visit(key);
  }
  return files;
}

const manifestPath = path.join(DIST_DIR, ".vite", "manifest.json");
const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : null;

const landingPreloads = manifest
  ? collectRouteModules(manifest, ["index.html", "src/pages/FrontPage.tsx"])
      .map((file) => `    <link rel="modulepreload" crossorigin href="/${file}" />`)
      .join("\n")
  : "";
const signInPreloads = manifest
  ? collectRouteModules(manifest, ["index.html", "src/pages/SignInPage.tsx"])
      .map((file) => `    <link rel="modulepreload" crossorigin href="/${file}" />`)
      .join("\n")
  : "";

let template = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
// Keep the module script in index.html; on prerendered routes place theme-init and modulepreload hints BEFORE the inlined CSS so browser starts fetching theme-init, fonts, and route modules in the initial packet.
const themeScriptTag = '    <script src="/theme-init.js"></script>\n';
if (template.includes(themeScriptTag)) {
  template = template
    .replace(themeScriptTag, "")
    .replace("  </head>", `${themeScriptTag}  </head>`);
}

let prerenderTemplate = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
// Move the main module script to the end of <body> on prerendered routes so JS download doesn't contend with fonts and theme-init before first paint.
const moduleScriptMatch = prerenderTemplate.match(
  /[ \t]*<script type="module"[^>]*src="\/assets\/[^"]+\.js"[^>]*><\/script>\r?\n?/
);
if (moduleScriptMatch) {
  prerenderTemplate = prerenderTemplate
    .replace(moduleScriptMatch[0], "")
    .replace("  </body>", `${moduleScriptMatch[0]}  </body>`);
}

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

const injectBeforeStyle = (html, tags) => {
  if (!tags) return html;
  const styleIdx = html.indexOf("<style>");
  if (styleIdx !== -1) {
    return `${html.slice(0, styleIdx)}${tags}\n    ${html.slice(styleIdx)}`;
  }
  return html.replace("  </head>", `${tags}\n  </head>`);
};

const landingHeadTags =
  `    <link rel="canonical" href="${CANONICAL_ORIGIN}/" />\n` +
  `    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n  </head>`;

const landingHtml = injectBeforeStyle(prerenderTemplate, landingPreloads)
  .replace("  </head>", landingHeadTags)
  .replace('<div id="root"></div>', `<div id="root" data-prerendered="/">${appHtml}</div>`);

// On /signin, swap landing hero font preloads for Inter fonts actually used on the auth card.
const signInFontTemplate = injectBeforeStyle(prerenderTemplate, signInPreloads)
  .replace(
    /[ \t]*<link[^>]*href="\/fonts\/barlow-condensed-700\.woff2"[^>]*\/>\r?\n?/,
    '    <link rel="preload" href="/fonts/inter-400.woff2" as="font" type="font/woff2" crossorigin />\n'
  )
  .replace(
    /[ \t]*<link[^>]*href="\/fonts\/dm-sans-400\.woff2"[^>]*\/>\r?\n?/,
    '    <link rel="preload" href="/fonts/inter-600.woff2" as="font" type="font/woff2" crossorigin />\n'
  );

const signInHeadTags = `    <link rel="canonical" href="${CANONICAL_ORIGIN}/signin" />\n  </head>`;
const signInPageHtml = signInFontTemplate
  .replace("  </head>", signInHeadTags)
  .replace(
    '<div id="root"></div>',
    `<div id="root" data-prerendered="/signin">${signInHtml}</div>`
  );

fs.writeFileSync(path.join(DIST_DIR, "spa.html"), template, "utf8");
fs.writeFileSync(path.join(DIST_DIR, "index.html"), landingHtml, "utf8");
fs.writeFileSync(path.join(DIST_DIR, "landing.html"), landingHtml, "utf8");
fs.writeFileSync(path.join(DIST_DIR, "signin.html"), signInPageHtml, "utf8");
fs.rmSync(path.join(DIST_DIR, ".vite"), { recursive: true, force: true });
fs.rmSync(SSR_DIR, { recursive: true, force: true });
console.log("Prerendered / -> landing.html and /signin -> signin.html.");
