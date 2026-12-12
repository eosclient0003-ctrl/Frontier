import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildProceduralDDayWorld } from '../src/world/ddayFortressGenerator.js';
import { generateFortressLayout, breachLaneX } from '../src/world/fortressLayout.js';
import { nextUniqueMapSeed } from '../src/math/mapSeed.js';
import { distToSeg2D } from '../src/math/noise.js';
import { createMinimapRenderer } from '../src/ui/minimap.js';
import { createDiverController } from '../src/world/cameraController.js';

function uniforms() {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.7) },
    uCoastalFogColor: { value: new THREE.Color(0.5, 0.55, 0.6) },
    uCoastalFogDensity: { value: 0.0021 },
    uTorchOn: { value: 1 }
  };
}

function role(group, name, tier = null) {
  return group.children.filter((mesh) => mesh.userData.fortificationRole === name &&
    (tier === null || mesh.userData.tierIndex === tier));
}

test('new assaults never reuse a seed, even with repeating or missing crypto', () => {
  const used = new Set();
  let draws = 0;
  const repeatingCrypto = {
    getRandomValues(array) {
      draws++;
      array[0] = 0xaca4caca;
      return array;
    }
  };
  const starts = Array.from({ length: 128 }, () =>
    nextUniqueMapSeed(used, repeatingCrypto));
  assert.equal(draws, 128);
  assert.equal(starts[0], 0xaca4caca);
  assert.equal(starts[1], (0xaca4caca + 0x9e3779b9) >>> 0);
  assert.equal(new Set(starts).size, 128);
  assert.ok(starts.every((seed) => Number.isInteger(seed) &&
    seed >= 0 && seed <= 0xffffffff));
  const fallbackA = nextUniqueMapSeed(used, null, () => 0);
  const fallbackB = nextUniqueMapSeed(used, null, () => 0);
  assert.notEqual(fallbackA, fallbackB);
  assert.equal(used.size, 130);
});

test('different seeds create reproducible, visibly distinct angled and enclosed site plans', () => {
  const args = {
    lengthMultiplier: 2.25, halfWidthX: 140,
    wallZ: -191, startBeachZ: 191,
    approachGatePositionsX: [0, -112, -56, 56, 112]
  };
  const plans = Array.from({ length: 20 }, (_, index) =>
    generateFortressLayout({ ...args, seed: index + 101 }));
  const signature = (plan) => JSON.stringify({
    courts: plan.strongpoints.map(({ x, z, shape, courtyard, bunker }) =>
      [x, z, shape, courtyard, bunker]),
    facets: plan.wallSegments,
    trenches: plan.trenchSegments
  });
  assert.equal(signature(generateFortressLayout({ ...args, seed: 101 })),
    signature(plans[0]), 'replaying a seed exactly replays the plan');
  assert.equal(new Set(plans.map(signature)).size, plans.length,
    'every independent seed has a different physical plan');
  assert.ok(new Set(plans.map((plan) => plan.strongpoints.length)).size > 1,
    'the number of strongpoints is not a fixed grid');

  for (const plan of plans) {
    assert.ok(plan.strongpoints.length >= 15);
    assert.ok(new Set(plan.strongpoints.map((s) => s.shape)).size >= 5,
      'horseshoes, chevrons, doglegs, crowns and angled posts all appear');
    assert.ok(new Set(plan.strongpoints.map((s) => s.bunker)).size >= 5);
    assert.ok(plan.strongpoints.some((s) => s.courtyard),
      'walk-in compound courts are placed');
    assert.ok(plan.wallPaths.some((p) => p.kind === 'flank' ||
      p.kind === 'courtyard'));
    assert.ok(new Set(plan.trenchSegments.map((seg) => seg.role)).size >= 3,
      'communication and branch trenches replace a uniform trench row');
    const steepFacets = plan.wallSegments.filter((seg) =>
      Math.abs(Math.atan2(seg.bz - seg.az, seg.bx - seg.ax)) > 0.38);
    assert.ok(steepFacets.length > plan.wallSegments.length * 0.4,
      'most of the concrete trace is purposefully angled, not horizontal');
    for (const site of plan.strongpoints) {
      const xs = site.points.map((point) => point.x);
      const zs = site.points.map((point) => point.z);
      assert.ok(Math.max(...xs) - Math.min(...xs) > 19);
      assert.ok(Math.max(...zs) - Math.min(...zs) > 14);
    }
    for (const seg of plan.wallSegments) {
      for (let i = 0; i <= 8; i++) {
        const x = seg.ax + (seg.bx - seg.ax) * i / 8;
        const z = seg.az + (seg.bz - seg.az) * i / 8;
        assert.equal(plan.isOnBreachPath(x, z, 6.6), false,
          'a wall facet cannot seal a curved gate approach');
      }
    }
  }
});

