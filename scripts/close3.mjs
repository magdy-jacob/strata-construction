import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1&cam=-6,1.7,20,6,0.9,26', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 3500));
for (let i = 0; i < 6; i++) {
  await page.screenshot({ path: `/tmp/shots/car-${i}.jpg`, quality: 82, type: 'jpeg' });
  await new Promise(r => setTimeout(r, 1400));
}
console.log(JSON.stringify(errs.slice(0,5)));
await browser.close();
