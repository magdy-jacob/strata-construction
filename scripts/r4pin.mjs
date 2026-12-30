// Pin the camera at a named walk stop and shoot it: node scripts/r4pin.mjs <base> <tag> <stop,stop> <W> <H> <out> <floor>
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'pin';
const names = (process.argv[4] || '').split(',').filter(Boolean);
const W = +(process.argv[5] || 1100), H = +(process.argv[6] || 700);
const out = process.argv[7] || '/workspace/perf-out';
const floor = +(process.argv[8] || 8);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto(`${base}/?static=1&dbg=1&noload=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 4500));
const stops = await page.evaluate((f) => window.__path(f).stops, floor);
console.log('stop shapes', JSON.stringify(stops.map((s) => [s.of, s.pos, s.look, s.aim])));
for (const want of names) {
  const st = stops.find((s) => s.of === want);
  if (!st) { console.log('missing', want); continue; }
  const y0 = floor * 3.2;
  const px = st.pos[0], pz = st.pos.length > 2 ? st.pos[2] : st.pos[1];
  const lx = st.look[0], lz = st.look.length > 2 ? st.look[2] : st.look[1];
  const eye = [px, +(y0 + 1.6).toFixed(2), pz].join(',');
  const at = [lx, +(y0 + (st.aim ?? 0.65)).toFixed(2), lz].join(',');
  const url = `${base}/?static=1&dbg=1&noload=1&eye=${eye}&at=${at}&fov=50`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await new Promise((r) => setTimeout(r, 3500));
  await page.evaluate(() => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * 0.87)); });
  await new Promise((r) => setTimeout(r, 2200));
  const cam = await page.evaluate(() => window.__cam());
  const file = `${out}/${tag}-${want.replace(/[^a-z0-9]+/gi, '_')}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 86, timeout: 0 });
  console.log('shot', file, JSON.stringify(cam), eye, at);
}
console.log('errors', JSON.stringify(errs.slice(0, 4)));
await browser.close();