test('shaped strongpoints are physical and every seeded approach remains navigable', () => {
  for (const [seed, length] of [[101, 1], [702, 2.25], [903, 5]]) {
    const scene = new THREE.Scene();
    const world = buildProceduralDDayWorld(scene, seed, length, uniforms());
    try {
      const group = scene.children[0];
      const walls = world.wallSegTransforms;
      assert.ok(walls.length > 50);
      assert.ok(walls.some((w) => Math.abs(w.ry) > 0.65),
        'bent walls have real mesh rotations');
      assert.ok(new Set(walls.map((w) => Math.round(w.sx * 10))).size > 4,
        'wall modules are scaled to their polygonal endpoints');
      for (const name of ['infantry-command', 'alternate-command',
        'octagonal-gun-pit', 'regelbau-casemate', 'autocannon']) {
        const [mesh] = role(group, name);
        assert.ok(mesh?.isInstancedMesh && mesh.count > 0,
          `the ${name} emplacement exists in the modeled court`);
      }
      for (const name of ['infantry-command', 'alternate-command']) {
        const [mesh] = role(group, name);
        assert.ok(mesh.geometry.attributes.position.count > 1400,
          'the faceted bunker roof is real polygonal geometry');
        mesh.geometry.computeBoundingBox();
        assert.ok(mesh.geometry.boundingBox.max.y > 5.5);
      }
      const facet = world.wallSegments.find((seg) => seg.kind === 'redoubt');
      const px = (facet.ax + facet.bx) * 0.5;
      const pz = (facet.az + facet.bz) * 0.5;
      const body = new THREE.Vector3(px, 3, pz);
      world.resolveCollision(body, new THREE.Vector3(px, 3, pz + 3));
      assert.ok(distToSeg2D(body.x, body.z,
        facet.ax, facet.az, facet.bx, facet.bz).dist > 1.5,
      'a walker is physically pushed off the same angled wall drawn on the radar');

      for (const gateX of world.approachGatePositionsX) {
        for (let z = world.startBeachZ - 3; z >= world.wallZ + 6; z -= 3) {
          const x = breachLaneX(gateX, z, world.wallZ);
          const pos = new THREE.Vector3(x, world.sampleWalkHeight(x, z) + 1.82, z);
          world.resolveCollision(pos, new THREE.Vector3(x, pos.y, z + 3));
          assert.ok(Math.hypot(pos.x - x, pos.z - z) < 0.02,
            `the five entrance corridors stay open at seed ${seed}, z=${z}`);
        }
      }
      for (const w of walls.slice(0, 90)) {
        const ca = Math.cos(w.ry);
        const sa = Math.sin(w.ry);
        for (const lx of [-w.length * 0.44, w.length * 0.44]) {
          const x = w.x + lx * ca;
          const z = w.z - lx * sa;
          assert.ok(world.sampleGroundHeight(x, z) - w.y < 2.55,
            'connected redoubt facets sit above their graded terrace');
        }
      }
    } finally {
      world.dispose();
      assert.equal(scene.children.length, 0);
    }
  }
});

test('fortress radar traces the same clipped angled endpoints as the actual wall', () => {
  const scene = new THREE.Scene();
  const world = buildProceduralDDayWorld(scene, 684201, 2.25, uniforms());
  try {
    const redoubtStrokes = [];
    let currentPath = [];
    const ctx = {
      beginPath() { currentPath = []; },
      moveTo(x, y) { currentPath.push([x, y]); },
      lineTo(x, y) { currentPath.push([x, y]); },
      stroke() {
        if (this.strokeStyle === 'rgba(243, 219, 174, 0.95)') {
          redoubtStrokes.push(currentPath);
        }
      },
      clearRect() {}, fillRect() {}, fill() {}, closePath() {},
      ellipse() {}, arc() {}, fillText() {}, save() {}, restore() {},
      translate() {}, rotate() {}
    };
    const radar = createMinimapRenderer({
      width: 164, height: 288,
      getContext: () => ctx
    });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 20, world.startBeachZ);
    camera.updateMatrixWorld();
    radar.update(camera, 'dday', world);
    const redoubts = world.wallSegments.filter((seg) => seg.kind === 'redoubt');
    assert.equal(redoubtStrokes.length, redoubts.length);
    const seg = redoubts[0];
    const x = (wx) => ((wx + 158) / 316) * 164;
    const y = (wz) => ((wz - (world.wallZ - 112)) /
      (world.startBeachZ + 28 - (world.wallZ - 112))) * 288;
    assert.deepEqual(redoubtStrokes[0], [
      [x(seg.ax), y(seg.az)], [x(seg.bx), y(seg.bz)]
    ]);
    assert.ok(redoubtStrokes.some(([[, ay], [, by]]) =>
      Math.abs(ay - by) > 2.5), 'radar draws angular facets, not horizontal dashes');
  } finally {
    world.dispose();
  }
});

