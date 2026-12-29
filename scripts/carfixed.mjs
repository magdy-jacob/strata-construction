import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const shots = [
  ["carfix-front","-14,1.5,21.5,-6,0.9,26"],
  ["carfix-side","-8,1.4,20.5,-8,0.9,26"],
];
for (const [tag, cam] of shots) {
  await page.goto(`http://localhost:3100/?static=1&t=6&cam=${cam}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4500));
  await page.screenshot({ path: `/tmp/shots/${tag}.jpg`, quality: 84, type: 'jpeg' });
}
await browser.close();
