// ============================================================================================================================================
//                                                         GROUNDSURFACEBUILDER.MJS
// ============================================================================================================================================
// 🧩 Untextured convex N-gon ground prisms, planar crossing ramps, geometric paving patterns, and polyline line-crack faults

import {
  AREA_EPS,
  cleanPolygonXZ,
  clipCellAgainstRegionXZ,
  clipPolygonHalfPlaneXZ,
  cross2D,
  ensureWindingXZ,
  fractureConvexLineCrackXZ,
  verifyConvexXZ,
  pointOnSegmentXZ,
  polygonBoundsXZ,
  polygonCentroidXZ,
  rectPolygonXZ,
  signedAreaXZ,
  transformPolygonXZ
} from "./PlanarPolygonPartition.mjs";

export const GROUND_MATERIAL_SHADES = {
  subgradeDust:      { ext: [0.34, 0.33, 0.31], cut: [0.22, 0.21, 0.20] },
  roadBedding:       { ext: [0.19, 0.20, 0.22], cut: [0.12, 0.13, 0.14] },
  roadAsphalt:       { ext: [0.295, 0.310, 0.335], cut: [0.145, 0.155, 0.170] },
  roadAsphaltAlt:    { ext: [0.325, 0.335, 0.355], cut: [0.150, 0.160, 0.175] },
  roadConcrete:      { ext: [0.500, 0.510, 0.525], cut: [0.265, 0.275, 0.290] },
  roadConcreteAlt:   { ext: [0.545, 0.550, 0.560], cut: [0.280, 0.285, 0.300] },
  roadBasalt:        { ext: [0.335, 0.345, 0.370], cut: [0.170, 0.180, 0.195] },
  roadBasaltAlt:     { ext: [0.395, 0.400, 0.420], cut: [0.190, 0.195, 0.210] },
  curbStone:         { ext: [0.760, 0.750, 0.720], cut: [0.480, 0.470, 0.450] },
  curbGranite:       { ext: [0.610, 0.625, 0.645], cut: [0.380, 0.390, 0.410] },
  rampConcrete:      { ext: [0.665, 0.660, 0.635], cut: [0.420, 0.415, 0.400] },
  rampClay:          { ext: [0.630, 0.495, 0.415], cut: [0.400, 0.315, 0.265] },
  pavingBedding:     { ext: [0.310, 0.305, 0.295], cut: [0.200, 0.195, 0.190] },
  pavingLimestone:   { ext: [0.740, 0.720, 0.680], cut: [0.430, 0.415, 0.390] },
  pavingSand:        { ext: [0.665, 0.645, 0.610], cut: [0.400, 0.385, 0.365] },
  pavingSilver:      { ext: [0.640, 0.655, 0.675], cut: [0.390, 0.400, 0.415] },
  pavingSlate:       { ext: [0.440, 0.465, 0.495], cut: [0.265, 0.280, 0.300] },
  pavingBasalt:      { ext: [0.360, 0.370, 0.395], cut: [0.220, 0.225, 0.245] },
  pavingTerracotta:  { ext: [0.680, 0.485, 0.385], cut: [0.420, 0.295, 0.235] },
  pavingClayLight:   { ext: [0.735, 0.565, 0.455], cut: [0.450, 0.340, 0.275] },
  pavingVerdigris:   { ext: [0.475, 0.565, 0.540], cut: [0.290, 0.350, 0.335] },
  pavingCharcoal:    { ext: [0.295, 0.305, 0.325], cut: [0.180, 0.185, 0.200] },
  alleySett:         { ext: [0.455, 0.440, 0.420], cut: [0.280, 0.270, 0.255] },
  alleySettAlt:      { ext: [0.515, 0.495, 0.465], cut: [0.310, 0.300, 0.280] }
};

export const GROUND_LEVELS = Object.freeze({
  subgradeY: 0.000,
  roadY:     0.055, // [m] - Unmarked carriageway top above recessed subgrade
  alleyY:    0.095, // [m] - Service alley driving surface
  lotY:      0.150, // [m] - Block courtyard / building apron datum
  walkY:     0.168, // [m] - Sidewalk paving datum (11.3 cm curb step)
  curbY:     0.182, // [m] - Granite / stone curb top
  plinthY:   0.240  // [m] - Matches existing building ground-floor plinth top
});

