import puppeteer from 'puppeteer-core';
const stops = JSON.parse(process.argv[2]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
for (const p of stops) {
  await page.goto(`http://localhost:3100/?static=1&p=${p}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4000));
  await page.screenshot({ path: `/tmp/shots/p-${Math.round(p*1000)}.jpg`, quality: 82, type: 'jpeg' });
}
await browser.close();
