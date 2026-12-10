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
    if (o.geometry.type === 'SphereGeometry' && o.geometry.boundingSphere?.radius > 1000) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    if (bb.max.x > -45 && bb.min.x < 3 && bb.max.z > 8 && bb.min.z < 17 && bb.max.y < 20) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      const mat = ms.map(m => {
        let s = m.color ? m.color.getHexString() : '?';
        if (m.map) s = 'TEX(' + (m.map.image?.width || '?') + ')';
        if (m.transparent) s += ',T';
        return s;
      }).join('|');
      res.push(`${o.geometry.type} y[${bb.min.y.toFixed(2)}..${bb.max.y.toFixed(2)}] x[${bb.min.x.toFixed(1)}..${bb.max.x.toFixed(1)}] z[${bb.min.z.toFixed(1)}..${bb.max.z.toFixed(1)}] ${mat}`);
    }
  });
  return res;
});
out.forEach(l => console.log(l));
await browser.close();
