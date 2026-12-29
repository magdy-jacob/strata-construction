import puppeteer from 'puppeteer-core';
const stops = JSON.parse(process.argv[2]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
await page.goto('http://localhost:3100/?static=1&p=0.7', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction('typeof window.__progress === "number"', { timeout: 90000, polling: 500 });
await new Promise(r => setTimeout(r, 3000));
for (const p of stops) {
  await page.evaluate((pp) => { window.__setP(pp); }, p);
  await new Promise(r => setTimeout(r, 2200));
  await page.screenshot({ path: `/tmp/shots/q-${Math.round(p*1000)}.jpg`, quality: 80, type: 'jpeg' });
}
await browser.close();
