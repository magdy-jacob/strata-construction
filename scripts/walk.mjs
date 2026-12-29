import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1&t=6', { waitUntil: 'networkidle2', timeout: 60000 });
for (const p of [0.735, 0.765, 0.795, 0.83, 0.862, 0.888, 0.912, 0.938]) {
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h*pp)); }, p);
  await new Promise(r => setTimeout(r, 2200));
  await page.screenshot({ path: `/tmp/shots/walk-${Math.round(p*1000)}.jpg`, quality: 80, type: 'jpeg' });
}
console.log(JSON.stringify(errs.slice(0,3)));
await browser.close();
