// Measures the frame cost of the site: draw calls, triangles and frame time at
// a desktop-sized viewport (or a phone one), at a list of scroll positions.
// Needs a production build being served, e.g. `next start -p 3100`.
//
//   node scripts/perf.mjs http://localhost:3100 tag 0,0.35,0.6,0.83 [mob]
//
// Each position is measured the same way: scroll there, let the camera settle,
// clear the counters, run for a fixed window, then read the median.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'desk';
const stops = (process.argv[4] || '0,0.35,0.6,0.83').split(',').map(Number);
const mobile = process.argv[5] === 'mob';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--disable-gpu-sandbox',
  ],
});

const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));

if (mobile) {
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
} else {
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
}

await page.goto(base + '/?static=1&info=1', { waitUntil: 'networkidle2', timeout: 90000 });
await new Promise((r) => setTimeout(r, 4000));

const out = [];
for (const p of stops) {
  await page.evaluate((pp) => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.round(h * pp));
  }, p);
  await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate(() => window.__reset && window.__reset());
  await new Promise((r) => setTimeout(r, 4000));
  const stats = await page.evaluate(() => (window.__stats ? window.__stats() : null));
  out.push({ p, ...stats });
  fs.appendFileSync(`/workspace/perf-out/${tag}.jsonl`, JSON.stringify({ p, ...stats }) + '\n');
  try {
    await page.screenshot({ path: `/workspace/perf-out/${tag}-${String(Math.round(p * 100)).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 80, timeout: 0 });
  } catch (e) {
    console.log('shot failed', p, String(e).slice(0, 120));
  }
}

console.log(JSON.stringify({ tag, mobile, out, errors: errors.slice(0, 4) }, null, 1));
await browser.close();
