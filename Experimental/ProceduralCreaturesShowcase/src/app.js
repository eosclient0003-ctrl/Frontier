import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { createCentipedeWorld } from "./worlds/centipede.js";
import { createMantaWorld } from "./worlds/manta.js";
import { createArmadilloWorld } from "./worlds/armadillo.js";
import { createKrakenWorld } from "./worlds/kraken.js";
import { createSwarmWorld } from "./worlds/swarm.js";
import { createScorpionWorld } from "./worlds/scorpion.js";

const WORLD_FACTORIES = [
  { key: "centipede", label: "1 · Rail-Centipede", create: createCentipedeWorld },
  { key: "manta", label: "2 · Abyssal Manta", create: createMantaWorld },
  { key: "armadillo", label: "3 · Siege Armadillo", create: createArmadilloWorld },
  { key: "kraken", label: "4 · Plasma Kraken", create: createKrakenWorld },
  { key: "swarm", label: "5 · Clockwork Swarm", create: createSwarmWorld },
  { key: "scorpion", label: "6 · Twin-Tail Scorpion", create: createScorpionWorld }
];

const viewport = document.getElementById("viewport");
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

// Bake a neutral warm/cool PBR reflection environment so metallic armor & clearcoat shine cleanly!
function buildStudioEnvironment(webglRenderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x28303c);
  const addPanel = (color, intensity, pos, scale) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    envScene.add(m);
  };
  addPanel(0xfff4e0, 4.5, [0, 12, 6], [18, 0.5, 18]);
  addPanel(0xffe0b8, 3.2, [-14, 6, 8], [0.5, 10, 14]);
  addPanel(0x8bc2ff, 2.8, [14, 7, -8], [0.5, 10, 14]);
  addPanel(0xffb478, 2.2, [0, 4, -14], [14, 8, 0.5]);
  addPanel(0x6b5c4d, 1.4, [0, -10, 0], [22, 0.5, 22]);
  const pmrem = new THREE.PMREMGenerator(webglRenderer);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}
const studioEnvTex = buildStudioEnvironment(renderer);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.4, 3200);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.maxDistance = 360;
orbit.minDistance = 8;
orbit.enabled = false; // Default starts in UE5 Freelook Fly mode!

// UE5 Freelook Camera State
let camMode = "freelook"; // "freelook" | "chase" | "drive"
let flyYaw = 0.65;
let flyPitch = -0.34;
let flySpeed = 52;
const flyVel = new THREE.Vector3();
const flyEuler = new THREE.Euler(0, 0, 0, "YXZ");
let isLooking = false;
let lookButton = -1;
let prevLookX = 0;
let prevLookY = 0;
let lastTrackedFocus = null;
const keysDown = new Set();

let activeWorld = null;
let activeKey = "centipede";
let params = {};
let paused = false;
let targetOverride = null;
let targetTimer = 0;

// UI DOM refs
const pillBar = document.getElementById("worldPills");
const titleEl = document.getElementById("creatureTitle");
const subEl = document.getElementById("creatureSub");
const envEl = document.getElementById("envBadge");
const howBox = document.getElementById("howBox");
const controlsWrap = document.getElementById("dynamicControls");
const actionBtn = document.getElementById("actionBtn");
const focusBtn = document.getElementById("focusBtn");
const pauseBtn = document.getElementById("pauseBtn");
const resetBtn = document.getElementById("resetBtn");
const telStatus = document.getElementById("telStatus");
const telGrid = document.getElementById("telGrid");
const convoyBars = document.getElementById("convoyBars");
const telFps = document.getElementById("telFps");
const flySpeedEl = document.getElementById("flySpeedVal");
const toggleHudBtn = document.getElementById("toggleHudBtn");
const camBtnsWrap = document.getElementById("camButtons");

// Target click beacon ring
const beaconGeo = new THREE.RingGeometry(2.2, 3.2, 28);
beaconGeo.rotateX(-Math.PI / 2);
const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
beaconMesh.visible = false;

