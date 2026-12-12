import { clamp, mulberry32, smoothstep } from '../math/noise.js';

/**
 * Architectural footprints, in metres, with +Z facing the beach. The open
 * rears and re-entrant angles are intentional: none of these is a straight
 * lateral fence. Inspired by the supplied horseshoe, gun-pit, command-post,
 * zig-zag trench, and winding bastion references (but NO vehicles/sandbags).
 */
export const REDOUBT_BLUEPRINTS = Object.freeze({
  horseshoe: [
    [-14, -9], [-15, 0], [-12, 7], [-7, 11], [0, 13],
    [8, 11], [14, 6], [16, -4]
  ],
  chevron: [
    [-17, -8], [-14, 0], [-8, 5], [-4, 3], [0, 13],
    [5, 4], [10, 6], [17, -6]
  ],
  dogleg: [
    [-17, -7], [-12, 1], [-13, 8], [-5, 9], [1, 3],
    [5, 13], [12, 11], [14, 3], [18, -3]
  ],
  crown: [
    [-16, -8], [-16, 1], [-11, 7], [-5, 6], [-3, 12],
    [2, 8], [7, 13], [12, 8], [16, 0], [13, -8]
  ],
  angular: [
    [-13, -9], [-17, -2], [-15, 6], [-9, 10], [-3, 8],
    [3, 12], [11, 8], [15, 2], [13, -8]
  ]
});

const TYPES = Object.keys(REDOUBT_BLUEPRINTS);
const BUNKERS = ['octagonal-gun-pit', 'infantry-command',
  'regelbau-casemate', 'alternate-command', 'autocannon'];

export function breachLaneX(gateX, z, wallZ) {
  return gateX + Math.sin((z - wallZ) * 0.055 + gateX * 0.1) *
    9.0 * smoothstep(wallZ + 18, wallZ + 78, z);
}

/**
 * Pure, deterministic site plan. Different seeds change where the strongpoints
 * sit, their polygon outlines, handedness, orientations, connections, trench
 * branches, and the bunkers inside. A fixed seed can reproduce a chosen
 * length exactly; applying a new length in the UI begins a fresh assault.
 */
