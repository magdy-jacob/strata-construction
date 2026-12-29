import puppeteer from 'puppeteer-core';
const stops = JSON.parse(process.argv[2]);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await b.newPage();
await page.setViewport({ width: 1280, height: 800 });
await page.goto('http://localhost:3100/?static=1&p=0.7', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction('typeof window.__setP === "function"', { timeout: 90000, polling: 500 });
await new Promise(r => setTimeout(r, 2500));
for (const [p, tag] of stops) {
  await page.evaluate((pp) => window.__setP(pp), p);
  await new Promise(r => setTimeout(r, 2500));
  await page.screenshot({ path: `/tmp/shots/${tag}.jpg`, quality: 82, type: 'jpeg' });
}
await b.close();
