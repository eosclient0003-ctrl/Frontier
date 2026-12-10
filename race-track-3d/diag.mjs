// Close-up diagnostics of specific areas.
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(),
  headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));

async function frame(name, pos, tgt) {
  await page.evaluate(([p, t]) => {
    const { camera, controls } = window.__view;
    camera.position.set(p[0], p[1], p[2]);
    controls.target.set(t[0], t[1], t[2]);
    controls.update();
  }, [pos, tgt]);
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: name });
}

await frame('diag-1-paddock.png',  [40, 55, 65],   [-5, 5, 0]);     // paddock loop + spine
await frame('diag-2-arrows.png',   [-45, 50, 95],  [-25, 5, 25]);   // arrow islands
await frame('diag-3-straight.png', [10, 45, -75],  [-5, 5, -24]);   // main straight close
await frame('diag-4-hex.png',      [70, 45, 35],   [28, 5, -4]);    // hexagon stadium
await browser.close();
console.log('done');
