import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
page.on('console', m => console.log('CON:', m.type(), m.text().slice(0, 120)));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
const state = await page.evaluate(() => ({
  sun: document.getElementById('sun').value,
  sunTxt: document.getElementById('sunVal').textContent,
  cam: window.__view.camera.position.toArray().map(n => +n.toFixed(1)),
  frames: window.__frames || 'n/a',
  url: location.href,
}));
console.log('STATE:', JSON.stringify(state));
await page.screenshot({ path: 'final-home.png' });
await browser.close();
