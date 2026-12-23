/* The smart link (spaceycat/play.html) in a real browser: each kind of device
 * must reach its own store, tagged, and a computer must stay on the page.
 * Store requests are blocked, so this needs no network, and a blocked store is
 * also exactly what the in-app browser fallback has to cope with.
 */
import puppeteer from 'puppeteer';
import { start } from './serve.mjs';

const PORT = 8795;
const APPLE = 'https://apps.apple.com/app/id6840341924';
const GOOGLE = 'https://play.google.com/store/apps/details?id=net.celadora.spaceycat';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

const LINK = '/spaceycat/play.html?from=test-ad&fbclid=x';
// name, user agent, touch points, store it must open (null: stay), Instagram way out shown, link and tag if not the usual ones
const CASES = [
  ['iPhone Safari', IPHONE + ' Version/18.5 Mobile/15E148 Safari/604.1', 5, APPLE, false],
  ['iPhone Instagram', IPHONE + ' Mobile/15E148 Instagram 400.0.0.0', 5, APPLE, true],
  ['iPhone Facebook', IPHONE + ' Mobile/15E148 [FBAN/FBIOS;FBAV/500.0.0.0]', 5, APPLE, false],
  ['iPad (says it is a Mac)', MAC, 5, APPLE, false],
  ['Android Chrome', ANDROID, 5, GOOGLE, false],
  ['Android, slash at the end', ANDROID, 5, GOOGLE, false, '/spaceycat/play/index.html?from=test-ad'],
  ['Android, untidy ad name', ANDROID, 5, GOOGLE, false, '/spaceycat/play.html?from=tiktok.video%201+holiday-launch-2026-reels', 'tiktok-video-1-holiday-launch-'],
  ['Android, no ad name', ANDROID, 5, GOOGLE, false, '/spaceycat/play.html', 'play-link'],
  ['Android Instagram', ANDROID + ' Instagram 400.0.0.0 Android', 5, GOOGLE, false],
  ['Mac', MAC, 0, null, false],
  ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', 0, null, false]
];

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok ? '' : ': ' + detail}`);
};

const server = await start(PORT);
const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  await Promise.all(CASES.map(async ([name, ua, touch, store, wayOut, link = LINK, tagName = 'test-ad']) => {
    const page = await browser.newPage();
    await page.setUserAgent(ua);
    await page.evaluateOnNewDocument((n) => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => n }), touch);
    const opened = [];
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (r.url().startsWith(`http://localhost:${PORT}/`)) return r.continue();
      opened.push(r.url());
      return r.respond({ status: 204 }); // the page stays, as when an app swallows the link
    });
    await page.goto(`http://localhost:${PORT}${link}`, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 2500));

    check(`${name}: ${store ? 'opens its store once' : 'stays on the page'}`,
      store ? opened.length === 1 && opened[0].startsWith(store) : opened.length === 0, opened.join(', ') || 'nothing opened');
    if (store === GOOGLE) {
      const tag = new URLSearchParams(new URL(opened[0] || GOOGLE).searchParams.get('referrer') || '');
      check(`${name}: tagged with the ad`, tag.get('utm_source') === tagName, opened[0]);
    }
    const seen = await page.evaluate(() => ({
      buttons: [...document.querySelectorAll('.badge a')].filter((a) => a.offsetHeight > 0).length,
      wayOut: document.getElementById('play-escape').offsetHeight > 0
    }));
    check(`${name}: both store buttons are there`, seen.buttons === 2, `${seen.buttons} visible`);
    check(`${name}: Instagram way out ${wayOut ? 'shown' : 'hidden'}`, seen.wayOut === wayOut, `shown: ${seen.wayOut}`);
    await page.close();
  }));
} finally {
  await browser.close();
  server.close();
}
console.log(`\nspaceycat play: ${failed ? failed + ' failure(s)' : 'OK'}`);
process.exit(failed ? 1 : 0);
