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
for (const id of [
  "viewport", "topBar", "leftOutliner", "rightInspector",
  "vertexList", "bunkerList", "bunkerAddBtns", "tankAddBtns", "cornerModeSelect",
  "wallSystemSelect", "pathModeBtns", "gateStyleSelect", "rngGateOpen", "rngCitadelH",
  "statsGrid", "exportGlbBtn", "chkHandles"
]) {
  if (!html.includes(`id="${id}"`)) throw new Error(`Missing DOM id="${id}"`);
}

const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!match) throw new Error("Missing <script type=\"module\"> in index.html");

const noop = () => {};
const makeEl = () => ({
  style: {}, classList: { toggle: noop, add: noop, remove: noop },
  addEventListener: noop, querySelectorAll: () => [],
  appendChild: noop, innerHTML: "", textContent: "", value: "1.10", disabled: false,
  getContext: () => ({
    fillRect: noop, clearRect: noop, strokeRect: noop, fillText: noop,
    beginPath: noop, closePath: noop, arc: noop, fill: noop, moveTo: noop, lineTo: noop, stroke: noop,
    save: noop, restore: noop, translate: noop, rotate: noop,
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: ""
  }),
  width: 256, height: 256
});

globalThis.window = { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: noop };
globalThis.document = { getElementById: () => makeEl(), createElement: () => makeEl(), querySelectorAll: () => [] };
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
  const { PRESETS, loadPreset, fortGroup, solveAndBuildFortification, cfg } = mod;

  const testCases = [
    ...Object.keys(PRESETS).map((k) => ({ name: `preset:${k}`, run: () => loadPreset(k) })),
    {
      name: "self-intersect-bowtie",
      run: () => {
        loadPreset("reference");
        mod.vertices.splice(0, mod.vertices.length,
          { x: -12, z: -8, mode: "auto" },
          { x: 12, z: 8, mode: "auto" },
          { x: 12, z: -8, mode: "flak" },
          { x: -12, z: 8, mode: "auto" }
        );
        solveAndBuildFortification();
      }
    },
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
      name: "hybrid-spline-twintower",
      run: () => {
        loadPreset("citadel");
        cfg.wallSystem = "hybrid";
        cfg.pathMode = "spline";
        cfg.gateStyle = "twin_tower";
        cfg.gateOpen = 45;
        solveAndBuildFortification();
      }
    },
    {
      name: "fortress-polyline-gantry",
      run: () => {
        loadPreset("citadel");
        cfg.wallSystem = "fortress";
        cfg.pathMode = "polyline";
        cfg.gateStyle = "gantry_arch";
        cfg.gateOpen = 60;
        solveAndBuildFortification();
      }
    },
    {
      name: "fortress-spline-slopedwing",
      run: () => {
        loadPreset("citadel");
        cfg.wallSystem = "fortress";
        cfg.pathMode = "spline";
        cfg.gateStyle = "sloped_wing";
        cfg.gateOpen = 80;
        solveAndBuildFortification();
      }
    }
  ];

  for (const tc of testCases) {
    tc.run();
    fortGroup.updateMatrixWorld(true);
    let meshCount = 0;
    let badVerts = 0;
    let invertedGlacis = 0;
    let corners = 0;
    let crossroads = 0;
    let turrets = 0;
    let turretClearFail = 0;
    let eagles = 0;
    let bunkersFound = new Set();
    let skulls = 0;
    let radar = 0;
    let quadTurret = 0;
    let wallRuns = 0;
    let watchtowers = 0;
    let gatehouses = 0;
    let tanksFound = new Set();

    fortGroup.traverse((o) => {
      if (o.name === "Corner_Bastion_Junction") corners++;
      if (o.name === "Crossroads_Junction") crossroads++;
      if (o.name === "Imperial_Aquila_Relief") eagles++;
      if (o.name === "Fortress_Wall_Segment") wallRuns++;
      if (o.name === "Fortress_Watchtower") watchtowers++;
      if (o.name === "Fortress_Blast_Gatehouse") gatehouses++;
      if (["Tiered_Pillbox_Bunker", "Buttressed_Bunker", "AA_Radar_Emplacement", "Infantry_Command_Bunker", "Sentinel_Defense_Turret"].includes(o.name)) {
        bunkersFound.add(o.name);
      }
      if (["Tank_Crimson_Interceptor", "Tank_Vanguard_MBT", "Tank_Stealth_Wedge", "Tank_Rail_Striker"].includes(o.name)) {
        tanksFound.add(o.name);
      }
      if (o.name === "Skull_Medallion") skulls++;
      if (o.name === "Radar_Dish_Array") radar++;
      if (o.name === "Twin_Linked_Quad_Turret") quadTurret++;
      if (o.name === "Twin_Autocannon_Emplacement") {
        turrets++;
        const cradle = o.children.find((c) => c.type === "Group");
        if (!cradle || (o.position.y + cradle.position.y) < (cfg.wallH - 0.48 + 0.15)) {
          turretClearFail++;
        }
      }
      if (!o.isMesh || !o.geometry) return;
      meshCount++;
      const g = o.geometry;
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) badVerts++;
      }
      if (norm && (o.name.includes("Glacis") || o.name.includes("TopDeck") || o.name.includes("StepTop"))) {
        for (let i = 0; i < norm.count; i++) {
          if (norm.getY(i) <= 0.08) invertedGlacis++;
        }
      }
    });

    if (badVerts > 0) throw new Error(`${tc.name}: badVerts=${badVerts}`);
    if (invertedGlacis > 0) throw new Error(`${tc.name}: invertedGlacis=${invertedGlacis}`);
    if (turretClearFail > 0) throw new Error(`${tc.name}: turretClearFail=${turretClearFail}`);
    if (tc.name.includes("crossroads") || tc.name.includes("bowtie")) {
      if (crossroads < 1) throw new Error(`${tc.name}: expected crossroads junction >= 1, got ${crossroads}`);
    }
    if (tc.name === "preset:fortress") {
      if (bunkersFound.size !== 5 || skulls < 8 || radar < 1 || quadTurret < 1) {
        throw new Error(`fortress missing bunkers/turret/details: bunkers=${[...bunkersFound].join(",")}, skulls=${skulls}, radar=${radar}, quad=${quadTurret}`);
      }
    }
    if (tc.name === "preset:armored") {
      if (tanksFound.size !== 4) {
        throw new Error(`armored missing tanks: found=${[...tanksFound].join(",")}`);
      }
    }
    if (tc.name === "preset:citadel" || tc.name.startsWith("fortress-") || tc.name.startsWith("hybrid-")) {
      if (wallRuns < 4 || watchtowers < 2 || gatehouses !== 1 || !bunkersFound.has("Sentinel_Defense_Turret")) {
        throw new Error(`${tc.name}: missing citadel structures (walls=${wallRuns}, towers=${watchtowers}, gates=${gatehouses}, bunkers=${[...bunkersFound].join(",")})`);
      }
    }
    console.log(`[OK] ${tc.name.padEnd(28)} | meshes=${meshCount} | walls=${wallRuns} | towers=${watchtowers} | gates=${gatehouses} | bunkers=${bunkersFound.size} | tanks=${tanksFound.size} | inverted=0`);
  }
  console.log("ALL PLANAR INTERSECTING FORTIFICATION TESTS PASSED!");
} finally {
  fs.rmSync(modPath, { force: true });
}
