import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 4000));
const out = await page.evaluate(() => {
  const { scene, THREE } = window.__view;
  const res = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    // spine corridor: x [-45, 3], z [8, 17], any y
    if (bb.max.x > -45 && bb.min.x < 3 && bb.max.z > 8 && bb.min.z < 17) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      res.push({
        geo: o.geometry.type,
        bb: [bb.min.x.toFixed(1), bb.min.y.toFixed(2), bb.min.z.toFixed(1), bb.max.x.toFixed(1), bb.max.y.toFixed(2), bb.max.z.toFixed(1)],
        mat: ms.map(m => (m.map ? 'map:' + (m.map.image ? m.map.image.width : '?') : '') + '#' + (m.color ? m.color.getHexString() : '') + (m.transparent ? '/T' : '')).join(','),
      });
    }
  });
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
