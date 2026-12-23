/* Rules for the Spacey Cat game page (spaceycat/index.html).
 *
 * The page is the game's own teaser, so it follows the game's content rules
 * as well as this site's: a general audience (no age or children wording),
 * nothing about ads, purchases or "free", no store badges before the apps
 * are live, no trackers, the exact legal lines, and a small page weight.
 * The page and its pictures are generated from the game repo
 * (website/spaceycat-io in the Spacey Cat repo), which runs these checks too.
 *
 * Zero dependencies, like check-guardrails.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.SPACEYCAT_SITE_DIR ? path.resolve(process.env.SPACEYCAT_SITE_DIR) : path.join(ROOT, 'spaceycat');
const PAGE = path.join(DIR, 'index.html');

export const COPYRIGHT_LINE = 'Copyright 2026 Celadora Studios, LLC';
export const TRADEMARK_LINE = 'Spacey Cat™';
export const FORBIDDEN = ['kid', 'kids', 'children', 'child', 'family', 'families', 'ad', 'ads', 'advert', 'free', 'in-app', 'purchase',
  'purchases', 'cute', 'cuter', 'cutest', 'kitten', 'buddy', 'toddler', 'preschool', 'ages',
  // no character names or intros yet (owner 2026-12-02)
  'pip', 'mittens', 'doug', 'rocky'];
export const BUDGET = { totalBytes: 600 * 1024, pictureBytes: 120 * 1024, stepBytes: 60 * 1024, maxPixels: 1200 * 1200, skyBytes: 64 * 1024 };

/** Width and height of a PNG, JPEG or WebP (no dependencies), or null. */
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

/** Visible text: no style, no svg, no tags, entities decoded enough for word checks. */
export function visibleText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/i, (h) => [...h.matchAll(/content="([^"]*)"/g)].map((m) => m[1]).join(' ') + ' ' + (h.match(/<title>([^<]*)<\/title>/) || [, ''])[1])
    .replace(/alt="([^"]*)"/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&trade;/g, '™').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ');
}