export const PAVING_PATTERNS = Object.freeze([
  { id: "flagstone_grid", title: "Two-Tone Flagstone Grid",   matA: "pavingLimestone", matB: "pavingSand" },
  { id: "running_bond",   title: "Clay Running Bond",         matA: "pavingTerracotta", matB: "pavingClayLight" },
  { id: "herringbone",    title: "45° Stone Herringbone",     matA: "pavingSand",      matB: "pavingLimestone" },
  { id: "basketweave",    title: "Terracotta Basketweave",    matA: "pavingTerracotta", matB: "pavingSlate" },
  { id: "banded_courses", title: "Basalt-Banded Courses",     matA: "pavingSilver",    matB: "pavingBasalt" },
  { id: "large_pads",     title: "Architectural Court Pads",  matA: "pavingSilver",    matB: "pavingSlate" },
  { id: "hex_pavers",     title: "Hexagonal N-gon Pavers",    matA: "pavingVerdigris", matB: "pavingSilver" },
  { id: "terracotta_sq",  title: "Warm Stack-Bond Squares",   matA: "pavingClayLight", matB: "pavingSand" }
]);

export const ROAD_SURFACES = Object.freeze({
  boulevard: { id: "asphalt_panels",  matA: "roadAsphalt",   matB: "roadAsphaltAlt",   panelLen: 6.4 },
  street:    { id: "concrete_panels", matA: "roadConcrete",  matB: "roadConcreteAlt",  panelLen: 4.8 },
  lane:      { id: "basalt_panels",   matA: "roadBasalt",    matB: "roadBasaltAlt",    panelLen: 3.2 }
});

function triNormalY(a, b, c) {
  return (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
}

function orientTopUp(top) {
  if (top.length < 3) return top;
  let pts = top;
  // Use Newell normal Y so convex N-gons with near-collinear first triples stay reliable.
  let ny = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    ny += (p[2] - q[2]) * (p[0] + q[0]);
  }
  if (Math.abs(ny) < 1e-10) ny = triNormalY(pts[0], pts[1], pts[2]);
  if (ny < 0) pts = pts.slice().reverse();
  return pts;
}

// Exact convex erosion by distance d using all inward-shifted CCW half-planes.
export function insetConvexXZ(polyCCW, d) {
  const poly = ensureWindingXZ(polyCCW, true);
  if (poly.length < 3) return [];
  if (d <= 1e-6) return poly;
  const b = polygonBoundsXZ(poly);
  let cur = rectPolygonXZ(b.minX - 1, b.maxX + 1, b.minZ - 1, b.maxZ + 1);
  for (let i = 0; i < poly.length && cur.length >= 3; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q[0] - p[0], ez = q[1] - p[1];
    const len = Math.hypot(ex, ez);
    if (len < 1e-7) continue;
    const nx = -ez / len, nz = ex / len; // inward for CCW in (x, z)
    const ax = p[0] + nx * d, az = p[1] + nz * d;
    const bx = q[0] + nx * d, bz = q[1] + nz * d;
    cur = clipPolygonHalfPlaneXZ(cur, ax, az, bx, bz, true);
  }
  cur = cleanPolygonXZ(cur, 1e-6, false);
  if (cur.length < 3 || Math.abs(signedAreaXZ(cur)) < AREA_EPS || !verifyConvexXZ(cur, 1e-6)) return [];
  return ensureWindingXZ(cur, true);
}

function edgeMatchesCrackWall(t0, t1, crackWalls) {
  if (!crackWalls || !crackWalls.length) return false;
  const mx = (t0[0] + t1[0]) * 0.5, mz = (t0[2] + t1[2]) * 0.5;
  for (const w of crackWalls) {
    if (pointOnSegmentXZ(mx, mz, w[0], w[1], 4e-3) ||
        pointOnSegmentXZ(t0[0], t0[2], w[0], w[1], 4e-3) ||
        pointOnSegmentXZ(t1[0], t1[2], w[0], w[1], 4e-3)) return true;
  }
  return false;
}