function syncEulerFromCamera() {
  flyEuler.setFromQuaternion(camera.quaternion, "YXZ");
  flyYaw = flyEuler.y;
  flyPitch = flyEuler.x;
}

function setCamMode(mode) {
  camMode = mode;
  for (const b of camBtnsWrap.querySelectorAll("button")) {
    b.classList.toggle("active", b.dataset.cam === mode);
  }
  if (mode === "freelook") {
    orbit.enabled = false;
    syncEulerFromCamera();
    flyVel.set(0, 0, 0);
  } else {
    orbit.enabled = true;
    lastTrackedFocus = null;
    if (lastFrameOut) {
      const f = (mode === "drive" && lastFrameOut.leadCar) ? lastFrameOut.leadCar.pos : lastFrameOut.focus;
      if (f) {
        orbit.target.copy(f);
        lastTrackedFocus = f.clone();
      }
    }
    orbit.update();
  }
}

function focusCameraOnCreature() {
  if (!lastFrameOut || !activeWorld) return;
  const f = (camMode === "drive" && lastFrameOut.leadCar) ? lastFrameOut.leadCar.pos : lastFrameOut.focus;
  if (!f) return;
  const offset = activeWorld.meta.defaultCamera.offset;
  camera.position.copy(f).add(offset);
  camera.lookAt(f);
  syncEulerFromCamera();
  orbit.target.copy(f);
  lastTrackedFocus = f.clone();
  orbit.update();
}

function buildWorldPills() {
  pillBar.innerHTML = "";
  for (const wf of WORLD_FACTORIES) {
    const btn = document.createElement("button");
    btn.className = "pill-btn" + (wf.key === activeKey ? " active" : "");
    btn.textContent = wf.label;
    btn.dataset.world = wf.key;
    btn.addEventListener("click", () => selectWorld(wf.key));
    pillBar.appendChild(btn);
  }
}

function buildControls(meta) {
  controlsWrap.innerHTML = "";
  params = {};
  for (const c of meta.controls) {
    params[c.key] = c.default;
    const row = document.createElement("div");
    row.className = "control-row";
    const lbl = document.createElement("span");
    lbl.textContent = c.label;
    const val = document.createElement("span");
    val.className = "val";
    val.textContent = `${c.default}${c.unit}`;
    row.append(lbl, val);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(c.min);
    input.max = String(c.max);
    input.step = String(c.step);
    input.value = String(c.default);
    input.addEventListener("input", () => {
      const v = Number(input.value);
      params[c.key] = v;
      val.textContent = `${v}${c.unit}`;
    });
    controlsWrap.append(row, input);
  }
}

let lastFrameOut = null;

function selectWorld(key) {
  const entry = WORLD_FACTORIES.find(w => w.key === key) || WORLD_FACTORIES[0];
  activeKey = entry.key;

  if (activeWorld && activeWorld.dispose) activeWorld.dispose();
  activeWorld = entry.create(1);
  activeWorld.scene.environment = studioEnvTex;
  activeWorld.scene.environmentIntensity = 0.92;
  activeWorld.scene.add(beaconMesh);
  beaconMesh.visible = false;
  targetOverride = null;
  targetTimer = 0;
  lastTrackedFocus = null;

  const { meta } = activeWorld;
  titleEl.textContent = meta.name;
  subEl.textContent = meta.subtitle;
  envEl.textContent = `Biome: ${meta.environmentName}`;
  if (howBox) howBox.textContent = meta.howItWorks || "";
  actionBtn.textContent = meta.actionLabel;
  buildControls(meta);

  for (const b of pillBar.querySelectorAll("button")) {
    b.classList.toggle("active", b.dataset.world === activeKey);
  }

  lastFrameOut = activeWorld.update(0.016, params, null, null);
  const focus = lastFrameOut.focus || new THREE.Vector3();
  camera.position.copy(focus).add(meta.defaultCamera.offset);
  camera.lookAt(focus);
  syncEulerFromCamera();
  orbit.target.copy(focus);
  orbit.update();

  try {
    history.replaceState(null, "", `?world=${activeKey}`);
  } catch (_) {}
}

