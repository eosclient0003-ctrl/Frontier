import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
await page.screenshot({ path: 'test-home.png' });
// also test GLB export end-to-end
const glb = await page.evaluate(async () => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Export'));
  if (!btn) return 'no-button';
  let url = null;
  const orig = URL.createObjectURL;
  URL.createObjectURL = (blob) => { url = blob; return orig.call(URL, blob); };
  btn.click();
  await new Promise(r => setTimeout(r, 3000));
  URL.createObjectURL = orig;
  if (!url) return 'no-blob';
  return { size: url.size, type: url.type };
});
console.log('GLB export:', JSON.stringify(glb));
console.log('ERRORS:', errs.length ? errs : 'none');
await browser.close();
