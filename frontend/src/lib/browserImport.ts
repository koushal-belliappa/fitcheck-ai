import type { ExtractedPageSnapshot, ImportPageInput } from "./v1Api";

export interface BrowserImportHashPayload {
  url: string;
  variant?: string | null;
  extracted: ExtractedPageSnapshot;
}

const IMPORT_HASH_PREFIX = "#import=";
const IMPORT_CLIPBOARD_PREFIX = "FITCHECK_IMPORT:";

export function extractHttpUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!match) return trimmed;
  return match[0].replace(/[),.;!?\]}]+$/, "");
}

export function encodeImportHashPayload(payload: BrowserImportHashPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeImportHash(hash: string): BrowserImportHashPayload | null {
  if (!hash || !hash.startsWith(IMPORT_HASH_PREFIX)) return null;
  const raw = hash.slice(IMPORT_HASH_PREFIX.length).trim();
  if (!raw) return null;
  try {
    const padded =
      raw.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (raw.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<BrowserImportHashPayload>;
    if (!parsed || typeof parsed.url !== "string" || !parsed.url.startsWith("http")) {
      return null;
    }
    return {
      url: parsed.url,
      variant: parsed.variant ?? null,
      extracted: parsed.extracted ?? {},
    };
  } catch {
    return null;
  }
}

export function parsePastedImportInput(
  rawInput: string,
  fallbackUrl: string
): ImportPageInput | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(IMPORT_HASH_PREFIX) || trimmed.includes("#import=")) {
    const idx = trimmed.indexOf("#import=");
    const decoded = decodeImportHash(trimmed.slice(idx));
    if (decoded) {
      return {
        url: decoded.url,
        variant: decoded.variant ?? null,
        extracted: decoded.extracted,
      };
    }
  }

  const jsonCandidate = trimmed.startsWith(IMPORT_CLIPBOARD_PREFIX)
    ? trimmed.slice(IMPORT_CLIPBOARD_PREFIX.length).trim()
    : trimmed;
  if (jsonCandidate.startsWith("{")) {
    try {
      const parsed = JSON.parse(jsonCandidate) as Partial<BrowserImportHashPayload>;
      if (parsed && (parsed.extracted || parsed.url)) {
        return {
          url:
            typeof parsed.url === "string" && parsed.url.startsWith("http")
              ? parsed.url
              : fallbackUrl.trim(),
          variant: parsed.variant ?? null,
          extracted: parsed.extracted ?? (parsed as unknown as ExtractedPageSnapshot),
        };
      }
    } catch {
      // Treat non-JSON input as HTML below
    }
  }

  const extractedEmbeddedUrl = extractHttpUrl(trimmed);
  const resolvedFallback =
    extractedEmbeddedUrl.startsWith("http") && !fallbackUrl.trim()
      ? extractedEmbeddedUrl
      : fallbackUrl.trim() || "https://shop.example.com/item";

  return {
    url: resolvedFallback,
    html: trimmed,
  };
}

/**
 * Self-contained DOM extractor snippet executed inside the shopper's open retail tab
 * via bookmarklet or browser console. Never sends cookies, credentials, or personal photos.
 */
