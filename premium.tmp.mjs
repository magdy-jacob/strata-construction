import puppeteer from 'puppeteer-core';
const [,, level = '1', premium = '1'] = process.argv;
const WALK_FROM = 0.66, WALK_TO = 0.962, HOLD = 1.15, MOVE = 0.85;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 });
  const url = `http://localhost:3100/?static=1&premium=${premium}`;
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('canvas', { timeout: 60000 });
  await new Promise(r => setTimeout(r, 4000));
  await p.evaluate(() => { const max = document.documentElement.scrollHeight - innerHeight; window.scrollTo(0, Math.round(max * 0.60)); });
  await new Promise(r => setTimeout(r, 500));
  await p.evaluate((lv) => { const el = document.querySelector(`[aria-label="Walk level ${lv}"]`); if (el) el.click(); }, Number(level));
  await new Promise(r => setTimeout(r, 200));
  const unit = (WALK_TO - WALK_FROM) / (HOLD + 7 * (MOVE + HOLD));
  const target = WALK_FROM + HOLD * unit + 0.5 * unit;
  await p.evaluate((f) => { const max = document.documentElement.scrollHeight - innerHeight; window.scrollTo(0, Math.round(max * f)); }, target);
  await new Promise(r => setTimeout(r, 1200));
  const fps = await p.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(Math.round(n / ((performance.now() - t0) / 1000))); };
    requestAnimationFrame(tick);
  }));
  await p.evaluate(() => {
    for (const e of document.querySelectorAll('div')) {
      const r = e.getBoundingClientRect();
      if (r.right > innerWidth - 40 && r.top < 200 && r.width < 320 && r.height < 160) e.style.visibility = 'hidden';
    }
  });
  await new Promise(r => setTimeout(r, 200));
  await p.screenshot({ path: `/downloads/strata-r6/lv1-${premium === '1' ? 'new' : 'old'}.jpg`, type: 'jpeg', quality: 88 });
  console.log('fps', fps, 'shot', `/downloads/strata-r6/lv1-${premium === '1' ? 'new' : 'old'}.jpg`);
} finally { await b.close(); }
