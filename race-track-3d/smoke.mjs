// Headless smoke test: load the scene, capture console/errors, take screenshots.
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const errors = [];
const logs = [];

const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(),
  headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
page.on('console', (m) => {
  const t = m.type();
  const txt = m.text();
  logs.push(`[${t}] ${txt}`);
  if (t === 'error' || t === 'warning') errors.push(`console.${t}: ${txt}`);
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errors.push('reqfail: ' + r.url() + ' ' + (r.failure()?.errorText || '')));

await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise((r) => setTimeout(r, 6000));

// was the loading overlay hidden (first frame rendered)?
const state = await page.evaluate(() => ({
  loadingHidden: document.getElementById('loading')?.classList.contains('hide'),
  canvases: document.querySelectorAll('canvas').length,
  title: document.title,
}));
console.log('STATE:', JSON.stringify(state));

await page.screenshot({ path: 'smoke-1-overview.png' });

// move the camera closer via exported controls? just use the reset + zoom by wheel
await page.mouse.move(720, 450);
for (let i = 0; i < 6; i++) { await page.mouse.wheel({ deltaY: -240 }); await new Promise(r => setTimeout(r, 120)); }
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: 'smoke-2-zoom.png' });

// test sun slider + export button wiring (export downloads a file — just click and watch for errors)
const btnOk = await page.evaluate(() => {
  const s = document.getElementById('sun');
  s.value = -60; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change'));
  return !!document.getElementById('btnExport');
});
console.log('UI_OK:', btnOk);
await new Promise((r) => setTimeout(r, 1200));
await page.screenshot({ path: 'smoke-3-sun.png' });

console.log('--- LOGS (last 30) ---');
console.log(logs.slice(-30).join('\n'));
console.log('--- ERRORS ---');
console.log(errors.length ? errors.join('\n') : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