export function buildPageExtractorBody(fitcheckOrigin: string): string {
  const safeOrigin = JSON.stringify(fitcheckOrigin.replace(/\/+$/, ""));
  return (
    `(function(){try{var d=document,q=function(s){return d.querySelector(s)},t=function(e){return e?(e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim():''};` +
    `var meta=function(n){var m=q('meta[property="'+n+'"],meta[name="'+n+'"]');return m&&m.content?m.content.trim():''};` +
    `var title=t(q('#productTitle'))||meta('og:title')||t(q('h1'))||d.title||'';` +
    `var brand=t(q('#bylineInfo'))||meta('product:brand')||meta('og:site_name')||'';` +
    `var sym=t(q('#corePriceDisplay_desktop_feature_div .a-price-symbol,.a-price .a-price-symbol'));` +
    `var whole=t(q('#corePriceDisplay_desktop_feature_div .a-price-whole,.a-price .a-price-whole')).replace(/\\.$/,'');` +
    `var price=(whole?(sym||'')+whole:'')||t(q('.a-price .a-offscreen,[itemprop=price]'))||meta('product:price:amount')||'';` +
    `var ratingEl=q('#acrPopover');var rTitle=ratingEl?ratingEl.getAttribute('title')||'':'';var rCnt=t(q('#acrCustomerReviewText')).replace(/[()]/g,'');` +
    `var rating=rTitle?(rTitle.replace(/out of 5.*/i,'/ 5').trim()+(rCnt?' ('+rCnt+' reviews)':'')):'';` +
    `var desc=t(q('#productFactsDesktopExpander,#feature-bullets,#productDescription'))||meta('og:description')||meta('description')||'';` +
    `var matMatch=(desc+' '+title).match(/\\b\\d{1,3}%\\s*(?:cotton|polyester|linen|wool|silk|viscose|rayon|nylon|elastane|spandex|fleece|modal)\\b/i);` +
    `var variant=t(q('#variation_color_name .selection,[data-selected-color]'))||'';` +
    `var imgs=[];var addImg=function(u){if(u&&u.indexOf('https://')===0&&!/sprite|pixel|1x1|grey-pixel/i.test(u)&&imgs.indexOf(u)===-1&&imgs.length<4)imgs.push(u)};` +
    `var mainImg=q('#landingImage,#imgBlkFront,.pdp-image,img[data-old-hires]');if(mainImg)addImg(mainImg.getAttribute('data-old-hires')||mainImg.currentSrc||mainImg.src);` +
    `addImg(meta('og:image:secure_url')||meta('og:image'));` +
    `Array.from(d.querySelectorAll('#altImages img,img[data-old-hires]')).slice(0,8).forEach(function(im){var u=im.getAttribute('data-old-hires')||im.src||'';addImg(u.replace(/\\._SX\\d+_SY\\d+_[^.]+\\./,'.'))});` +
    `var sizes=[];Array.from(d.querySelectorAll('#variation_size_name li .a-button-text,#native_dropdown_selected_size_name option,[data-size]')).forEach(function(el){var v=t(el);if(v&&v.length<=16&&!/^select$/i.test(v)&&sizes.indexOf(v)===-1)sizes.push(v)});` +
    `var bestTable='';Array.from(d.querySelectorAll('table')).forEach(function(tb){var txt=t(tb).toLowerCase();if(/\\d/.test(txt)&&/chest|bust|waist|hip|inseam|foot|shoulder|sleeve/.test(txt)){var rows=Array.from(tb.querySelectorAll('tr')).slice(0,18).map(function(tr){return '<tr>'+Array.from(tr.querySelectorAll('th,td')).slice(0,8).map(function(c){var tag=c.tagName.toLowerCase();return '<'+tag+'>'+t(c).slice(0,32)+'</'+tag+'>'}).join('')+'</tr>'}).join('');if(rows.length>bestTable.length&&rows.length<8000)bestTable='<table>'+rows+'</table>'}});` +
    `var payload={url:location.href,extracted:{title:title.slice(0,180),brand:brand.slice(0,100),variant:variant.slice(0,80)||null,price_text:price.slice(0,48)||null,rating_text:rating.slice(0,64)||null,material:matMatch?matMatch[0]:null,description:desc.slice(0,360)||null,image_url:imgs[0]||null,gallery_urls:imgs,available_sizes:sizes.slice(0,24),chart_html:bestTable||null}};` +
    `var enc=function(o){var r=JSON.stringify(o);var bytes=new TextEncoder().encode(r);var bin='';for(var i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);return {r:r,b64:btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/g,'')}};` +
    `var out=enc(payload);if(out.b64.length>6000){payload.extracted.chart_html=null;payload.extracted.description=desc.slice(0,160)||null;out=enc(payload);}` +
    `var target=${safeOrigin}+'/app#import='+out.b64;var w=window.open(target,'_blank');if(!w){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText('FITCHECK_IMPORT:'+out.r).then(function(){alert('Copied FitCheck item info. Paste it in FitCheck AI.');}).catch(function(){window.prompt('Copy FitCheck item info and paste it into FitCheck AI:','FITCHECK_IMPORT:'+out.r);});}else{window.prompt('Copy FitCheck item info and paste it into FitCheck AI:','FITCHECK_IMPORT:'+out.r);}}}catch(e){alert('FitCheck reader error: '+e.message)}})();`
  );
}

export function buildBookmarkletUrl(fitcheckOrigin: string): string {
  return `javascript:${buildPageExtractorBody(fitcheckOrigin)}`;
}

export function buildNetscapeBookmarkFileHtml(fitcheckOrigin: string): string {
  const bm = buildBookmarkletUrl(fitcheckOrigin).replace(/"/g, "&quot;");
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>FitCheck AI Reader Bookmark</TITLE>\n<H1>FitCheck AI Bookmarks</H1>\n<DL><p>\n  <DT><A HREF="${bm}">Send to FitCheck AI</A>\n</DL><p>\n`;
}