test('three connected 3.6km citadel arrays have true gate openings and unique raised layers', () => {
  const scene = new THREE.Scene();
  const world = buildProceduralDDayWorld(scene, 12345, 2.25, uniforms());
  try {
    const group = scene.children.at(-1);
    assert.equal(world.wallSpanX, 3612);
    assert.equal(world.wallTileWidth, 28);
    assert.equal(world.wallTileCount, 129);
    assert.equal(world.wallLayers.length, 3);
    assert.deepEqual(world.wallLayers.map((l) => l.crestY), [24, 53, 88]);
    assert.equal(world.wallLayers[1].z, world.wallZ - 36);
    assert.equal(world.wallLayers[2].z, world.wallZ - 78);
    assert.equal(world.gateCount, 17);
    assert.equal(world.approachGateCount, 5);
    assert.deepEqual(world.approachGatePositionsX,
      [0, -112, -56, 56, 112]);
    assert.equal(world.gateLampCount, 17 * 3 * 2);
    assert.equal(new Set(world.gatePositionsX).size, 17);
    assert.ok(world.gatePositionsX.every((x) => Math.abs(x) <= world.wallSpanX * 0.5));

    for (let tier = 0; tier < 3; tier++) {
      const tiles = role(group, 'curtain', tier);
      assert.ok(tiles.length >= 14, `layer ${tier} has multiple cullable chunks`);
      assert.ok(tiles.every((m) => m.isInstancedMesh && m.count <= 8));
      assert.equal(tiles.reduce((n, mesh) => n + mesh.count, 0), 129 - world.gateCount);
      assert.equal(role(group, 'gatehouse', tier).length, world.gateCount);

      const xs = [];
      const matrix = new THREE.Matrix4();
      for (const mesh of tiles) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          const pos = new THREE.Vector3().setFromMatrixPosition(matrix);
          assert.equal(pos.z, world.wallLayers[tier].z);
          xs.push(pos.x);
        }
      }
      assert.equal(new Set(xs).size, xs.length, 'tiles do not overlap or leave gaps');
      assert.equal(Math.min(...xs), -64 * world.wallTileWidth);
      assert.equal(Math.max(...xs), 64 * world.wallTileWidth);
      for (const gateX of world.gatePositionsX) {
        assert.equal(xs.includes(gateX), false, 'no solid curtain behind the gate');
        assert.equal(Math.abs(gateX % 28), 0, 'portal sits exactly on the module grid');
      }
    }

    assert.ok(role(group, 'watchtower', 0).length > 1);
    assert.ok(role(group, 'wall-bastion', 2).length > 1);
    assert.ok(role(group, 'kill-court').length > 2);
    assert.equal(role(group, 'gate-floodlights')[0].count, 102);
    assert.equal(role(group, 'gate-light-halos')[0].count, 102);
    assert.equal(group.children.filter((object) => object.isPointLight).length, 6,
      'lights are pooled instead of adding 102 dynamic lights');

    // The central door has an actual walk/fly-through opening; its former
    // shadow backdrop must not secretly seal any of the three tiers.
    scene.updateMatrixWorld(true);
    for (let tier = 0; tier < 3; tier++) {
      const z = world.wallLayers[tier].z;
      const y = [5, 11, 21][tier];
      const ray = new THREE.Raycaster(new THREE.Vector3(0, y, z + 18),
        new THREE.Vector3(0, 0, -1), 0.1, 36);
      assert.equal(ray.intersectObjects(role(group, 'gatehouse', tier)).length,
        0, `tier ${tier} portal is not blocked by opaque concrete`);
    }
  } finally {
    world.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test('the five lit entrances have solid ramped floors and grounded walk-throughs', () => {
  const scene = new THREE.Scene();
  const world = buildProceduralDDayWorld(scene, 75432, 2.25, uniforms());
  try {
    scene.updateMatrixWorld(true);
    const [foundation] = role(scene.children[0], 'citadel-foundation');
    assert.ok(foundation);
    for (const gateX of world.approachGatePositionsX) {
      const point = new THREE.Vector3(gateX, 2, world.wallZ + 12);
      let previousHeight = world.sampleWalkHeight(gateX, point.z);
      for (let behind = -11; behind <= 90; behind += 1) {
        const previous = point.clone();
        const targetZ = world.wallZ - behind;
        point.z = targetZ;
        world.resolveCollision(point, previous);
        assert.ok(Math.abs(point.z - targetZ) < 0.02,
          `gate x=${gateX} remains walkable through every wall tier`);
        const height = world.sampleWalkHeight(point.x, point.z);
        assert.ok(Math.abs(height - previousHeight) < 0.68,
          'ramps have a continuous walkable rise without a sudden 6m step');
        previousHeight = height;
      }
      for (const behind of [20, 30, 40, 59, 65, 70, 78, 90]) {
        const z = world.wallZ - behind;
        const ray = new THREE.Raycaster(new THREE.Vector3(gateX, 120, z),
          new THREE.Vector3(0, -1, 0), 0.1, 130);
        const [hit] = ray.intersectObject(foundation);
        assert.ok(hit, 'the ramp has actual collision/visible floor geometry');
        assert.ok(Math.abs(hit.point.y - world.sampleWalkHeight(gateX, z)) < 0.08,
          'walking height agrees with the cast concrete ramp mesh');
      }
    }
    const offGate = new THREE.Vector3(28, 2, world.wallZ + 8);
    world.resolveCollision(offGate, new THREE.Vector3(28, 2, world.wallZ + 12));
    assert.ok(offGate.z >= world.wallZ + 9.6 - 0.02,
      'solid curtain blocks grounded movement away from gates');
    const keepFace = new THREE.Vector3(28, 8, world.wallZ - 63);
    world.resolveCollision(keepFace,
      new THREE.Vector3(28, 8, world.wallZ - 60));
    assert.ok(keepFace.z >= world.wallZ - 61.0,
      'the 16m inner retaining face also requires a gate ramp');
  } finally {
    world.dispose();
  }
});

test('hedgehogs rest on three level feet; bunker, steel glacis and parapet meshes are geometric', () => {
  const scene = new THREE.Scene();
  const world = buildProceduralDDayWorld(scene, 888333, 1.0, uniforms());
  try {
    const group = scene.children.at(-1);
    const [hedgehogs] = role(group, 'hedgehog');
    assert.ok(hedgehogs.count > 60, 'broken obstacle fields remain substantial');
    const hGeo = hedgehogs.geometry;
    hGeo.computeBoundingBox();
    assert.ok(hGeo.boundingBox.min.y > -0.2 && hGeo.boundingBox.min.y < 0.08);
    assert.ok(hGeo.boundingBox.max.y > 1.8);
    assert.ok(hGeo.attributes.position.count > 1500, 'true L-beams, gussets and rivets');
    assert.ok(role(group, 'parapet')[0].geometry.attributes.position.count > 1500);
    assert.ok(role(group, 'bastion-wall')[0].geometry.attributes.position.count > 1500);
    assert.ok(role(group, 'octagonal-gun-pit')[0].geometry.attributes.position.count > 9000);
    assert.ok(role(group, 'regelbau-casemate')[0].geometry.attributes.position.count > 2000);
    assert.ok(world.wallSegTransforms.length > 50,
      'multiple connected shaped courts replace the former straight row');

    // Validate front face winding and exposed walls by actually raycasting the
    // first curtain at a point which is not a gate, instead of merely counting boxes.
    const x = [0, 28, 56, 84].find((candidate) =>
      !world.gatePositionsX.includes(candidate));
    scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, 12, world.wallZ + 25),
      new THREE.Vector3(0, 0, -1), 0.01, 100
    );
    assert.ok(ray.intersectObjects(role(group, 'curtain', 0)).length > 0);
  } finally {
    world.dispose();
  }
});

