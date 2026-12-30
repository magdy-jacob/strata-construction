// Round 4: shoot the frame at one or more named walk stops on a level.
//   node scripts/r4stop.mjs http://localhost:3100 bath:vanity,bath:door tag 1440 900 /workspace/perf-out 8
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const names = (process.argv[3] || '').split(',').filter(Boolean);
const tag = process.argv[4] || 'r4';
const W = +(process.argv[5] || 1440);
const H = +(process.argv[6] || 900);
const out = process.argv[7] || '/workspace/perf-out';
const floor = +(process.argv[8] || 8);

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--disable-gpu-sandbox',
    '--disable-gpu-watchdog',
    '--disable-gpu-process-crash-limit',
  ],
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text().slice(0, 120));
});
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto(`${base}/?static=1&dbg=1&noload=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 5000));

const path = await page.evaluate((f) => window.__path(f), floor);
console.log('stops', path.stops.map((s) => s.of).join(','));

for (const want of names) {
  const st = path.stops.find((s) => s.of === want);
  if (!st) {
    console.log('missing', want);
    continue;
  }
  let best = null;
  for (const key of path.keys) {
    const dx = key.pos[0] - st.pos[0];
    const dz = key.pos[2] - st.pos[1];
    const d = dx * dx + dz * dz;
    if (!best || d < best.d) best = { p: key.p, d };
  }
  await page.evaluate((pp) => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.round(h * pp));
  }, best.p);
  await new Promise((r) => setTimeout(r, 1800));
  const cam = await page.evaluate(() => window.__cam());
  const file = `${out}/${tag}-${want.replace(/[^a-z0-9]+/gi, '_')}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 86, timeout: 0 });
  console.log('shot', file, JSON.stringify(cam));
}
console.log('errors', JSON.stringify(errs.slice(0, 6)));
await browser.close();
