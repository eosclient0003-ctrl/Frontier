import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
await page.goto('http://127.0.0.1:8123/', { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise(r => setTimeout(r, 5000));
const out = await page.evaluate(() => {
  const { scene, THREE } = window.__view;
  scene.updateMatrixWorld(true);
  const res = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.geometry.type !== 'BufferGeometry') return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    // lap track: spans big x range at y~5.06-5.18
    if (bb.max.x > 40 && bb.min.x < -50 && bb.max.y > 5.1 && bb.min.y > 5.0) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const img = m.map && m.map.image;
      let px = null;
      if (img && img.getContext) {
        const c = img.getContext('2d');
        const d = c.getImageData(5, 5, 1, 1).data;      // corner: asphalt=dark, runoff=tan
        const d2 = c.getImageData(256, 8, 1, 1).data;   // near top edge line: white-ish
        px = { corner: [...d], topmid: [...d2] };
      }
      res.push({
        which: 'lap-track',
        matColor: '#' + m.color.getHexString(),
        hasMap: !!m.map,
        repeat: m.map ? [m.map.repeat.x, m.map.repeat.y] : null,
        wrap: m.map ? [m.map.wrapS, m.map.wrapT] : null,
        aniso: m.map ? m.map.anisotropy : null,
        mips: m.map ? m.map.generateMipmaps : null,
        minFilter: m.map ? m.map.minFilter : null,
        px,
      });
    }
  });
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
