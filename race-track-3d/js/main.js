// Floating Island Circuit — main scene assembly.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  asphaltTexture, runoffTexture, concreteTexture, cliffTexture,
  foamTexture, checkerTexture, gardenTexture, canopyTexture,
} from './textures.js';
import {
  catPath, buildRibbon, buildIsland, buildDisc, buildPatch, pointInPoly,
} from './builders.js';
import { makeSky, makeWater, makeSun, sunVector } from './env.js';
import {
  buildGrandstand, buildPaddock, buildHexStadium, buildCourtyardTrees,
  buildArrowIsland, arrowLoop, triOutline, buildBridge, buildCauseway,
  buildStartFinish, buildOffshore, buildFoamRing, tree,
} from './structures.js';

/* ================================================== constants / layout */
const EXPOSURE = 0.62;
const Y = {
  RUNOFF: 5.03, RUNOFF_U: 5.035, FILL: 5.04,
  TRACK: 5.06, LOOP: 5.062, SPINE: 5.065, STUB: 5.069, LANE: 5.075,
  TRI_TOP: 4.98,
};

const MAIN_OUTLINE = [
  [-47.2, -31.5], [-39.2, -34.8], [-1.2, -35.8], [34.8, -35.5], [44.3, -34.0],
  [48.6, -29.0], [48.3, -22.0], [47.4, -17.6], [46.3, -14.0], [45.3, -10.0],
  [44.8, -6.0], [44.6, -2.0], [43.8, 1.5],
  [40.5, 3.8], [37.0, 4.8],
  [31.0, 8.8], [25.0, 9.6],
  [20.3, 9.0], [16.6, 11.8], [11.6, 13.5], [5.8, 14.3], [0.3, 14.2],
  [-5.0, 13.8], [-8.0, 12.5], [-9.3, 10.0], [-9.5, 6.0],
  [-9.3, -1.5], [-9.0, -7.0], [-9.2, -11.0], [-8.8, -14.2], [-8.9, -16.0],
  [-21.2, -15.5], [-36.2, -15.8], [-41.2, -16.2], [-45.2, -17.0],
  [-47.8, -18.8], [-52.4, -20.6], [-53.6, -24.0], [-52.4, -27.4], [-49.8, -30.2],
];

// --- centre-line segments (world [x,z]) --------------------------------
const P_U = [
  [-40.9, -20.5], [-43.8, -20.6], [-46.5, -21.3], [-48.3, -22.4],
  [-47.8, -23.6], [-46.0, -24.2], [-43.5, -24.3], [-41.0, -24.3],
];
const P_STRAIGHT = [
  [-38, -24.3], [-20, -24.35], [0, -24.4], [20, -24.35], [33, -24.2],
];
const P_SWEEPER = [
  [36.3, -23.7], [39.0, -22.3], [40.6, -20.3], [41.0, -18.0], [40.8, -15.6],
  [40.0, -13.2], [38.8, -11.2], [37.0, -9.7], [35.0, -9.0], [33.0, -9.4], [30.8, -10.0],
];
const P_HEX = [
  [29.3, -10.6], [34.0, -8.9], [35.8, -4.2], [34.0, 0.5], [29.3, 2.2],
  [24.6, 0.5], [22.8, -4.2], [23.9, -8.6], [21.5, -11.8],
];
const P_CENTRAL = [
  [18.0, -13.4], [16.5, -12.0], [16.5, -7.0], [16.4, -1.0], [15.6, 4.4],
  [12.0, 7.0], [6.0, 8.8], [0.0, 9.1], [-4.6, 7.8], [-6.0, 4.0], [-6.2, -1.0],
  [-6.1, -6.0], [-5.9, -10.5], [-5.8, -13.5], [-5.8, -16.0], [-5.8, -19.9],
];
const P_LANE = [
  [-41.0, -19.95], [-36, -20.1], [-28, -20.0], [-16, -19.95],
  [-6.1, -19.9], [4, -19.9], [16, -19.9], [28, -19.9], [34, -20.0],
  [37.8, -20.8], [40.8, -22.2],
];
const P_SPINE = [
  [2.0, 8.8], [-1.5, 10.6], [-5.7, 11.9], [-14, 12.8],
  [-22.7, 13.2], [-31, 13.5], [-40.2, 13.6],
];
const TRI_CX = [-40.2, -22.7, -5.7];

