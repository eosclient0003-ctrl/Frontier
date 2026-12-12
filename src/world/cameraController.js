import * as THREE from 'three';
import { sampleReefCaveSDF, raycastSDF, getActiveMaze, WATER_SURFACE_Y } from './sdfWorld.js';
import { clamp } from '../math/noise.js';

export function buildDynamicPresetsForMaze(maze) {
  if (!maze) return [];

  const epA = maze.entrancePortals[0];
  const epB = maze.entrancePortals[1] || epA;
  const pocket = maze.deadEndSpawns[0] || maze.nodes[0];
  const pocketHost = maze.nodes[pocket.hostIdx ?? 0] || maze.nodes[0];

  const route = maze.mainRouteNodes;
  const midNode = route[Math.floor(route.length * 0.5)] || maze.nodes[Math.floor(maze.nodes.length * 0.5)];
  const nextMid = route[Math.min(route.length - 1, Math.floor(route.length * 0.5) + 1)] || maze.exitChamber;

  return [
    {
      name: '1 · Reef Fish Shoals & Kelp Entrance A',
      pos: new THREE.Vector3(epA.x, epA.floorY + 3.0, epA.z + 12.0),
      lookAt: new THREE.Vector3(maze.nodes[0].x, maze.nodes[0].floorY + 4.2, maze.nodes[0].z)
    },
    {
      name: '2 · West Entrance B (Alt Start)',
      pos: new THREE.Vector3(epB.x, epB.floorY + 3.0, epB.z + 11.0),
      lookAt: new THREE.Vector3(maze.nodes[1].x, maze.nodes[1].floorY + 4.0, maze.nodes[1].z)
    },
    {
      name: '3 · Dead-End Spawn Cove (Player Start)',
      pos: new THREE.Vector3(pocket.x, pocket.floorY + 2.8, pocket.z),
      lookAt: new THREE.Vector3(pocketHost.x, pocketHost.floorY + 3.5, pocketHost.z)
    },
    {
      name: '4 · Mid-Course Multi-Path Slalom',
      pos: new THREE.Vector3(midNode.x, midNode.floorY + 2.8, midNode.z + 5.5),
      lookAt: new THREE.Vector3(nextMid.x, nextMid.floorY + 3.2, nextMid.z)
    },
    {
      name: '5 · Single Exit Portal & Kelp Finish',
      pos: new THREE.Vector3(maze.exitChamber.x, maze.exitChamber.floorY + 2.8, maze.exitChamber.z + 5.0),
      lookAt: new THREE.Vector3(maze.exitExterior.x, maze.exitExterior.floorY + 5.0, maze.exitExterior.z - 18.0)
    }
  ];
}

/**
 * Unreal Engine Viewport Freelook + Grounded Mode Controller:
 * - DEFAULT IN D-DAY: Unreal Editor 6-DOF Freelook FlyCam!
 *   - Hold RMB/LMB and drag to look, or press P / double-click for pointer-lock mouselook.
 *   - WASD = Fly Forward / Left / Backward / Right along look vector
 *   - E / Space = Fly World Up (+Y), Q / C = Fly World Down (-Y)
 *   - Mouse Wheel = Dynamically scale Unreal Camera Fly Speed (0.2x .. 8.0x) with HUD readout!
 *   - Shift = 3x Turbo Speed Boost!
 * - Press [V] or click Mode button anytime to switch between Unreal FreeCam and Grounded Trench Walk / Car Drive!
 */