// Convex N-gon horizontal prism with guaranteed +Y top, -Y bottom, and outward side quads.
export function constructGroundPrism(ptsXZ, yTop, thickness, matKind, opts = {}) {
  const clean = cleanPolygonXZ(ptsXZ, 1e-6, false);
  if (clean.length < 3 || thickness <= 0.008) return null;
  if (Math.abs(signedAreaXZ(clean)) < AREA_EPS) return null;
  const y = yTop + (opts.faultDrop || 0);
  const yBot = Math.min(y - thickness, GROUND_LEVELS.subgradeY - 0.02);
  let top = orientTopUp(clean.map(p => [p[0], y, p[1]]));
  const bot = top.map(p => [p[0], yBot, p[2]]);
  const bottom = bot.slice().reverse();
  let cx = 0, cz = 0;
  for (const p of top) { cx += p[0]; cz += p[2]; }
  cx /= top.length; cz /= top.length;

  const faces = [{ verts: top, cut: false }, { verts: bottom, cut: false }];
  for (let i = 0; i < top.length; i++) {
    const t0 = top[i], t1 = top[(i + 1) % top.length];
    const b0 = bot[i], b1 = bot[(i + 1) % top.length];
    let wall = [t0, t1, b1, b0];
    const nx = (wall[1][1] - wall[0][1]) * (wall[2][2] - wall[0][2]) - (wall[1][2] - wall[0][2]) * (wall[2][1] - wall[0][1]);
    const nz = (wall[1][0] - wall[0][0]) * (wall[2][1] - wall[0][1]) - (wall[1][1] - wall[0][1]) * (wall[2][0] - wall[0][0]);
    const mx = (t0[0] + t1[0]) * 0.5, mz = (t0[2] + t1[2]) * 0.5;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) wall = [t1, t0, b0, b1];
    const crackWallFace = opts.cutSides || edgeMatchesCrackWall(t0, t1, opts.crackWalls);
    faces.push({ verts: wall, cut: Boolean(crackWallFace) });
  }
  return {
    faces,
    matKind,
    bldgId: -1,
    structuralRole: opts.groundSection || "ground",
    groundTopY: y,
    groundThick: y - yBot,
    surfaceCategory: opts.surfaceCategory || "paving",
    regionId: opts.regionId ?? -1,
    junctionId: opts.junctionId ?? -1,
    quadCell: top.length === 4
  };
}

// Planar sloped quad prism (pedestrian curb ramps + vehicle alley crossovers).
// c4 holds 4 perimeter-ordered [x, y, z] corners; bottom sits flush on subgrade.
export function constructSlopedQuadPrism(c4, yBot, matKind, opts = {}) {
  if (!c4 || c4.length !== 4) return null;
  let top = orientTopUp(c4.map(p => [p[0], p[1], p[2]]));
  const bot = top.map(p => [p[0], yBot, p[2]]);
  const bottom = bot.slice().reverse();
  let cx = 0, cz = 0;
  for (const p of top) { cx += p[0]; cz += p[2]; }
  cx *= 0.25; cz *= 0.25;
  const faces = [{ verts: top, cut: false }, { verts: bottom, cut: false }];
  for (let i = 0; i < 4; i++) {
    const t0 = top[i], t1 = top[(i + 1) % 4], b0 = bot[i], b1 = bot[(i + 1) % 4];
    let wall = [t0, t1, b1, b0];
    const nx = (wall[1][1] - wall[0][1]) * (wall[2][2] - wall[0][2]) - (wall[1][2] - wall[0][2]) * (wall[2][1] - wall[0][1]);
    const nz = (wall[1][0] - wall[0][0]) * (wall[2][1] - wall[0][1]) - (wall[1][1] - wall[0][1]) * (wall[2][0] - wall[0][0]);
    const mx = (t0[0] + t1[0]) * 0.5, mz = (t0[2] + t1[2]) * 0.5;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) wall = [t1, t0, b0, b1];
    faces.push({ verts: wall, cut: false });
  }
  return {
    faces,
    matKind,
    bldgId: -1,
    structuralRole: "ground_ramp",
    groundTopY: Math.max(...top.map(p => p[1])),
    groundThick: Math.max(...top.map(p => p[1])) - yBot,
    surfaceCategory: opts.rampCategory || "ramp",
    regionId: opts.regionId ?? -1,
    quadCell: true
  };
}

