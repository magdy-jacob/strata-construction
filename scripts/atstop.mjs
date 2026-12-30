// Shoot the frame at a named walk stop: read the key list, find the stop's p,
// scroll there, screenshot. One browser per frame (software GL).
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const of = process.argv[3] || 'bath:vanity';
const tag = process.argv[4] || 'stop';
const W = +(process.argv[5] || 1000), H = +(process.argv[6] || 660);
const args = ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args });
const page = await b.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
try {
  await page.goto(base + '/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await new Promise(r => setTimeout(r, 4000));
  const k = await page.evaluate((want) => {
    const d = window.__path(8);
    const st = d.stops.find((x) => x.of === want);
    if (!st) return { stops: d.stops.map((x) => x.of) };
    let best = null;
    for (const key of d.keys) {
      const dx = key.pos[0] - st.pos[0];
      const dz = key.pos[2] - st.pos[1];
      const dist = dx * dx + dz * dz;
      if (!best || dist < best.dist) best = { p: key.p, pos: key.pos, look: key.look, dist: Math.sqrt(dist) };
    }
    return best;
  }, of);
  console.log('key', JSON.stringify(k));
  if (k.p == null) { await b.close(); process.exit(1); }
  await page.evaluate((pp) => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * pp)); }, k.p);
  await new Promise(r => setTimeout(r, 3000));
  const cam = await page.evaluate(() => window.__cam());
  console.log('cam', JSON.stringify(cam));
  await page.screenshot({ path: `/workspace/perf-out/${tag}.jpg`, type: 'jpeg', quality: 84, timeout: 0 });
  console.log('shot', tag);
} catch (e) { console.log('fail', String(e).slice(0, 90)); }
await b.close();
