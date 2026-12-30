// Pin the camera at world eye/at and shoot: node scripts/r4eye.mjs <base> <tag> <eye> <at> <fov>
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'eye';
const eye = process.argv[4], at = process.argv[5];
const fov = process.argv[6] || '55';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: 1100, height: 700, deviceScaleFactor: 1 });
await page.goto(`${base}/?static=1&dbg=1&noload=1&eye=${eye}&at=${at}&fov=${fov}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate(() => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * 0.87)); });
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: `/workspace/perf-out/${tag}.jpg`, type: 'jpeg', quality: 88, timeout: 0 });
console.log('shot', tag, JSON.stringify(errs.slice(0, 3)));
await browser.close();
