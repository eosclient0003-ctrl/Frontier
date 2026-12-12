import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFishBoids, FISH_SPECIES } from '../src/world/fishBoids.js';
import { buildReefFishGeometry, planReefFishHabitats,
  populateReefFish } from '../src/world/reefFish.js';
import { initProceduralCaveWorld, sampleReefCaveSDF } from '../src/world/sdfWorld.js';

const openWater = () => 100;
const fixedStep = 1 / 30;

test('three species have actual 3-D anatomy, separate fin/eye regions and species colors', () => {
  const signatures = new Set();
  for (const species of Object.keys(FISH_SPECIES)) {
    const geo = buildReefFishGeometry(species);
    try {
      const pos = geo.getAttribute('position');
      const regions = geo.getAttribute('aRegion');
      const flex = geo.getAttribute('aFlex');
      const color = geo.getAttribute('color');
      assert.ok(pos.count > 10000, `${species} is sculpted, not a billboard`);
      assert.equal(regions.count, pos.count);
      assert.equal(flex.count, pos.count);
      assert.equal(color.count, pos.count);
      assert.deepEqual(new Set(regions.array), new Set([0, 1, 2, 3]),
        'body, fin membranes, eyes and gill/lateral lines are independent parts');
      assert.ok(flex.array.some((amount) => amount > 0.4),
        'tail and fins have articulated GPU deformation weights');
      geo.computeBoundingBox();
      assert.ok(geo.boundingBox.max.z - geo.boundingBox.min.z > 0.6,
        'fish have volume and paired fins on both sides');
      assert.ok(geo.boundingBox.min.x < -1.9 && geo.boundingBox.max.x > 1.2,
        'forked tail and snout extend beyond the curved body');
      const bodyColors = [];
      for (let i = 0; i < pos.count; i++) {
        if (regions.getX(i) !== 0 || i % 50 !== 0) continue;
        bodyColors.push([color.getX(i), color.getY(i), color.getZ(i)]
          .map((c) => Math.round(c * 255)));
      }
      signatures.add(JSON.stringify(bodyColors));
    } finally {
      geo.dispose();
    }
  }
  assert.equal(signatures.size, 3, 'species have visibly different skin pigments');
});

test('seeded shoals are reproducible and fixed-step regardless of frame rate', () => {
  const habitats = [
    { species: 'anthias', count: 8, x: 0, y: 0, z: 0, radius: 4 },
    { species: 'chromis', count: 6, x: 20, y: 0, z: -10, radius: 5 }
  ];
  const a = createFishBoids(habitats, 6832, openWater);
  const b = createFishBoids(habitats, 6832, openWater);
  const other = createFishBoids(habitats, 6833, openWater);
  const snapshot = (sim) => sim.fish.map((f) => [
    ...f.position.toArray(), ...f.velocity.toArray(), f.flee, f.turnBank
  ]);
  assert.deepEqual(snapshot(a), snapshot(b));
  assert.notDeepEqual(snapshot(a), snapshot(other));
  const diver = new THREE.Vector3(2, 0.5, 1);
  for (let i = 0; i < 120; i++) {
    a.update(fixedStep, diver);
    b.update(fixedStep / 2, diver);
    b.update(fixedStep / 2, diver);
  }
  assert.deepEqual(snapshot(a), snapshot(b));
  assert.equal(a.elapsed, b.elapsed);
  assert.ok(a.schools.every((school) => school.centroid.distanceTo(
    school.center) > 0.1), 'school centroids really move with the fish');
});

