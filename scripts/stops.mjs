import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog'] });
const page = await b.newPage();
await page.setViewport({ width: 640, height: 420 });
await page.goto('http://localhost:3100/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 4000));
const d = await page.evaluate(() => { const x = window.__path(8); return { stops: x.stops, rooms: x.rooms }; });
await b.close();
console.log('ROOMS', JSON.stringify(d.rooms));
d.stops.forEach((s, i) => console.log(i, s.of, 'pos', s.pos.map(n=>n.toFixed(2)).join(','), 'look', s.look.map(n=>n.toFixed(2)).join(','), 'aim', s.aim));
