import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerHooks } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THREE_URL = pathToFileURL(path.resolve(__dirname, "../CityBlockStudio/Vendor/three.module.min.js")).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "three") {
      return { url: THREE_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

const { createAntlionWorld } = await import("./src/worlds/antlion.js");
const { createShrimpWorld } = await import("./src/worlds/shrimp.js");
const { createStagBeetleWorld } = await import("./src/worlds/stagbeetle.js");
const { createPelicanWorld } = await import("./src/worlds/pelican.js");
const { createScorpionWorld } = await import("./src/worlds/scorpion.js");

const FACTORIES = [
  createAntlionWorld,
  createShrimpWorld,
  createStagBeetleWorld,
  createPelicanWorld,
  createScorpionWorld
];

const envNames = new Set();
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
for (const id of ["viewport", "worldPills", "toggleHudBtn", "hud", "creatureTitle", "creatureSub", "envBadge", "dynamicControls", "actionBtn", "focusBtn", "flySpeedVal", "pauseBtn", "resetBtn", "camButtons", "telStatus", "telGrid", "telFps"]) {
  if (!html.includes(`id="${id}"`)) {
    throw new Error(`Missing DOM id="${id}" in index.html`);
  }
}

for (const createFn of FACTORIES) {
  const world = createFn(1);
  if (!world.meta?.id || !world.meta?.environmentName) {
    throw new Error(`Invalid world metadata for ${createFn.name}`);
  }
  envNames.add(world.meta.environmentName);

  const params = {};
  for (const c of world.meta.controls) params[c.key] = c.default;

  let maxMove = 0;
  let prevFocus = null;
  let statuses = new Set();
  let lastOut = null;
  for (let f = 0; f < 900; f++) {
    if (f === 180) world.onTriggerAction();
    const override = (f >= 400 && f < 460) ? { x: 25, y: world.heightAt(25, -20), z: -20 } : null;
    const out = world.update(1 / 60, params, override, null);
    lastOut = out;
    if (!out || !out.focus || !out.anchor || !out.status || !out.metrics?.length) {
      throw new Error(`Invalid update output in ${world.meta.id} at frame ${f}`);
    }
    statuses.add(out.status);
    for (const v of [out.focus.x, out.focus.y, out.focus.z, out.anchor.x, out.anchor.y, out.anchor.z]) {
      if (!Number.isFinite(v)) {
        throw new Error(`Non-finite vector value in ${world.meta.id} at frame ${f}`);
      }
    }
    for (const pt of world.getSamplePoints()) {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y) || !Number.isFinite(pt.z)) {
        throw new Error(`Non-finite sample point in ${world.meta.id} at frame ${f}`);
      }
    }
    if (prevFocus) {
      maxMove = Math.max(maxMove, out.focus.distanceTo(prevFocus));
    }
    prevFocus = out.focus.clone();
  }
  const slowMetric = lastOut.metrics.find(([k]) => k.toLowerCase().includes("slow"));
  const wreckMetric = lastOut.metrics.find(([k]) => k.toLowerCase().includes("wreck"));
  if (!slowMetric || slowMetric[1].includes("(0 hits)")) {
    throw new Error(`Expected creature in ${world.meta.id} to attack & slow cars, got ${JSON.stringify(lastOut.metrics)}`);
  }

  // Audit all meshes in the scene for non-finite vertices/tangents and triangle counts
  let meshes = 0, tris = 0, badVerts = 0, badTan = 0;
  world.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshes++;
    const g = obj.geometry;
    const pos = g.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) badVerts++;
      }
      tris += g.index ? g.index.count / 3 : pos.count / 3;
    }
    const tan = g.attributes.tangent;
    if (tan) {
      for (let i = 0; i < tan.count; i++) {
        if (!Number.isFinite(tan.getX(i)) || !Number.isFinite(tan.getY(i)) || !Number.isFinite(tan.getZ(i)) || !Number.isFinite(tan.getW(i))) badTan++;
      }
    }
  });
  if (badVerts > 0 || badTan > 0) {
    throw new Error(`Geometry corruption in ${world.meta.id}: badVerts=${badVerts}, badTan=${badTan}`);
  }

  world.dispose();
  if (maxMove > 1.5) {
    throw new Error(`Motion snap detected in ${world.meta.id}: maxFocusStep=${maxMove.toFixed(2)}m`);
  }
  console.log(
    `[OK] ${world.meta.name.padEnd(28)} | ${meshes} meshes (${Math.round(tris)} tris) | maxStep=${maxMove.toFixed(2)}m | ${slowMetric[0]}=${slowMetric[1]} | ${wreckMetric?.[0]}=${wreckMetric?.[1]}`
  );
}

if (envNames.size !== FACTORIES.length) {
  throw new Error(`Expected ${FACTORIES.length} unique environment names, got ${envNames.size}`);
}
console.log(`ALL ${FACTORIES.length} SCULPTED CREATURE WORLDS VALIDATED SUCCESSFULLY!`);
