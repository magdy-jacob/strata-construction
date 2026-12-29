import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1&cam=-78,3.4,30,40,1.4,30', { waitUntil: 'networkidle2', timeout: 60000 });
for (const [i, wait] of [4000, 3000, 3000].entries()) {
  await new Promise(r => setTimeout(r, wait));
  await page.screenshot({ path: `/tmp/shots/road-${i}.jpg`, quality: 80, type: 'jpeg' });
}
console.log(JSON.stringify(errs.slice(0,5)));
await browser.close();
