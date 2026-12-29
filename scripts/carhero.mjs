import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await b.newPage();
await page.setViewport({ width: 1440, height: 900 });
const shots = [
  ['car-hero', '-7,1.35,22.5,0,0.8,25.8'],
  ['car-side', '-1.2,1.0,21.0,0,0.75,25.8'],
];
for (const [tag, cam] of shots) {
  await page.goto(`http://localhost:3100/?static=1&t=29.1&cam=${cam}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4500));
  await page.screenshot({ path: `/tmp/shots/${tag}.jpg`, quality: 86, type: 'jpeg' });
}
await b.close();