export function constructCurbRampQuad(center, dirAway, inwardN, alongW, dRoad, dBack, yRoadSide, yBackSide, matKind, opts = {}) {
  // center: road-edge point [x, z]; inwardN points from carriageway into sidewalk/block.
  const [cx, cz] = center;
  const [tx, tz] = dirAway;
  const [nx, nz] = inwardN;
  const hw = alongW * 0.5;
  const c4 = [
    [cx - tx * hw + nx * dBack, yBackSide, cz - tz * hw + nz * dBack],
    [cx + tx * hw + nx * dBack, yBackSide, cz + tz * hw + nz * dBack],
    [cx + tx * hw + nx * dRoad, yRoadSide, cz + tz * hw + nz * dRoad],
    [cx - tx * hw + nx * dRoad, yRoadSide, cz - tz * hw + nz * dRoad]
  ];
  return constructSlopedQuadPrism(c4, GROUND_LEVELS.subgradeY - 0.02, matKind, opts);
}

export function rampFootprintXZ(center, dirAway, inwardN, alongW, dRoad, dBack, pad = 0) {
  const [cx, cz] = center;
  const [tx, tz] = dirAway;
  const [nx, nz] = inwardN;
  const hw = alongW * 0.5 + pad;
  const r0 = Math.min(dRoad, dBack) - pad, r1 = Math.max(dRoad, dBack) + pad;
  return [
    [cx - tx * hw + nx * r0, cz - tz * hw + nz * r0],
    [cx + tx * hw + nx * r0, cz + tz * hw + nz * r0],
    [cx + tx * hw + nx * r1, cz + tz * hw + nz * r1],
    [cx - tx * hw + nx * r1, cz - tz * hw + nz * r1]
  ];
}

// Directional jagged polyline generator: heading persistence + alternating kinks, never Voronoi seeds.
export function generateLineCrackPathsXZ(polyCCW, rng, count, opts = {}) {
  const poly = ensureWindingXZ(polyCCW, true);
  if (poly.length < 3 || count <= 0) return [];
  const b = polygonBoundsXZ(poly);
  if (Math.min(b.sx, b.sz) < (opts.minSpan ?? 1.6)) return [];
  const c = polygonCentroidXZ(poly);
  const paths = [];
  for (let k = 0; k < count; k++) {
    const mode = k % 3;
    let referenceAngle;
    if (opts.axisYaw != null) {
      // Mix transverse, diagonal, and oblique-longitudinal cracks relative to street / block axis.
      const rel = mode === 0 ? (0.95 + rng() * 0.55) : mode === 1 ? (0.32 + rng() * 0.38) : (-0.45 - rng() * 0.35);
      referenceAngle = opts.axisYaw + rel * (rng() < 0.5 ? 1 : -1);
    } else {
      referenceAngle = rng() * Math.PI * 2;
    }
    const spread = Math.max(b.sx, b.sz);
    const ox = c[0] + (rng() - 0.5) * b.sx * 0.42;
    const oz = c[1] + (rng() - 0.5) * b.sz * 0.42;
    const nSeg = 3 + Math.floor(rng() * 4);
    const step = Math.max(0.9, Math.min(3.4, spread / (nSeg * 0.85)));
    const backX = ox - Math.cos(referenceAngle) * step * 1.4;
    const backZ = oz - Math.sin(referenceAngle) * step * 1.4;
    const path = [[backX, backZ], [ox, oz]];
    let px = ox, pz = oz, ang = referenceAngle;
    let kinkSign = rng() < 0.5 ? 1 : -1;
    for (let s = 0; s < nSeg; s++) {
      const segLen = step * (0.72 + rng() * 0.55);
      px += Math.cos(ang) * segLen;
      pz += Math.sin(ang) * segLen;
      path.push([px, pz]);
      ang += kinkSign * (0.18 + rng() * 0.42) + (rng() - 0.5) * 0.18;
      if (rng() < 0.62) kinkSign *= -1;
    }
    paths.push(path);
  }
  return paths;
}

// Splits convex road/paving regions along through-running jagged line cracks; keeps banks convex.
export function crackConvexRegionXZ(polyCCW, rng, crackCount, severity = 0.5, opts = {}) {
  const start = ensureWindingXZ(polyCCW, true);
  if (start.length < 3 || crackCount <= 0 || severity <= 0.01) {
    return [{ pts: start, faultDrop: 0, crackWalls: [], crackCount: 0 }];
  }
  const paths = generateLineCrackPathsXZ(start, rng, crackCount, opts);
  let banks = [{ pts: start, faultDrop: 0, crackWalls: [] }];
  let applied = 0;
  for (const path of paths) {
    const next = [];
    let cutHere = false;
    for (const bank of banks) {
      if (cutHere && Math.min(polygonBoundsXZ(bank.pts).sx, polygonBoundsXZ(bank.pts).sz) < 2.2) { next.push(bank); continue; }
      const split = fractureConvexLineCrackXZ(
        bank.pts,
        path,
        (opts.halfGap ?? 0.016) * (0.8 + 0.5 * severity),
        (opts.faultDrop ?? 0.016) * (0.6 + 0.7 * severity)
      );
      if (split.length >= 2) cutHere = true;
      for (const sp of split) {
        next.push({
          pts: sp.pts,
          faultDrop: bank.faultDrop + sp.faultDrop,
          crackWalls: bank.crackWalls.concat(sp.crackWalls)
        });
      }
    }
    banks = next;
    if (cutHere) applied++;
  }
  return banks.map(b => ({ ...b, crackCount: applied }));
}

