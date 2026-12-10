import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 5000));
const res = await page.evaluate(async () => {
  let blobSize = 0, fname = '';
  const orig = URL.createObjectURL;
  URL.createObjectURL = (b) => { blobSize = b.size; return orig.call(URL, b); };
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { fname = this.download; };
  const btn = document.getElementById('btnExport');
  btn.click();
  // poll up to 30s
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (blobSize > 0) break;
  }
  URL.createObjectURL = orig;
  HTMLAnchorElement.prototype.click = origClick;
  return { blobSize, fname, btnText: btn.textContent.trim() };
});
console.log('GLB:', JSON.stringify(res));
console.log('ERRORS:', errs.length ? errs : 'none');
await browser.close();