const concat = (...arrs) => arrs.flat();
const lapPts = concat(P_U, P_STRAIGHT, P_SWEEPER, P_HEX, P_CENTRAL);
const runoffPts = concat(P_STRAIGHT, P_SWEEPER, P_HEX);
const runoffUPts = concat(P_U, [[-41, -24.3], [-38, -24.3]]);

/* ============================================================ renderer */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#c9dde8', 0.00065);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 1, 30000);
const HOME_POS = new THREE.Vector3(75, 85, 155);
const HOME_TGT = new THREE.Vector3(0, 0, -2);
camera.position.copy(HOME_POS);

const controls = new OrbitControls(camera, renderer.domElement);
window.__view = { camera, controls, scene, THREE }; // handy for debugging / screenshots
controls.target.copy(HOME_TGT);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = 1.52;
controls.minDistance = 25;
controls.maxDistance = 800;

/* ======================================================== environment */
const sky = makeSky(EXPOSURE);
scene.add(sky.mesh);
const water = makeWater(EXPOSURE);
scene.add(water.mesh);
const sun = makeSun();
scene.add(sun.light, sun.target);
scene.add(new THREE.HemisphereLight('#bcd7ea', '#33424b', 0.45));
const fill = new THREE.DirectionalLight('#cfe0ef', 0.5);
fill.position.set(-120, 90, -80);
scene.add(fill);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
let envRT = null;
function bakeEnvironment() {
  const next = pmrem.fromScene(sky.pmremScene, 0, 1, 16000);
  if (envRT) envRT.dispose();
  envRT = next;
  scene.environment = envRT.texture;
}
function setSun(azDeg) {
  const v = sunVector(azDeg);
  sky.mat.uniforms.uSunDir.value.copy(v);
  water.mat.uniforms.uSunDir.value.copy(v);
  sun.light.position.copy(v).multiplyScalar(280);
  sun.light.target.position.set(0, 0, 0);
}
setSun(128);
bakeEnvironment();

/* ========================================================== materials */
const T = {
  asphalt: asphaltTexture(),
  runoffMain: runoffTexture(2.75 / 5.75, 2),
  runoffU: runoffTexture(2.75 / 4.5, 2),
  runoffTri: runoffTexture(1.5 / 2.5, 1),
  concrete: concreteTexture(),
  cliff: cliffTexture(),
  foam: foamTexture(),
  checker: checkerTexture(),
  garden: gardenTexture(),
  canopy: canopyTexture(),
};
const std = (opts) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...opts });