function localCellToWorld(cell, ox, oz, yawRad) {
  return yawRad ? transformPolygonXZ(cell, ox, oz, yawRad) : cell.map(p => [p[0] + ox, p[1] + oz]);
}

function forEachLocalCoord(bounds, step, fn) {
  const i0 = Math.floor(bounds.min / step) - 1, i1 = Math.ceil(bounds.max / step) + 1;
  for (let i = i0; i <= i1; i++) fn(i, i * step);
}

// Emits pure-geometry paving cells clipped to convex region pieces over a recessed bedding slab.
// bank = { pts, faultDrop, crackWalls }; lattice = { ox, oz, yaw } aligns bond direction to street / facade.
export function appendPatternPaving(out, bank, patternId, rng, opts = {}) {
  const region = ensureWindingXZ(bank.pts, true);
  if (region.length < 3) return 0;
  const yBottom = opts.yTop ?? GROUND_LEVELS.walkY;
  const lip = bank.faultDrop || 0;
  const def = PAVING_PATTERNS.find(p => p.id === patternId) || PAVING_PATTERNS[0];
  const lattice = opts.lattice || { ox: 0, oz: 0, yaw: 0 };
  const joint = opts.joint ?? 0.022;
  const thick = Math.max(0.08, yBottom + lip - GROUND_LEVELS.subgradeY + 0.03);

  // Recessed joint bedding fills hairline joints & clipped slivers so the ground stays watertight.
  const bedding = constructGroundPrism(region, yBottom - 0.020, thick, opts.beddingMat || "pavingBedding", {
    faultDrop: lip,
    crackWalls: bank.crackWalls,
    regionId: opts.regionId,
    surfaceCategory: "paving_bedding"
  });
  if (bedding) out.push(bedding);

  const wb = polygonBoundsXZ(region);
  const cornersLocal = [
    transformInv(wb.minX, wb.minZ), transformInv(wb.maxX, wb.minZ),
    transformInv(wb.maxX, wb.maxZ), transformInv(wb.minX, wb.maxZ)
  ];
  function transformInv(wx, wz) {
    const dx = wx - (lattice.ox || 0), dz = wz - (lattice.oz || 0);
    const yaw = -(lattice.yaw || 0), c = Math.cos(yaw), s = Math.sin(yaw);
    return [dx * c + dz * s, -dx * s + dz * c];
  }
  const lb = polygonBoundsXZ(cornersLocal);
  const candidates = [];

  if (patternId === "herringbone") {
    const w = opts.scale ? 0.62 * opts.scale : 0.62;
    const yawH = (lattice.yaw || 0) + Math.PI * 0.25;
    const hb = rotatedBounds(region, lattice.ox || 0, lattice.oz || 0, yawH);
    const uMin = Math.floor(hb.minX / w) - 3, uMax = Math.ceil(hb.maxX / w) + 3;
    const vMin = Math.floor(hb.minZ / w) - 3, vMax = Math.ceil(hb.maxZ / w) + 3;
    for (let ux = uMin; ux <= uMax; ux++) {
      for (let uz = vMin; uz <= vMax; uz++) {
        if (((uz - ux) % 4 + 4) % 4 !== 0) continue;
        const m = (ux + uz) >> 1, n = (uz - ux) >> 2;
        const hCell = rectPolygonXZ(ux * w, (ux + 2) * w, uz * w, (uz + 1) * w);
        const vCell = rectPolygonXZ((ux + 2) * w, (ux + 3) * w, (uz - 1) * w, (uz + 1) * w);
        candidates.push({ cell: localCellToWorld(hCell, lattice.ox || 0, lattice.oz || 0, yawH), tone: ((m + n) & 1) === 0 ? 0 : 1, lift: 0 });
        candidates.push({ cell: localCellToWorld(vCell, lattice.ox || 0, lattice.oz || 0, yawH), tone: ((m - n) & 1) === 0 ? 1 : 0, lift: 0.003 });
      }
    }
  } else if (patternId === "hex_pavers") {
    const r = 0.68;
    const dx = 1.5 * r, dz = Math.sqrt(3) * r;
    forEachLocalCoord({ min: lb.minX - dx, max: lb.maxX + dx }, dx, (ix, x) => {
      const zOff = (ix & 1) ? dz * 0.5 : 0;
      forEachLocalCoord({ min: lb.minZ - dz + zOff, max: lb.maxZ + dz }, dz, (iz, zBottom) => {
        const z = zBottom + zOff;
        const hex = Array.from({ length: 6 }, (_, k) => {
          const a = k * Math.PI / 3;
          return [x + Math.cos(a) * r, z + Math.sin(a) * r];
        });
        candidates.push({ cell: localCellToWorld(hex, lattice.ox || 0, lattice.oz || 0, lattice.yaw || 0), tone: ((ix + iz) & 1), lift: ((ix - iz) & 1) ? 0.004 : 0 });
      });
    });
  } else if (patternId === "basketweave") {
    const w = 0.56, block = 2 * w;
    forEachLocalCoord({ min: lb.minX, max: lb.maxX }, block, (ix, x) => {
      forEachLocalCoord({ min: lb.minZ, max: lb.maxZ }, block, (iz, z) => {
        const horiz = ((ix + iz) & 1) === 0;
        for (let k = 0; k < 2; k++) {
          const cell = horiz ? rectPolygonXZ(x, x + block, z + k * w, z + (k + 1) * w)
                             : rectPolygonXZ(x + k * w, x + (k + 1) * w, z, z + block);
          candidates.push({ cell: localCellToWorld(cell, lattice.ox || 0, lattice.oz || 0, lattice.yaw || 0), tone: (k + ix) & 1, lift: k ? 0.003 : 0 });
        }
      });
    });
  } else {
    let sx = 1.65, sz = 1.65, stagger = 0, bandEvery = 0;
    if (patternId === "running_bond")   { sx = 1.20; sz = 0.60; stagger = 0.5; }
    if (patternId === "banded_courses") { sx = 3.40; sz = 0.85; stagger = 0.35; bandEvery = 3; }
    if (patternId === "large_pads")     { sx = 3.10; sz = 3.10; bandEvery = 2; }
    if (patternId === "terracotta_sq")  { sx = 0.95; sz = 0.95; }
    forEachLocalCoord({ min: lb.minZ, max: lb.maxZ }, sz, (iz, z0) => {
      const shift = stagger ? ((iz % 2 + 2) % 2) * sx * stagger : 0;
      forEachLocalCoord({ min: lb.minX - sx, max: lb.maxX + sx }, sx, (ix, xBase) => {
        const x0 = xBase + shift;
        const cell = rectPolygonXZ(x0, x0 + sx, z0, z0 + sz);
        const band = bandEvery > 0 && (((iz % bandEvery) + bandEvery) % bandEvery) === 0;
        const tone = band ? 1 : (patternId === "running_bond" ? ((ix + (iz & 1)) % 3 === 0 ? 1 : 0) : ((ix + iz) & 1));
        candidates.push({
          cell: localCellToWorld(cell, lattice.ox || 0, lattice.oz || 0, lattice.yaw || 0),
          tone,
          lift: band ? 0.004 : (((ix * 7 + iz * 3) & 3) === 0 ? 0.003 : 0)
        });
      });
    });
  }

  let appendedCount = 0;
  for (const cand of candidates) {
    const cb = polygonBoundsXZ(cand.cell);
    if (cb.minX > wb.maxX || cb.maxX < wb.minX || cb.minZ > wb.maxZ || cb.maxZ < wb.minZ) continue;
    const hits = clipCellAgainstRegionXZ(cand.cell, [region]);
    for (const hit of hits) {
      if (Math.abs(signedAreaXZ(hit)) < 0.012) continue;
      const hb = polygonBoundsXZ(hit);
      const minDim = Math.min(hb.sx, hb.sz);
      const inset = minDim < joint * 3.2 ? 0 : Math.min(joint, minDim * 0.18);
      const paverPts = inset > 0 ? insetConvexXZ(hit, inset) : hit;
      if (!paverPts.length) continue;
      const mat = cand.tone ? def.matB : def.matA;
      const prism = constructGroundPrism(paverPts, yBottom + cand.lift, thick, mat, {
        faultDrop: lip,
        crackWalls: bank.crackWalls,
        regionId: opts.regionId,
        surfaceCategory: "paver"
      });
      if (prism) { out.push(prism); appendedCount++; }
    }
  }
  return appendedCount;
}

