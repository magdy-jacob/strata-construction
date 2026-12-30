// One frame of the preloader, mid-count: half the texture files are held for
// nine seconds, so the screen is still up and partway through when it is shot.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const out = process.argv[3] || '/workspace/perf-out';
const waitMs = +(process.argv[4] || 4200);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
await page.setViewport({ width: 1000, height: 640, deviceScaleFactor: 1 });
let n = 0;
await page.setRequestInterception(true);
page.on('request', async (req) => {
  if (req.url().includes('/tex/')) {
    n += 1;
    if (n % 2 === 0) await new Promise((r) => setTimeout(r, 16000));
  }
  req.continue().catch(() => {});
});
await page.goto(`${base}/?static=1&dbg=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, waitMs));
const state = await page.evaluate(() => (window.__load ? { pct: window.__load.percent, files: window.__load.filesDone, bytes: window.__load.bytes, total: window.__load.bytesTotal, revealed: window.__load.revealed } : null));
await page.screenshot({ path: `${out}/loader-mid.jpg`, type: 'jpeg', quality: 88, timeout: 0 });
console.log('state', JSON.stringify(state));
await browser.close();
