import puppeteer from 'puppeteer-core';
const url = (process.argv[2] || 'http://localhost:3100') + '?static=1';
const tag = process.argv[3] || 'x';
const p = parseFloat(process.argv[4] || '0');
const mobile = tag.startsWith('mob');
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport(mobile ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 900, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 2500));
await page.evaluate((pp) => {
  const h = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo(0, Math.round(h * pp));
}, p);
await new Promise((r) => setTimeout(r, 2200));
await page.screenshot({ path: `/tmp/shots/${tag}-${String(Math.round(p * 100)).padStart(3, '0')}.jpg`, quality: 72, type: 'jpeg' });
console.log(tag, p, JSON.stringify(errs.slice(0, 3)));
await browser.close();
