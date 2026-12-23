/* Cache-busting for the site's own CSS and JS.
 *
 * GitHub Pages serves this repo verbatim behind Cloudflare, which caches
 * stylesheets and scripts for hours while HTML refreshes in minutes. Ship
 * new HTML that depends on new CSS and, until the edge copy expires,
 * visitors get the new markup with the OLD stylesheet: unstyled elements,
 * images at full intrinsic size. The fix is to put a short content hash in
 * every link (site.css?v=1a2b3c4d), so a changed file is a new URL and
 * bypasses every cache at once.
 *
 *   node scripts/asset-versions.mjs           rewrite every ?v= to match the file
 *   node scripts/asset-versions.mjs --check   fail if any ?v= is missing or stale
 *
 * Run the first after editing any tracked CSS, JS or image. CI runs the second.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

/* Own, editable assets. Not vendor/ or _ds/ (pinned, versioned by path) and
   not support.js (generated, rarely changes; add it here if that stops being true). */
const CODE_ASSETS = ['site.css', 'legal.css', 'analytics.js', 'contact.js', 'gallery.js'];
/* Images in assets/ are cached for hours too, and replacing a screenshot keeps
   its filename, so they get a hash as well. */
const IMAGE_ASSETS = fs
  .readdirSync(path.join(ROOT, 'assets'))
  .filter((f) => /\.(jpe?g|png|webp)$/.test(f))
  .map((f) => `assets/${f}`);
const ASSETS = [...CODE_ASSETS, ...IMAGE_ASSETS];

const hashOf = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex').slice(0, 8);

const hashes = new Map(ASSETS.map((a) => [a, hashOf(a)]));

const pages = [
  ...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')),
  ...fs.readdirSync(path.join(ROOT, 'regleur')).filter((f) => f.endsWith('.html')).map((f) => `regleur/${f}`),
];

/* (href|src)="/?name[?v=anything]" for each tracked asset */
const names = ASSETS.map((a) => a.replace(/\./g, '\\.')).join('|');
const LINK = new RegExp(`((?:href|src)=")(/?)(${names})(?:\\?v=[^"]*)?(")`, 'g');

/* Product folders that keep their own assets/ beside their pages and link them
   relatively (spaceycat/index.html -> assets/logo.webp). Portable on purpose:
   the folder can later move to its own domain unchanged. Images only; the
   page's CSS is inline. */
const FOLDERS = ['spaceycat'];
/* Stylesheets in a folder's assets/ reference images in assets/sky/ (and any
   other subfolder) by url(); those get a hash too, written into the CSS
   before the CSS itself is hashed, so a new tile means a new stylesheet URL. */
const cssProblems = [];
function stampCss(dir) {
  const base = path.join(ROOT, dir, 'assets');
  for (const css of fs.readdirSync(base).filter((f) => f.endsWith('.css'))) {
    const file = path.join(base, css), before = fs.readFileSync(file, 'utf8');
    const after = before.replace(/url\(([a-z0-9_\/-]+\.(?:webp|png|jpe?g))(?:\?v=[0-9a-f]*)?\)/gi, (m, rel) => {
      const target = path.join(base, rel);
      return fs.existsSync(target) ? `url(${rel}?v=${hashOf(path.relative(ROOT, target))})` : m;
    });
    if (after === before) continue;
    if (CHECK) cssProblems.push(`${dir}/assets/${css}`); else fs.writeFileSync(file, after);
  }
}
const folderJobs = FOLDERS.filter((d) => fs.existsSync(path.join(ROOT, d, 'assets'))).map((dir) => {
  stampCss(dir);
  const files = fs.readdirSync(path.join(ROOT, dir, 'assets')).filter((f) => /\.(jpe?g|png|webp|css|js)$/.test(f)).map((f) => `assets/${f}`);
  const fh = new Map(files.map((f) => [f, hashOf(`${dir}/${f}`)]));
  const re = new RegExp(`((?:href|src)=")()(${files.map((a) => a.replace(/\./g, '\\.')).join('|')})(?:\\?v=[^"]*)?(")`, 'g');
  const folderPages = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.html')).map((f) => `${dir}/${f}`);
  /* Share cards (og:image, twitter:image) are absolute URLs. Facebook caches
     each size of a card by its URL, so a replaced card needs a new one. */
  const share = new RegExp(`(<meta (?:property="og:image"|name="twitter:image") content=")(https://celadora\\.net/${dir}/)(${files.map((a) => a.replace(/\./g, '\\.')).join('|')})(?:\\?v=[^"]*)?(")`, 'g');
  return { pages: folderPages, re, share, hashes: fh, count: files.length };
}).filter((j) => j.count > 0);

/* Folder pages that reach up for a shared root file (../contact.js). */
const UP = new RegExp(`((?:href|src)=")(\\.\\./)(${names})(?:\\?v=[^"]*)?(")`, 'g');

const problems = [];
let rewritten = 0;

for (const page of pages) {
  const file = path.join(ROOT, page);
  const before = fs.readFileSync(file, 'utf8');
  const after = before.replace(LINK, (_m, attr, slash, name, close) => `${attr}${slash}${name}?v=${hashes.get(name)}${close}`);
  if (after === before) continue;
  if (CHECK) {
    problems.push(page);
  } else {
    fs.writeFileSync(file, after);
    rewritten += 1;
  }
}

for (const job of folderJobs) {
  for (const page of job.pages) {
    const file = path.join(ROOT, page);
    const before = fs.readFileSync(file, 'utf8');
    const after = before
      .replace(job.re, (_m, attr, slash, name, close) => `${attr}${slash}${name}?v=${job.hashes.get(name)}${close}`)
      .replace(job.share, (_m, attr, base, name, close) => `${attr}${base}${name}?v=${job.hashes.get(name)}${close}`)
      .replace(UP, (_m, attr, slash, name, close) => `${attr}${slash}${name}?v=${hashes.get(name)}${close}`);
    if (after === before) continue;
    if (CHECK) problems.push(page);
    else { fs.writeFileSync(file, after); rewritten += 1; }
  }
}

problems.push(...cssProblems);

if (CHECK) {
  if (problems.length) {
    console.error(`asset-versions: FAIL. ${problems.length} page(s) link a CSS or JS file with a missing or stale ?v= hash:`);
    for (const p of problems) console.error(`  ${p}`);
    console.error('Run `npm run assets:version` and commit the result.');
    process.exit(1);
  }
  console.log(`asset-versions: OK (${pages.length} pages, ${ASSETS.length} assets)`);
} else {
  console.log(`asset-versions: updated ${rewritten} page(s)`);
}