export function createDiverController(camera, domElement, onPresetChange, onCameraStateChange) {
  let activeBiome = 'dday'; // 'underwater' | 'dday'
  let ddayHandle = null;
  let presets = [];

  // Default to Unreal Engine 6-DOF FreeLook in D-Day so the user can freely fly anywhere immediately!
  let groundedMode = false;
  let flySpeedMultiplier = 1.35; // Adjustable via Mouse Scroll Wheel just like Unreal Engine!
  let isPointerLocked = false;
  let spawnCycleIdx = 0;

  const velocity = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let carSpeed = 0.0;
  let steerRate = 0.0;
  let rollAngle = 0.0;

  const targetPos = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();
  let transitioning = false;
  let transitionProgress = 1.0;

  let autoDrift = false;
  let routeParam = 0.0;
  let activeAutoWaypoints = null;

  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false
  };

  let isDragging = false;
  let activeButton = -1;
  let prevX = 0;
  let prevY = 0;

  function notifyState() {
    if (onCameraStateChange) {
      onCameraStateChange({
        groundedMode,
        flySpeedMultiplier,
        isPointerLocked,
        modeLabel: getModeLabel()
      });
    }
  }

  function syncEulerFromCamera() {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
  }

  function ensureSafeUnderwaterPos(pos) {
    for (let iter = 0; iter < 5; iter++) {
      const d = sampleReefCaveSDF(pos.x, pos.y, pos.z);
      if (d >= 1.65) break;
      const eps = 0.35;
      const gx = sampleReefCaveSDF(pos.x + eps, pos.y, pos.z) - sampleReefCaveSDF(pos.x - eps, pos.y, pos.z);
      const gy = sampleReefCaveSDF(pos.x, pos.y + eps, pos.z) - sampleReefCaveSDF(pos.x, pos.y - eps, pos.z);
      const gz = sampleReefCaveSDF(pos.x, pos.y, pos.z + eps) - sampleReefCaveSDF(pos.x, pos.y, pos.z - eps);
      const glen = Math.hypot(gx, gy, gz) || 1.0;
      const push = 1.7 - d;
      pos.x += (gx / glen) * push;
      pos.y += (gy / glen) * push;
      pos.z += (gz / glen) * push;
    }
  }

  function configureForBiome(biome, ddayWorld = null) {
    activeBiome = biome;
    ddayHandle = ddayWorld;
    spawnCycleIdx = biome === 'dday' ? -1 : 0;
    routeParam = 0.0;
    carSpeed = 0.0;
    velocity.set(0, 0, 0);
    euler.z = 0;

    if (biome === 'dday' && ddayWorld) {
      groundedMode = false; // Unreal FreeLook default on D-Day so user can inspect hedgehogs, bunkers & Giant Wall freely!
      presets = ddayWorld.presets;
      activeAutoWaypoints = ddayWorld.autoRoute;
    } else {
      groundedMode = false; // Also allow Unreal FreeLook default or toggle via V
      const maze = getActiveMaze();
      presets = buildDynamicPresetsForMaze(maze);
      activeAutoWaypoints = maze?.allStartZones?.[0]?.routeToExit || null;
    }
    goToPreset(0, true);
    notifyState();
  }

  function focusOnViewpoint(p, index, instant = false) {
    const safePos = p.pos.clone();
    if (activeBiome === 'underwater') {
      ensureSafeUnderwaterPos(safePos);
    }

    const dummyCam = camera.clone();
    dummyCam.position.copy(safePos);
    dummyCam.lookAt(p.lookAt);

    if (instant) {
      camera.position.copy(safePos);
      camera.quaternion.copy(dummyCam.quaternion);
      syncEulerFromCamera();
      velocity.set(0, 0, 0);
      carSpeed = 0.0;
      transitioning = false;
    } else {
      targetPos.copy(safePos);
      targetQuat.copy(dummyCam.quaternion);
      transitioning = true;
      transitionProgress = 0.0;
      velocity.set(0, 0, 0);
      carSpeed = 0.0;
    }

    if (onPresetChange) onPresetChange(index, p);
  }

  function goToPreset(index, instant = false) {
    if (!presets.length) return;
    focusOnViewpoint(presets[index] || presets[0], index, instant);
  }

  function cycleStartZone() {
    if (activeBiome === 'dday' && ddayHandle) {
      const entrances = ddayHandle.gatePresets?.length
        ? ddayHandle.gatePresets : ddayHandle.presets;
      spawnCycleIdx = (spawnCycleIdx + 1) % entrances.length;
      focusOnViewpoint(entrances[spawnCycleIdx], -1);
      return { label: entrances[spawnCycleIdx].name };
    }

    const maze = getActiveMaze();
    if (!maze || !maze.allStartZones.length) return null;
    spawnCycleIdx = (spawnCycleIdx + 1) % maze.allStartZones.length;
    const sz = maze.allStartZones[spawnCycleIdx];

    const safePos = new THREE.Vector3(sz.pos.x, sz.pos.y + 2.8, sz.pos.z);
    ensureSafeUnderwaterPos(safePos);

    const dummyCam = camera.clone();
    dummyCam.position.copy(safePos);
    dummyCam.lookAt(sz.lookTarget.x, sz.lookTarget.floorY + 3.0, sz.lookTarget.z);

    targetPos.copy(safePos);
    targetQuat.copy(dummyCam.quaternion);
    transitioning = true;
    transitionProgress = 0.0;
    carSpeed = 0.0;
    velocity.set(0, 0, 0);

    activeAutoWaypoints = sz.routeToExit;
    routeParam = 0.0;
    return sz;
  }

  // Prevent browser context menu on Right-Click so RMB Unreal Freelook works seamlessly!
  domElement.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  // Optional hands-free viewport lock (button, P or double-click); Esc releases.
  function togglePointerLock() {
    if (document.pointerLockElement === domElement) {
      document.exitPointerLock?.();
    } else {
      // Pointer lock can be declined by an embed/browser; RMB drag still works.
      try {
        const request = domElement.requestPointerLock?.();
        request?.catch?.(() => {});
      } catch {
        // SecurityError when the preview iframe disallows pointer lock.
      }
    }
  }
  domElement.addEventListener('dblclick', togglePointerLock);

  if (typeof document !== 'undefined') {
    document.addEventListener('pointerlockchange', () => {
      isPointerLocked = document.pointerLockElement === domElement;
      notifyState();
    });
  }

  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2 && e.button !== 1) return;
    if (e.button !== 0) e.preventDefault();
    isDragging = true;
    activeButton = e.button;
    prevX = e.clientX;
    prevY = e.clientY;
    transitioning = false;
    autoDrift = false;
    domElement.setPointerCapture?.(e.pointerId);
  });

  window.addEventListener('pointermove', (e) => {
    // Support BOTH Pointer-Lock mouselook AND RMB/LMB hold-drag Unreal Freelook!
    if (isPointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      euler.y -= dx * 0.0024;
      euler.x = clamp(euler.x - dy * 0.0024, -Math.PI * 0.49, Math.PI * 0.49);
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);
      return;
    }

    if (!isDragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;

    // Middle-mouse drag = Unreal planar truck/pedestal pan!
    if (activeButton === 1 && !groundedMode) {
      const panScale = 0.08 * flySpeedMultiplier;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(right, -dx * panScale);
      camera.position.addScaledVector(up, dy * panScale);
      return;
    }

    euler.y -= dx * 0.0032;
    euler.x = clamp(euler.x - dy * 0.0032, -Math.PI * 0.49, Math.PI * 0.49);
    if (!groundedMode) euler.z = 0;
    camera.quaternion.setFromEuler(euler);
  });

  window.addEventListener('pointerup', (e) => {
    isDragging = false;
    activeButton = -1;
    if (domElement.hasPointerCapture?.(e.pointerId)) {
      domElement.releasePointerCapture(e.pointerId);
    }
  });
  domElement.addEventListener('lostpointercapture', () => {
    isDragging = false;
    activeButton = -1;
  });

  // Unreal Engine style Mouse-Wheel:
  // While holding RMB (or in FreeLook), mouse-wheel adjusts Fly Speed Multiplier (0.2x .. 8.0x)!
  domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      transitioning = false;
      if (!groundedMode) {
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        flySpeedMultiplier = clamp(flySpeedMultiplier * factor, 0.2, 8.0);
        notifyState();
      } else {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        velocity.addScaledVector(forward, -Math.sign(e.deltaY) * 4.2);
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'Space':
      case 'KeyE':
        if (e.code === 'Space') e.preventDefault();
        keys.up = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'KeyC':
      case 'KeyQ':
        keys.down = true;
        transitioning = false;
        autoDrift = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        keys.boost = true;
        break;
      case 'BracketRight':
      case 'Equal':
        flySpeedMultiplier = clamp(flySpeedMultiplier * 1.25, 0.2, 8.0);
        notifyState();
        break;
      case 'BracketLeft':
      case 'Minus':
        flySpeedMultiplier = clamp(flySpeedMultiplier / 1.25, 0.2, 8.0);
        notifyState();
        break;
      case 'Digit1':
        goToPreset(0);
        break;
      case 'Digit2':
        goToPreset(1);
        break;
      case 'Digit3':
        goToPreset(2);
        break;
      case 'Digit4':
        goToPreset(3);
        break;
      case 'Digit5':
        goToPreset(4);
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = false;
        break;
      case 'Space':
      case 'KeyE':
        keys.up = false;
        break;
      case 'KeyC':
      case 'KeyQ':
        keys.down = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        keys.boost = false;
        break;
    }
  });

  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);

  function resolveUnderwaterCollision(pos, clearance = 1.55) {
    const maze = getActiveMaze();
    const maxZ = (maze ? maze.portalOutZ : 190.0) + 60.0;
    pos.y = Math.min(pos.y, WATER_SURFACE_Y - 1.2);
    pos.x = clamp(pos.x, -165, 165);
    pos.z = clamp(pos.z, -maxZ, maxZ);

    const d = sampleReefCaveSDF(pos.x, pos.y, pos.z);
    if (d < clearance) {
      const eps = 0.35;
      const gx = sampleReefCaveSDF(pos.x + eps, pos.y, pos.z) - sampleReefCaveSDF(pos.x - eps, pos.y, pos.z);
      const gy = sampleReefCaveSDF(pos.x, pos.y + eps, pos.z) - sampleReefCaveSDF(pos.x, pos.y - eps, pos.z);
      const gz = sampleReefCaveSDF(pos.x, pos.y, pos.z + eps) - sampleReefCaveSDF(pos.x, pos.y, pos.z - eps);
      const glen = Math.hypot(gx, gy, gz) || 1.0;
      const push = clearance - d;
      pos.x += (gx / glen) * push;
      pos.y += (gy / glen) * push;
      pos.z += (gz / glen) * push;
    }
  }

  function updateAutoTour(dt) {
    if (activeBiome === 'dday' && ddayHandle) {
      const pts = ddayHandle.autoRoute;
      if (!pts || pts.length < 2) return;
      routeParam += dt * 0.24;
      if (routeParam >= pts.length - 1) routeParam = 0.0;
      const i = Math.floor(routeParam);
      const t = routeParam - i;
      const a = pts[i];
      const b = pts[Math.min(i + 1, pts.length - 1)];
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const py = ddayHandle.sampleGroundHeight(px, pz) + 4.5;
      camera.position.lerp(new THREE.Vector3(px, py, pz), 1.0 - Math.exp(-dt * 2.8));

      const lookZ = Math.max(ddayHandle.wallZ, pz - 36.0);
      const lookTarget = new THREE.Vector3(
        ddayHandle.approachGatePositionsX?.[0] ?? ddayHandle.gatePositionsX[0],
        14.0, ddayHandle.wallZ);
      const midLook = new THREE.Vector3(px * 0.5 + lookTarget.x * 0.5, py + 2.0, lookZ).lerp(lookTarget, 0.38);
      const m = new THREE.Matrix4().lookAt(camera.position, midLook, tmpUp);
      camera.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), 1.0 - Math.exp(-dt * 2.8));
      syncEulerFromCamera();
      return;
    }

    const maze = getActiveMaze();
    if (!maze) return;
    const waypoints = activeAutoWaypoints || [maze.entrancePortals[0], ...maze.mainRouteNodes, maze.exitExterior];
    if (waypoints.length < 2) return;

    routeParam += dt * 0.38;
    if (routeParam >= waypoints.length - 1) {
      const nextZone = maze.allStartZones[(spawnCycleIdx++) % maze.allStartZones.length];
      activeAutoWaypoints = nextZone.routeToExit;
      routeParam = 0.0;
      return;
    }

    const segIdx = Math.floor(routeParam);
    const t = routeParam - segIdx;
    const a = waypoints[segIdx];
    const b = waypoints[Math.min(segIdx + 1, waypoints.length - 1)];

    const desired = new THREE.Vector3(
      a.x + (b.x - a.x) * t,
      a.floorY + (b.floorY - a.floorY) * t + 2.45,
      a.z + (b.z - a.z) * t
    );
    resolveUnderwaterCollision(desired, 2.15);
    camera.position.lerp(desired, 1.0 - Math.exp(-dt * 3.4));

    const aheadParam = Math.min(routeParam + 0.48, waypoints.length - 1);
    const ai = Math.floor(aheadParam);
    const at = aheadParam - ai;
    const ca = waypoints[ai];
    const cb = waypoints[Math.min(ai + 1, waypoints.length - 1)];
    const lookTarget = new THREE.Vector3(
      ca.x + (cb.x - ca.x) * at,
      ca.floorY + (cb.floorY - ca.floorY) * at + 2.75,
      ca.z + (cb.z - ca.z) * at
    );

    const m = new THREE.Matrix4().lookAt(camera.position, lookTarget, tmpUp);
    camera.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), 1.0 - Math.exp(-dt * 3.6));
    syncEulerFromCamera();
  }

  function update(dt, elapsed) {
    if (autoDrift) {
      updateAutoTour(dt);
      return;
    }

    if (transitioning) {
      transitionProgress = Math.min(1.0, transitionProgress + dt * 1.35);
      const ease = 1.0 - Math.pow(1.0 - transitionProgress, 3.0);
      camera.position.lerp(targetPos, clamp(dt * 5.4 + ease * 0.09, 0, 1));
      camera.quaternion.slerp(targetQuat, clamp(dt * 5.6 + ease * 0.09, 0, 1));
      syncEulerFromCamera();
      if (camera.position.distanceTo(targetPos) < 0.08 && transitionProgress >= 1.0) {
        transitioning = false;
      }
      return;
    }

    // ========================================================================
    // UNREAL ENGINE 6-DOF FREELOOK CAMERA (Works seamlessly in BOTH Biomes!)
    // ========================================================================
    if (!groundedMode) {
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);

      const baseSpeed = 24.0 * flySpeedMultiplier * (keys.boost ? 2.85 : 1.0);
      tmpForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      tmpRight.set(1, 0, 0).applyQuaternion(camera.quaternion);

      const targetVel = new THREE.Vector3();
      if (keys.forward) targetVel.add(tmpForward);
      if (keys.backward) targetVel.sub(tmpForward);
      if (keys.right) targetVel.add(tmpRight);
      if (keys.left) targetVel.sub(tmpRight);
      if (keys.up) targetVel.y += 1.0;
      if (keys.down) targetVel.y -= 1.0;

      if (targetVel.lengthSq() > 0) {
        targetVel.normalize().multiplyScalar(baseSpeed);
      }

      // Crisp Unreal Editor exponential damping
      velocity.lerp(targetVel, 1.0 - Math.exp(-12.0 * dt));
      camera.position.addScaledVector(velocity, dt);

      // Deliberately NO terrain, wall, height, or lateral clamps in FreeLook.
      // Fly over, under and through each citadel tier or inspect cave roofs from outside.
      // Collision remains exclusive to the grounded Foot Scout / Car Drive modes.
      return;
    }

    // ========================================================================
    // GROUNDED MODES: D-Day Trench Foot Scout OR Underwater Car Drive
    // ========================================================================
    if (activeBiome === 'dday' && ddayHandle) {
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);

      const walkSpeed = keys.boost ? 18.0 : 8.5;
      const flatFwd = new THREE.Vector3(-Math.sin(euler.y), 0, -Math.cos(euler.y));
      const flatRight = new THREE.Vector3(Math.cos(euler.y), 0, -Math.sin(euler.y));

      const move = new THREE.Vector3();
      if (keys.forward) move.add(flatFwd);
      if (keys.backward) move.sub(flatFwd);
      if (keys.right) move.add(flatRight);
      if (keys.left) move.sub(flatRight);
      if (move.lengthSq() > 0) move.normalize().multiplyScalar(walkSpeed);

      velocity.x += (move.x - velocity.x) * Math.min(1.0, dt * 10.0);
      velocity.z += (move.z - velocity.z) * Math.min(1.0, dt * 10.0);
      velocity.y = 0;

      const previousPosition = camera.position.clone();
      camera.position.x += velocity.x * dt;
      camera.position.z += velocity.z * dt;
      ddayHandle.resolveCollision(camera.position, previousPosition);

      const groundY = ddayHandle.sampleWalkHeight
        ? ddayHandle.sampleWalkHeight(camera.position.x, camera.position.z)
        : ddayHandle.sampleGroundHeight(camera.position.x, camera.position.z);
      camera.position.y += (groundY + 1.82 - camera.position.y) * Math.min(1.0, dt * 12.0);
      return;
    }

    // Underwater Car Drive
    const maxSpeed = keys.boost ? 38.0 : 22.0;
    const accel = keys.boost ? 42.0 : 24.0;

    if (keys.forward) {
      carSpeed = Math.min(maxSpeed, carSpeed + accel * dt);
    } else if (keys.backward) {
      carSpeed = Math.max(-13.0, carSpeed - accel * 0.9 * dt);
    } else {
      carSpeed *= Math.exp(-3.2 * dt);
    }

    const steerInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const targetSteer = steerInput * 1.75;
    steerRate += (targetSteer - steerRate) * Math.min(1.0, dt * 9.0);
    euler.y += steerRate * dt * (carSpeed >= -0.5 ? 1.0 : -1.0);

    const targetRoll = steerRate * clamp(Math.abs(carSpeed) / 22.0, 0.15, 1.0) * 0.085;
    rollAngle += (targetRoll - rollAngle) * Math.min(1.0, dt * 8.0);
    euler.z = rollAngle;
    camera.quaternion.setFromEuler(euler);

    camera.position.x += -Math.sin(euler.y) * carSpeed * dt;
    camera.position.z += -Math.cos(euler.y) * carSpeed * dt;

    const groundRay = raycastSDF(camera.position.x, camera.position.y + 2.5, camera.position.z, 0, -1, 0, 18.0, 36);
    if (groundRay.hit && groundRay.ny > 0.35) {
      camera.position.y += (groundRay.y + 1.85 - camera.position.y) * Math.min(1.0, dt * 8.5);
    }

    if (keys.up) camera.position.y += 8.0 * dt;
    if (keys.down) camera.position.y -= 8.0 * dt;

    const bx = camera.position.x;
    const bz = camera.position.z;
    resolveUnderwaterCollision(camera.position, 1.65);
    const pushed = Math.hypot(camera.position.x - bx, camera.position.z - bz);
    if (pushed > 0.02) carSpeed *= Math.max(0.76, 1.0 - pushed * 0.35);
  }

  function getModeLabel() {
    if (!groundedMode) {
      return `Cam: Unreal FreeLook (${flySpeedMultiplier.toFixed(1)}x)`;
    }
    return activeBiome === 'dday' ? 'Cam: Trench Walk' : 'Cam: Car Drive';
  }

  return {
    update,
    goToPreset,
    cycleStartZone,
    configureForBiome,
    setGroundedMode(val) {
      groundedMode = val;
      carSpeed = 0.0;
      velocity.set(0, 0, 0);
      euler.z = 0;
      notifyState();
    },
    isGroundedMode() {
      return groundedMode;
    },
    getFlySpeedMultiplier() {
      return flySpeedMultiplier;
    },
    setFlySpeedMultiplier(v) {
      flySpeedMultiplier = clamp(v, 0.2, 8.0);
      notifyState();
    },
    togglePointerLock,
    isPointerLocked() {
      return isPointerLocked;
    },
    getModeLabel,
    getSpeedKmh() {
      if (activeBiome === 'underwater' && groundedMode) {
        return Math.round(Math.abs(carSpeed) * 3.6);
      }
      return Math.round(velocity.length() * 3.6);
    },
    setAutoDrift(val) {
      autoDrift = val;
      if (val) transitioning = false;
    },
    isAutoDrift() {
      return autoDrift;
    }
  };
}