const M = {
  asphalt: std({ map: T.asphalt, roughness: 0.93, color: '#ffffff' }),
  runoff: std({ map: T.runoffMain, roughness: 0.9 }),
  runoffU: std({ map: T.runoffU, roughness: 0.9 }),
  runoffTri: std({ map: T.runoffTri, roughness: 0.9 }),
  concrete: std({ map: T.concrete, roughness: 0.95 }),
  cliff: std({ map: T.cliff, roughness: 0.98, side: THREE.FrontSide }),
  foam: std({
    map: T.foam, transparent: true, opacity: 0.95, depthWrite: false,
    roughness: 1, color: '#ffffff',
  }),
  seat: std({ color: '#8f97a1', roughness: 0.85 }),
  canopy: std({ map: T.canopy, roughness: 0.45, metalness: 0.08 }),
  metal: std({ color: '#cfd4d8', roughness: 0.35, metalness: 0.7 }),
  metalDark: std({ color: '#4a5158', roughness: 0.5, metalness: 0.6 }),
  bldgWhite: std({ color: '#e8eaec', roughness: 0.72 }),
  bldgGrey: std({ color: '#b7bec4', roughness: 0.72 }),
  paving: std({ map: T.concrete, roughness: 0.95, color: '#cfc4ae' }),
  deck: std({ color: '#8b8375', roughness: 0.88 }),
  pier: std({ color: '#7a7468', roughness: 0.92 }),
  rail: std({ color: '#c9ced2', roughness: 0.5, metalness: 0.4 }),
  white: std({ color: '#f2f3f4', roughness: 0.55 }),
  red: std({ color: '#c1121f', roughness: 0.6 }),
  leaf: std({ color: '#3d5c31', roughness: 1 }),
  trunk: std({ color: '#5a4632', roughness: 1 }),
  garden: std({ map: T.garden, roughness: 1 }),
  roofDark: std({ color: '#4a4326', roughness: 0.6, metalness: 0.2 }),
  paint: std({ color: '#ecece8', roughness: 0.8 }),
  banner: std({ color: '#123a5c', roughness: 0.7 }),
  checker: std({ map: T.checker, roughness: 0.85 }),
};

/* ======================================================== model group */
const model = new THREE.Group();
model.name = 'FloatingIslandCircuit';
scene.add(model);

// --- islands -----------------------------------------------------------
model.add(buildIsland(MAIN_OUTLINE, { topY: 5, depth: 10, topMat: M.concrete, sideMat: M.cliff }));
for (const cx of TRI_CX) {
  model.add(buildIsland(triOutline(cx), { topY: Y.TRI_TOP, depth: 10, topMat: M.concrete, sideMat: M.cliff }));
}

// --- sea foam rings ----------------------------------------------------
buildFoamRing(model, MAIN_OUTLINE, M.foam);
for (const cx of TRI_CX) buildFoamRing(model, triOutline(cx), M.foam, { width: 2.8, offset: 1.1 });

// --- fillers (hide ribbon self-overlap in tight zones) ------------------
function addDiscAt(radius, y, mat, x, z) {
  const d = buildDisc(radius, { y, material: mat });
  d.position.set(x, y, z);
  model.add(d);
}
addDiscAt(5.2, Y.FILL, M.concrete, -45.7, -22.4);   // hairpin runoff bulb
addDiscAt(8.0, Y.FILL, M.concrete, 29.3, -4.2);     // hexagon stadium apron
model.add(buildPatch(
  [[35.5, -19.0], [44.2, -17.5], [42.3, -13.5], [35.5, -12.0]],
  { y: Y.FILL, material: M.concrete },
));
// asphalt bulb inside the hairpin (covers track self-overlap)
addDiscAt(3.2, Y.TRACK + 0.005, M.asphalt, -45.7, -22.4);

// --- runoff ------------------------------------------------------------
model.add(buildRibbon(catPath(runoffPts, { segs: 700, y: Y.RUNOFF }),
  { width: 11.5, camber: 0, uvRepeat: 7, material: M.runoff }));
model.add(buildRibbon(catPath(runoffUPts, { segs: 260, y: Y.RUNOFF_U }),
  { width: 9, camber: 0, uvRepeat: 7, material: M.runoffU }));

// --- the racing line (full lap) ---------------------------------------
model.add(buildRibbon(catPath(lapPts, { segs: 900, y: Y.TRACK }),
  { width: 5.5, camber: 0.12, uvRepeat: 6, material: M.asphalt }));

// --- return / pit lane -------------------------------------------------
model.add(buildRibbon(catPath(P_LANE, { segs: 320, y: Y.LANE }),
  { width: 3, camber: 0.06, uvRepeat: 6, material: M.asphalt }));

// --- causeway spine to the arrow islands -------------------------------
buildCauseway(model, M, P_SPINE, { width: 4.5, isLand });
// asphalt surface on the causeway
model.add(buildRibbon(catPath(P_SPINE, { segs: 260, y: Y.SPINE }),
  { width: 4.5, camber: 0.06, uvRepeat: 6, material: M.asphalt }));
