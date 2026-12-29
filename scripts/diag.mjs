import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3100/?static=1', { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 6000));
const info = await page.evaluate(() => {
  const h1 = document.querySelector('h1');
  const line = document.querySelector('[data-hero-line]');
  const mask = line?.parentElement;
  const cs = (el) => el ? getComputedStyle(el) : null;
  return {
    fontsAnton: document.fonts.check('700 100px Anton'),
    families: cs(h1)?.fontFamily,
    h1LineHeight: cs(h1)?.lineHeight,
    h1FontSize: cs(h1)?.fontSize,
    maskH: mask?.getBoundingClientRect().height,
    lineH: line?.getBoundingClientRect().height,
    lineTransform: cs(line)?.transform,
    maskOverflow: cs(mask)?.overflow,
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
