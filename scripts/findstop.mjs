import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog'] });
const page = await b.newPage();
await page.setViewport({ width: 640, height: 420 });
await page.goto('http://localhost:3100/?static=1&dbg=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise(r => setTimeout(r, 4000));
const d = await page.evaluate(() => { const x = window.__path(8); return { keys: x.keys, rooms: x.rooms }; });
await b.close();
const baths = d.rooms.filter(r => r.kind === 'bath');
console.log('bath rooms', JSON.stringify(baths));
const seen = new Set();
for (const k of d.keys) {
  const [x, , z] = k.pos;
  if (!baths.some(r => x >= r.x0 - 0.1 && x <= r.x1 + 0.1 && z >= r.z0 - 0.1 && z <= r.z1 + 0.1)) continue;
  const key = k.p.toFixed(3) + '|' + x.toFixed(2) + '|' + z.toFixed(2);
  if (seen.has(key)) continue;
  seen.add(key);
  console.log('p=' + k.p.toFixed(3), 'pos', x.toFixed(2), z.toFixed(2), '-> look', k.look[0].toFixed(2), k.look[2].toFixed(2));
}
