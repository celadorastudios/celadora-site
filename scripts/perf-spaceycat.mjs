/* Scroll performance probe for the Spacey Cat pages (not part of npm run check).
 *
 *   node scripts/perf-spaceycat.mjs [--page index.html] [--variants A,B,C,D,E] [--quick] [--root <site copy>]
 *
 * Loads the page in headless Chrome, drives wheel scrolling at slow, normal
 * and fast speeds, samples frame times with requestAnimationFrame and reads
 * main-thread time from the DevTools Performance metrics, at 1440x900 (DPR 2)
 * and 390x844 (DPR 3), with CPU throttling 1x and 4x. Variants isolate the
 * cost of the sky:
 *   A  no sky at all
 *   B  static sky (no animation, no script)
 *   C  CSS twinkle and drift only (no script)
 *   D  the page as shipped (sky, twinkle, sky.js, hero effects)
 *   E  as D, without the hero effects (logo drop-shadow, glint, text and box shadows)
 * Headless numbers are indicative (software raster, no vsync), so compare
 * variants with each other rather than with a phone.
 */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = 8795;
const PAGE = arg('--page', 'index.html');
const VARIANTS = arg('--variants', 'A,B,C,D,E').split(',');
const QUICK = process.argv.includes('--quick');
// --root <dir>: serve another copy of the site (for a before and after comparison); default this repo
const ROOT = path.resolve(arg('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function start(port) {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}
const SIZES = QUICK ? [[390, 844, 3]] : [[1440, 900, 2], [390, 844, 3]];
const THROTTLE = QUICK ? [4] : arg('--cpu', '') ? [Number(arg('--cpu', '1'))] : [1, 4];
const SPEEDS = process.argv.includes('--fast-only') ? { fast: 600 } : { slow: 40, normal: 120, fast: 600 };
const CSS = {
  A: '.sky{display:none!important}',
  B: '.sky *,.sky{animation:none!important}',
  C: '',
  D: '',
  E: '.logo{filter:none!important}.hero h1::after{display:none!important}*{text-shadow:none!important;box-shadow:none!important}',
};
const NO_JS = { A: true, B: true, C: true };

async function run(browser, variant, [w, h, dpr], rate) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  if (NO_JS[variant]) { await page.setRequestInterception(true); page.on('request', (r) => (/sky\.js/.test(r.url()) ? r.abort() : r.continue())); }
  await page.goto(`http://localhost:${PORT}/spaceycat/${PAGE}`, { waitUntil: 'networkidle0' });
  if (CSS[variant]) await page.addStyleTag({ content: CSS[variant] });
  await page.mouse.move(w / 2, h / 2);
  const out = {};
  for (const [name, delta] of Object.entries(SPEEDS)) {
    await page.evaluate(() => { window.scrollTo(0, 0); window.__ft = []; let last = performance.now(); const tick = (t) => { window.__ft.push(t - last); last = t; if (window.__ft.length < 100000) window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); });
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    await page.tracing.start({ categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'cc', 'gpu'] });
    const t0 = Date.now();
    for (let k = 0; k < 24; k++) { await page.mouse.wheel({ deltaY: k % 12 < 9 ? delta : -delta }); await new Promise((r) => setTimeout(r, 40)); }
    await new Promise((r) => setTimeout(r, 300));
    const secs = (Date.now() - t0) / 1000;
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const trace = JSON.parse(Buffer.from(await page.tracing.stop()).toString('utf8')).traceEvents;
    const sum = (re) => trace.filter((e) => re.test(e.name) && e.dur).reduce((a, e) => a + e.dur / 1000, 0) / secs;
    const paints = trace.filter((e) => e.name === 'Paint' && e.ph === 'X').length / secs;
    const ft = (await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__ft; })).slice(2).sort((a, b) => a - b);
    const p95 = ft[Math.floor(ft.length * 0.95)] || 0, avg = ft.reduce((a, b) => a + b, 0) / (ft.length || 1);
    const per = (k) => ((m1[k] - m0[k]) * 1000 / secs);
    out[name] = { avg, p95, dropped: ft.filter((x) => x > 1000 / 60 * 1.5).length, frames: ft.length,
      paint: sum(/^Paint$/), raster: sum(/^(RasterTask|TileManager::RasterTask|GPUTask)$/), paints,
      script: per('ScriptDuration'), layout: per('LayoutDuration'), style: per('RecalcStyleDuration'), task: per('TaskDuration') };
  }
  await page.close();
  return out;
}

const server = await start(PORT);
const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const rows = [];
try {
  for (const v of VARIANTS) for (const s of SIZES) for (const r of THROTTLE) {
    const res = await run(browser, v, s, r);
    for (const [speed, m] of Object.entries(res)) rows.push({ v, size: `${s[0]}x${s[1]}@${s[2]}`, cpu: `${r}x`, speed, ...m });
  }
} finally { await browser.close(); server.close(); }
const f = (x) => x.toFixed(1);
console.log('variant | size | cpu | speed | avg ms | p95 ms | dropped/frames | main-thread ms/s (task, script, style, layout) | paint ms/s (paints/s) | raster ms/s');
for (const r of rows) console.log(`${r.v} | ${r.size} | ${r.cpu} | ${r.speed} | ${f(r.avg)} | ${f(r.p95)} | ${r.dropped}/${r.frames} | ${f(r.task)}, ${f(r.script)}, ${f(r.style)}, ${f(r.layout)} | ${f(r.paint)} (${f(r.paints)}) | ${f(r.raster)}`);
