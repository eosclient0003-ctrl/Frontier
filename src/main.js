import * as THREE from 'three';
import { WATER_SURFACE_Y, initProceduralCaveWorld, createTerrainMeshes, getActiveMaze } from './world/sdfWorld.js';
import { createReefTerrainMaterial } from './materials/reefTerrainMaterial.js';
import { createWaterSurfaceAndDome } from './materials/waterSurface.js';
import { populateKelpForest } from './world/seaVegetation.js';
import { populateReefFish } from './world/reefFish.js';
import { createMarineSnow } from './world/marineSnow.js';
import { createUnderwaterPostPipeline } from './post/underwaterPost.js';
import { buildProceduralDDayWorld } from './world/ddayFortressGenerator.js';
import { createDiverController } from './world/cameraController.js';
import { createMinimapRenderer } from './ui/minimap.js';
import { nextUniqueMapSeed } from './math/mapSeed.js';

const canvas = document.getElementById('scene');
const loaderOverlay = document.getElementById('loading-overlay');
const loaderBadge = document.getElementById('loader-badge');
const loaderTitle = document.getElementById('loader-title');
const loaderBar = document.getElementById('loader-bar');
const loaderStatus = document.getElementById('loader-status');
const loaderSub = document.getElementById('loader-sub');

function setProgress(pct, msg) {
  if (loaderBar) loaderBar.style.width = `${pct}%`;
  if (loaderStatus && msg) loaderStatus.textContent = msg;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const sessionSeeds = new Set();
function generateFreshMapSeed() {
  return nextUniqueMapSeed(sessionSeeds, window.crypto);
}

async function init() {
  setProgress(10, 'Initializing WebGL2 HDR linear pipeline & shadow maps...');
  await nextFrame();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.18,
    3800
  );

  // ============================================================================
  // SHARED UNIFORMS: UNDERWATER OPTICS & D-DAY COASTAL ATMOSPHERE
  // ============================================================================
  const sunDirection = new THREE.Vector3(0.42, 0.56, -0.71).normalize();
  const sharedUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection },
    uSunColor: { value: new THREE.Color(1.36, 1.33, 1.24) },
    uSurfaceY: { value: WATER_SURFACE_Y },
    uCausticIntensity: { value: 1.25 },
    uWaterClarity: { value: 1.15 },
    uCurrentStrength: { value: 1.0 },
    uTorchPos: { value: new THREE.Vector3() },
    uTorchDir: { value: new THREE.Vector3(0, 0, -1) },
    uTorchOn: { value: 1.0 }
  };

  const ddayUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection },
    uCoastalFogColor: { value: new THREE.Color(0.51, 0.56, 0.60) },
    uCoastalFogDensity: { value: 0.00155 },
    uTorchPos: { value: new THREE.Vector3() },
    uTorchDir: { value: new THREE.Vector3(0, 0, -1) },
    uTorchOn: { value: 1.0 }
  };

  // ============================================================================
  // SCENE LIGHTING (Dynamically Tuned Per Biome)
  // ============================================================================
  const hemiLight = new THREE.HemisphereLight(0x9fb2be, 0x2b2924, 1.15);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.85);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2.0;
  sunLight.shadow.camera.far = 240.0;
  let shadowExtent = 78.0;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  function updateSunFromAngles(elevDeg, azimDeg) {
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const azim = THREE.MathUtils.degToRad(azimDeg);
    sunDirection
      .set(
        Math.cos(elev) * Math.sin(azim),
        Math.sin(elev),
        -Math.cos(elev) * Math.cos(azim)
      )
      .normalize();
  }

  // Persistent Underwater Environment Nodes (toggled visible only in 'underwater' biome)
  const waterEnv = createWaterSurfaceAndDome(sharedUniforms);
  scene.add(waterEnv.group);
  const terrainMat = createReefTerrainMaterial(sharedUniforms);
  const marineSnow = createMarineSnow(sharedUniforms);
  scene.add(marineSnow.points);

  const underwaterPost = createUnderwaterPostPipeline(renderer, scene, camera, sunLight, sharedUniforms);
  underwaterPost.setShaftIntensity(1.2);

  // ============================================================================
  // STATE: ACTIVE BIOME ('dday' | 'underwater') + PROCEDURAL LEVEL LENGTH
  // ============================================================================
  let activeBiome = 'dday'; // Default to the newly requested D-Day Fortress & Giant Wall!
  let lengthMultiplier = 2.25;
  let activeSeed = generateFreshMapSeed();
  let isGenerating = false;

  let currentCaveMesh = null;
  let currentSkirtMesh = null;
  let currentKelpHandle = null;
  let currentFishHandle = null;
  let currentDDayHandle = null;

  // UI Elements
  const hudSeedEl = document.getElementById('hud-seed');
  const zoneNameEl = document.getElementById('zone-name');
  const hudSpeedEl = document.getElementById('hud-speed');
  const hudFlySpeedEl = document.getElementById('hud-fly-speed');
  const hudMetricLabelEl = document.getElementById('hud-metric-label');
  const hudDepthEl = document.getElementById('hud-depth');
  const hudFpsEl = document.getElementById('hud-fps');
  const biomeDot = document.getElementById('biome-dot');
  const minimapTitleEl = document.getElementById('minimap-title');
  const biomeTabs = Array.from(document.querySelectorAll('.biome-tab'));
  const lengthSlider = document.getElementById('ctrl-length');
  const lengthReadout = document.getElementById('length-readout');
  const applyLengthBtn = document.getElementById('btn-apply-length');

  const presetBtns = Array.from(document.querySelectorAll('.preset-btn[data-preset]'));
  const cycleSpawnBtn = document.getElementById('btn-cycle-spawn');
  const cinematicBtn = document.getElementById('btn-cinematic');
  const modeBtn = document.getElementById('btn-mode');
  const pointerLockBtn = document.getElementById('btn-pointer-lock');
  const regenBtn = document.getElementById('btn-regenerate');

  const sunElevInput = document.getElementById('ctrl-sun-elev');
  const sunAzimInput = document.getElementById('ctrl-sun-azim');
  const hazeRow = document.getElementById('row-fog-density');
  const hazeInput = document.getElementById('ctrl-haze');
  const underwaterRows = Array.from(document.querySelectorAll('.underwater-only'));
  const shaftsInput = document.getElementById('ctrl-shafts');
  const causticsInput = document.getElementById('ctrl-caustics');
  const clarityInput = document.getElementById('ctrl-clarity');
  const currentInput = document.getElementById('ctrl-current');
  const torchCheckbox = document.getElementById('ctrl-torch');

  const minimap = createMinimapRenderer(document.getElementById('minimap'));

  function updateLengthReadoutLabel(mult) {
    const approxMeters = activeBiome === 'dday' ? 2 * Math.round(85 * mult) : Math.round(160 * mult);
    if (lengthReadout) {
      lengthReadout.textContent = `${mult.toFixed(2).replace(/\.00$/, '.0')}x (~${approxMeters} m)`;
    }
  }

  function clearAllWorldGeometry() {
    if (currentFishHandle) {
      currentFishHandle.dispose();
      currentFishHandle = null;
    }
    if (currentCaveMesh) {
      scene.remove(currentCaveMesh);
      currentCaveMesh.geometry.dispose();
      currentCaveMesh = null;
    }
    if (currentSkirtMesh) {
      scene.remove(currentSkirtMesh);
      currentSkirtMesh.geometry.dispose();
      currentSkirtMesh = null;
    }
    if (currentKelpHandle) {
      currentKelpHandle.dispose();
      currentKelpHandle = null;
    }
    if (currentDDayHandle) {
      currentDDayHandle.dispose();
      currentDDayHandle = null;
    }
  }

  const diver = createDiverController(camera, canvas, (idx, preset) => {
    if (zoneNameEl && preset) zoneNameEl.textContent = preset.name;
    presetBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.preset) === idx);
    });
  }, ({ modeLabel, flySpeedMultiplier, isPointerLocked }) => {
    if (modeBtn) modeBtn.textContent = modeLabel;
    if (hudFlySpeedEl) hudFlySpeedEl.textContent = `${flySpeedMultiplier.toFixed(1)}×`;
    if (pointerLockBtn) {
      pointerLockBtn.classList.toggle('active', isPointerLocked);
      pointerLockBtn.textContent = isPointerLocked ? 'Mouse Locked (Esc)' : 'Lock Mouse (P)';
    }
  });

  function syncBiomeUILabels() {
    biomeTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.biome === activeBiome);
    });
    updateLengthReadoutLabel(lengthMultiplier);

    if (activeBiome === 'dday') {
      if (biomeDot) {
        biomeDot.style.background = '#f0b254';
        biomeDot.style.boxShadow = '0 0 8px #f0b254';
      }
      if (hudMetricLabelEl) hudMetricLabelEl.textContent = 'DIST→WALL';
      if (minimapTitleEl) {
        const local = currentDDayHandle?.approachGateCount ?? 5;
        const total = currentDDayHandle?.gateCount ?? 17;
        minimapTitleEl.textContent = `FORTRESS RADAR · ${local} GATES`;
        minimapTitleEl.title =
          `${currentDDayHandle?.strongpoints?.length ?? 0} uniquely shaped strongpoints · ` +
          `${total} aligned floodlit gatehouses per wall tier`;
      }
      const ddayBtnLabels = [
        '1 · Seeded Assault Overview',
        '2 · Angled Strongpoint',
        '3 · Octagonal Bunker 22',
        '4 · Armored Turret Line',
        '5 · Floodlit Gate Line'
      ];
      presetBtns.forEach((btn, i) => {
        if (ddayBtnLabels[i]) btn.textContent = ddayBtnLabels[i];
      });
      if (cycleSpawnBtn) cycleSpawnBtn.textContent = 'Next Gate (G)';
      if (regenBtn) {
        regenBtn.textContent = '↻ New Assault';
        regenBtn.title = 'Fresh, never-reused seed · different forts, trenches and hills';
      }
      if (hazeRow) hazeRow.style.display = 'flex';
      underwaterRows.forEach((r) => (r.style.display = 'none'));
    } else {
      if (biomeDot) {
        biomeDot.style.background = '#4be8c8';
        biomeDot.style.boxShadow = '0 0 8px #4be8c8';
      }
      if (hudMetricLabelEl) hudMetricLabelEl.textContent = 'DEPTH';
      if (minimapTitleEl) {
        minimapTitleEl.textContent =
          `CAVE RADAR · ${currentFishHandle?.schools.length ?? 0} SHOALS`;
        minimapTitleEl.title =
          `6 starting zones · 1 exit · ${currentFishHandle?.totalFish ?? 0} cave-aware fish`;
      }
      const uwBtnLabels = [
        '1 · Fish Shoals & Entrance A',
        '2 · Entrance B',
        '3 · Dead-End Cove',
        '4 · Mid-Course Slalom',
        '5 · Single Exit'
      ];
      presetBtns.forEach((btn, i) => {
        if (uwBtnLabels[i]) btn.textContent = uwBtnLabels[i];
      });
      if (cycleSpawnBtn) cycleSpawnBtn.textContent = 'Next Start Zone (G)';
      if (regenBtn) {
        regenBtn.textContent = '↻ New Cave';
        regenBtn.title = 'Generate a new underwater cave seed';
      }
      if (hazeRow) hazeRow.style.display = 'none';
      underwaterRows.forEach((r) => (r.style.display = 'flex'));
    }

    if (modeBtn) modeBtn.textContent = diver.getModeLabel();
  }

  /**
   * Build or rebuild the selected Procedural Biome at the user-configured Level Length!
   */
  async function rebuildActiveWorld(seed = activeSeed) {
    if (isGenerating) return;
    isGenerating = true;
    activeSeed = seed >>> 0;

    loaderOverlay?.classList.remove('hidden');
    const hexSeed = activeSeed.toString(16).toUpperCase().padStart(8, '0');
    if (hudSeedEl) hudSeedEl.textContent = `#${hexSeed}`;

    if (activeBiome === 'dday') {
      if (loaderBadge) loaderBadge.textContent = `FRONTIER ENGINE · ${lengthMultiplier.toFixed(2)}X D-DAY COASTAL FORTRESS`;
      if (loaderTitle) loaderTitle.textContent = 'Impenetrable Fortress → Three-Tier Mega-Wall';
      if (loaderSub) {
        loaderSub.textContent = 'Zero Vehicles · Zero Sandbags · Cast Concrete, Riveted Steel, Wire, Turrets & Giant Wall';
      }
      setProgress(28, `Plotting seed #${hexSeed}: curved redoubts, compound courts, trenches and coastal hills...`);
      await nextFrame();
      await nextFrame();

      clearAllWorldGeometry();

      // Configure renderer & atmosphere for D-Day Stormy Daylight PBR
      waterEnv.group.visible = false;
      marineSnow.points.visible = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      hemiLight.color.setHex(0x9fb4c2);
      hemiLight.groundColor.setHex(0x2f2b24);
      hemiLight.intensity = 1.2;
      sunLight.color.setHex(0xffe9cf);
      sunLight.intensity = 2.95;
      shadowExtent = 86.0;
      sunLight.shadow.camera.left = -shadowExtent;
      sunLight.shadow.camera.right = shadowExtent;
      sunLight.shadow.camera.top = shadowExtent;
      sunLight.shadow.camera.bottom = -shadowExtent;
      sunLight.shadow.camera.far = 260.0;
      sunLight.shadow.camera.updateProjectionMatrix();

      if (sunElevInput) sunElevInput.value = '34';
      if (sunAzimInput) sunAzimInput.value = '44';
      updateSunFromAngles(34, 44);

      setProgress(65, 'Arraying 3.6km of three-tier walls and 17 floodlit entrances...');
      await nextFrame();

      currentDDayHandle = buildProceduralDDayWorld(scene, activeSeed, lengthMultiplier, ddayUniforms);

      diver.setAutoDrift(false);
      if (cinematicBtn) {
        cinematicBtn.classList.remove('active');
        cinematicBtn.textContent = 'Auto-Tour: OFF';
      }
      diver.configureForBiome('dday', currentDDayHandle);
      syncBiomeUILabels();

      setProgress(100, 'Fortress operational.');
      renderer.render(scene, camera);
      await nextFrame();
      loaderOverlay?.classList.add('hidden');
    } else {
      if (loaderBadge) loaderBadge.textContent = `FRONTIER ENGINE · ${lengthMultiplier.toFixed(2)}X KARST CAVE LABYRINTH`;
      if (loaderTitle) loaderTitle.textContent = 'Multi-Entrance Cave Labyrinth → 1 Single Exit';
      if (loaderSub) {
        loaderSub.textContent = '3 Entrances · 3 Coves · Living Reef Fish Shoals · Giant Kelp · 1 Exit';
      }
      setProgress(28, `Synthesizing ${lengthMultiplier.toFixed(2)}x braided karst cave graph (#${hexSeed})...`);
      await nextFrame();
      await nextFrame();

      clearAllWorldGeometry();

      // Configure renderer & optics for HDR Underwater Post-Pipeline
      waterEnv.group.visible = true;
      marineSnow.points.visible = true;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;

      hemiLight.color.setHex(0x56cee8);
      hemiLight.groundColor.setHex(0x0a1e2e);
      hemiLight.intensity = 1.1;
      sunLight.color.setHex(0xe8fbff);
      sunLight.intensity = 3.25;
      shadowExtent = 58.0;
      sunLight.shadow.camera.left = -shadowExtent;
      sunLight.shadow.camera.right = shadowExtent;
      sunLight.shadow.camera.top = shadowExtent;
      sunLight.shadow.camera.bottom = -shadowExtent;
      sunLight.shadow.camera.far = 150.0;
      sunLight.shadow.camera.updateProjectionMatrix();

      if (sunElevInput) sunElevInput.value = '58';
      if (sunAzimInput) sunAzimInput.value = '32';
      updateSunFromAngles(58, 32);

      initProceduralCaveWorld(activeSeed, lengthMultiplier);

      setProgress(62, 'Carving vehicle-wide karst tunnels, slalom pillars & cenote skylights...');
      await nextFrame();
      const { caveMesh, skirtMesh } = createTerrainMeshes(terrainMat);
      currentCaveMesh = caveMesh;
      currentSkirtMesh = skirtMesh;
      scene.add(caveMesh);
      scene.add(skirtMesh);

      setProgress(82, 'Growing buoyant giant kelp canopies...');
      await nextFrame();
      currentKelpHandle = populateKelpForest(scene, sharedUniforms, activeSeed);
      setProgress(93, 'Modeling reef fish and seeding reactive, cave-aware shoals...');
      await nextFrame();
      currentFishHandle = populateReefFish(scene, sharedUniforms, activeSeed);

      diver.setAutoDrift(false);
      if (cinematicBtn) {
        cinematicBtn.classList.remove('active');
        cinematicBtn.textContent = 'Auto-Tour: OFF';
      }
      diver.configureForBiome('underwater', null);
      syncBiomeUILabels();

      setProgress(100, 'Ready to race.');
      underwaterPost.render();
      await nextFrame();
      loaderOverlay?.classList.add('hidden');
    }

    isGenerating = false;
  }

  // Initial procedural build!
  await rebuildActiveWorld(activeSeed);

  // ============================================================================
  // UI INTERACTIONS: BIOME SWITCHER + PROCEDURAL LEVEL LENGTH + PRESETS
  // ============================================================================
  biomeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const chosen = tab.dataset.biome;
      if (!chosen || chosen === activeBiome || isGenerating) return;
      activeBiome = chosen;
      rebuildActiveWorld(generateFreshMapSeed());
    });
  });

  lengthSlider?.addEventListener('input', () => {
    const v = Number(lengthSlider.value);
    updateLengthReadoutLabel(v);
  });

  applyLengthBtn?.addEventListener('click', () => {
    if (!lengthSlider || isGenerating) return;
    const nextLength = Number(lengthSlider.value);
    if (Math.abs(nextLength - lengthMultiplier) < 0.01) return;
    lengthMultiplier = nextLength;
    // Applying a new length starts a new assault too: never silently reuse
    // the previous battlefield's seed when the camera resets to the beach.
    rebuildActiveWorld(generateFreshMapSeed());
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      diver.setAutoDrift(false);
      if (cinematicBtn) {
        cinematicBtn.classList.remove('active');
        cinematicBtn.textContent = 'Auto-Tour: OFF';
      }
      diver.goToPreset(Number(btn.dataset.preset));
    });
  });

  function handleCycleSpawn() {
    diver.setAutoDrift(false);
    if (cinematicBtn) {
      cinematicBtn.classList.remove('active');
      cinematicBtn.textContent = 'Auto-Tour: OFF';
    }
    const sz = diver.cycleStartZone();
    if (sz && zoneNameEl) {
      zoneNameEl.textContent = sz.label;
      presetBtns.forEach((b) => b.classList.remove('active'));
    }
  }
  cycleSpawnBtn?.addEventListener('click', handleCycleSpawn);

  modeBtn?.addEventListener('click', () => {
    diver.setGroundedMode(!diver.isGroundedMode());
  });
  pointerLockBtn?.addEventListener('click', () => diver.togglePointerLock());

  cinematicBtn?.addEventListener('click', () => {
    const next = !diver.isAutoDrift();
    diver.setAutoDrift(next);
    cinematicBtn.classList.toggle('active', next);
    cinematicBtn.textContent = next ? 'Auto-Tour: ON' : 'Auto-Tour: OFF';
    if (next) {
      presetBtns.forEach((b) => b.classList.remove('active'));
      if (zoneNameEl) {
        zoneNameEl.textContent =
          activeBiome === 'dday'
            ? 'Auto-Tour: Beach Obstacles → Trenches → Giant Wall'
            : 'Auto-Tour: Entrance → Caves → Single Exit';
      }
    }
  });

  regenBtn?.addEventListener('click', () => {
    if (!isGenerating) rebuildActiveWorld(generateFreshMapSeed());
  });

  const panelToggle = document.getElementById('panel-toggle');
  const panelBody = document.getElementById('panel-body');
  const panelChevron = document.getElementById('panel-chevron');
  // Leave more of the citadel visible on compact viewports; controls can
  // always be expanded with the atmosphere header.
  if (window.innerWidth <= 1100 && panelBody) {
    panelBody.classList.add('collapsed');
    if (panelChevron) panelChevron.textContent = '▸';
  }
  panelToggle?.addEventListener('click', () => {
    const collapsed = panelBody.classList.toggle('collapsed');
    if (panelChevron) panelChevron.textContent = collapsed ? '▸' : '▾';
  });

  function syncSunInputs() {
    updateSunFromAngles(Number(sunElevInput.value), Number(sunAzimInput.value));
  }
  sunElevInput?.addEventListener('input', syncSunInputs);
  sunAzimInput?.addEventListener('input', syncSunInputs);

  hazeInput?.addEventListener('input', () => {
    ddayUniforms.uCoastalFogDensity.value = 0.00155 * Number(hazeInput.value);
  });
  shaftsInput?.addEventListener('input', () => {
    underwaterPost.setShaftIntensity(Number(shaftsInput.value));
  });
  causticsInput?.addEventListener('input', () => {
    sharedUniforms.uCausticIntensity.value = Number(causticsInput.value);
  });
  clarityInput?.addEventListener('input', () => {
    sharedUniforms.uWaterClarity.value = Number(clarityInput.value);
  });
  currentInput?.addEventListener('input', () => {
    sharedUniforms.uCurrentStrength.value = Number(currentInput.value);
  });
  torchCheckbox?.addEventListener('change', () => {
    const v = torchCheckbox.checked ? 1.0 : 0.0;
    sharedUniforms.uTorchOn.value = v;
    ddayUniforms.uTorchOn.value = v;
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyF' && torchCheckbox) {
      torchCheckbox.checked = !torchCheckbox.checked;
      const v = torchCheckbox.checked ? 1.0 : 0.0;
      sharedUniforms.uTorchOn.value = v;
      ddayUniforms.uTorchOn.value = v;
    } else if (e.code === 'KeyH') {
      document.body.classList.toggle('ui-hidden');
    } else if (e.code === 'KeyV' && !e.repeat) {
      diver.setGroundedMode(!diver.isGroundedMode());
    } else if (e.code === 'KeyP' && !e.repeat) {
      diver.togglePointerLock();
    } else if (e.code === 'KeyG' && !e.repeat) {
      handleCycleSpawn();
    } else if (e.code === 'KeyR' && !e.repeat && !isGenerating) {
      rebuildActiveWorld(generateFreshMapSeed());
    } else if (e.code === 'KeyB' && !e.repeat && !isGenerating) {
      activeBiome = activeBiome === 'dday' ? 'underwater' : 'dday';
      rebuildActiveWorld(generateFreshMapSeed());
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    underwaterPost.setSize(w, h);
    marineSnow.setPixelRatio(dpr);
  });

  // ============================================================================
  // MAIN REAL-TIME RENDER LOOP
  // ============================================================================
  const clock = new THREE.Clock();
  const torchForward = new THREE.Vector3();
  let fpsAccum = 0;
  let fpsFrames = 0;

  function animate() {
    requestAnimationFrame(animate);
    if (isGenerating) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    sharedUniforms.uTime.value = elapsed;
    ddayUniforms.uTime.value = elapsed;

    diver.update(dt, elapsed);
    camera.updateMatrixWorld();

    // Keep texel-snapped Directional Shadow Frustum centered around camera across arbitrarily long 5X levels!
    const texelSize = (shadowExtent * 2) / 2048;
    const snapX = Math.round(camera.position.x / texelSize) * texelSize;
    const snapZ = Math.round(camera.position.z / texelSize) * texelSize;
    const targetY = activeBiome === 'dday' ? 4.0 : -6.0;
    sunLight.target.position.set(snapX, targetY, snapZ);
    sunLight.target.updateMatrixWorld();
    sunLight.position
      .copy(sunLight.target.position)
      .addScaledVector(sunDirection, activeBiome === 'dday' ? 115.0 : 78.0);

    // Update tactical flashlight / vehicle headlight cone
    torchForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    sharedUniforms.uTorchPos.value
      .copy(camera.position)
      .addScaledVector(torchForward, 0.4)
      .add(new THREE.Vector3(0, -0.25, 0));
    sharedUniforms.uTorchDir.value.copy(torchForward);
    ddayUniforms.uTorchPos.value.copy(sharedUniforms.uTorchPos.value);
    ddayUniforms.uTorchDir.value.copy(torchForward);

    if (activeBiome === 'dday') {
      if (currentDDayHandle?.update) currentDDayHandle.update(camera);
      renderer.render(scene, camera);
      minimap.update(camera, 'dday', currentDDayHandle);
    } else {
      currentFishHandle?.update(dt, camera.position);
      underwaterPost.render();
      minimap.update(camera, 'underwater', currentFishHandle);
    }

    // Update HUD telemetry
    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.25) {
      const fps = Math.round(fpsFrames / fpsAccum);
      if (hudFpsEl) hudFpsEl.textContent = String(fps);
      if (hudSpeedEl) hudSpeedEl.textContent = `${diver.getSpeedKmh()} km/h`;

      if (activeBiome === 'dday' && currentDDayHandle) {
        const distToWall = Math.max(0.0, camera.position.z - currentDDayHandle.wallZ);
        if (hudDepthEl) hudDepthEl.textContent = `${distToWall.toFixed(1)} m`;
      } else {
        const depthMeters = Math.max(0.5, WATER_SURFACE_Y - camera.position.y);
        if (hudDepthEl) hudDepthEl.textContent = `${depthMeters.toFixed(1)} m`;
      }

      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  animate();
}

init().catch((err) => {
  console.error('Frontier initialization error:', err);
  if (loaderStatus) {
    loaderStatus.textContent = `Initialization error: ${err.message}`;
  }
});
