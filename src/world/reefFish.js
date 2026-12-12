import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, mulberry32, smoothstep } from '../math/noise.js';
import { getActiveMaze, sampleReefCaveSDF } from './sdfWorld.js';
import { createFishBoids, FISH_SPECIES } from './fishBoids.js';
import { createReefFishMaterial } from '../materials/reefFishMaterial.js';

const BODY_X = [-1.27, -1.10, -0.88, -0.56, -0.18, 0.20, 0.56, 0.88, 1.10, 1.27];
const SHAPES = {
  anthias: {
    height: [0.08, 0.17, 0.31, 0.47, 0.55, 0.54, 0.45, 0.32, 0.20, 0.07],
    width:  [0.06, 0.11, 0.18, 0.26, 0.30, 0.29, 0.25, 0.18, 0.11, 0.045],
    back: 0x882640, flank: 0xf38140, belly: 0xf9c889,
    fin: 0xda4856, finEdge: 0xffc87f, iris: 0x8b4a35
  },
  chromis: {
    height: [0.08, 0.23, 0.38, 0.58, 0.65, 0.61, 0.48, 0.32, 0.18, 0.065],
    width:  [0.055, 0.13, 0.23, 0.34, 0.38, 0.36, 0.29, 0.20, 0.12, 0.038],
    back: 0x133968, flank: 0x27a2bd, belly: 0x9ce2d6,
    fin: 0x2769a4, finEdge: 0x94e7dc, iris: 0xa3d8dc
  },
  butterfly: {
    height: [0.075, 0.25, 0.47, 0.70, 0.81, 0.78, 0.60, 0.35, 0.15, 0.05],
    width:  [0.05, 0.11, 0.20, 0.30, 0.34, 0.32, 0.26, 0.18, 0.10, 0.034],
    back: 0x7f6643, flank: 0xffe3a8, belly: 0xffeed1,
    fin: 0xe5a73a, finEdge: 0xffdb71, iris: 0xc9a353
  }
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpVertex = new THREE.Vector3();
const tmpUv = new THREE.Vector2();
const tmpColor = new THREE.Color();

function profileAt(values, x) {
  if (x <= BODY_X[0]) return values[0];
  if (x >= BODY_X.at(-1)) return values.at(-1);
  let i = 0;
  while (BODY_X[i + 1] < x) i++;
  const t = (x - BODY_X[i]) / (BODY_X[i + 1] - BODY_X[i]);
  const a = values[Math.max(0, i - 1)];
  const b = values[i];
  const c = values[i + 1];
  const d = values[Math.min(values.length - 1, i + 2)];
  // Catmull–Rom tangents give a continuously curved 3-D body, not a tapered box.
  return Math.max(0.025, 0.5 * ((2 * b) + (-a + c) * t +
    (2 * a - 5 * b + 4 * c - d) * t * t +
    (-a + 3 * b - 3 * c + d) * t * t * t));
}

function bodyCenter(x) {
  return x > 0 ? 0.035 * x : -0.018 * x;
}

/** Every part has the same attribute layout, so the entire anatomically
 * detailed fish becomes ONE instanced mesh per school. Smooth normals on
 * the curved body/eyes are preserved when converting to non-indexed parts. */
function decorate(geometry, region, colorAt, flexAt = (v) =>
  Math.pow(clamp((-v.x - 0.05) / 1.65, 0, 1), 1.55)) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  const color = new Float32Array(p.count * 3);
  const flex = new Float32Array(p.count);
  const regions = new Float32Array(p.count);
  if (!uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  for (let i = 0; i < p.count; i++) {
    tmpVertex.fromBufferAttribute(p, i);
    if (uv) tmpUv.fromBufferAttribute(uv, i);
    else tmpUv.set(0, 0);
    colorAt(tmpVertex, tmpUv, tmpColor);
    color[i * 3] = tmpColor.r;
    color[i * 3 + 1] = tmpColor.g;
    color[i * 3 + 2] = tmpColor.b;
    flex[i] = flexAt(tmpVertex, tmpUv);
    regions[i] = region;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('aFlex', new THREE.BufferAttribute(flex, 1));
  geo.setAttribute('aRegion', new THREE.BufferAttribute(regions, 1));
  return geo;
}

function solid(color) {
  const c = new THREE.Color(color);
  return (_v, _uv, out) => out.copy(c);
}

function curvedBody(shape) {
  const N = 28;
  const R = 20;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= N; i++) {
    const x = BODY_X[0] + (BODY_X.at(-1) - BODY_X[0]) * i / N;
    const height = profileAt(shape.height, x);
    const width = profileAt(shape.width, x);
    for (let j = 0; j <= R; j++) {
      const theta = j * Math.PI * 2 / R;
      positions.push(x, bodyCenter(x) + height * Math.cos(theta),
        width * Math.sin(theta));
      uvs.push(i / N, j / R);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j;
      const b = (i + 1) * (R + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function finMembrane(pointAt, columns, rows) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= columns; i++) {
    for (let j = 0; j <= rows; j++) {
      const u = i / columns;
      const v = j / rows;
      const p = pointAt(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = (i + 1) * (rows + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addFin(parts, pointAt, shape, options = {}) {
  const finColor = new THREE.Color(shape.fin);
  const edgeColor = new THREE.Color(shape.finEdge);
  parts.push(decorate(finMembrane(pointAt, options.columns ?? 18, 4), 1,
    (_p, uv, out) => out.copy(finColor).lerp(edgeColor,
      0.10 + 0.68 * uv.y),
    (v) => Math.pow(clamp((-v.x - 0.05) / 1.75, 0, 1), 1.2) *
      (options.flex ?? 0.7)));
  if (options.rays === false) return;
  // Raised, individually visible fin rays: from insertion into the body
  // almost to the scalloped outer edge, never a flat paper triangle.
  const rayColor = new THREE.Color(shape.fin).lerp(new THREE.Color(0x432e31), 0.30);
  for (let i = 1; i < 11; i++) {
    const u = i / 11;
    const points = [0.05, 0.31, 0.62, 0.93].map((v) => pointAt(u, v));
    const ray = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points), 5, 0.008, 4, false);
    parts.push(decorate(ray, 1, (_p, _uv, out) => out.copy(rayColor),
      (v) => Math.pow(clamp((-v.x - 0.05) / 1.75, 0, 1), 1.2) *
        (options.flex ?? 0.7)));
  }
}

function addEye(parts, shape, side) {
  const x = 0.87;
  const y = 0.18;
  const z = side * (profileAt(shape.width, x) * 0.86 + 0.045);
  const socket = new THREE.SphereGeometry(0.155, 12, 9);
  socket.scale(1, 1, 0.36);
  socket.translate(x, y, z);
  parts.push(decorate(socket, 2, solid(shape.iris), () => 0));
  const iris = new THREE.SphereGeometry(0.109, 14, 10);
  iris.scale(1, 1, 0.48);
  iris.translate(x + 0.016, y, z + side * 0.057);
  parts.push(decorate(iris, 2, solid(0x090e17), () => 0));
  const sparkle = new THREE.SphereGeometry(0.032, 7, 6);
  sparkle.scale(1, 1, 0.38);
  sparkle.translate(x + 0.048, y + 0.042, z + side * 0.111);
  parts.push(decorate(sparkle, 2, solid(0xe4faf1), () => 0));
}

function addGillAndLateralLine(parts, shape, side) {
  const gill = [];
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const x = 0.55 - 0.14 * Math.sin(t * Math.PI);
    const y = 0.31 - t * 0.61;
    const height = profileAt(shape.height, x);
    const z = side * (profileAt(shape.width, x) *
      Math.sqrt(Math.max(0.1, 1 - (y / height) ** 2)) + 0.017);
    gill.push(V(x, y, z));
  }
  const slit = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gill),
    12, 0.011, 4, false);
  const gillColor = new THREE.Color(shape.flank).multiplyScalar(0.46);
  parts.push(decorate(slit, 3, (_p, _uv, out) => out.copy(gillColor), () => 0));

  const line = [];
  for (let i = 0; i <= 12; i++) {
    const x = -0.94 + i * 0.117;
    const y = 0.080 + Math.sin(i * 0.47) * 0.017;
    const z = side * (profileAt(shape.width, x) *
      Math.sqrt(Math.max(0.1,
        1 - (y / profileAt(shape.height, x)) ** 2)) + 0.008);
    line.push(V(x, y, z));
  }
  const lateral = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line),
    22, 0.0075, 4, false);
  const pale = new THREE.Color(shape.belly).lerp(new THREE.Color(shape.flank), 0.25);
  parts.push(decorate(lateral, 3, (_p, _uv, out) => out.copy(pale),
    (v) => clamp((-v.x - 0.05) / 1.75, 0, 1) * 0.38));
}

/** Anatomy is built once per species; the school renderer only transforms
 * instances and updates one escape scalar, never rebuilds any geometry. */
export function buildReefFishGeometry(species) {
  const shape = SHAPES[species];
  if (!shape) throw new Error(`Unknown fish species: ${species}`);
  const parts = [];
  const back = new THREE.Color(shape.back);
  const flank = new THREE.Color(shape.flank);
  const belly = new THREE.Color(shape.belly);
  parts.push(decorate(curvedBody(shape), 0, (_p, uv, out) => {
    const dorsal = (Math.cos(uv.y * Math.PI * 2) + 1) * 0.5;
    out.copy(belly).lerp(flank, smoothstep(0.08, 0.53, dorsal));
    out.lerp(back, smoothstep(0.62, 1.0, dorsal) * 0.68);
  }));

  // Scalloped, supported dorsal fin (butterflyfish carry a much taller sail).
  addFin(parts, (u, v) => {
    const x = -0.95 + u * 1.78;
    const root = bodyCenter(x) + profileAt(shape.height, x) * 0.98;
    const sail = species === 'butterfly' ? 0.75 :
      species === 'anthias' ? 0.49 : 0.44;
    const crest = Math.pow(Math.sin(u * Math.PI), 0.52) * sail *
      (0.84 + 0.17 * Math.sin(u * 19.0));
    return V(x - v * 0.11, root + crest * v,
      Math.sin(u * Math.PI * 2) * 0.018 * v);
  }, shape, { flex: 0.55 });

  // True anal fin along the rear underside and paired pelvic keels.
  addFin(parts, (u, v) => {
    const x = -0.99 + u * 1.20;
    const root = bodyCenter(x) - profileAt(shape.height, x) * 0.96;
    const edge = Math.pow(Math.sin(u * Math.PI), 0.68) *
      (species === 'butterfly' ? 0.46 : 0.34);
    return V(x - v * 0.06, root - edge * v, 0);
  }, shape, { flex: 0.64 });

  for (const side of [-1, 1]) {
    // Independently sculpted pectoral fins sweep backwards off EACH cheek.
    const sideW = profileAt(shape.width, 0.39);
    addFin(parts, (u, v) => {
      const rootX = 0.52 - u * 0.38;
      const rootY = 0.11 - u * 0.27;
      const rootZ = side * (sideW * 0.84);
      const extension = Math.sin(u * Math.PI) *
        (species === 'butterfly' ? 0.95 : 0.76);
      return V(rootX - v * (0.32 + extension * 0.40),
        rootY - v * (0.14 + extension * 0.18),
        rootZ + side * extension * v);
    }, shape, { flex: 0.33 });

    addFin(parts, (u, v) => {
      const x = 0.27 - u * 0.33;
      const root = bodyCenter(x) - profileAt(shape.height, x) * 0.92;
      const length = Math.sin(u * Math.PI) * 0.30;
      return V(x - 0.14 * v, root - length * v,
        side * (0.08 + length * v));
    }, shape, { flex: 0.3, rays: false, columns: 8 });
    addEye(parts, shape, side);
    addGillAndLateralLine(parts, shape, side);
  }

  // Forked caudal membrane with genuinely concave notch and nine tapered
  // bony rays from the peduncle; far more legible than an animated triangle.
  const tail = new THREE.Shape();
  [[-1.23, 0.11], [-1.58, 0.30], [-2.00, 0.69],
    [-1.87, 0.26], [-1.62, 0.0], [-1.87, -0.26],
    [-2.00, -0.69], [-1.58, -0.30], [-1.23, -0.11]]
    .forEach(([x, y], i) => i === 0 ? tail.moveTo(x, y) : tail.lineTo(x, y));
  tail.closePath();
  const tailGeo = new THREE.ShapeGeometry(tail, 10);
  parts.push(decorate(tailGeo, 1, (p, _uv, out) =>
    out.copy(new THREE.Color(shape.fin)).lerp(
      new THREE.Color(shape.finEdge), smoothstep(-1.28, -1.99, p.x) * 0.78),
  (v) => clamp((-v.x - 0.65) / 1.35, 0, 1)));
  const rayTint = new THREE.Color(shape.fin).multiplyScalar(0.72);
  for (let i = -4; i <= 4; i++) {
    const tipY = i / 4 * 0.63;
    const tipX = -1.63 - Math.pow(Math.abs(i / 4), 1.25) * 0.35;
    const points = [V(-1.27, i * 0.018, 0.012),
      V(-1.48, tipY * 0.32, 0.018),
      V(-1.68, tipY * 0.65, 0.014),
      V(tipX, tipY, 0.009)];
    const ray = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),
      8, 0.0085, 4, false);
    parts.push(decorate(ray, 1, (_p, _uv, out) => out.copy(rayTint),
      (v) => clamp((-v.x - 0.65) / 1.35, 0, 1)));
  }

  // Small non-protruding mouth: dark recess and paired lip, no goofy smile.
  const mouth = new THREE.SphereGeometry(0.068, 9, 7);
  mouth.scale(0.42, 0.55, 1.05);
  mouth.translate(1.273, -0.055, 0);
  parts.push(decorate(mouth, 2, solid(0x172027), () => 0));
  const upperLip = new THREE.SphereGeometry(0.064, 8, 6);
  upperLip.scale(0.57, 0.33, 1.16);
  upperLip.translate(1.271, 0.010, 0);
  parts.push(decorate(upperLip, 3, solid(shape.flank), () => 0));

  const result = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!result) throw new Error('Could not merge fish anatomy');
  result.computeBoundingSphere();
  return result;
}

