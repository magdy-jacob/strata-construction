import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1&cam=1,1.5,22.5,9,0.9,26.4', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 3000));
for (let i = 0; i < 8; i++) {
  await page.screenshot({ path: `/tmp/shots/cd-${i}.jpg`, quality: 82, type: 'jpeg' });
  await new Promise(r => setTimeout(r, 900));
}
await browser.close();
