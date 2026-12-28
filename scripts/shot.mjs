import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const url = (process.argv[2] || 'http://localhost:3000') + '?static=1';
const tag = process.argv[3] || 'desk';
const mobile = tag.startsWith('mob');
const stops = [0, 0.18, 0.34, 0.5, 0.62, 0.72, 0.8, 0.87, 0.94];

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
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));

if (mobile) {
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
} else {
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
}

await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 3500));

const info = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  return {
    canvas: !!c,
    w: c ? c.width : 0,
    h: c ? c.height : 0,
    docH: document.documentElement.scrollHeight,
    webgl: !!document.createElement('canvas').getContext('webgl2'),
  };
});
console.log(JSON.stringify(info));

for (const p of stops) {
  await page.evaluate((pp) => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.round(h * pp));
  }, p);
  for (let k = 0; k < 12; k++) {
    const cur = await page.evaluate(() => window.__progress ?? 0);
    if (Math.abs(cur - p) < 0.012) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await new Promise((r) => setTimeout(r, 700));
  await page.screenshot({ path: `/tmp/shots/${tag}-${String(Math.round(p * 100)).padStart(3, '0')}.jpg`, quality: 72, type: 'jpeg' });
}

console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
await browser.close();
