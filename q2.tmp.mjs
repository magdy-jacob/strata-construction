import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 1000, height: 640, deviceScaleFactor: 1 });
await p.goto('http://localhost:3100/?static=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForSelector('canvas', { timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { const max = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(max * 0.655)); });
await new Promise(r => setTimeout(r, 2500));
const dom = await p.evaluate(() => {
  const a = document.querySelector('aside');
  return { aside: !!a, opacity: a ? getComputedStyle(a).opacity : null, pe: a ? getComputedStyle(a).pointerEvents : null };
});
console.log('DOM', JSON.stringify(dom));
await p.screenshot({ path: '/downloads/strata-r4/a2-choose.jpg', type: 'jpeg', quality: 74 });
await p.evaluate(() => { const el = document.querySelector('[aria-label="Walk level 12"]'); if (el) el.click(); });
await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => { const max = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(max * 0.898)); });
await new Promise(r => setTimeout(r, 3000));
await p.screenshot({ path: '/downloads/strata-r4/d2-f12-kitchen.jpg', type: 'jpeg', quality: 74 });
console.log('done');
await b.close();