test('seeded hills create real multi-height terrain and approach ramps at every local gate', () => {
  const seed = 442419;
  let repeatHills;
  let repeatSample;
  for (const length of [1, 2.25, 5]) {
    const scene = new THREE.Scene();
    const world = buildProceduralDDayWorld(scene, seed, length, uniforms());
    try {
      assert.ok(world.hills.length >= 9);
      const heights = [];
      for (let z = world.wallZ + 32; z < world.startBeachZ; z += 15) {
        for (let x = -130; x <= 130; x += 13) {
          heights.push(world.sampleGroundHeight(x, z));
        }
      }
      assert.ok(Math.max(...heights) - Math.min(...heights) > 10,
        'terrain geometry has prominent hills and valleys');
      assert.ok(Math.max(...heights) > 9, 'a raised hill is visible above the beach');

      for (const gateX of world.approachGatePositionsX) {
        const threshold = world.sampleGroundHeight(gateX, world.wallZ + 8);
        assert.ok(threshold > 0 && threshold < 0.85,
          'each gate has a smoothly graded, level entrance threshold');
        assert.ok(world.sampleGroundHeight(gateX, world.wallZ + 36) < 9,
          'the approach to each gate is not a sheer cliff');
      }
      // Hollow gun pits and V-notched parapets must stay above the hill mesh.
      for (const bunker of world.octBunkerTransforms) {
        let deepestFill = -Infinity;
        for (const dx of [-5, 0, 5]) {
          for (const dz of [-5, 0, 5]) {
            deepestFill = Math.max(deepestFill,
              world.sampleGroundHeight(bunker.x + dx, bunker.z + dz) - bunker.y);
          }
        }
        assert.ok(deepestFill < 1.9, 'the bunker floor is not buried by a hill');
      }
      for (const wall of world.wallSegTransforms) {
        let deepestFill = -Infinity;
        const ca = Math.cos(wall.ry);
        const sa = Math.sin(wall.ry);
        for (const lx of [-wall.length * 0.44, 0, wall.length * 0.44]) {
          for (const lz of [-1.2, 0, 1.2]) {
            const x = wall.x + lx * ca + lz * sa;
            const z = wall.z - lx * sa + lz * ca;
            deepestFill = Math.max(deepestFill,
              world.sampleGroundHeight(x, z) - wall.y);
          }
        }
        assert.ok(deepestFill < 2.55,
          'the defensive parapet stays visibly above its graded footing');
      }

      const mesh = scene.children[0].children.find((object) =>
        object.isMesh && object.geometry?.attributes?.aTrenchMask);
      assert.ok(mesh, 'the battlefield is a deformed terrain mesh');
      const vertex = mesh.geometry.attributes.position;
      for (let i = 0; i < vertex.count; i += 341) {
        assert.ok(Math.abs(vertex.getY(i) -
          world.sampleGroundHeight(vertex.getX(i), vertex.getZ(i))) < 0.05,
        'the visible mesh and ground-height queries match');
      }
      if (length === 2.25) {
        repeatHills = structuredClone(world.hills);
        repeatSample = world.sampleGroundHeight(77, 37);
      }
    } finally {
      world.dispose();
      assert.equal(scene.children.length, 0);
    }
  }
  const scene = new THREE.Scene();
  const world = buildProceduralDDayWorld(scene, seed, 2.25, uniforms());
  try {
    assert.deepEqual(world.hills, repeatHills, 'a seed reproduces the same hills');
    assert.equal(world.sampleGroundHeight(77, 37), repeatSample,
      'heightfield is deterministic across rebuilds');
  } finally {
    world.dispose();
  }
});

