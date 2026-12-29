import puppeteer from 'puppeteer-core';
const shots = [["edge-wide","78,44,96,0,32,0"],["edge-mid","-96,30,120,0,20,0"],["edge-low","-6,6,52,0,14,0"]];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await page.setViewport({ width: 1440, height: 900 });
for (const [tag, cam] of shots) {
  await page.goto(`http://localhost:3100/?static=1&cam=${cam}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4500));
  await page.screenshot({ path: `/tmp/shots/${tag}.jpg`, quality: 80, type: 'jpeg' });
}
console.log(JSON.stringify(errs.slice(0,4)));
await browser.close();