camBtnsWrap.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-cam]");
  if (btn) setCamMode(btn.dataset.cam);
});

actionBtn.addEventListener("click", () => activeWorld?.onTriggerAction?.());
focusBtn.addEventListener("click", focusCameraOnCreature);
pauseBtn.addEventListener("click", () => {
  paused = !paused;
  pauseBtn.textContent = paused ? "Resume" : "Pause";
  pauseBtn.classList.toggle("active", paused);
});
resetBtn.addEventListener("click", () => selectWorld(activeKey));
toggleHudBtn.addEventListener("click", () => {
  document.body.classList.toggle("clean-view");
  toggleHudBtn.textContent = document.body.classList.contains("clean-view") ? "Show HUD (H)" : "Hide HUD (H)";
});

// UE5-style Mouse Look (Right-Drag or Left-Drag) + Click-to-Steer (short click) + Scroll Fly-Speed
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());
renderer.domElement.addEventListener("pointerdown", (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
  if (camMode === "freelook" && (e.button === 0 || e.button === 2)) {
    isLooking = true;
    lookButton = e.button;
    prevLookX = e.clientX;
    prevLookY = e.clientY;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}
  }
});
window.addEventListener("pointermove", (e) => {
  if (!isLooking || camMode !== "freelook") return;
  const dx = e.clientX - prevLookX;
  const dy = e.clientY - prevLookY;
  prevLookX = e.clientX;
  prevLookY = e.clientY;
  const sens = 0.0028;
  flyYaw -= dx * sens;
  flyPitch = THREE.MathUtils.clamp(flyPitch - dy * sens, -1.48, 1.48);
  flyEuler.set(flyPitch, flyYaw, 0, "YXZ");
  camera.quaternion.setFromEuler(flyEuler);
});
window.addEventListener("pointerup", (e) => {
  if (e.button === lookButton) {
    isLooking = false;
    lookButton = -1;
    try { renderer.domElement.releasePointerCapture(e.pointerId); } catch (_) {}
  }
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (e.button !== 0) return;
  if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;
  if (!activeWorld) return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(clickPlane, hit)) {
    hit.x = THREE.MathUtils.clamp(hit.x, -95, 95);
    hit.z = THREE.MathUtils.clamp(hit.z, -95, 95);
    hit.y = activeWorld.heightAt(hit.x, hit.z);
    targetOverride = hit;
    targetTimer = 5.5;
    beaconMesh.position.set(hit.x, Math.max(-25, hit.y + 0.6), hit.z);
    beaconMesh.visible = true;
  }
});
renderer.domElement.addEventListener("wheel", (e) => {
  if (camMode !== "freelook") return;
  e.preventDefault();
  flySpeed = THREE.MathUtils.clamp(flySpeed * (e.deltaY < 0 ? 1.16 : 0.86), 12, 220);
  if (flySpeedEl) flySpeedEl.textContent = `${Math.round(flySpeed)} m/s`;
}, { passive: false });

window.addEventListener("keydown", (e) => {
  keysDown.add(e.code);
  if (e.key >= "1" && e.key <= "6") {
    selectWorld(WORLD_FACTORIES[Number(e.key) - 1].key);
  } else if (e.key === "h" || e.key === "H") {
    toggleHudBtn.click();
  } else if (e.key === "f" || e.key === "F") {
    focusCameraOnCreature();
  } else if (e.code === "Space") {
    e.preventDefault();
    activeWorld?.onTriggerAction?.();
  }
});
window.addEventListener("keyup", (e) => keysDown.delete(e.code));

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const urlParams = new URLSearchParams(window.location.search);
const initialWorld = urlParams.get("world") || "scorpion";
buildWorldPills();
selectWorld(initialWorld);

let lastMs = performance.now();
let fpsSmooth = 60;
let uiTick = 0;

const _flyFwd = new THREE.Vector3();
const _flyRight = new THREE.Vector3();
const _flyGoalVel = new THREE.Vector3();
const _delta = new THREE.Vector3();

