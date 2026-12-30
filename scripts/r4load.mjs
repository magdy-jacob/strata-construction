// The preloader, held on screen: the network is throttled to a slow 3G-ish
// rate so the screen stays up for several seconds, and it is shot twice while
// it is still counting.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const out = process.argv[3] || '/workspace/perf-out';
const W = +(process.argv[4] || 1440), H = +(process.argv[5] || 900);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.setRequestInterception(true);
page.on('request', async (req) => {
  if (req.url().includes('/tex/')) await new Promise((r) => setTimeout(r, 7000));
  req.continue().catch(() => {});
});
const cdp = await page.createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', {
  offline: false, latency: 120, downloadThroughput: 420 * 1024, uploadThroughput: 200 * 1024,
});
await page.goto(`${base}/?static=1&dbg=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
const marks = [2500, 4500, 6500];
let last = 0;
for (const t of marks) {
  await new Promise((r) => setTimeout(r, t - last));
  last = t;
  const state = await page.evaluate(() => (window.__load ? { pct: window.__load.percent, stage: window.__load.stage, files: window.__load.filesDone, bytes: window.__load.bytes, total: window.__load.bytesTotal, revealed: window.__load.revealed } : null));
  const file = `${out}/loader-${t}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 86, timeout: 0 });
  console.log('shot', file, JSON.stringify(state));
}
console.log('errors', JSON.stringify(errs.slice(0, 4)));
await browser.close();
