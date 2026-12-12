import * as THREE from 'three';
import {
  reseedNoise,
  fbm3D,
  ridged3D,
  sdCapsule,
  distToSeg2D,
  smin,
  smax,
  smoothstep,
  clamp
} from '../math/noise.js';
import { extractMarchingCubes } from '../math/marchingCubes.js';
import { generateCaveLabyrinth } from './caveMazeGenerator.js';

export const WATER_SURFACE_Y = 22.0;

// Dynamic spatial acceleration bounds updated whenever `initProceduralCaveWorld(seed, lengthMultiplier)` runs!
let GRID_NX = 104;
let GRID_NZ = 200;
let GRID_MIN_X = -102.0;
let GRID_MAX_X = 102.0;
let GRID_SPAN_X = 204.0;
let GRID_MIN_Z = -202.0;
let GRID_MAX_Z = 202.0;
let GRID_SPAN_Z = 404.0;

let activeMaze = null;
let floorGrid = null;
let voidRadiusGrid = null;
let ceilingHGrid = null;
let skylightGrid = null;
let pillarGrid = null;

/**
 * Initialize a procedural Karst Cave Racing Labyrinth with configurable `lengthMultiplier` (0.75x .. 5.0x)!
 */
export function initProceduralCaveWorld(seed, lengthMultiplier = 2.0) {
  reseedNoise(seed);
  activeMaze = generateCaveLabyrinth(seed, lengthMultiplier);

  const halfZBound = activeMaze.portalOutZ + 22.0;
  GRID_MIN_Z = -halfZBound;
  GRID_MAX_Z = halfZBound;
  GRID_SPAN_Z = GRID_MAX_Z - GRID_MIN_Z;
  GRID_NZ = Math.min(340, Math.max(100, Math.round(GRID_SPAN_Z / 2.05)));

  bake2DCaveFieldGrids(activeMaze);
  return activeMaze;
}

export function getActiveMaze() {
  return activeMaze;
}

function bake2DCaveFieldGrids(maze) {
  const SX = GRID_NX + 1;
  const SZ = GRID_NZ + 1;
  const total = SX * SZ;

  floorGrid = new Float32Array(total);
  voidRadiusGrid = new Float32Array(total);
  ceilingHGrid = new Float32Array(total);
  skylightGrid = new Float32Array(total);
  pillarGrid = new Array(total);

  const dx = GRID_SPAN_X / GRID_NX;
  const dz = GRID_SPAN_Z / GRID_NZ;

  for (let j = 0; j < SZ; j++) {
    const z = GRID_MIN_Z + j * dz;
    for (let i = 0; i < SX; i++) {
      const x = GRID_MIN_X + i * dx;
      const idx = j * SX + i;

      let minHorizontalSDF = 999.0;
      let weightSum = 0.0;
      let weightedFloor = 0.0;
      let weightedHeight = 0.0;

      for (let s = 0; s < maze.segments.length; s++) {
        const seg = maze.segments[s];
        const minSegZ = Math.min(seg.az, seg.bz) - 28.0;
        const maxSegZ = Math.max(seg.az, seg.bz) + 28.0;
        if (z < minSegZ || z > maxSegZ) continue;

        const { dist, h } = distToSeg2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        const dSeg = dist - seg.radius;
        minHorizontalSDF = smin(minHorizontalSDF, dSeg, 3.8);

        const w = 1.0 / (Math.max(dist, 0.5) * Math.max(dist, 0.5));
        const segFloor = seg.ay + (seg.by - seg.ay) * h;
        weightedFloor += segFloor * w;
        weightedHeight += seg.height * w;
        weightSum += w;
      }

      for (let n = 0; n < maze.nodes.length; n++) {
        const node = maze.nodes[n];
        if (Math.abs(z - node.z) > 34.0) continue;
        const dist = Math.hypot(x - node.x, z - node.z);
        const dNode = dist - node.radius;
        minHorizontalSDF = smin(minHorizontalSDF, dNode, 4.5);

        const w = 1.4 / (Math.max(dist, 0.5) * Math.max(dist, 0.5));
        weightedFloor += node.floorY * w;
        weightedHeight += node.height * w;
        weightSum += w;
      }

      for (const ep of maze.entrancePortals) {
        const entApron = Math.hypot((x - ep.x) * 0.72, z - (ep.z + 18.0)) - 25.0;
        minHorizontalSDF = smin(minHorizontalSDF, entApron, 5.0);
      }
      const extApron = Math.hypot((x - maze.exitExterior.x) * 0.65, z - (maze.exitExterior.z - 18.0)) - 28.0;
      minHorizontalSDF = smin(minHorizontalSDF, extApron, 5.0);

      floorGrid[idx] = weightSum > 0 ? weightedFloor / weightSum : -10.0;
      ceilingHGrid[idx] = weightSum > 0 ? weightedHeight / weightSum : 10.2;
      voidRadiusGrid[idx] = minHorizontalSDF;

      let dSky = 999.0;
      for (let k = 0; k < maze.skylights.length; k++) {
        const sk = maze.skylights[k];
        if (Math.abs(z - sk.z) > 24.0) continue;
        const dist = Math.hypot(x - sk.x, z - sk.z) - sk.radius;
        dSky = smin(dSky, dist, 2.8);
      }
      skylightGrid[idx] = dSky;

      const nearP = [];
      for (let p = 0; p < maze.pillars.length; p++) {
        const pil = maze.pillars[p];
        if (Math.abs(z - pil.z) > 16.0) continue;
        if (Math.hypot(x - pil.x, z - pil.z) < pil.radius + 11.0) {
          nearP.push(p);
        }
      }
      pillarGrid[idx] = nearP.length > 0 ? nearP : null;
    }
  }
}

