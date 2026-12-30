import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog'] });
const page = await b.newPage();
await page.setViewport({ width: 640, height: 420 });
await page.goto('http://localhost:3100/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 4000));
const out = await page.evaluate(() => {
  const path = window.__path;
  if (!path) return null;
  const d = path(8);
  return d ? d.keys.map((k) => ({ p: Math.round(k.p * 1000) / 1000, of: k.of || '' })) : null;
});
console.log(JSON.stringify(out));
await b.close();