test('floodlight pool follows the nearest gate and wall tier without multiplying GPU lights', () => {
  const scene = new THREE.Scene();
  const lighting = uniforms();
  const world = buildProceduralDDayWorld(scene, 24680, 2.25, lighting);
  try {
    const group = scene.children[0];
    const [crack, left, right] = group.children.filter((o) => o.isPointLight);
    assert.ok(crack && left && right);
    world.update({ position: new THREE.Vector3(-110, 14, world.wallZ + 38) });
    assert.equal(crack.position.x, -112);
    assert.equal(left.position.x, -112 - 10.08);
    assert.equal(right.position.x, -112 + 10.08);
    assert.equal(left.visible, true);

    world.update({ position: new THREE.Vector3(1100, 38, world.wallZ - 38) });
    assert.equal(crack.position.x, 1092);
    assert.equal(crack.position.y, 6 + 5.5, 'light shifts to the inner tier');
    lighting.uTorchOn.value = 0;
    world.update({ position: new THREE.Vector3(0, 14, world.wallZ + 40) });
    assert.equal(left.visible, false);
    assert.equal(role(group, 'gate-light-halos')[0].visible, false);
  } finally {
    world.dispose();
  }
});

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, cb) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(cb);
    },
    emit(type, event = {}) {
      for (const cb of listeners.get(type) || []) cb(event);
    }
  };
}