function bilerpGrid(grid, x, z) {
  const SX = GRID_NX + 1;
  const fx = clamp(((x - GRID_MIN_X) / GRID_SPAN_X) * GRID_NX, 0, GRID_NX - 1e-4);
  const fz = clamp(((z - GRID_MIN_Z) / GRID_SPAN_Z) * GRID_NZ, 0, GRID_NZ - 1e-4);
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;

  const idx00 = j * SX + i;
  const v00 = grid[idx00];
  const v10 = grid[idx00 + 1];
  const v01 = grid[idx00 + SX];
  const v11 = grid[idx00 + SX + 1];

  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * tz;
}

function getNearbyPillars(x, z) {
  if (!pillarGrid) return null;
  const SX = GRID_NX + 1;
  const i = Math.round(clamp(((x - GRID_MIN_X) / GRID_SPAN_X) * GRID_NX, 0, GRID_NX));
  const j = Math.round(clamp(((z - GRID_MIN_Z) / GRID_SPAN_Z) * GRID_NZ, 0, GRID_NZ));
  return pillarGrid[j * SX + i];
}

export function sampleBaseSeabedHeight(x, z) {
  const macro = fbm3D(x * 0.018, 0.0, z * 0.018, 3) * 6.5;
  const exitZ = activeMaze ? activeMaze.exitExterior.z : -186.0;
  const northDrop = smoothstep(exitZ - 6.0, exitZ - 70.0, z) * -10.5;
  const ripples = Math.sin(x * 0.75 + Math.sin(z * 0.4) * 1.5) * 0.10;
  return -10.8 + macro * 0.45 + northDrop + ripples;
}

