/* FitCheck AI active-tab product extractor. Zero cookies, credentials, or browsing history read. */
window.__fitcheckExtractCurrentPage = function () {
  const q = (s) => document.querySelector(s);
  const t = (el) => (el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");
  const meta = (name) => {
    const m = q(`meta[property="${name}"],meta[name="${name}"]`);
    return m && m.content ? m.content.trim() : "";
  };

  const title = t(q("#productTitle")) || meta("og:title") || t(q("h1")) || document.title || "";
  const brand = t(q("#bylineInfo")) || meta("product:brand") || meta("og:site_name") || "";
  const sym = t(q("#corePriceDisplay_desktop_feature_div .a-price-symbol, .a-price .a-price-symbol"));
  const whole = t(
    q("#corePriceDisplay_desktop_feature_div .a-price-whole, .a-price .a-price-whole")
  ).replace(/\.$/, "");
  const priceText =
    (whole ? `${sym}${whole}` : "") ||
    t(q(".a-price .a-offscreen, [itemprop='price']")) ||
    meta("product:price:amount") ||
    "";

  const ratingEl = q("#acrPopover");
  const rTitle = ratingEl ? ratingEl.getAttribute("title") || "" : "";
  const rCount = t(q("#acrCustomerReviewText")).replace(/[()]/g, "");
  const ratingText = rTitle
    ? `${rTitle.replace(/out of 5.*/i, "/ 5").trim()}${rCount ? ` (${rCount} reviews)` : ""}`
    : "";

  const description =
    t(q("#productFactsDesktopExpander, #feature-bullets, #productDescription")) ||
    meta("og:description") ||
    meta("description") ||
    "";
  const matMatch = `${description} ${title}`.match(
    /\b\d{1,3}%\s*(?:cotton|polyester|linen|wool|silk|viscose|rayon|nylon|elastane|spandex|fleece|modal)\b/i
  );
  const variant = t(q("#variation_color_name .selection, [data-selected-color]")) || "";

  const gallery = [];
  const addImg = (u) => {
    if (
      u &&
      u.startsWith("https://") &&
      !/sprite|pixel|1x1|grey-pixel/i.test(u) &&
      !gallery.includes(u) &&
      gallery.length < 40
    ) {
      gallery.push(u);
    }
  };
  const mainImg = q("#landingImage, #imgBlkFront, .pdp-image, img[data-old-hires]");
  if (mainImg) addImg(mainImg.getAttribute("data-old-hires") || mainImg.currentSrc || mainImg.src);
  addImg(meta("og:image:secure_url") || meta("og:image"));
  for (const im of Array.from(document.querySelectorAll("#altImages img, img[data-old-hires]")).slice(
    0,
    8
  )) {
    const u = (im.getAttribute("data-old-hires") || im.src || "").replace(
      /\._SX\d+_SY\d+_[^.]+\./,
      "."
    );
    addImg(u);
  }

  const availableSizes = [];
  for (const el of Array.from(
    document.querySelectorAll(
      "#variation_size_name li .a-button-text, #native_dropdown_selected_size_name option, [data-size]"
    )
  )) {
    const val = t(el);
    if (val && val.length <= 16 && !/^select$/i.test(val) && !availableSizes.includes(val)) {
      availableSizes.push(val);
    }
  }

  let bestTable = "";
  for (const tb of Array.from(document.querySelectorAll("table"))) {
    const txt = t(tb).toLowerCase();
    if (/\d/.test(txt) && /chest|bust|waist|hip|inseam|foot|shoulder|sleeve/.test(txt)) {
      const rows = Array.from(tb.querySelectorAll("tr"))
        .slice(0, 18)
        .map((tr) => {
          const cells = Array.from(tr.querySelectorAll("th,td"))
            .slice(0, 8)
            .map((c) => {
              const tag = c.tagName.toLowerCase();
              return `<${tag}>${t(c).slice(0, 32)}</${tag}>`;
            })
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");
      if (rows.length > bestTable.length && rows.length < 8000) {
        bestTable = `<table>${rows}</table>`;
      }
    }
  }

  return {
    url: location.href,
    extracted: {
      title: title.slice(0, 180),
      brand: brand.slice(0, 100),
      variant: variant.slice(0, 80) || null,
      price_text: priceText.slice(0, 48) || null,
      rating_text: ratingText.slice(0, 64) || null,
      material: matMatch ? matMatch[0] : null,
      description: description.slice(0, 360) || null,
      image_url: gallery[0] || null,
      gallery_urls: gallery,
      available_sizes: availableSizes.slice(0, 24),
      chart_html: bestTable || null,
    },
  };
};
