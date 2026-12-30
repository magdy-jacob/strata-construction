import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const ps = (process.argv[3] || '0.66,0.69,0.72,0.75,0.78').split(',').map(Number);
const args = ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args });
const page = await b.newPage();
await page.setViewport({ width: 640, height: 420 });
await page.goto(base + '/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 4000));
for (const p of ps) {
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * pp)); }, p);
  await new Promise(r => setTimeout(r, 2200));
  const cam = await page.evaluate(() => window.__cam());
  console.log(p, cam.floor, cam.pos.map((v) => +v.toFixed(2)).join(','), '|', cam.look.map((v) => +v.toFixed(2)).join(','), 'fov', cam.fov);
}
await b.close();