export function sampleReefCaveSDF(x, y, z) {
  if (!activeMaze) {
    initProceduralCaveWorld(20261209, 2.0);
  }

  const outerGroundY = sampleBaseSeabedHeight(x, z);
  const inGrid = Math.abs(x) < GRID_MAX_X - 2.0 && Math.abs(z) < GRID_MAX_Z - 2.0;

  if (!inGrid) {
    return y - outerGroundY;
  }

  const caveFloorY = bilerpGrid(floorGrid, x, z);
  const horizVoid = bilerpGrid(voidRadiusGrid, x, z);
  const vaultH = bilerpGrid(ceilingHGrid, x, z);
  const skyDist2D = bilerpGrid(skylightGrid, x, z);

  const insideBlend = 1.0 - smoothstep(-3.0, 9.0, horizVoid);
  const sandBank = clamp((horizVoid + 5.5) * 0.14, 0.0, 0.8);
  const roadFloorY = outerGroundY * (1.0 - insideBlend) + (caveFloorY + sandBank) * insideBlend;

  let d = y - roadFloorY;

  const boxX = Math.abs(x) - activeMaze.massifHalfX;
  const boxZ = Math.abs(z) - activeMaze.massifHalfZ;
  const plateau2D = Math.max(boxX, boxZ);

  const reefRoofY = 7.4 + fbm3D(x * 0.030, 0.5, z * 0.030, 3) * 5.2;
  const dPlateauTop = y - reefRoofY;

  const strata = Math.sin(y * 0.78 + fbm3D(x * 0.07, y * 0.07, z * 0.07, 2) * 2.0) * 0.72;
  const rockNoise = fbm3D(x * 0.065, y * 0.075, z * 0.065, 3) * 3.8;
  const karstMassif = Math.max(plateau2D + rockNoise * 0.85, dPlateauTop + strata * 0.45);

  d = smin(d, karstMassif, 3.2);

  const midY = caveFloorY + vaultH * 0.48;
  const halfH = vaultH * 0.56;
  const normY = (y - midY) / Math.max(halfH, 3.5);

  const archProfile = normY > 0.0 ? normY * normY * 4.8 : 0.0;
  const wallOrganic =
    fbm3D(x * 0.085, y * 0.095, z * 0.085, 3) * 2.35 -
    ridged3D(x * 0.16, y * 0.16, z * 0.16, 2) * 0.85;

  const tunnelSDF = Math.max(horizVoid + archProfile + wallOrganic, y - (caveFloorY + vaultH + wallOrganic * 0.6));

  const skyOrganic = fbm3D(x * 0.09 + 17.3, y * 0.06, z * 0.09 - 9.1, 2) * 2.2;
  const skylightFlare = Math.max(0.0, (y - (caveFloorY + 5.0)) * 0.18);
  const skylightColumn = Math.max(skyDist2D - skylightFlare + skyOrganic, -(y - (caveFloorY + 2.5)));

  let totalCarve = smin(tunnelSDF, skylightColumn, 2.8);

  const floorRipple = Math.sin(x * 0.65 + z * 0.45) * 0.06;
  const floorGuard = -(y - (roadFloorY + floorRipple));
  totalCarve = smax(totalCarve, floorGuard, 1.35);

  d = smax(d, -totalCarve, 1.5);

  const nearPillars = getNearbyPillars(x, z);
  if (nearPillars) {
    for (let k = 0; k < nearPillars.length; k++) {
      const pil = activeMaze.pillars[nearPillars[k]];
      let dPil = sdCapsule(
        x, y, z,
        pil.x, pil.floorY - 1.5, pil.z,
        pil.x + pil.leanX, pil.topY, pil.z + pil.leanZ,
        pil.radius
      );
      const hFrac = clamp((y - pil.floorY) / Math.max(pil.topY - pil.floorY, 4.0), 0.0, 1.0);
      const hourglassFlare = pil.isColumn
        ? Math.pow(Math.abs(hFrac - 0.5) * 2.0, 2.4) * 1.35
        : (1.0 - hFrac) * 1.1;
      const crag = fbm3D(x * 0.24, y * 0.18, z * 0.24, 2) * 0.85;
      dPil = dPil - hourglassFlare + crag;

      d = smin(d, dPil, 2.1);
    }
  }

  return d;
}

