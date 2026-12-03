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
export const BUDGET = { totalBytes: 600 * 1024, pictureBytes: 120 * 1024, stepBytes: 60 * 1024 };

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

/** Every rule; returns a list of failures (empty when the page is fine). */
export function checkPage(html, sizeOf) {
  const fail = [];
  const text = visibleText(html);
  if (html.includes('—')) fail.push('em dash in the page');
  for (const w of FORBIDDEN) {
    const re = new RegExp(`(^|[^a-z-])${w.replace('-', '\\-')}([^a-z-]|$)`, 'i');
    if (re.test(text)) fail.push(`forbidden word "${w}" in the visible text`);
  }
  if (/®|&reg;/.test(html)) fail.push('registered sign used; the mark is not registered (TM only)');
  if (!text.includes(COPYRIGHT_LINE)) fail.push(`missing the copyright line "${COPYRIGHT_LINE}"`);
  if (!text.includes(TRADEMARK_LINE)) fail.push('missing the Spacey Cat trademark line');
  for (const f of ['privacy.html', 'terms.html', 'support.html']) if (!html.includes(`href="${f}"`)) fail.push(`footer does not link ${f}`);
  if (!/iPhone and iPad[\s\S]{0,80}coming soon/i.test(text)) fail.push('no "iPhone and iPad: coming soon" badge');
  if (!/Android[\s\S]{0,80}coming soon/i.test(text)) fail.push('no "Android: coming soon" badge');
  if (/download on the app store|get it on google play|apps\.apple\.com|play\.google\.com/i.test(html)) fail.push('store badge or store link before launch');
  if (/<script/i.test(html)) fail.push('the page has a script (it is meant to have none)');
  if (/analytics\.js|cloudflareinsights|posthog|gtag|googletagmanager/i.test(html)) fail.push('a tracker is referenced');
  const loads = html.replace(/<a [^>]*href="https:\/\/[^"]*"/g, '').replace(/<link rel="canonical" href="https:\/\/[^"]*">/g, '');
  if (/(?:src|href)="(?:https?:)?\/\//i.test(loads)) fail.push('an external src or stylesheet URL');
  if (/url\(\s*['"]?(?:https?:)?\/\//i.test(html)) fail.push('an external url() in CSS (fonts are self-hosted)');
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) fail.push('the page needs exactly one h1');
  if (!/<html lang="en"/.test(html)) fail.push('lang="en" missing');
  if (!/<main[\s>]/.test(html)) fail.push('no <main> landmark');
  if (!/class="skip" href="#main"/.test(html)) fail.push('no skip link');
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const img of imgs) {
    for (const a of ['alt', 'width', 'height']) if (!new RegExp(`\\s${a}="[^"]+"`).test(img)) fail.push(`<img> without ${a}: ${img.slice(0, 80)}`);
    if (!/class="logo"/.test(img) && !/loading="lazy"/.test(img)) fail.push(`below-the-fold <img> is not lazy: ${img.slice(0, 80)}`);
  }
  // weight: the page and every local file it loads (icons and the share card are not part of a page view)
  const refs = new Set([...html.matchAll(/(?:src|href)="(assets\/[^"?#]+)/g), ...html.matchAll(/url\((assets\/[^)?#'"]+)/g)].map((m) => m[1]));
  let total = Buffer.byteLength(html);
  for (const r of refs) {
    const size = sizeOf(r);
    if (size === null) { fail.push(`${r} is linked but missing`); continue; }
    if (/apple-touch-icon|favicon/.test(r)) continue;
    total += size;
    if (/step-/.test(r) && size > BUDGET.stepBytes) fail.push(`${r} is ${size} bytes (step budget ${BUDGET.stepBytes})`);
    else if (/\.(webp|png|jpe?g)$/.test(r) && size > BUDGET.pictureBytes) fail.push(`${r} is ${size} bytes (picture budget ${BUDGET.pictureBytes})`);
  }
  if (total > BUDGET.totalBytes) fail.push(`page weight ${total} bytes is over ${BUDGET.totalBytes}`);
  return { fail, total, refs: [...refs] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(PAGE)) { console.log('spaceycat: no spaceycat/index.html, nothing to check'); process.exit(0); }
  const html = fs.readFileSync(PAGE, 'utf8');
  const sizeOf = (rel) => { const f = path.join(DIR, rel); return fs.existsSync(f) ? fs.statSync(f).size : null; };
  const { fail, total } = checkPage(html, sizeOf);
  if (fail.length) { console.error(`spaceycat: ${fail.length} failure(s)`); for (const f of fail) console.error('  - ' + f); process.exit(1); }
  console.log(`spaceycat: OK (page weight ${total} bytes)`);
}