test('nearby fish peel sideways around a stationary or fast-moving diver, never through the camera', () => {
  const sim = createFishBoids([
    { species: 'chromis', count: 1, x: 0, y: 0, z: 0, radius: 3 }
  ], 29, openWater);
  const fish = sim.fish[0];
  fish.position.set(1.25, 0, 0);
  fish.velocity.set(-1.3, 0, 0);
  const diver = new THREE.Vector3(0, 0, 0);
  let minDistance = Infinity;
  for (let i = 0; i < 90; i++) {
    sim.update(fixedStep, diver);
    minDistance = Math.min(minDistance, fish.position.distanceTo(diver));
  }
  assert.ok(minDistance > 1.7,
    `body never crosses the diver's personal space (closest ${minDistance})`);
  assert.ok(Math.abs(fish.position.z) > 1.0,
    'fish actually swims sideways around the diver, not merely backwards');

  const rushing = createFishBoids([
    { species: 'anthias', count: 12, x: 0, y: 0, z: 0, radius: 4.5 }
  ], 57, openWater);
  const firstPositions = rushing.fish.map((f) => f.position.clone());
  let alarms = 0;
  for (let i = 0; i < 32; i++) {
    diver.set(12 - i * 0.78, 0, 0); // 23.4 m/s FreeLook pass
    rushing.update(fixedStep, diver);
    for (const member of rushing.fish) {
      assert.ok(member.position.distanceTo(diver) > 1.7,
        `fast FreeLook pass must not clip fish ${member.id}`);
      if (member.flee > 0.4) alarms++;
    }
  }
  assert.ok(alarms > 0, 'fish respond before the diver arrives');
  assert.ok(rushing.fish.some((member, i) =>
    member.position.distanceTo(firstPositions[i]) > 1),
  'the flock physically changes course');

  const atSurface = createFishBoids([
    { species: 'chromis', count: 1, x: 0, y: 5, z: 0, radius: 1 }
  ], 12, openWater, 8);
  atSurface.fish[0].position.set(0, 5.7, 0);
  diver.set(0, 4.7, 0); // straight below the fish near the waterline
  atSurface.update(fixedStep, diver);
  assert.ok(atSurface.fish[0].position.y <= 5.8,
    'dodging a diver never pushes fish out of the water');
  assert.ok(atSurface.fish[0].position.distanceTo(diver) > 1.7,
    'fish slides along the surface around the diver instead');
});

test('cave-aware fish avoid a reef wall, floor and surface even while fleeing', () => {
  const reefSDF = (x, y) => Math.min(6 - x, x + 6, y + 4);
  const sim = createFishBoids([
    { species: 'butterfly', count: 9, x: 2, y: 0, z: 0, radius: 4 }
  ], 654, reefSDF, 9);
  const diver = new THREE.Vector3(1, 0, 0);
  assert.equal(sim.fish.length, 9);
  let minReefClearance = Infinity;
  for (let i = 0; i < 180; i++) {
    sim.update(fixedStep, diver);
    for (const member of sim.fish) {
      minReefClearance = Math.min(minReefClearance,
        reefSDF(member.position.x, member.position.y, member.position.z));
      assert.ok(member.position.y <= 9 - 2.2 + 1e-5,
        'the shoal remains below the water surface');
    }
  }
  assert.ok(minReefClearance > 0.3,
    `fish remain in water, not inside the reef (min ${minReefClearance})`);
});

test('seeded cave habitats and instanced shoals follow the real SDF and dispose cleanly', () => {
  const seed = 39573;
  const maze = initProceduralCaveWorld(seed, 2.25);
  const habitats = planReefFishHabitats(maze, seed);
  assert.deepEqual(habitats, planReefFishHabitats(maze, seed));
  assert.ok(habitats.length >= 7);
  assert.deepEqual(new Set(habitats.map(({ species }) => species)),
    new Set(Object.keys(FISH_SPECIES)));
  assert.ok(habitats.every((h) => sampleReefCaveSDF(h.x, h.y, h.z) > 1.6));
  assert.ok(habitats.some((h) => h.z < 0) &&
    habitats.some((h) => h.z > 0), 'shoals populate the whole cave route');

  const scene = new THREE.Scene();
  const uniform = { uTime: { value: 0 } };
  const display = populateReefFish(scene, uniform, seed, { maze });
  try {
    assert.equal(scene.children.length, 1);
    assert.equal(display.group.children.length, display.schools.length);
    assert.equal(display.totalFish, display.fish.length);
    assert.ok(display.totalFish > 65);
    assert.ok(display.group.children.every((mesh, i) =>
      mesh.isInstancedMesh && mesh.count === display.schools[i].members.length));
    const diver = new THREE.Vector3(maze.entrancePortals[0].x,
      maze.entrancePortals[0].floorY + 3, maze.entrancePortals[0].z + 12);
    let minClearance = Infinity;
    for (let t = 0; t < 120; t++) {
      display.update(fixedStep, diver);
      if (t % 10 !== 0) continue;
      for (const f of display.fish) {
        minClearance = Math.min(minClearance,
          sampleReefCaveSDF(f.position.x, f.position.y, f.position.z));
      }
    }
    assert.ok(minClearance > 0.3,
      `real procedural reef is not penetrated (min ${minClearance})`);
  } finally {
    display.dispose();
    display.dispose(); // idempotent when switching biomes repeatedly
    assert.equal(scene.children.length, 0);
  }
});