function getDriveInput() {
  if (camMode !== "drive") return null;
  let throttle = 0;
  let steer = 0;
  if (keysDown.has("ArrowUp")) throttle += 1;
  if (keysDown.has("ArrowDown")) throttle -= 1;
  if (keysDown.has("ArrowLeft")) steer -= 1;
  if (keysDown.has("ArrowRight")) steer += 1;
  return { throttle, steer };
}

function updateFreelookCamera(dt) {
  flyEuler.set(flyPitch, flyYaw, 0, "YXZ");
  camera.quaternion.setFromEuler(flyEuler);

  _flyFwd.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  _flyRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();

  _flyGoalVel.set(0, 0, 0);
  if (keysDown.has("KeyW")) _flyGoalVel.add(_flyFwd);
  if (keysDown.has("KeyS")) _flyGoalVel.sub(_flyFwd);
  if (keysDown.has("KeyD")) _flyGoalVel.add(_flyRight);
  if (keysDown.has("KeyA")) _flyGoalVel.sub(_flyRight);
  if (keysDown.has("KeyE")) _flyGoalVel.y += 1;
  if (keysDown.has("KeyQ")) _flyGoalVel.y -= 1;

  if (_flyGoalVel.lengthSq() > 1e-4) {
    _flyGoalVel.normalize();
    const boost = (keysDown.has("ShiftLeft") || keysDown.has("ShiftRight")) ? 2.4 : 1.0;
    _flyGoalVel.multiplyScalar(flySpeed * boost);
  }

  flyVel.lerp(_flyGoalVel, 1 - Math.exp(-dt * 11.0));
  camera.position.addScaledVector(flyVel, dt);
}

function animate(nowMs) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.04, Math.max(0.001, (nowMs - lastMs) * 0.001));
  lastMs = nowMs;

  fpsSmooth += (1 / rawDt - fpsSmooth) * 0.08;

  if (targetTimer > 0) {
    targetTimer -= rawDt;
    beaconMesh.scale.setScalar(1.0 + 0.18 * Math.sin(nowMs * 0.008));
    if (targetTimer <= 0) {
      targetOverride = null;
      beaconMesh.visible = false;
    }
  }

  if (activeWorld && !paused) {
    lastFrameOut = activeWorld.update(rawDt, params, targetOverride, getDriveInput());
  }

  if (camMode === "freelook") {
    updateFreelookCamera(rawDt);
  } else if (lastFrameOut) {
    // Delta-only tracking: camera follows target motion smoothly WITHOUT fighting mouse orbit!
    const followPos = (camMode === "drive" && lastFrameOut.leadCar) ? lastFrameOut.leadCar.pos : lastFrameOut.focus;
    if (followPos) {
      if (lastTrackedFocus) {
        _delta.subVectors(followPos, lastTrackedFocus);
        camera.position.add(_delta);
        orbit.target.add(_delta);
      } else {
        orbit.target.copy(followPos);
      }
      lastTrackedFocus = followPos.clone();
    }
    orbit.update();
  }

  if (lastFrameOut) {
    uiTick++;
    if (uiTick % 6 === 0) {
      telStatus.textContent = lastFrameOut.status;
      telFps.textContent = `${Math.round(fpsSmooth)} FPS`;
      telGrid.innerHTML = lastFrameOut.metrics
        .map(([k, v]) => `<div>${k}: <b>${v}</b></div>`)
        .join("");
      if (convoyBars && lastFrameOut.carSummaries) {
        convoyBars.innerHTML = lastFrameOut.carSummaries.map((c) => {
          const col = c.state === "WRECKED" ? "#ff4e42" : c.state === "RACING" ? "#4de88c" : "#38e8ff";
          return `<div class="cbar-row"><span>#${c.id}</span><div class="cbar-track"><div class="cbar-fill" style="width:${c.pct}%;background:${col};"></div></div><b style="color:${col};min-width:34px;text-align:right;">${c.state === "WRECKED" ? "KO" : c.pct + "%"}</b></div>`;
        }).join("");
      }
    }
  }

  if (activeWorld) {
    renderer.render(activeWorld.scene, camera);
  }
}

requestAnimationFrame(animate);
