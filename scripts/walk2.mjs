import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1&t=6', { waitUntil: 'networkidle2', timeout: 60000 });
for (const p of [0.735, 0.83, 0.888, 0.938]) {
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h*pp)); }, p);
  await new Promise(r => setTimeout(r, 2000));
  await page.screenshot({ path: `/tmp/shots/wk-${Math.round(p*1000)}.jpg`, quality: 80, type: 'jpeg' });
}
await browser.close();
