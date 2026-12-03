/* The Spacey Cat star field must actually be visible.
 *
 * The first version drew sub-pixel dots that faded out inside a pixel, so
 * the sky looked empty and every static check still passed. This renders
 * each Spacey Cat page in a real browser with the page content hidden,
 * screenshots the bare sky and counts bright pixels. Reduced motion keeps
 * the twinkle still, so the count is stable. Also checks that the scroll
 * streak (assets/sky.js) fades in during a fast scroll without scaling any
 * layer, fades out at rest, and stays off with reduced motion.
 */
import puppeteer from 'puppeteer';
import zlib from 'node:zlib';
import { start } from './serve.mjs';

const PORT = 8796;
const BASE = `http://localhost:${PORT}/spaceycat/`;
const PAGES = [['index.html', 450], ['privacy.html', 100], ['licensing.html', 100]];   // bright pixels per megapixel; measured about 850 and 150
const SIZES = [[1440, 900], [390, 844]];
const LUMA = 150;

/** Decodes an 8-bit RGB or RGBA PNG (what Chrome screenshots are). */
function decodePng(buf) {
  let w = 0, h = 0, ch = 0; const idat = [];
  for (let i = 8; i < buf.length;) {
    const len = buf.readUInt32BE(i), type = buf.toString('ascii', i + 4, i + 8), data = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ch = data[9] === 6 ? 4 : 3; if (data[8] !== 8) throw new Error('not 8-bit'); }
    else if (type === 'IDAT') idat.push(data);
    i += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[y * stride + x - ch] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= ch && y ? out[(y - 1) * stride + x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + x] = v & 255;
    }
  }
  return { w, h, ch, px: out };
}
function brightPixels(png) {
  const { w, h, ch, px } = decodePng(png); let n = 0;
  for (let i = 0; i < w * h; i++) { const o = i * ch; if (0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2] > LUMA) n++; }
  return n;
}

const failures = [];
const server = await start(PORT);
const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  for (const [page, perMegapixel] of PAGES) {
    for (const [w, h] of SIZES) {
      const tab = await browser.newPage();
      await tab.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await tab.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await tab.goto(BASE + page, { waitUntil: 'networkidle0' });
      await tab.addStyleTag({ content: 'header,main,footer,.skip{visibility:hidden!important}' });
      const n = brightPixels(await tab.screenshot({ type: 'png' }));
      const want = Math.round(perMegapixel * (w * h) / 1e6);
      console.log(`${n >= want ? '  ok  ' : ' FAIL '} ${page} ${w}x${h}: ${n} bright sky pixels (want ${want} or more)`);
      if (n < want) failures.push(`${page} ${w}x${h}`);
      await tab.close();
    }
  }
  // the scroll streak: a fast wheel fling fades in the nearest streak twin (tail below for scrolling down) without
  // scaling any layer, it eases back to round dots at rest, and reduced motion leaves everything still
  for (const motion of ['no-preference', 'reduce']) {
    const tab = await browser.newPage();
    await tab.setViewport({ width: 390, height: 844 });
    await tab.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
    await tab.goto(BASE + 'index.html', { waitUntil: 'networkidle0' });
    const read = () => tab.evaluate(() => ({
      down: Number(getComputedStyle(document.querySelector('.k3d')).opacity),
      up: Number(getComputedStyle(document.querySelector('.k3u')).opacity),
      scaled: [...document.querySelectorAll('.sky > b')].some((b) => /matrix\([^)]*\)/.test(getComputedStyle(b).transform) && Number(getComputedStyle(b).transform.slice(7, -1).split(',')[3]) !== 1),
    }));
    let peak = 0, scaled = false;
    for (let k = 0; k < 8; k++) { await tab.mouse.wheel({ deltaY: 400 }); await new Promise((r) => setTimeout(r, 16)); const s = await read(); peak = Math.max(peak, s.down); scaled = scaled || s.scaled; }
    await new Promise((r) => setTimeout(r, 1500));
    const rest = await read();
    const ok = motion === 'reduce' ? peak === 0 && !scaled : peak > 0.1 && rest.down < 0.02 && rest.up < 0.02 && !scaled;
    console.log(`${ok ? '  ok  ' : ' FAIL '} scroll streak with ${motion}: streak opacity peak ${peak.toFixed(2)}, at rest ${rest.down.toFixed(2)}, layers scaled: ${scaled}`);
    if (!ok) failures.push(`scroll streak ${motion}`);
    await tab.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`\nspaceycat sky: ${failures.length ? failures.length + ' failure(s)' : 'OK'}`);
process.exit(failures.length ? 1 : 0);
