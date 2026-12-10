// Macro top-down diagnostics.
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
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: name });
}

await frame('macro-1-spine.png', [-20, 45, 55], [-20, 5, 12]);   // causeway top-down
await frame('macro-2-hairpin.png', [-55, 35, -35], [-44, 5, -22]); // hairpin
await frame('macro-3-straight.png', [-5, 40, -60], [-5, 5, -24]);  // straight

// enumerate meshes near the spine to find the pink source
const near = await page.evaluate(() => {
  const { scene, THREE } = window.__view;
  const out = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    o.geometry.computeBoundingBox?.();
    const bb = o.geometry.boundingBox;
    if (!bb) return;
    const c = bb.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);
    // spine corridor: x in [-45,5], z in [7,16]
    if (c.x > -45 && c.x < 5 && c.z > 6 && c.z < 17) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      out.push({
        name: o.name || '(anon)',
        pos: [c.x.toFixed(1), c.y.toFixed(2), c.z.toFixed(1)],
        mats: mats.map((m) => m.name || m.type + (m.color ? '#' + m.color.getHexString() : '') + (m.map ? '+map' : '')),
      });
    }
  });
  return out;
});
console.log('MESHES_NEAR_SPINE:', JSON.stringify(near, null, 1));
await browser.close();