/** Place schools where the player can SEE them: the three entrance reefs,
 * skylit chambers along the route, and the kelp cathedral at the exit. */
export function planReefFishHabitats(maze, seed,
  sampleSDF = sampleReefCaveSDF) {
  const rng = mulberry32((seed ^ 0x0afb39c2) >>> 0);
  const habitats = [];
  const add = (species, count, x, y, z, radius) => {
    // A single bad procedural cave intersection must not embed a whole school.
    for (const dy of [0, 1.0, -1.0, 2.0]) {
      if (sampleSDF(x, y + dy, z) > 1.6) {
        habitats.push({ species, count, x, y: y + dy, z, radius });
        return;
      }
    }
  };
  const [main, west, east] = maze.entrancePortals;
  add('butterfly', 8, main.x + 4.2, main.floorY + 5.0,
    main.z + 4.0, 7.2);
  add('anthias', 13, main.x - 3.0, main.floorY + 5.8,
    main.z - 12.0, 10.0);
  add('chromis', 11, west.x + 4, west.floorY + 5.5,
    west.z - 10.0, 10.5);
  add('anthias', 11, east.x - 4, east.floorY + 5.6,
    east.z - 11.0, 10.5);

  const candidates = maze.nodes.filter((n) => n.hasSkylight &&
    !n.isDeadEndSpawn && !n.isEntranceChamber && !n.isExitChamber);
  const desiredInterior = Math.min(9, Math.max(2,
    Math.round(1.75 * maze.lengthMultiplier)));
  candidates.sort((a, b) => b.z - a.z);
  let lastZ = Infinity;
  let placed = 0;
  const separation = Math.max(17, maze.massifHalfZ * 1.7 / desiredInterior);
  for (const n of candidates) {
    if (placed >= desiredInterior) break;
    if (lastZ - n.z < separation) continue;
    const kinds = ['chromis', 'anthias', 'butterfly'];
    const species = kinds[(placed + Math.floor(rng() * 2)) % kinds.length];
    const previousCount = habitats.length;
    add(species, species === 'butterfly' ? 8 : 12,
      n.x + (rng() - 0.5) * 2.6, n.floorY + 5.0,
      n.z + (rng() - 0.5) * 2.4, clamp(n.radius * 0.68, 7.0, 11.5));
    if (habitats.length > previousCount) { lastZ = n.z; placed++; }
  }
  for (const sp of maze.deadEndSpawns.slice(0, 2)) {
    add('chromis', 7, sp.x, sp.floorY + 5.0, sp.z, 6.8);
  }
  add('butterfly', 9, maze.exitExterior.x + 5,
    maze.exitExterior.floorY + 5.3, maze.exitExterior.z - 4.0, 10.4);
  return habitats;
}