export function generateFortressLayout({
  seed, lengthMultiplier, halfWidthX, wallZ, startBeachZ,
  approachGatePositionsX
}) {
  const rng = mulberry32((seed ^ 0xe4af124d) >>> 0);
  const totalLength = startBeachZ - wallZ;
  // Leave enough room between defensive depths for a full courtyard and its
  // rear returns. At 1x there are two genuinely different defensive sectors;
  // a longer map gains additional sectors instead of stretching one row.
  const numBelts = totalLength < 160 ? 1 :
    Math.max(2, Math.round(2.15 * lengthMultiplier));
  const spacing = (totalLength - 118) / Math.max(1, numBelts - 1);
  const trenchBeltZs = [];
  const trenchSegments = [];
  const strongpoints = [];
  const wallPaths = [];
  const offset = Math.floor(rng() * TYPES.length);
  const bunkerOffset = Math.floor(rng() * BUNKERS.length);

  // Exactly the same approach-lane calculation is used for the obstacles,
  // redoubt segments, trenches, and the tests. Never clip visually without
  // also changing the collision and radar trace.
  function isOnBreachPath(x, z, margin = 6.4) {
    for (const gateX of approachGatePositionsX) {
      if (Math.abs(x - breachLaneX(gateX, z, wallZ)) < margin) return true;
    }
    return false;
  }

  // Clip a whole line at its actual intersections with winding gate lanes.
  // Checking endpoints or just the middle can accidentally seal a passage.
  function clearRuns(a, b, clearance) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const count = Math.max(1, Math.ceil(length / 0.8));
    const at = (t) => ({ x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t });
    const runs = [];
    let runStart = null;
    for (let i = 0; i <= count; i++) {
      const point = at(i / count);
      const clear = !isOnBreachPath(point.x, point.z, clearance);
      if (clear && runStart === null) runStart = i;
      if ((!clear || i === count) && runStart !== null) {
        const end = clear ? i : i - 1;
        if ((end - runStart) * length / count >= 2.4) {
          runs.push([at(runStart / count), at(end / count)]);
        }
        runStart = null;
      }
    }
    return runs;
  }

  function addTrench(a, b, role, width = 2.35, depth = 1.95) {
    for (const [start, end] of clearRuns(a, b, 5.3)) {
      trenchSegments.push({ ax: start.x, az: start.z, bx: end.x, bz: end.z,
        width, depth, role });
    }
  }

  const wallSegments = [];
  function addPath(points, kind, siteId = null) {
    wallPaths.push({ points, kind, siteId });
    for (let i = 0; i < points.length - 1; i++) {
      for (const [start, end] of clearRuns(points[i], points[i + 1], 7.4)) {
        wallSegments.push({ ax: start.x, az: start.z,
          bx: end.x, bz: end.z, kind, siteId });
      }
    }
  }

  for (let belt = 0; belt < numBelts; belt++) {
    const baseZ = startBeachZ - 45 - belt * spacing +
      (rng() - 0.5) * Math.min(7, spacing * 0.18);
    trenchBeltZs.push(baseZ);

    // Broken, irregular zig-zag trench lobes, NOT one straight cross-map row.
    // Every seed changes the number/position of turns and which lobes exist.
    const phase = rng() * Math.PI * 2;
    const anchorCount = 7 + Math.floor(rng() * 3);
    const anchors = Array.from({ length: anchorCount }, (_, i) => {
      const t = i / (anchorCount - 1);
      const x = -halfWidthX + 14 + t * (2 * halfWidthX - 28) +
        (i === 0 || i === anchorCount - 1 ? 0 : (rng() - 0.5) * 8);
      return {
        x,
        z: baseZ + (rng() - 0.5) * 12 +
          Math.sin(x * 0.029 + phase) * (3.5 + rng() * 2.5)
      };
    });
    for (let i = 0; i < anchorCount - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (rng() < 0.19 || isOnBreachPath((a.x + b.x) * 0.5,
        (a.z + b.z) * 0.5, 5.3)) continue;
      const mid = {
        x: a.x + (b.x - a.x) * (0.43 + rng() * 0.14),
        z: (a.z + b.z) * 0.5 + (rng() - 0.5) * 11
      };
      addTrench(a, mid, 'lateral');
      addTrench(mid, b, 'lateral');
    }

    // A seed shuffles 3–4 asymmetrically sited redoubts per defense depth.
    // Four between-gate territories give each sculpted plan enough room.
    const candidates = [-84, -28, 28, 84];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const siteCount = 3 + (rng() < 0.32 ? 1 : 0);
    const chosen = candidates.slice(0, siteCount).sort((a, b) => a - b);
    for (let slot = 0; slot < chosen.length; slot++) {
      const shape = TYPES[(strongpoints.length + offset) % TYPES.length];
      const bunker = BUNKERS[(strongpoints.length + bunkerOffset) % BUNKERS.length];
      const x = chosen[slot] + (rng() - 0.5) * 9;
      const z = baseZ - 17.0 + (rng() - 0.5) * Math.min(12, spacing * 0.24);
      const yaw = (rng() - 0.5) * 0.52;
      const mirror = rng() < 0.5 ? -1 : 1;
      const sx = 0.85 + rng() * 0.22;
      const sz = 0.82 + rng() * 0.25;
      const ca = Math.cos(yaw);
      const sa = Math.sin(yaw);
      const points = REDOUBT_BLUEPRINTS[shape].map(([lx, lz]) => {
        const px = lx * sx * mirror;
        const pz = lz * sz;
        return { x: x + px * ca + pz * sa,
          z: z - px * sa + pz * ca };
      });
      if (mirror < 0) points.reverse(); // keep front facades facing the beach
      const courtyard = rng() < 0.58;
      const siteId = strongpoints.length;
      const site = { id: siteId, belt, x, z, yaw, shape, bunker,
        mirror, sx, sz, courtyard, points };
      strongpoints.push(site);
      addPath(points, 'redoubt', siteId);

      // Enclosed but walk-in command courts alternate with splayed open
      // flanking arms. The rear entrance gap remains at least eight metres.
      for (const side of [-1, 1]) {
        const start = side < 0 ? points[0] : points.at(-1);
        const elbow = courtyard
          ? { x: start.x + side * (1.0 + rng() * 1.8), z: start.z - 8.0 }
          : { x: start.x + side * (3.0 + rng() * 3.0),
            z: start.z - (4.0 + rng() * 2.5) };
        const end = courtyard
          ? { x: x + side * (5.0 + rng() * 1.3), z: z - (15 + rng() * 2) }
          : { x: elbow.x + side * (4.0 + rng() * 4.0),
            z: elbow.z - (2.5 + rng() * 3.5) };
        addPath([start, elbow, end], courtyard ? 'courtyard' : 'flank', siteId);
        // Short protected communication trenches behind each return.
        addTrench({ x: start.x - side * 1.5, z: start.z - 2 },
          { x: elbow.x - side * 1.5, z: elbow.z - 1.5 },
          'spur', 1.85, 1.55);
      }
    }
  }

  // Link a changing subset of the five entrance sectors by angled, multi-turn
  // communication trenches. No two assaults inherit the same branching graph.
  const sideGates = approachGatePositionsX.filter((x) => x !== 0);
  for (let i = sideGates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [sideGates[i], sideGates[j]] = [sideGates[j], sideGates[i]];
  }
  const lanes = [0, ...sideGates.slice(0, 2)];
  for (const laneX of lanes) {
    for (let b = 0; b < trenchBeltZs.length - 1; b++) {
      const z0 = trenchBeltZs[b];
      const z1 = trenchBeltZs[b + 1];
      const a = { x: laneX + (rng() - 0.5) * 10, z: z0 };
      const c = { x: laneX + (rng() - 0.5) * 10, z: z1 };
      const mid = { x: clamp(laneX + (rng() - 0.5) * 27,
        -halfWidthX + 8, halfWidthX - 8),
      z: z0 + (z1 - z0) * (0.35 + rng() * 0.30) };
      addTrench(a, mid, 'communication', 2.10, 1.82);
      addTrench(mid, c, 'communication', 2.10, 1.82);
    }
  }

  return {
    trenchBeltZs, trenchSegments, strongpoints, wallPaths, wallSegments,
    numDefenseBelts: numBelts,
    // Expose the SAME lane predicate used by geometry for obstacles/tests.
    isOnBreachPath
  };
}
