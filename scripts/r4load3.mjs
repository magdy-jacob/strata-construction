import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
let n = 0;
await page.setRequestInterception(true);
page.on('request', async (req) => {
  if (req.url().includes('/tex/')) { n += 1; if (n % 2 === 0) await new Promise((r) => setTimeout(r, 12000)); }
  req.continue().catch(() => {});
});
await page.goto(`${base}/?static=1&dbg=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 3000));
const dom = await page.evaluate(() => {
  const el = document.querySelector('[role="progressbar"]');
  const box = el ? el.closest('div[class*="fixed"]') : null;
  return { has: !!el, text: el ? el.textContent : null, opacity: box ? getComputedStyle(box).opacity : null, cls: box ? box.className.slice(0, 60) : null, load: window.__load ? { pct: window.__load.percent, revealed: window.__load.revealed } : null };
});
console.log('dom', JSON.stringify(dom));
await page.screenshot({ path: '/workspace/perf-out/loader-dom.jpg', type: 'jpeg', quality: 88, fromSurface: false, timeout: 0 });
console.log('done');
await browser.close();