/** Owns all instanced shoals and animated escape intensities. Disposing on a
 * biome switch releases every GPU buffer/material as well as the scene node. */
export function populateReefFish(scene, sharedUniforms, seed,
  { maze = getActiveMaze(), sampleSDF = sampleReefCaveSDF } = {}) {
  if (!maze) throw new Error('Initialize the cave before populating reef fish');
  const habitats = planReefFishHabitats(maze, seed, sampleSDF);
  const simulation = createFishBoids(habitats, seed, sampleSDF);
  const group = new THREE.Group();
  group.name = 'Reactive reef fish shoals';
  const geos = {};
  const mats = {};
  for (const kind of Object.keys(FISH_SPECIES)) {
    geos[kind] = buildReefFishGeometry(kind);
    mats[kind] = createReefFishMaterial(sharedUniforms, kind);
  }
  const display = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const heading = new THREE.Vector3();
  const forward = new THREE.Vector3(1, 0, 0);
  const roll = new THREE.Quaternion();
  let disposed = false;

  for (const school of simulation.schools) {
    const geometry = geos[school.species].clone();
    const phases = new Float32Array(school.members.length);
    const alarm = new Float32Array(school.members.length);
    for (let i = 0; i < school.members.length; i++) {
      phases[i] = school.members[i].phase;
    }
    geometry.setAttribute('aPhase',
      new THREE.InstancedBufferAttribute(phases, 1));
    const fleeAttr = new THREE.InstancedBufferAttribute(alarm, 1);
    fleeAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aFlee', fleeAttr);

    const mesh = new THREE.InstancedMesh(geometry, mats[school.species],
      school.members.length);
    mesh.name = `${FISH_SPECIES[school.species].name} · shoal ${school.id}`;
    mesh.userData.fishSpecies = school.species;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false; // Small fast fins do not need a 2048² shadow pass.
    mesh.receiveShadow = true;
    // Individual shoals are cullable; a single ocean-wide instanced sphere
    // would draw every fish even from the far end of a 5x cave.
    mesh.boundingSphere = new THREE.Sphere(school.center.clone(),
      school.radius + 21);
    for (let i = 0; i < school.members.length; i++) {
      const factor = 0.88 + (i % 5) * 0.043;
      if (school.species === 'anthias') tint.setRGB(1.0, factor, factor);
      else if (school.species === 'chromis') tint.setRGB(factor, 1.0, 1.0);
      else tint.setRGB(1.0, 1.0, factor);
      mesh.setColorAt(i, tint);
    }
    display.push({ school, mesh, alarm });
    group.add(mesh);
  }

  function syncInstances() {
    for (const { school, mesh, alarm } of display) {
      for (let i = 0; i < school.members.length; i++) {
        const f = school.members[i];
        heading.copy(f.velocity).normalize();
        dummy.position.copy(f.position);
        dummy.quaternion.setFromUnitVectors(forward, heading);
        roll.setFromAxisAngle(forward, f.turnBank);
        dummy.quaternion.multiply(roll);
        dummy.scale.setScalar(f.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        alarm[i] = f.flee;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.aFlee.needsUpdate = true;
    }
  }
  syncInstances();
  scene.add(group);

  return {
    group,
    fish: simulation.fish,
    schools: simulation.schools,
    totalFish: simulation.fish.length,
    update(dt, cameraPosition) {
      if (disposed) return;
      simulation.update(dt, cameraPosition);
      syncInstances();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.remove(group);
      for (const { mesh } of display) mesh.geometry.dispose();
      for (const kind of Object.keys(FISH_SPECIES)) {
        geos[kind].dispose();
        mats[kind].dispose();
      }
    }
  };
}