function rotatedBounds(region, ox, oz, yaw) {
  const c = Math.cos(-yaw), s = Math.sin(-yaw);
  return polygonBoundsXZ(region.map(p => {
    const dx = p[0] - ox, dz = p[1] - oz;
    return [dx * c + dz * s, -dx * s + dz * c];
  }));
}

// Emits recessed-bedding road panels over convex road banks (never junction cores).
export function appendRoadSurfaceBank(out, bank, surfaceCategory, rng, opts = {}) {
  const region = ensureWindingXZ(bank.pts, true);
  if (region.length < 3) return 0;
  const surf = ROAD_SURFACES[surfaceCategory] || ROAD_SURFACES.street;
  const yBottom = opts.yTop ?? GROUND_LEVELS.roadY;
  const lip = bank.faultDrop || 0;
  const thick = Math.max(0.09, yBottom + lip - GROUND_LEVELS.subgradeY + 0.04);
  const bedding = constructGroundPrism(region, yBottom - 0.014, thick, "roadBedding", {
    faultDrop: lip,
    crackWalls: bank.crackWalls,
    surfaceCategory: "road_bedding",
    regionId: opts.regionId
  });
  if (bedding) out.push(bedding);

  const lattice = opts.lattice || { ox: 0, oz: 0, yaw: 0 };
  let cells = [region];
  if (surf.id === "basalt_panels") {
    const panelBuffer = [];
    appendPatternCellsOnly(region, surf, lattice, panelBuffer);
    cells = panelBuffer;
  }
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const inset = surf.id === "basalt_panels" ? insetConvexXZ(cell, 0.014) || cell : cell;
    const mat = (i & 1) === 0 ? surf.matA : surf.matB;
    const prism = constructGroundPrism(inset, yBottom, thick, mat, {
      faultDrop: lip,
      crackWalls: bank.crackWalls,
      surfaceCategory: "road_panel",
      regionId: opts.regionId
    });
    if (prism) { out.push(prism); count++; }
  }
  return count;
}

