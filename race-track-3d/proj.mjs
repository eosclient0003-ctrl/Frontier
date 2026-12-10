import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
const info = await page.evaluate(() => {
  const { camera, controls, THREE } = window.__view;
  const pts = {
    hairpin: [-45.7, 5, -22.4],
    hex: [29.3, 5, -4.2],
    t1: [-40.2, 5, 27],
    straightMid: [0, 5, -24.3],
    target: [0, 0, -2],
  };
  const out = { cam: camera.position.toArray(), tgt: controls.target.toArray(), aspect: camera.aspect, proj: {} };
  for (const [k, p] of Object.entries(pts)) {
    const v = new THREE.Vector3(...p).project(camera);
    out.proj[k] = [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)];
  }
  return out;
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
