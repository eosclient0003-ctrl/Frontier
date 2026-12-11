import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerHooks } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THREE_URL = pathToFileURL(path.resolve(__dirname, "../CityBlockStudio/Vendor/three.module.min.js")).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "three") return { url: THREE_URL, shortCircuit: true };
    if (specifier === "three/addons/OrbitControls.js" || specifier === "three/addons/GLTFExporter.js") {
      return { url: "data:text/javascript,export class OrbitControls{constructor(){this.target={set(){}}}update(){}} export class GLTFExporter{}", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
for (const id of ["viewport", "topBar", "leftOutliner", "rightInspector", "vertexList", "cornerModeSelect", "statsGrid", "exportGlbBtn"]) {
  if (!html.includes(`id="${id}"`)) throw new Error(`Missing DOM id="${id}"`);
}

const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!match) throw new Error("Missing <script type=\"module\"> in index.html");

const noop = () => {};
const makeEl = () => ({
  style: {}, classList: { toggle: noop, add: noop, remove: noop },
  addEventListener: noop, querySelectorAll: () => [],
  appendChild: noop, innerHTML: "", textContent: "", value: "1.10", disabled: false,
  getContext: () => ({ fillRect: noop, beginPath: noop, arc: noop, fill: noop, moveTo: noop, lineTo: noop, stroke: noop, fillStyle: "", strokeStyle: "", lineWidth: 1 }),
  width: 256, height: 256
});

globalThis.window = {
  devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
  addEventListener: noop
};
globalThis.document = {
  getElementById: () => makeEl(),
  createElement: () => makeEl(),
  querySelectorAll: () => []
};
globalThis.requestAnimationFrame = noop;

const injected = match[1]
  .replace(/import \* as THREE from "three";/, "")
  .replace(/import \{ OrbitControls \} from "three\/addons\/OrbitControls\.js";/, "")
  .replace(/import \{ GLTFExporter \} from "three\/addons\/GLTFExporter\.js";/, "")
  .replace(/function animate\(\)[\s\S]*$/, "export { PRESETS, loadPreset, fortGroup, cfg, vertices, solveAndBuildFortification };");

const wrapperHeader = `
import * as _THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFExporter } from "three/addons/GLTFExporter.js";
const THREE = {
  ..._THREE,
  WebGLRenderer: class {
    constructor() { this.domElement = { style:{}, addEventListener:()=>{} }; this.shadowMap = {}; }
    setPixelRatio() {} setSize() {} render() {}
  },
  PMREMGenerator: class {
    fromScene() { return { texture: new _THREE.Texture() }; }
    dispose() {}
  }
};
`;

const modPath = path.join(__dirname, ".tmp_val_fort.mjs");
fs.writeFileSync(modPath, wrapperHeader + injected);

try {
  const mod = await import(pathToFileURL(modPath).href);
  const { PRESETS, loadPreset, fortGroup, solveAndBuildFortification } = mod;

  const testCases = [
    ...Object.keys(PRESETS).map((k) => ({ name: `preset:${k}`, run: () => loadPreset(k) })),
    {
      name: "acute-35deg-right",
      run: () => {
        loadPreset("reference");
        mod.vertices.splice(0, mod.vertices.length,
          { x: -10, z: 6, mode: "auto" },
          { x: 0, z: -6, mode: "flak" },
          { x: 4, z: 7, mode: "auto" }
        );
        solveAndBuildFortification();
      }
    },
    {
      name: "obtuse-145deg-left",
      run: () => {
        loadPreset("reference");
        mod.vertices.splice(0, mod.vertices.length,
          { x: -12, z: 0, mode: "auto" },
          { x: 0, z: 0, mode: "auto" },
          { x: 10, z: -5, mode: "auto" }
        );
        solveAndBuildFortification();
      }
    }
  ];

  for (const tc of testCases) {
    tc.run();
    let meshCount = 0;
    let badVerts = 0;
    let invertedGlacis = 0;
    let corners = 0;
    let turrets = 0;
    let eagles = 0;

    fortGroup.traverse((o) => {
      if (o.name === "Corner_Bastion_Junction") corners++;
      if (o.name === "Twin_Autocannon_Emplacement") turrets++;
      if (o.name === "Imperial_Aquila_Relief") eagles++;
      if (!o.isMesh || !o.geometry) return;
      meshCount++;
      const g = o.geometry;
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) badVerts++;
      }
      if (norm && (o.name.includes("Glacis") || o.name.includes("TopDeck"))) {
        for (let i = 0; i < norm.count; i++) {
          if (norm.getY(i) <= 0.1) invertedGlacis++;
        }
      }
    });

    if (badVerts > 0) throw new Error(`${tc.name}: badVerts=${badVerts}`);
    if (invertedGlacis > 0) throw new Error(`${tc.name}: invertedGlacis normals=${invertedGlacis}`);
    if (corners === 0) throw new Error(`${tc.name}: expected corner junctions > 0`);
    console.log(`[OK] ${tc.name.padEnd(20)} | meshes=${meshCount} | corners=${corners} | turrets=${turrets} | eagles=${eagles} | invertedGlacis=0`);
  }
  console.log("ALL FORTIFICATION POLYLINE & CORNER MESH TESTS PASSED!");
} finally {
  fs.rmSync(modPath, { force: true });
}
