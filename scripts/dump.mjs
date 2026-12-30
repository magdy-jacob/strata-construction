import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog'] });
const page = await b.newPage();
await page.setViewport({ width: 640, height: 420 });
await page.goto('http://localhost:3100/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 4000));
const d = await page.evaluate(() => { const x = window.__path(8); return { keys: x.keys, rooms: x.rooms }; });
await b.close();
const out = [];
for (const k of d.keys) if (k.p > 0.88 && k.p < 0.95) out.push([k.p.toFixed(3), k.pos[0].toFixed(2), k.pos[2].toFixed(2), k.look[0].toFixed(2), k.look[2].toFixed(2), k.of || '']);
const seen = new Set();
for (const o of out) { const key = o[0] + o[1] + o[2]; if (seen.has(key)) continue; seen.add(key); console.log(o.join(' ')); }
