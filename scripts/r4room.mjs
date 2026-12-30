// Stand in a room's doorway and look at the furniture wall: node scripts/r4room.mjs <base> <tag> <kind> [fov]
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3100';
const tag = process.argv[3] || 'room';
const kind = process.argv[4] || 'bedroom';
const fov = +(process.argv[5] || 58);
const floor = 8;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: 1100, height: 700, deviceScaleFactor: 1 });
await page.goto(`${base}/?static=1&dbg=1&noload=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 4000));
const room = await page.evaluate((f, k) => window.__path(f).rooms.find((r) => r.kind === k), floor, kind);
if (!room) { console.log('no room', kind); await browser.close(); process.exit(1); }
const y0 = floor * 3.2;
const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
let ex = cx, ez = cz;
const inset = 0.75;
if (room.door === 'front') ez = room.z1 - inset;
else if (room.door === 'back') ez = room.z0 + inset;
else if (room.door === 'left') ex = room.x0 + inset;
else ex = room.x1 - inset;
let ax = cx, az = cz;
if (room.face === 'front') az = room.z1 - 0.5;
else if (room.face === 'back') az = room.z0 + 0.5;
else if (room.face === 'left') ax = room.x0 + 0.5;
else ax = room.x1 - 0.5;
const eye = `${ex.toFixed(2)},${(y0 + 1.55).toFixed(2)},${ez.toFixed(2)}`;
const at = `${ax.toFixed(2)},${(y0 + 0.85).toFixed(2)},${az.toFixed(2)}`;
await page.goto(`${base}/?static=1&dbg=1&noload=1&eye=${eye}&at=${at}&fov=${fov}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate(() => { const h = document.documentElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.round(h * 0.87)); });
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: `/workspace/perf-out/${tag}.jpg`, type: 'jpeg', quality: 88, timeout: 0 });
console.log('shot', tag, JSON.stringify(room), eye, at, JSON.stringify(errs.slice(0, 3)));
await browser.close();