/** Local files a page loads: img/source src and srcset, link href (stylesheet, icon, preload), script src. */
export function localRefs(html) {
  const out = new Set();
  const tags = html.replace(/<!--[\s\S]*?-->/g, '').match(/<(?:img|source|link|script)\b[^>]*>/gi) || [];
  for (const t of tags) {
    for (const m of t.matchAll(/\s(?:src|href)="([^"]+)"/g)) out.add(m[1]);
    for (const m of t.matchAll(/\ssrcset="([^"]+)"/g)) for (const part of m[1].split(',')) out.add(part.trim().split(/\s+/)[0]);
  }
  return [...out].filter((u) => !/^(?:[a-z]+:)?\/\//i.test(u) && !/^(?:data|mailto):/i.test(u)).map((u) => u.split(/[?#]/)[0]);
}
/** url() references inside a stylesheet. */
export function cssRefs(css) {
  return [...css.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/g)].map((m) => m[1].split(/[?#]/)[0]).filter((u) => !/^(?:data:|[a-z]+:\/\/)/i.test(u));
}

/** Every rule; returns a list of failures (empty when the page is fine). */
export function checkPage(html, sizeOf, css = '', readAsset = null) {
  const fail = [];
  // raster only (owner rule): no SVG in the page or its stylesheet, inline, linked or as a data URI
  for (const [name, src] of [['page', html], ['stylesheet', css]]) {
    if (/<svg|\.svg\b|image\/svg|<symbol|<use\b/i.test(src)) fail.push(`SVG in the ${name} (raster images only)`);
    if (/url\(\s*['"]?(?:https?:)?\/\//i.test(src)) fail.push(`an external url() in the ${name}`);
  }
  if (/class="streak"|placeholder/i.test(html)) fail.push('a placeholder instead of a real picture');
  const steps = html.match(/<li class="step">[\s\S]*?<\/li>/g) || [];
  if (steps.length !== 4 || !steps.every((li) => /<img /.test(li))) fail.push('how to play needs four steps, each with a real picture');
  const text = visibleText(html);
  if (html.includes('\u2014')) fail.push('em dash in the page');
  for (const w of FORBIDDEN) {
    const re = new RegExp(`(^|[^a-z-])${w.replace('-', '\\-')}([^a-z-]|$)`, 'i');
    if (re.test(text)) fail.push(`forbidden word "${w}" in the visible text`);
  }
  if (/®|&reg;/.test(html)) fail.push('registered sign used; the mark is not registered (TM only)');
  if (!text.includes(COPYRIGHT_LINE)) fail.push(`missing the copyright line "${COPYRIGHT_LINE}"`);
  if (!text.includes(TRADEMARK_LINE)) fail.push('missing the Spacey Cat trademark line');
  for (const f of ['privacy.html', 'terms.html', 'support.html']) if (!html.includes(`href="${f}"`)) fail.push(`footer does not link ${f}`);
  if (!/<li class="badge"><a href="https:\/\/apps\.apple\.com\/app\/id6840341924" rel="noopener"><b>iPhone and iPad<\/b>/.test(html)) fail.push('no live App Store badge for iPhone and iPad');
  if (!/<li class="badge"><a href="https:\/\/play\.google\.com\/store\/apps\/details\?id=net\.celadora\.spaceycat" rel="noopener"><b>Android<\/b>/.test(html)) fail.push('no live Google Play badge for Android');
  if (/Android[\s\S]{0,80}coming soon/i.test(text)) fail.push('Android still says coming soon');
  if ((html.match(/play\.google\.com[^"]*/g) || []).some((u) => u !== 'play.google.com/store/apps/details?id=net.celadora.spaceycat')) fail.push('a Google Play link other than the Spacey Cat listing');
  if ((html.match(/apps\.apple\.com[^"]*/g) || []).some((u) => u !== 'apps.apple.com/app/id6840341924')) fail.push('an App Store link other than the Spacey Cat listing');
  // the one script the game page may load: the sky's scroll motion (local, deferred, no inline code)
  const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  if (scripts.length !== 1 || !/^<script src="assets\/sky\.js(\?v=[0-9a-f]+)?" defer><\/script>$/.test(scripts[0])) fail.push('the game page may load only assets/sky.js (deferred, no inline script)');
  if (/spaceycat-stats/i.test(html)) fail.push('the stats service hostname is published');
  if (/analytics\.js|cloudflareinsights|posthog|gtag|googletagmanager/i.test(html)) fail.push('a tracker is referenced');
  const loads = html.replace(/<a [^>]*href="https:\/\/[^"]*"/g, '').replace(/<link rel="canonical" href="https:\/\/[^"]*">/g, '');
  if (/(?:src|href)="(?:https?:)?\/\//i.test(loads)) fail.push('an external src or stylesheet URL');
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) fail.push('the page needs exactly one h1');
  if (!/<html lang="en"/.test(html)) fail.push('lang="en" missing');
  if (!/<main[\s>]/.test(html)) fail.push('no <main> landmark');
  if (!/class="skip" href="#main"/.test(html)) fail.push('no skip link');
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const img of imgs) {
    for (const a of ['alt', 'width', 'height']) if (!new RegExp(`\\s${a}="[^"]+"`).test(img)) fail.push(`<img> without ${a}: ${img.slice(0, 80)}`);
    if (!/class="logo"|alt="Spacey Cat home"/.test(img) && !/loading="lazy"/.test(img)) fail.push(`below-the-fold <img> is not lazy: ${img.slice(0, 80)}`);
  }
  // weight: the page and every local file it loads (icons and the share card are not part of a page view)
  const refs = new Set([...html.matchAll(/(?:src|href)="(assets\/[^"?#]+)/g)].map((m) => m[1]));
  for (const m of css.matchAll(/url\(\s*['"]?([^)'"?#]+)/g)) refs.add('assets/' + m[1]);
  let total = Buffer.byteLength(html);
  for (const r of refs) {
    const size = sizeOf(r);
    if (size === null) { fail.push(`${r} is linked but missing`); continue; }
    if (readAsset && /\.(webp|png|jpe?g)$/.test(r)) {
      const d = imageSize(readAsset(r));
      if (!d) fail.push(`${r}: not a PNG, JPEG or WebP`);
      else if (!r.startsWith('assets/sky/') && d.w * d.h > BUDGET.maxPixels) fail.push(`${r} is ${d.w}x${d.h}, over the pixel budget`);
    }
    if (/apple-touch-icon|favicon/.test(r)) continue;
    total += size;
    if (/step-/.test(r) && size > BUDGET.stepBytes) fail.push(`${r} is ${size} bytes (step budget ${BUDGET.stepBytes})`);
    else if (/\.(webp|png|jpe?g)$/.test(r) && size > BUDGET.pictureBytes) fail.push(`${r} is ${size} bytes (picture budget ${BUDGET.pictureBytes})`);
  }
  // the star tiles are mostly transparent textures (2x their CSS tile size); they have their own byte budget
  const sky = [...refs].filter((r) => r.startsWith('assets/sky/')).reduce((a, r) => a + (sizeOf(r) || 0), 0);
  if (sky > BUDGET.skyBytes) fail.push(`star tiles are ${sky} bytes (budget ${BUDGET.skyBytes})`);
  if (total > BUDGET.totalBytes) fail.push(`page weight ${total} bytes is over ${BUDGET.totalBytes}`);
  return { fail, total, refs: [...refs] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(PAGE)) { console.error(`spaceycat: ${PAGE} is missing (check SPACEYCAT_SITE_DIR)`); process.exit(1); }
  const html = fs.readFileSync(PAGE, 'utf8');
  const sizeOf = (rel) => { const f = path.join(DIR, rel); return fs.existsSync(f) ? fs.statSync(f).size : null; };
  const cssFile = path.join(DIR, 'assets', 'spaceycat.css');
  const css = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : '';
  const { fail, total } = checkPage(html, sizeOf, css, (rel) => fs.readFileSync(path.join(DIR, rel)));
  // the other Spacey Cat pages: raster only, no trackers, the shared stylesheet
  for (const page of ['privacy.html', 'terms.html', 'support.html', 'licensing.html', 'play.html']) {
    const f = path.join(DIR, page);
    if (!fs.existsSync(f)) { fail.push(`${page} is missing`); continue; }
    const src = fs.readFileSync(f, 'utf8');
    if (/<svg|\.svg\b|image\/svg/i.test(src)) fail.push(`${page}: SVG (raster images only)`);
    if (/analytics\.js|cloudflareinsights|posthog/i.test(src)) fail.push(`${page}: a tracker is referenced`);
    if (/spaceycat-stats/i.test(src)) fail.push(`${page}: publishes the stats service hostname (the privacy policy no longer names it)`);
    if (!/href="assets\/spaceycat\.css/.test(src)) fail.push(`${page}: does not use the shared assets/spaceycat.css`);
  }
  for (const f of fs.readdirSync(path.join(DIR, 'assets'))) if (/\.svg$/i.test(f)) fail.push(`assets/${f}: SVG file`);
  // the same header nav and footer on every Spacey Cat page (owner rule), ignoring which link is the current page
  const pages = fs.readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
  const block = (src, re) => (src.match(re) || [''])[0].replace(/ aria-current="page"/g, '');
  for (const [name, re] of [['header nav', /<nav aria-label="Spacey Cat">[\s\S]*?<\/nav>/], ['footer', /<footer\b[\s\S]*?<\/footer>/]]) {
    const ref = block(html, re);
    if (!ref) fail.push(`index.html: no ${name}`);
    for (const page of pages) if (block(fs.readFileSync(path.join(DIR, page), 'utf8'), re) !== ref) fail.push(`${page}: the ${name} differs from index.html`);
  }
  // no em dash anywhere (pages, stylesheet, scripts), and every in-page #anchor resolves
  for (const f of [...pages, 'assets/spaceycat.css', 'assets/sky.js', 'assets/contact.js', 'assets/play.js']) {
    const file = path.join(DIR, f);
    if (!fs.existsSync(file)) { fail.push(`${f} is missing`); continue; }
    const src = fs.readFileSync(file, 'utf8');
    if (/\u2014|&mdash;|&#8212;/.test(src)) fail.push(`${f}: em dash`);
    if (!f.endsWith('.html')) continue;
    const ids = new Set([...src.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of src.matchAll(/href="#([^"]+)"/g)) if (!ids.has(m[1])) fail.push(`${f}: link to #${m[1]}, which does not exist`);
    for (const m of src.matchAll(/href="([a-z-]+\.html)#([^"]+)"/g)) {
      const target = path.join(DIR, m[1]);
      if (fs.existsSync(target) && !new RegExp(`\\sid="${m[2]}"`).test(fs.readFileSync(target, 'utf8'))) fail.push(`${f}: link to ${m[1]}#${m[2]}, which does not exist`);
    }
  }
  // the inquiry address (owner 2026-12-02: business@, a catch-all; licensing@ and marketing@ do not exist)
  const lic = path.join(DIR, 'licensing.html');
  if (fs.existsSync(lic) && !/<span data-contact-email="business">business at celadora\.net<\/span>/.test(fs.readFileSync(lic, 'utf8'))) fail.push('licensing.html: the inquiry address is not business at celadora.net');
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.html'))) if (/(licensing|marketing)(@| at )celadora/i.test(fs.readFileSync(path.join(DIR, f), 'utf8'))) fail.push(`${f}: an address that does not exist (licensing or marketing)`);
  // the page scripts make no network calls and keep no data
  for (const f of ['sky.js', 'contact.js', 'play.js']) {
    const file = path.join(DIR, 'assets', f);
    if (!fs.existsSync(file)) { fail.push(`assets/${f} is missing`); continue; }
    const js = fs.readFileSync(file, 'utf8');
    if (/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|import\(|localStorage|sessionStorage|document\.cookie|https?:\/\//.test(js)) fail.push(`assets/${f}: network, storage or a URL`);
  }
  // every local file a Spacey Cat page or its stylesheet loads must exist, relative to that file (document-relative paths
  // only, so the pages work served at /spaceycat/ and opened from disk)
  for (const page of fs.readdirSync(DIR).filter((f) => f.endsWith('.html'))) {
    for (const r of localRefs(fs.readFileSync(path.join(DIR, page), 'utf8'))) {
      if (r.startsWith('/')) fail.push(`${page}: root-absolute path ${r} (use a document-relative path)`);
      else if (r.startsWith('../')) fail.push(`${page}: loads ${r} from outside the folder (the folder must move unchanged)`);
      else if (!fs.existsSync(path.join(DIR, r))) fail.push(`${page}: ${r} does not exist`);
    }
  }
  for (const r of cssRefs(css)) if (!fs.existsSync(path.join(DIR, 'assets', r))) fail.push(`assets/spaceycat.css: url(${r}) does not exist`);
  if (fail.length) { console.error(`spaceycat: ${fail.length} failure(s)`); for (const f of fail) console.error('  - ' + f); process.exit(1); }
  console.log(`spaceycat: OK (page weight ${total} bytes)`);
}