test('Unreal FreeLook is default, responds to RMB/WASD/Q/E/wheel and never clamps position', () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const fakeWindow = eventTarget();
  const fakeDocument = eventTarget();
  const canvas = eventTarget();
  fakeDocument.pointerLockElement = null;
  fakeDocument.exitPointerLock = () => {
    fakeDocument.pointerLockElement = null;
    fakeDocument.emit('pointerlockchange');
  };
  canvas.requestPointerLock = async () => {
    fakeDocument.pointerLockElement = canvas;
    fakeDocument.emit('pointerlockchange');
  };
  canvas.setPointerCapture = () => {};
  canvas.hasPointerCapture = () => false;
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;

  try {
    const camera = new THREE.PerspectiveCamera();
    const stateUpdates = [];
    const controller = createDiverController(camera, canvas, null, (state) => stateUpdates.push(state));
    let collisionCalls = 0;
    const dday = {
      presets: [{
        name: 'Start',
        pos: new THREE.Vector3(0, 2, 10),
        lookAt: new THREE.Vector3(0, 2, -10)
      }],
      autoRoute: [{ x: 0, z: 10 }, { x: 0, z: -10 }],
      wallZ: -100,
      startBeachZ: 100,
      sampleGroundHeight: () => 900,
      resolveCollision: () => { collisionCalls++; }
    };
    controller.configureForBiome('dday', dday);
    assert.equal(controller.isGroundedMode(), false);
    assert.match(controller.getModeLabel(), /Unreal FreeLook/);

    const sendKey = (type, code) => fakeWindow.emit(type, { code, target: null, preventDefault() {} });
    sendKey('keydown', 'KeyW');
    sendKey('keydown', 'KeyE');
    for (let i = 0; i < 15; i++) controller.update(0.05, 0.05 * i);
    assert.ok(camera.position.z < 0, 'W flies along gaze');
    assert.ok(camera.position.y > 2, 'E flies up');
    sendKey('keyup', 'KeyW');
    sendKey('keyup', 'KeyE');

    let prevented = false;
    const oldSpeed = controller.getFlySpeedMultiplier();
    canvas.emit('wheel', { deltaY: -120, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.ok(controller.getFlySpeedMultiplier() > oldSpeed);
    assert.ok(stateUpdates.length >= 2, 'HUD notified of speed and mode changes');

    canvas.emit('pointerdown', {
      button: 2, clientX: 20, clientY: 20,
      pointerId: 1, preventDefault() {}
    });
    fakeWindow.emit('pointermove', { clientX: 55, clientY: 20 });
    assert.ok(Math.abs(camera.rotation.y) > 0.01 || Math.abs(camera.quaternion.y) > 0.01);
    fakeWindow.emit('pointerup', { pointerId: 1 });
    controller.togglePointerLock();
    assert.equal(controller.isPointerLocked(), true);
    fakeDocument.exitPointerLock();
    assert.equal(controller.isPointerLocked(), false);

    camera.position.set(2200, -18, -520);
    for (let i = 0; i < 15; i++) controller.update(0.05, 1 + 0.05 * i);
    assert.ok(camera.position.x > 2000 && camera.position.y < 0 && camera.position.z < -500,
      'FreeLook has no floor, ceiling, side-boundary or final-wall clamps');
    assert.equal(collisionCalls, 0);
    controller.setGroundedMode(true);
    controller.update(0.05, 2);
    assert.ok(collisionCalls > 0, 'only grounded mode resolves obstacles');
    assert.equal(controller.getModeLabel(), 'Cam: Trench Walk');

    dday.gatePresets = ['Gate 01', 'Gate 02', 'Gate 03'].map((name, i) => ({
      name,
      pos: new THREE.Vector3(i * 20, 5, -60),
      lookAt: new THREE.Vector3(i * 20, 20, -100)
    }));
    controller.configureForBiome('dday', dday);
    assert.equal(controller.cycleStartZone().label, 'Gate 01');
    assert.equal(controller.cycleStartZone().label, 'Gate 02');
    assert.equal(controller.cycleStartZone().label, 'Gate 03');
    assert.equal(controller.cycleStartZone().label, 'Gate 01');
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
});