export function sampleNormalAndAO(x, y, z) {
  const eps = 0.45;
  const dx = sampleReefCaveSDF(x + eps, y, z) - sampleReefCaveSDF(x - eps, y, z);
  const dy = sampleReefCaveSDF(x, y + eps, z) - sampleReefCaveSDF(x, y - eps, z);
  const dz = sampleReefCaveSDF(x, y, z + eps) - sampleReefCaveSDF(x, y, z - eps);
  const len = Math.hypot(dx, dy, dz) || 1.0;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  let occ = 0.0;
  const steps = [1.0, 2.6, 5.5, 10.0];
  const weights = [0.34, 0.28, 0.22, 0.16];
  for (let i = 0; i < 4; i++) {
    const dist = steps[i];
    const sd = sampleReefCaveSDF(x + nx * dist, y + ny * dist, z + nz * dist);
    occ += weights[i] * clamp(sd / dist, 0.0, 1.0);
  }

  const roof1 = sampleReefCaveSDF(x, y + 6.5, z);
  const roof2 = sampleReefCaveSDF(x, y + 13.5, z);
  const skyOpen = clamp(smoothstep(-2.0, 4.0, roof1) * smoothstep(-2.5, 5.0, roof2), 0.10, 1.0);

  const ao = clamp(occ * (0.40 + 0.60 * skyOpen), 0.06, 1.0);
  return { nx, ny, nz, ao, skyOpen };
}

export function raycastSDF(ox, oy, oz, dx, dy, dz, maxDist = 55.0, maxSteps = 88) {
  let t = 0.15;
  for (let i = 0; i < maxSteps; i++) {
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;
    const d = sampleReefCaveSDF(px, py, pz);
    if (d <= 0.10) {
      const info = sampleNormalAndAO(px, py, pz);
      return { hit: true, x: px, y: py, z: pz, t, ...info };
    }
    t += Math.max(d * 0.55, 0.14);
    if (t > maxDist) break;
  }
  return { hit: false };
}

export function createTerrainMeshes(material) {
  const halfZMesh = activeMaze ? activeMaze.portalOutZ + 8.0 : 190.0;
  // Scale Marching Cubes Z resolution smoothly while keeping snappy generation!
  const nzCells = Math.min(280, Math.max(108, Math.round((halfZMesh * 2.0) / 2.0)));

  const mcData = extractMarchingCubes({
    minX: -94,
    maxX: 94,
    minY: -15.5,
    maxY: 14.5,
    minZ: -halfZMesh,
    maxZ: halfZMesh,
    nx: 98,
    ny: 30,
    nz: nzCells,
    sdf: sampleReefCaveSDF,
    normalSampleFn: sampleNormalAndAO
  });

  const caveGeo = new THREE.BufferGeometry();
  caveGeo.setAttribute('position', new THREE.BufferAttribute(mcData.positions, 3));
  caveGeo.setAttribute('normal', new THREE.BufferAttribute(mcData.normals, 3));
  caveGeo.setAttribute('aAO', new THREE.BufferAttribute(mcData.ao, 1));
  caveGeo.setIndex(new THREE.BufferAttribute(mcData.indices, 1));
  caveGeo.computeBoundingSphere();

  const caveMesh = new THREE.Mesh(caveGeo, material);
  caveMesh.castShadow = true;
  caveMesh.receiveShadow = true;

  const skirtLengthZ = Math.max(960, halfZMesh * 2.0 + 480);
  const skirtSegs = 136;
  const skirtGeo = new THREE.PlaneGeometry(820, skirtLengthZ, skirtSegs, skirtSegs);
  skirtGeo.rotateX(-Math.PI / 2);

  const pos = skirtGeo.attributes.position;
  const aoArr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let h = sampleBaseSeabedHeight(x, z);

    const inBoxX = 1.0 - smoothstep(86.0, 94.0, Math.abs(x));
    const inBoxZ = 1.0 - smoothstep(halfZMesh - 8.0, halfZMesh, Math.abs(z));
    h -= inBoxX * inBoxZ * 3.8;

    pos.setY(i, h);
    aoArr[i] = 0.92;
  }

  skirtGeo.computeVertexNormals();
  skirtGeo.setAttribute('aAO', new THREE.BufferAttribute(aoArr, 1));

  const skirtMesh = new THREE.Mesh(skirtGeo, material);
  skirtMesh.receiveShadow = true;

  return { caveMesh, skirtMesh };
}
