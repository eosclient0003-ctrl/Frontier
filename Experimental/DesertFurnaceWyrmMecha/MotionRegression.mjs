// Motion-analysis harness for the Desert Furnace Wyrm Pack vs Racing Convoy:
// runs the REAL module headless and measures per-frame snapping, immutable
// underground route following, zero air floating, self/pack collision,
// path kinks, predatory tactics, and car eating/crushing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

let seed = Number(process.env.SEED || 1) >>> 0;
Math.random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
const HTML_PATH = fileURLToPath(new URL("./DesertFurnaceWyrmMecha.html", import.meta.url));
const html = fs.readFileSync(HTML_PATH, "utf8");

const b64 = html.match(/<script id="three-b64" type="text\/plain">([\s\S]*?)<\/script>/)[1];
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wyrm-test-"));
process.on("exit", () => fs.rmSync(tempDir, { recursive: true, force: true }));
const threePath = path.join(tempDir, "three.mjs");
fs.writeFileSync(threePath, Buffer.from(b64, "base64").toString("utf8"));
const THREE = await import(new URL(`file://${threePath}`).href);

function makeEl(id) {
  const t = {
    id, textContent: "", innerHTML: "", value: "0.56", hidden: false,
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {}, remove() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1600, height: 900 }; },
    after() {}, focus() {}, click() {}, setAttribute() {}, getAttribute() { return null; },
  };
  return new Proxy(t, {
    get(tt, p) { return p in tt ? tt[p] : undefined; },
    set(tt, p, v) { tt[p] = v; return true; },
  });
}
function makeCanvas() {
  const ctxT = {
    canvas: null,
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    measureText: () => ({ width: 0 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData() {},
  };
  const ctx = new Proxy(ctxT, {
    get(tt, p) {
      if (p in tt) return tt[p];
      if (typeof p === "symbol") return undefined;
      return () => {};
    },
    set(tt, p, v) { tt[p] = v; return true; },
  });
  return { width: 0, height: 0, style: {}, getContext: () => ctx, toDataURL: () => "", addEventListener() {} };
}
const elCache = new Map();
const documentStub = {
  getElementById(id) { if (!elCache.has(id)) elCache.set(id, makeEl(id)); return elCache.get(id); },
  createElement(tag) { return tag === "canvas" ? makeCanvas() : makeEl("dyn-" + tag); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {}, removeEventListener() {},
  body: makeEl("body"), documentElement: makeEl("html"),
  currentScript: { after() {} }, hidden: false,
};
let rafCb = null;
const rafStub = (cb) => { rafCb = cb; return 0; };
const windowStub = {
  innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
  addEventListener() {}, removeEventListener() {},
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: rafStub, cancelAnimationFrame() {},
  location: { href: "http://localhost:8091/", origin: "http://localhost:8091" },
};
class WebGLRendererStub {
  constructor() {
    this.domElement = makeCanvas();
    this.shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false, type: 1 };
    this.info = { memory: { geometries: 0, textures: 0 }, render: { calls: 0, triangles: 0 } };
    this.capabilities = { maxAnisotropy: 4, maxTextureSize: 4096, precision: "highp" };
    this.outputColorSpace = "srgb"; this.toneMapping = 0; this.toneMappingExposure = 1;
    this.autoClear = true;
    this.xr = { enabled: false, addEventListener() {}, removeEventListener() {} };
    this.domElement.style = {};
  }
  setPixelRatio() {} setSize() {} setAnimationLoop() {} dispose() {}
  setRenderTarget() {} getRenderTarget() { return null; } readRenderTargetPixels() {}
  getContext() { return null; } forceContextLoss() {}
  render(scene) { if (scene && scene.updateMatrixWorld) scene.updateMatrixWorld(true); }
}

let code = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
code = code.replace(/^import .*$/gm, "");
code += `
;return { scene, camera, wyrm, wyrms, cars, simConfig, duneElevation, VERTEBRAE_COUNT,
  slideDecals,
  trailIdxFromNewest: (w, off) => trailIdxFromNewest(w, off),
  getState: () => ({
    tactic: wyrm.tactic, subPhase: wyrm.subPhase, simTime,
    carsCrushed: simConfig.carsCrushed, wyrmCount: simConfig.wyrmCount
  }) };`;

const T = Object.assign({}, THREE);
T.WebGLRenderer = WebGLRendererStub;
T.PMREMGenerator = undefined;

const app = new Function("THREE", "document", "window", "requestAnimationFrame", code)(
  T, documentStub, windowStub, rafStub
);

if (process.env.SPEED) app.simConfig.speed = Number(process.env.SPEED);

const activeWyrms = app.wyrms.slice(0, app.simConfig.wyrmCount);
const allSpawnedUnderground = activeWyrms.every((w) => w.nodes[0].y < app.duneElevation(w.nodes[0].x, w.nodes[0].z) - 5.0);
const prevNodes = activeWyrms.map((w) => w.nodes.map((n) => n.clone()));
const DT = 1 / 60;
let vt = performance.now();

function stepOnce() {
  vt += DT * 1000;
  const cb = rafCb; rafCb = null;
  if (!cb) return false;
  cb(vt);
  return true;
}

// Warmup
for (let i = 0; i < 60; i++) if (!stepOnce()) throw new Error("no raf");
for (let wi = 0; wi < activeWyrms.length; wi++) {
  for (let k = 0; k < activeWyrms[wi].vertCount; k++) {
    prevNodes[wi][k].copy(activeWyrms[wi].nodes[k]);
  }
}

const FRAMES = Number(process.env.FRAMES || 7200);
const metrics = {
  maxSnap: 0, maxSnapInfo: "-", snapFrames: 0,
  minCollRatio: Infinity, minCollPair: "-",
  minInterCollRatio: Infinity, minInterCollPair: "-",
  maxLampTilt: 0,
  maxKinkDeg: 0,
  maxSlitherClearance: -Infinity,
  maxNonSkyClearance: -Infinity,
  maxGlobalClearance: -Infinity,
  minGlobalClearance: Infinity,
  headTravelTotal: 0,
  burrowEntries: 0,
  maxRouteMutation: 0,
  tacticsSeen: new Set(),
  subPhasesSeen: new Set(),
};

// Track trail point immutability at recorded arc indices
const recordedPoints = activeWyrms.map(() => new Map());
const prevUnder = activeWyrms.map((w) => w.nodes[0].y < app.duneElevation(w.nodes[0].x, w.nodes[0].z));

for (let f = 0; f < FRAMES; f++) {
  if (!stepOnce()) break;

  for (let wi = 0; wi < activeWyrms.length; wi++) {
    const w = activeWyrms[wi];
    const h = w.nodes[0];
    const gy = app.duneElevation(h.x, h.z);
    const clr = h.y - gy;

    metrics.tacticsSeen.add(w.tactic);
    metrics.subPhasesSeen.add(`${w.tactic}:${w.subPhase}`);

    if (clr > metrics.maxGlobalClearance) metrics.maxGlobalClearance = clr;
    if (clr < metrics.minGlobalClearance) metrics.minGlobalClearance = clr;
    if (w.tactic !== "sky_strike" && clr > metrics.maxNonSkyClearance) metrics.maxNonSkyClearance = clr;
    if (w.tactic === "slither" && w.subPhase === "patrol") {
      if (clr > metrics.maxSlitherClearance) metrics.maxSlitherClearance = clr;
    }

    const isUnder = clr < -1.0;
    if (isUnder && !prevUnder[wi]) metrics.burrowEntries++;
    prevUnder[wi] = isUnder;

    // 1) Snap detector across all vertebrae
    let frameMax = 0, frameK = -1;
    for (let k = 0; k < w.vertCount; k++) {
      const d = w.nodes[k].distanceTo(prevNodes[wi][k]);
      if (k === 0) metrics.headTravelTotal += d;
      if (d > frameMax) { frameMax = d; frameK = k; }
      prevNodes[wi][k].copy(w.nodes[k]);
    }
    if (frameMax > 1.8) {
      metrics.snapFrames++;
      if (frameMax > metrics.maxSnap) {
        metrics.maxSnap = frameMax;
        metrics.maxSnapInfo = `w${wi}/k${frameK}@f${f}`;
      }
    }

    // 2) Trail immutability check (buried trail entries must NEVER shift once recorded!)
    if ((f & 7) === 0 && w.trailCount > 10) {
      const map = recordedPoints[wi];
      for (let off = 2; off < Math.min(w.trailCount, 400); off += 25) {
        const idx = app.trailIdxFromNewest(w, off);
        const sKey = w.trailS[idx].toFixed(3);
        const cur = [w.trailX[idx], w.trailY[idx], w.trailZ[idx]];
        const prev = map.get(sKey);
        if (prev) {
          const mut = Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
          if (mut > metrics.maxRouteMutation) metrics.maxRouteMutation = mut;
        } else {
          map.set(sKey, cur);
        }
      }
      if (map.size > 2000) map.clear();
    }

    // 3) Self-collision + Inter-wyrm collision + Headlight fixed orientation check
    const qL = w.headRig.spitLampLeft.pod.quaternion;
    const qR = w.headRig.spitLampRight.pod.quaternion;
    const tilt = Math.max(Math.abs(qL.x) + Math.abs(qL.y) + Math.abs(qL.z), Math.abs(qR.x) + Math.abs(qR.y) + Math.abs(qR.z));
    if (tilt > metrics.maxLampTilt) metrics.maxLampTilt = tilt;

    if ((f & 7) === (wi & 7)) {
      for (let i = 0; i < w.vertCount; i += 6) {
        for (let j = i + 26; j < w.vertCount; j += 6) {
          const d = w.nodes[i].distanceTo(w.nodes[j]);
          const ratio = d / ((w.radii[i] + w.radii[j]) * 1.12);
          if (ratio < metrics.minCollRatio) {
            metrics.minCollRatio = ratio;
            metrics.minCollPair = `w${wi}:${i}/${j}`;
          }
        }
      }
      for (let wj = wi + 1; wj < activeWyrms.length; wj++) {
        const other = activeWyrms[wj];
        for (let i = 0; i < w.vertCount; i += 8) {
          for (let j = 0; j < other.vertCount; j += 8) {
            const d = w.nodes[i].distanceTo(other.nodes[j]);
            const ratio = d / ((w.radii[i] + other.radii[j]) * 1.05);
            if (ratio < metrics.minInterCollRatio) {
              metrics.minInterCollRatio = ratio;
              metrics.minInterCollPair = `w${wi}:${i}/w${wj}:${j}@f${f}`;
            }
          }
        }
      }
    }

    // 4) Path kink check
    if ((f & 3) === 0 && w.trailCount > 90) {
      let maxAng = 0;
      for (let off = 4; off < 80; off++) {
        const a = app.trailIdxFromNewest(w, off + 1);
        const b = app.trailIdxFromNewest(w, off);
        const c = app.trailIdxFromNewest(w, off - 1);
        const u = [w.trailX[b] - w.trailX[a], w.trailY[b] - w.trailY[a], w.trailZ[b] - w.trailZ[a]];
        const v = [w.trailX[c] - w.trailX[b], w.trailY[c] - w.trailY[b], w.trailZ[c] - w.trailZ[b]];
        const lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
        if (lu < 1e-6 || lv < 1e-6) continue;
        const dot = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
        const ang = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
        if (ang > maxAng) maxAng = ang;
      }
      if (maxAng > metrics.maxKinkDeg) metrics.maxKinkDeg = maxAng;
    }
  }
}

const activeDecals = app.slideDecals ? app.slideDecals.filter((d) => d.life > 0).length : 0;
const packLenMeters = activeWyrms.reduce((acc, w) => acc + w.totalLength, 0);

console.log("=== PACK MOTION METRICS (", FRAMES, "frames /", (FRAMES / 60).toFixed(0), "s ) ===");
console.log(`WYRM PACK:     ${activeWyrms.length} active wyrms (${packLenMeters.toFixed(0)}m total) | total head travel ${metrics.headTravelTotal.toFixed(1)}m`);
console.log(`SNAP:          ${metrics.snapFrames} frames >1.8m | worst ${metrics.maxSnap.toFixed(2)}m (${metrics.maxSnapInfo})`);
console.log(`ROUTE DRIFT:   max buried trail mutation ${metrics.maxRouteMutation.toFixed(5)}m`);
console.log(`NO FLOATING:   slither max ${metrics.maxSlitherClearance.toFixed(1)}m | non-sky max ${metrics.maxNonSkyClearance.toFixed(1)}m | sky/global [${metrics.minGlobalClearance.toFixed(1)}m .. +${metrics.maxGlobalClearance.toFixed(1)}m]`);
console.log(`COLLISION:     self min ${metrics.minCollRatio.toFixed(3)} (${metrics.minCollPair}) | inter-wyrm min ${metrics.minInterCollRatio.toFixed(3)} (${metrics.minInterCollPair})`);
console.log(`SPAWN & LAMPS: undergroundSpawn=${allSpawnedUnderground} | maxHeadlightTilt=${metrics.maxLampTilt.toFixed(4)}`);
console.log(`TRAIL KINK:    worst angle ${metrics.maxKinkDeg.toFixed(1)} deg`);
console.log(`SLIDE DECALS:  ${activeDecals} active ground furrow decals`);
console.log(`BURROWING:     ${metrics.burrowEntries} underground entries across pack`);
console.log(`TACTICS SEEN:  ${[...metrics.tacticsSeen].join(", ")}`);
console.log(`PHASES SEEN:   ${[...metrics.subPhasesSeen].join(", ")}`);
console.log(`RACING CARS:   ${app.simConfig.carCount} active | ${app.simConfig.carsCrushed} eaten/crushed`);

const minExpectedKills = Math.max(1, Math.floor((FRAMES / 60) * app.simConfig.speed / 15));
if (
  !allSpawnedUnderground ||
  metrics.maxLampTilt > 1e-4 ||
  metrics.headTravelTotal < FRAMES * 0.5 * app.simConfig.speed ||
  metrics.snapFrames > 0 ||
  metrics.maxRouteMutation > 0.001 ||
  metrics.maxSlitherClearance > 14.0 ||
  metrics.maxNonSkyClearance > 42.0 ||
  metrics.maxGlobalClearance > 82.0 ||
  metrics.minCollRatio < 1.0 ||
  metrics.minInterCollRatio < 1.0 ||
  metrics.maxKinkDeg > 15.0 ||
  activeDecals < 10 ||
  (app.simConfig.speed >= 0.9 && metrics.burrowEntries < 4) ||
  app.simConfig.carsCrushed < minExpectedKills
) {
  throw new Error("Desert Wyrm Pack regression detected!");
}
console.log("ALL DESERT WYRM PACK REGRESSION CHECKS PASSED!");
