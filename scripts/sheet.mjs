// One frame per browser: under software GL a second screenshot in the same
// page crashes the GPU process, so each frame gets its own browser.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'walk';
const ps = (process.argv[4] || '0.72,0.80,0.88,0.95').split(',').map(Number);
const W = +(process.argv[5] || 960), H = +(process.argv[6] || 640);
const args = ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'];
let i = 0;
for (const p of ps) {
  i++;
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args });
  const page = await b.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  try {
    await page.goto(base + '/?static=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await new Promise(r => setTimeout(r, 3500));
    await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * pp)); }, p);
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: `/workspace/perf-out/${tag}-${String(i).padStart(2,'0')}.jpg`, type: 'jpeg', quality: 82, timeout: 0 });
    console.log('shot', i, p);
  } catch (e) { console.log('fail', i, p, String(e).slice(0, 70)); }
  await b.close();
}
