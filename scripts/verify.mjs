// One frame at a given scroll position (or camera preset), at a viewport small
// enough for software GL to finish a frame.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const shots = JSON.parse(process.argv[3] || '[]'); // [{q:'?hero=1', p:0, name:'hero'}]
const W = +(process.argv[4] || 1280), H = +(process.argv[5] || 800);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox'] });
const page = await b.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
for (const s of shots) {
  await page.goto(base + '/?static=1' + (s.q || ''), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await new Promise(r => setTimeout(r, 3000));
  if (s.p) {
    await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * pp)); }, s.p);
  }
  await new Promise(r => setTimeout(r, s.wait || 6000));
  await page.screenshot({ path: `/workspace/perf-out/${s.name}.jpg`, type: 'jpeg', quality: 82, timeout: 0 });
  console.log('shot', s.name);
}
console.log('ERRS', JSON.stringify(errs.slice(0, 5)));
await b.close();
