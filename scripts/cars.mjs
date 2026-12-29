import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
for (const p of [0, 0.1, 0.2]) {
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h*pp)); }, p);
  await new Promise(r => setTimeout(r, 2500));
  await page.screenshot({ path: `/tmp/shots/cars-${Math.round(p*100)}.jpg`, quality: 78, type: 'jpeg' });
}
console.log(JSON.stringify(errs.slice(0,5)));
await browser.close();