for (const cx of TRI_CX) {
  const stub = [[cx, 13.4], [cx, 15.2], [cx, 16.9]];
  model.add(buildRibbon(catPath(stub, { segs: 40, y: Y.STUB }),
    { width: 4.5, camber: 0.06, uvRepeat: 5, material: M.asphalt }));
}

// --- arrow-island loops ------------------------------------------------
for (const cx of TRI_CX) {
  const loop = arrowLoop(cx);
  model.add(buildRibbon(catPath(loop, { closed: true, segs: 340, y: Y.RUNOFF + 0.005 }),
    { width: 5.0, camber: 0, uvRepeat: 6, closed: true, material: M.runoffTri }));
  model.add(buildRibbon(catPath(loop, { closed: true, segs: 340, y: Y.LOOP }),
    { width: 3, camber: 0.08, uvRepeat: 5, closed: true, material: M.asphalt }));
}

// --- walkway to the sea platforms -------------------------------------
buildCauseway(model, M,
  [[-25.5, 5.5], [-18, 6.2], [-12, 6.5], [-9.6, 6.3]],
  { walk: true, isLand });

// --- structures --------------------------------------------------------
buildBridge(model, M);
buildGrandstand(model, M);
buildPaddock(model, M);
buildHexStadium(model, M);
buildCourtyardTrees(model, M);
buildStartFinish(model, M, M.checker);
buildOffshore(model, M);
for (const cx of TRI_CX) buildArrowIsland(model, M, cx);

/* --------------------------------------------------------- land test */
function isLand(x, z) {
  if (pointInPoly([x, z], MAIN_OUTLINE)) return true;
  for (const cx of TRI_CX) if (pointInPoly([x, z], triOutline(cx))) return true;
  for (const [px, pz, r] of [[-27.7, 4.5, 2.6], [-25.3, 2.0, 2.4], [-29.7, 7.2, 2.0]]) {
    if ((x - px) ** 2 + (z - pz) ** 2 < r * r) return true;
  }
  return false;
}

/* ================================================================ UI */
const toast = (msg) => {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
};

document.getElementById('btnReset').addEventListener('click', () => {
  camera.position.copy(HOME_POS);
  controls.target.copy(HOME_TGT);
  controls.update();
});

const sunSlider = document.getElementById('sun');
const sunVal = document.getElementById('sunVal');
sunVal.textContent = '· 128°';
sunSlider.addEventListener('input', () => {
  const v = +sunSlider.value;
  sunVal.textContent = `· ${v}°`;
  setSun(v);
});
sunSlider.addEventListener('change', () => bakeEnvironment());

document.getElementById('btnExport').addEventListener('click', () => {
  const btn = document.getElementById('btnExport');
  btn.disabled = true;
  btn.textContent = '⏳ Exporting…';
  const exporter = new GLTFExporter();
  exporter.parse(
    model,
    (result) => {
      const blob = new Blob([result], { type: 'model/gltf-binary' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'floating-island-circuit.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      btn.disabled = false;
      btn.textContent = '⬇ Export .GLB model';
      toast('✅ 3D model exported — floating-island-circuit.glb');
    },
    (err) => {
      console.error(err);
      btn.disabled = false;
      btn.textContent = '⬇ Export .GLB model';
      toast('⚠ Export failed — see console');
    },
    { binary: true },
  );
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ============================================================= loop */
const clock = new THREE.Clock();
let firstFrame = true;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  water.mat.uniforms.uTime.value = t;
  T.foam.offset.x = (t * 0.045) % 1;
  T.foam.offset.y = (t * 0.017) % 1;
  controls.update();
  renderer.render(scene, camera);
  if (firstFrame) {
    firstFrame = false;
    document.getElementById('loading').classList.add('hide');
  }
}
animate();
