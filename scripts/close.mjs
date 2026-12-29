import puppeteer from 'puppeteer-core';
const shots = JSON.parse(process.argv[2]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await page.setViewport({ width: 1440, height: 900 });
for (const [tag, cam, sp] of shots) {
  await page.goto(`http://localhost:3100/?static=1&cam=${cam}`, { waitUntil: 'networkidle2', timeout: 60000 });
  if (sp !== undefined) {
    await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h*pp)); }, sp);
  }
  await new Promise(r => setTimeout(r, 4500));
  await page.screenshot({ path: `/tmp/shots/${tag}.jpg`, quality: 80, type: 'jpeg' });
}
console.log(JSON.stringify(errs.slice(0,4)));
await browser.close();
