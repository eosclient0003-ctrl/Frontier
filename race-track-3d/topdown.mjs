import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 5000));
await page.evaluate(() => {
  const { camera, controls } = window.__view;
  camera.position.set(0, 260, 0.01);
  controls.target.set(0, 0, 0);
  controls.update();
});
await new Promise(r => setTimeout(r, 3000));
const chk = await page.evaluate(() => window.__view.camera.position.toArray().map(n => +n.toFixed(1)));
console.log('CAM:', JSON.stringify(chk));
await page.screenshot({ path: 'test-topdown.png' });
await browser.close();
