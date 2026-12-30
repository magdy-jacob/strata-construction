import puppeteer from 'puppeteer-core';
const url = process.argv[2];
const args = ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args });
const page = await b.newPage();
await page.setViewport({ width: 800, height: 500 });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 6000));
const out = await page.evaluate(() => {
  if (!window.__path) return { err: 'no __path' };
  const d = window.__path(8);
  return {
    stops: d.stops.map((s) => s.of),
    keys: d.keys.map((k) => ({ p: +k.p.toFixed(3), pos: k.pos.map((v) => +v.toFixed(1)), look: k.look.map((v) => +v.toFixed(1)) })),
  };
});
console.log(JSON.stringify(out));
await b.close();
