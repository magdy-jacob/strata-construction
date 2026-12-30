// Raw progress frames: node scripts/r4p.mjs <base> <tag> <p,p,p> <W> <H> <out>
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'p';
const ps = (process.argv[4] || '0').split(',').map(Number);
const W = +(process.argv[5] || 1100), H = +(process.argv[6] || 700);
const out = process.argv[7] || '/workspace/perf-out';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto(`${base}/?static=1&dbg=1&noload=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 5000));
for (const p of ps) {
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * pp)); }, p);
  await new Promise((r) => setTimeout(r, 1800));
  const cam = await page.evaluate(() => window.__cam());
  const file = `${out}/${tag}-${Math.round(p * 1000)}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 86, timeout: 0 });
  console.log('shot', file, JSON.stringify(cam));
}
console.log('errors', JSON.stringify(errs.slice(0, 4)));
await browser.close();