function appendPatternCellsOnly(region, surf, lattice, out) {
  const yaw = lattice.yaw || 0, ox = lattice.ox || 0, oz = lattice.oz || 0;
  const lb = rotatedBounds(region, ox, oz, yaw);
  const sx = 1.45, sz = 2.30;
  forEachLocalCoord({ min: lb.minZ, max: lb.maxZ }, sz, (iz, z0) => {
    const shift = (iz & 1) ? sx * 0.5 : 0;
    forEachLocalCoord({ min: lb.minX - sx, max: lb.maxX + sx }, sx, (ix, x0Base) => {
      const x0 = x0Base + shift;
      const cell = localCellToWorld(rectPolygonXZ(x0, x0 + sx, z0, z0 + sz), ox, oz, yaw);
      for (const hit of clipCellAgainstRegionXZ(cell, [region])) {
        if (Math.abs(signedAreaXZ(hit)) > 0.02) out.push(hit);
      }
    });
  });
}

export function sumPrismTopAreaXZ(prisms, filterFn = null) {
  let total = 0;
  for (const pr of prisms) {
    if (filterFn && !filterFn(pr)) continue;
    if (!pr.faces.length) continue;
    const top = pr.faces[0].verts;
    total += Math.abs(signedAreaXZ(top.map(v => [v[0], v[2]])));
  }
  return total;
}

export function verifyPrismWinding(prism) {
  const top = prism.faces[0].verts;
  if (top.length < 3) return false;
  let ny = 0;
  for (let i = 0; i < top.length; i++) {
    const p = top[i], q = top[(i + 1) % top.length];
    ny += (p[2] - q[2]) * (p[0] + q[0]);
  }
  return ny > 0;
}

export function quadCrossSum(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    s += cross2D(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]);
  }
  return s;
}
