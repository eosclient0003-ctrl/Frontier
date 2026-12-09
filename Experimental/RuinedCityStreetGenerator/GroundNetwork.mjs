// ============================================================================================================================================
//                                                             GROUNDNETWORK.MJS
// ============================================================================================================================================
// 🧩 Road-network-first planner: quad junctions, arm strips, curbs, ramps, blocks, pinwheel lots, alleys, unique paving, line cracks
// 🔴 Planning order is strict: street corridors -> junction quad patches -> road arms -> blocks & alleys -> building lots -> ground prisms.

import {
  AREA_EPS,
  cleanPolygonXZ,
  clipPolygonHalfPlaneXZ,
  constructJunctionQuadPatch,
  convexPartitionXZ,
  cross2D,
  ensureWindingXZ,
  intersectConvexXZ,
  verifyConvexXZ,
  pointInConvexXZ,
  pointInPolygonXZ,
  polygonBoundsXZ,
  polygonCentroidXZ,
  quantizeVertexKeyXZ,
  rectPolygonXZ,
  signedAreaXZ,
  subtractConvexObstacleXZ,
  subtractObstaclesXZ,
  transformPolygonXZ
} from "./PlanarPolygonPartition.mjs";

import {
  GROUND_LEVELS,
  PAVING_PATTERNS,
  ROAD_SURFACES,
  appendPatternPaving,
  appendRoadSurfaceBank,
  constructCurbRampQuad,
  constructGroundPrism,
  crackConvexRegionXZ,
  generateLineCrackPathsXZ,
  insetConvexXZ,
  rampFootprintXZ,
  verifyPrismWinding,
} from "./GroundSurfaceBuilder.mjs";

export const NETWORK_PRESETS = Object.freeze([
  { id: "boulevard_grid",  title: "Boulevard Quad Grid (4-way X + 3-way T)" },
  { id: "skew_diagonal",   title: "Skewed Grid + Diagonal Avenue (3 / 4 / 5+ way)" },
  { id: "curved_crescent", title: "Curved Boulevard + Quad Crossings" },
  { id: "seeded_unique",   title: "Seeded Unique Ground + Road Network" }
]);

export function constructNetworkRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const vScale = (a, s) => [a[0] * s, a[1] * s];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1];
const vLen = (a) => Math.hypot(a[0], a[1]);
const vNorm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const leftNormal = (d) => [-d[1], d[0]];
const rotate2D = (d, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
};
const ccwGap = (fromAng, toAng) => {
  let g = (toAng - fromAng) % (Math.PI * 2);
  if (g < 0) g += Math.PI * 2;
  return g;
};

function intersectLinesXZ(p1, d1, p2, d2) {
  const den = cross2D(d1[0], d1[1], d2[0], d2[1]);
  if (Math.abs(den) < 1e-8) return null;
  const dx = p2[0] - p1[0], dz = p2[1] - p1[1];
  const t = cross2D(dx, dz, d2[0], d2[1]) / den;
  return [p1[0] + d1[0] * t, p1[1] + d1[1] * t];
}

// Erodes any simple N-gon by margin: convex polygons erode exactly; concave polygons erode per convex piece.
function erodeSimplePolygonXZ(poly, margin) {
  const ccw = ensureWindingXZ(poly, true);
  if (ccw.length < 3) return [];
  if (verifyConvexXZ(ccw, 1e-6)) {
    const e = insetConvexXZ(ccw, margin);
    return e.length ? [e] : [];
  }
  const out = [];
  for (const part of convexPartitionXZ(ccw)) {
    const e = insetConvexXZ(part, margin);
    if (e.length) out.push(e);
  }
  return out;
}

function segmentDistanceXZ(p, a, b) {
  const ex = b[0] - a[0], ez = b[1] - a[1];
  const l2 = ex * ex + ez * ez;
  if (l2 < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / l2));
  return Math.hypot(p[0] - (a[0] + ex * t), p[1] - (a[1] + ez * t));
}

function segmentsCrossXZ(a, b, c, d, eps = 1e-7) {
  const s1 = cross2D(b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]);
  const s2 = cross2D(b[0] - a[0], b[1] - a[1], d[0] - a[0], d[1] - a[1]);
  const s3 = cross2D(d[0] - c[0], d[1] - c[1], a[0] - c[0], a[1] - c[1]);
  const s4 = cross2D(d[0] - c[0], d[1] - c[1], b[0] - c[0], b[1] - c[1]);
  return ((s1 > eps && s2 < -eps) || (s1 < -eps && s2 > eps)) &&
         ((s3 > eps && s4 < -eps) || (s3 < -eps && s4 > eps));
}

// Exact test: convex candidate lies inside simple container with >= margin boundary clearance.
function convexInsideSimpleClearanceXZ(candidate, containerSimple, margin = 0.08) {
  const cand = ensureWindingXZ(candidate, true);
  const cont = ensureWindingXZ(containerSimple, true);
  if (cand.length < 3 || cont.length < 3) return false;
  const cb = polygonBoundsXZ(cand), sb = polygonBoundsXZ(cont);
  if (cb.minX < sb.minX + margin - 1e-6 || cb.maxX > sb.maxX - margin + 1e-6 ||
      cb.minZ < sb.minZ + margin - 1e-6 || cb.maxZ > sb.maxZ - margin + 1e-6) return false;
  if (verifyConvexXZ(cont, 1e-6)) {
    const eroded = insetConvexXZ(cont, margin);
    if (!eroded.length) return false;
    for (const p of cand) if (!pointInConvexXZ(p[0], p[1], eroded, 1e-6)) return false;
    return true;
  }
  const clearanceSamples = [];
  for (let i = 0; i < cand.length; i++) {
    const p = cand[i], q = cand[(i + 1) % cand.length];
    clearanceSamples.push(p, [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5]);
  }
  clearanceSamples.push(polygonCentroidXZ(cand));
  for (const pt of clearanceSamples) {
    if (!pointInPolygonXZ(pt[0], pt[1], cont)) return false;
    for (let j = 0; j < cont.length; j++) {
      if (segmentDistanceXZ(pt, cont[j], cont[(j + 1) % cont.length]) < margin - 1e-6) return false;
    }
  }
  for (let i = 0; i < cand.length; i++) {
    const a = cand[i], b = cand[(i + 1) % cand.length];
    for (let j = 0; j < cont.length; j++) {
      if (segmentsCrossXZ(a, b, cont[j], cont[(j + 1) % cont.length], 1e-8)) return false;
    }
  }
  for (let j = 0; j < cont.length; j++) {
    const p0 = cont[(j + cont.length - 1) % cont.length], p1 = cont[j], p2 = cont[(j + 1) % cont.length];
    const reflex = cross2D(p1[0] - p0[0], p1[1] - p0[1], p2[0] - p1[0], p2[1] - p1[1]) < -1e-7;
    if (reflex && pointInConvexXZ(p1[0], p1[1], cand, -1e-6)) return false;
  }
  return true;
}

function polygonInsidePiecesXZ(candidate, convexAllowedPieces, eps = 1e-5) {
  if (convexAllowedPieces.length === 1) {
    return convexInsideSimpleClearanceXZ(candidate, convexAllowedPieces[0], 1e-4);
  }
  const candParts = verifyConvexXZ(candidate, 1e-6) ? [ensureWindingXZ(candidate, true)] : convexPartitionXZ(candidate);
  for (const part of candParts) {
    let okAny = false;
    for (const allow of convexAllowedPieces) {
      if (convexInsideSimpleClearanceXZ(part, allow, 1e-4)) { okAny = true; break; }
    }
    if (!okAny && convexAllowedPieces.length) {
      // Concave container partition: fall back to exact area difference against complement only per piece.
      const area0 = Math.abs(signedAreaXZ(part));
      for (const allow of convexAllowedPieces) {
        const hit = intersectConvexXZ(part, allow);
        if (hit.length >= 3 && Math.abs(Math.abs(signedAreaXZ(hit)) - area0) <= Math.max(2e-3, area0 * eps)) { okAny = true; break; }
      }
    }
    if (!okAny) return false;
  }
  return true;
}

function convexOverlapAreaXZ(a, b) {
  const hit = intersectConvexXZ(a, b);
  return hit.length >= 3 ? Math.abs(signedAreaXZ(hit)) : 0;
}

function polyOverlapAreaXZ(a, b) {
  const pa = verifyConvexXZ(a, 1e-6) ? [ensureWindingXZ(a, true)] : convexPartitionXZ(a);
  const pb = verifyConvexXZ(b, 1e-6) ? [ensureWindingXZ(b, true)] : convexPartitionXZ(b);
  let sum = 0;
  for (const x of pa) for (const y of pb) sum += convexOverlapAreaXZ(x, y);
  return sum;
}

/* ------------------------------------------------------------------------------------------------------------------------
                                                   STREET CORRIDOR PLANNING
------------------------------------------------------------------------------------------------------------------------ */

function assignSpecsToBlocks(specs, cols, rows, rng, deferredLinear = -1) {
  const blockCount = cols * rows;
  const buckets = Array.from({ length: blockCount }, () => []);
  // Deal buildings around blocks so small presets occupy corners nearest the central crossings.
  const order = [];
  const midC = (cols - 1) * 0.5, midR = (rows - 1) * 0.5;
  const coords = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) coords.push({ c, r });
  coords.sort((a, b) => {
    const defA = (a.r * cols + a.c) === deferredLinear ? 100 : 0;
    const defB = (b.r * cols + b.c) === deferredLinear ? 100 : 0;
    return (defA - defB) ||
      ((Math.abs(a.c - midC) + Math.abs(a.r - midR)) - (Math.abs(b.c - midC) + Math.abs(b.r - midR))) || a.r - b.r || a.c - b.c;
  });
  const cornerCycle = rng() < 0.5 ? ["N", "S", "W", "E"] : ["N", "S", "E", "W"];
  let cursor = 0;
  for (let ring = 0; ring < 4 && order.length < specs.length; ring++) {
    for (const bc of coords) {
      if (order.length >= specs.length) break;
      order.push({ blockLinear: bc.r * cols + bc.c, corner: cornerCycle[(ring + (bc.c + bc.r) % 2) % 4], specIdx: cursor++ });
    }
  }
  for (const o of order) buckets[o.blockLinear].push(o);
  void blockCount;
  return buckets;
}

function parcelFrontageEdgesXZ(parcel) {
  const poly = ensureWindingXZ(parcel, true);
  if (poly.length !== 4) return null;
  const edges = {};
  for (let i = 0; i < 4; i++) {
    const p = poly[i], q = poly[(i + 1) % 4];
    const e = vSub(q, p), len = vLen(e);
    if (len < 1e-3) return null;
    const t = vScale(e, 1 / len);
    const outN = [t[1], -t[0]];
    const key = Math.abs(outN[1]) >= Math.abs(outN[0]) ? (outN[1] < 0 ? "N" : "S") : (outN[0] > 0 ? "E" : "W");
    if (edges[key]) return null;
    edges[key] = { p, q, t, outN, len };
  }
  return edges;
}

function constructEdgeLot(specIdx, def, corner, cx, cz, yaw, mode = "pinwheel") {
  return {
    specIdx, blockCorner: corner, cx, cz, yaw,
    frontX: Math.sin(yaw), frontZ: Math.cos(yaw),
    W: def.W, D: def.D,
    footPoly: transformPolygonXZ(rectPolygonXZ(-def.W * 0.5, def.W * 0.5, -def.D * 0.5, def.D * 0.5), cx, cz, yaw),
    plinthPoly: transformPolygonXZ(rectPolygonXZ(-(def.W + 0.6) * 0.5, (def.W + 0.6) * 0.5, -(def.D + 0.6) * 0.5, (def.D + 0.6) * 0.5), cx, cz, yaw),
    placementMode: mode
  };
}

function pinwheelCandidates(specs, assignments, parcel, setback, armGap) {
  void armGap;
  const byCorner = {};
  for (const a of assignments) byCorner[a.corner] = a.specIdx;
  const out = [];
  const edges = parcelFrontageEdgesXZ(parcel);
  if (edges) {
    const eroded = insetConvexXZ(ensureWindingXZ(parcel, true), 0.12);
    const looser = insetConvexXZ(ensureWindingXZ(parcel, true), 0.02);
    for (const corner of ["N", "E", "S", "W"]) {
      const idx = byCorner[corner];
      if (idx == null) continue;
      const d = specs[idx], e = edges[corner];
      const alongMin = setback + d.W * 0.5, alongMax = e.len - setback - d.W * 0.5;
      const alongStart = Math.max(alongMin, Math.min(alongMax, alongMin));
      const yaw = Math.atan2(e.outN[0], e.outN[1]);
      let best = null, fallback = null;
      for (const off of [0, 1.5, 3.0, 4.5, 6.0, -1.5, -3.0, -4.5, -6.0, 8.0, -8.0]) {
        const along = Math.max(alongMin, Math.min(alongMax, alongStart + off));
        const frontMid = vAdd(e.p, vScale(e.t, along));
        const cx = frontMid[0] - e.outN[0] * (setback + d.D * 0.5);
        const cz = frontMid[1] - e.outN[1] * (setback + d.D * 0.5);
        const cand = constructEdgeLot(idx, d, corner, cx, cz, yaw);
        if (!fallback) fallback = cand;
        if (eroded.length && cand.plinthPoly.every(p => pointInConvexXZ(p[0], p[1], eroded, 1e-6))) { best = cand; break; }
      }
      if (!best && looser.length && fallback.plinthPoly.every(p => pointInConvexXZ(p[0], p[1], looser, 1e-6))) best = fallback;
      out.push(best || fallback);
    }
    return out;
  }
  const b = polygonBoundsXZ(parcel);
  const BW = b.sx, BH = b.sz;
  if (byCorner.N != null) {
    const d = specs[byCorner.N];
    out.push(constructEdgeLot(byCorner.N, d, "N", b.minX + setback + d.W * 0.5, b.minZ + setback + d.D * 0.5, Math.PI));
  }
  if (byCorner.E != null) {
    const d = specs[byCorner.E];
    out.push(constructEdgeLot(byCorner.E, d, "E", b.maxX - setback - d.D * 0.5, b.minZ + setback + d.W * 0.5, Math.PI * 0.5));
  }
  if (byCorner.S != null) {
    const d = specs[byCorner.S];
    out.push(constructEdgeLot(byCorner.S, d, "S", b.maxX - setback - d.W * 0.5, b.maxZ - setback - d.D * 0.5, 0));
  }
  if (byCorner.W != null) {
    const d = specs[byCorner.W];
    out.push(constructEdgeLot(byCorner.W, d, "W", b.minX + setback + d.D * 0.5, b.maxZ - setback + d.W * 0.5, -Math.PI * 0.5));
  }
  return out;
}

function constructPinwheelAlley(blockIdx, side, edge, lot, nextLot, perpDepth, alleyW, setback) {
  let lotMaxAlong = -Infinity;
  for (const p of lot.footPoly) {
    lotMaxAlong = Math.max(lotMaxAlong, (p[0] - edge.p[0]) * edge.t[0] + (p[1] - edge.p[1]) * edge.t[1]);
  }
  if (!Number.isFinite(lotMaxAlong)) lotMaxAlong = setback + lot.W;
  const minAlong = lotMaxAlong + 0.65 + alleyW * 0.5;
  const maxAlong = edge.len - setback - (nextLot ? nextLot.D : 0.0) - alleyW * 0.5 - 0.35;
  if (maxAlong < minAlong - 0.2) return null;
  const along = Math.min(maxAlong, Math.max(minAlong, lotMaxAlong + 0.85 + alleyW * 0.5));
  const depth = Math.min(17.5, perpDepth * 0.46);
  const mouthCenter = vAdd(edge.p, vScale(edge.t, along));
  const inward = vScale(edge.outN, -1);
  const c0 = vAdd(mouthCenter, vScale(edge.outN, 0.06));
  const c1 = vAdd(mouthCenter, vScale(inward, depth));
  const hw = alleyW * 0.5;
  const poly = cleanPolygonXZ([
    vAdd(c0, vScale(edge.t, -hw)),
    vAdd(c0, vScale(edge.t, +hw)),
    vAdd(c1, vScale(edge.t, +hw)),
    vAdd(c1, vScale(edge.t, -hw))
  ], 1e-6, false);
  if (poly.length < 3) return null;
  return { blockIdx, side, poly: ensureWindingXZ(poly, true), mouth: mouthCenter, outN: edge.outN, width: alleyW };
}

// Edge-aligned lot fitting for diagonal-clipped / curved / N-gon block parcels.
// Places fronts flush to street property lines at arbitrary outward-normal yaw.
function fitLotOnParcelEdges(specIdx, def, parcel, placedLots, setback, rng) {
  const poly = ensureWindingXZ(parcel, true);
  if (poly.length < 3 || Math.abs(signedAreaXZ(poly)) < def.W * def.D + 8) return null;
  const plinthLocal = rectPolygonXZ(-(def.W + 0.6) * 0.5, (def.W + 0.6) * 0.5, -(def.D + 0.6) * 0.5, (def.D + 0.6) * 0.5);
  const footLocal = rectPolygonXZ(-def.W * 0.5, def.W * 0.5, -def.D * 0.5, def.D * 0.5);
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const e = vSub(q, p), len = vLen(e);
    const t = vScale(e, 1 / Math.max(1e-6, len));
    // CCW polygon: outward normal is right-hand normal [ez, -ex].
    const outN = [t[1], -t[0]];
    return { p, q, t, outN, len };
  }).filter(e => e.len >= def.W + 1.0).sort((a, b) => b.len - a.len);

  const fractions = [0.0, 1.0, 0.5, 0.25, 0.75, 0.12, 0.88, 0.38, 0.62];
  const setbacks = [setback, setback + 0.6, setback + 1.4];
  for (const e of edges) {
    const yaw = Math.atan2(e.outN[0], e.outN[1]);
    for (const sb of setbacks) {
      const usable = e.len - def.W - 1.0;
      if (usable < 0) continue;
      for (const f0 of fractions) {
        const f = (f0 === 0 || f0 === 1) ? f0 : f0 + (rng() - 0.5) * 0.03;
        const along = def.W * 0.5 + 0.5 + Math.max(0, Math.min(1, f)) * usable;
        const frontMid = vAdd(e.p, vScale(e.t, along));
        const cx = frontMid[0] - e.outN[0] * (sb + def.D * 0.5);
        const cz = frontMid[1] - e.outN[1] * (sb + def.D * 0.5);
        const plinthPoly = transformPolygonXZ(plinthLocal, cx, cz, yaw);
        if (!convexInsideSimpleClearanceXZ(plinthPoly, poly, 0.12)) continue;
        let clash = false;
        for (const other of placedLots) {
          if (polyOverlapAreaXZ(plinthPoly, other.plinthPoly) > 0.02) { clash = true; break; }
          const ob = polygonBoundsXZ(other.plinthPoly), cb = polygonBoundsXZ(plinthPoly);
          if (Math.hypot(ob.cx - cb.cx, ob.cz - cb.cz) < Math.min(def.W, def.D) * 0.45) { clash = true; break; }
        }
        if (clash) continue;
        return {
          specIdx, blockCorner: "EDGE", cx, cz, yaw,
          frontX: Math.sin(yaw), frontZ: Math.cos(yaw),
          W: def.W, D: def.D,
          footPoly: transformPolygonXZ(footLocal, cx, cz, yaw),
          plinthPoly,
          placementMode: "n_gon_edge"
        };
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------------------------------------------------------------
                                             JUNCTION MITER CORES & BISECTOR SEAMS
------------------------------------------------------------------------------------------------------------------------ */

function resolveJunctionGeometry(junction, curbW, walkW) {
  const J = junction.center;
  const arms = junction.arms.slice().sort((a, b) => a.ang - b.ang);
  const N = arms.length;
  const miterRing = [];
  const gapSpans = [];

  for (let i = 0; i < N; i++) {
    const a = arms[i], b = arms[(i + 1) % N];
    const nA = leftNormal(a.dir);               // outward from arm a into CCW gap
    const nBOut = vScale(leftNormal(b.dir), -1); // outward from arm b into CCW gap
    const gap = ccwGap(a.ang, b.ang);
    const pALeft = vAdd(J, vScale(nA, a.halfW));
    const pBRight = vAdd(J, vScale(nBOut, b.halfW));
    const opposite = Math.abs(gap - Math.PI) < 0.12 || Math.abs(Math.sin(gap)) <= 0.06;
    if (opposite) {
      // Collinear through-street side spans TWO perpendicular curb corners, never a single apex midpoint.
      const startC = vAdd(pALeft, vScale(a.dir, b.halfW));
      const endC = vAdd(pBRight, vScale(b.dir, a.halfW));
      miterRing.push(startC, endC);
      gapSpans.push({ opposite: true, gap, a, b, nA, nBOut, startC, endC, C: startC });
      continue;
    }
    let C = intersectLinesXZ(pALeft, a.dir, pBRight, b.dir);
    if (!C) {
      const bis = rotate2D(a.dir, gap * 0.5);
      const denom = Math.max(0.22, Math.sin(gap * 0.5));
      C = vAdd(J, vScale(bis, Math.max(a.halfW, b.halfW) / denom));
    }
    const maxMiter = (a.halfW + b.halfW) * 2.6 + 5.0;
    const rel = vSub(C, J);
    if (vLen(rel) > maxMiter) C = vAdd(J, vScale(vNorm(rel), maxMiter));
    miterRing.push(C);
    gapSpans.push({ opposite: false, gap, a, b, nA, nBOut, startC: C, endC: C, C });
  }

  const miterCCW = ensureWindingXZ(cleanPolygonXZ(miterRing, 1e-6, false), true);
  const forceFan = miterCCW.length !== 4 || !verifyConvexXZ(miterCCW, 1e-6);
  const patch = constructJunctionQuadPatch(miterCCW, forceFan);

  const pointOnPolyBoundaryXZ = (pt, poly, tol = 2e-3) => {
    for (let k = 0; k < poly.length; k++) {
      if (segmentDistanceXZ(pt, poly[k], poly[(k + 1) % poly.length]) <= tol) return true;
    }
    return false;
  };

  // Arm i takes left cap = gap[i].startC and right cap = gap[i-1].endC; verify against final miter boundary.
  for (let i = 0; i < N; i++) {
    const arm = arms[i];
    const nL = leftNormal(arm.dir);
    let L0 = gapSpans[i].startC;
    let R0 = gapSpans[(i + N - 1) % N].endC;
    if (miterCCW.length >= 3) {
      const leftLine = vAdd(J, vScale(nL, arm.halfW));
      const rightLine = vAdd(J, vScale(nL, -arm.halfW));
      if (!pointOnPolyBoundaryXZ(L0, miterCCW)) L0 = nearestMiterEdgeHit(leftLine, arm.dir, miterCCW, J, arm.halfW, nL) || L0;
      if (!pointOnPolyBoundaryXZ(R0, miterCCW)) R0 = nearestMiterEdgeHit(rightLine, arm.dir, miterCCW, J, -arm.halfW, nL) || R0;
    }
    arm.capR = R0;
    arm.capL = L0;
    arm.capM = vScale(vAdd(R0, L0), 0.5);
    arm.stationStart = Math.max(vDot(vSub(R0, J), arm.dir), vDot(vSub(L0, J), arm.dir), 0);
  }

  // Bisector seams for corner curb/sidewalk ownership; perpendicular continuation seams on through-street sides.
  const cornerSeams = [];
  for (let i = 0; i < N; i++) {
    const g = gapSpans[i];
    const { a, b, nA, nBOut, gap, opposite, C } = g;
    if (opposite) {
      const cS = g.startC, cE = g.endC;
      const seamA = {
        gapIndex: i, between: [a.uid, b.uid], opposite: true, C: cS,
        curbQuad: null, landingPoly: null,
        mCurb: vAdd(cS, vScale(nA, curbW)),
        mWalk: vAdd(cS, vScale(nA, curbW + walkW))
      };
      seamA.curbSeamA = [cS, seamA.mCurb];
      seamA.walkSeam = [seamA.mCurb, seamA.mWalk];
      const seamB = {
        gapIndex: i, between: [a.uid, b.uid], opposite: true, C: cE,
        curbQuad: null, landingPoly: null,
        mCurb: vAdd(cE, vScale(nBOut, curbW)),
        mWalk: vAdd(cE, vScale(nBOut, curbW + walkW))
      };
      seamB.curbSeamA = [cE, seamB.mCurb];
      seamB.walkSeam = [seamB.mCurb, seamB.mWalk];
      a.seamLeft = seamA;
      b.seamRight = seamB;
      cornerSeams.push(seamA);
      continue;
    }
    const aCurb = vAdd(C, vScale(nA, curbW));
    const bCurb = vAdd(C, vScale(nBOut, curbW));
    const aWalk = vAdd(C, vScale(nA, curbW + walkW));
    const bWalk = vAdd(C, vScale(nBOut, curbW + walkW));
    const bis = rotate2D(a.dir, gap * 0.5);
    const sinHalf = Math.max(0.25, Math.sin(gap * 0.5));
    let mCurb = vAdd(C, vScale(bis, curbW / sinHalf));
    let mWalk = vAdd(C, vScale(bis, (curbW + walkW) / sinHalf));
    const hitCurb = intersectLinesXZ(aCurb, a.dir, bCurb, b.dir);
    const hitWalk = intersectLinesXZ(aWalk, a.dir, bWalk, b.dir);
    if (hitCurb && vDot(vSub(hitCurb, C), vAdd(nA, nBOut)) > 0 && vLen(vSub(hitCurb, C)) < (curbW + walkW) * 3.5) mCurb = hitCurb;
    if (hitWalk && vDot(vSub(hitWalk, C), vAdd(nA, nBOut)) > 0 && vLen(vSub(hitWalk, C)) < (curbW + walkW) * 4.0) mWalk = hitWalk;
    const seam = {
      gapIndex: i,
      between: [a.uid, b.uid],
      opposite: false,
      C,
      curbQuad: cleanPolygonXZ([C, aCurb, mCurb, bCurb], 1e-5, false),
      landingPoly: cleanPolygonXZ([mCurb, aWalk, mWalk, bWalk], 1e-5, false),
      curbSeamA: [C, mCurb],
      walkSeam: [mCurb, mWalk],
      mCurb, mWalk
    };
    cornerSeams.push(seam);
    a.seamLeft = seam;
    b.seamRight = seam;
  }

  junction.miterPoly = miterCCW;
  junction.quads = patch.quads;
  junction.midpoints = patch.midpoints;
  junction.splitArms = patch.splitArms;
  junction.cornerSeams = cornerSeams;
  junction.degree = N;
  const miterArea = Math.abs(signedAreaXZ(miterCCW));
  const quadArea = patch.quads.reduce((sum, q) => sum + Math.abs(signedAreaXZ(q)), 0);
  junction.quadClean = miterCCW.length >= 3 && patch.quads.length > 0 &&
    Math.abs(miterArea - quadArea) <= Math.max(0.01, miterArea * 0.001) &&
    patch.quads.every(q => q.length === 4 && verifyConvexXZ(q, 1e-5));
  junction.label = N === 3 ? "3-way T" : N === 4 ? "4-way X" : `${N}-way`;
  return junction;
}

function nearestMiterEdgeHit(linePt, lineDir, miterCCW, J, signedW, nL) {
  let best = null, bestD = Infinity;
  for (let i = 0; i < miterCCW.length; i++) {
    const a = miterCCW[i], b = miterCCW[(i + 1) % miterCCW.length];
    const e = vSub(b, a);
    const hit = intersectLinesXZ(linePt, lineDir, a, e);
    if (!hit) continue;
    const el = vLen(e);
    const t = vDot(vSub(hit, a), e) / Math.max(1e-9, el * el);
    if (t < -1e-4 || t > 1 + 1e-4) continue;
    if (Math.abs(vDot(vSub(hit, J), nL) - signedW) > 0.15) continue;
    const d = vLen(vSub(hit, J));
    if (d < bestD) { bestD = d; best = hit; }
  }
  return best;
}

/* ------------------------------------------------------------------------------------------------------------------------
                                                   MAIN NETWORK PLANNER
------------------------------------------------------------------------------------------------------------------------ */

function totalZEstimate(arr) {
  return arr.reduce((sum, v) => sum + (v || 34), 0) + 24;
}

export function planGroundRoadNetwork(specs, seed, options = {}) {
  const presetId = options.networkPreset || "boulevard_grid";
  const rng = constructNetworkRng((seed ^ 0x51f15e) + 17);
  const n = Math.max(1, specs.length);

  const curbW = 0.26;
  const walkW = 3.05 + rng() * 0.55;
  const setback = 0.85;
  const armGap = 3.8; // [m] - Guarantees service-alley throat between pinwheel arms
  const alleyW = 2.75;

  const effectivePreset = presetId === "seeded_unique"
    ? ["boulevard_grid", "skew_diagonal", "curved_crescent"][Math.floor(rng() * 3)]
    : presetId;

  const mainHalf = 4.35 + rng() * 0.45;
  const crossHalf = 3.25 + rng() * 0.40;
  const skewRad = effectivePreset === "skew_diagonal" ? (0.20 + rng() * 0.12) * (rng() < 0.5 ? 1 : -1)
    : effectivePreset === "seeded_unique" ? (rng() - 0.5) * 0.16 : 0;

  const rows = n <= 6 ? 1 : 2;
  let cols = n <= 6 ? 2 : 3;
  if (effectivePreset === "skew_diagonal" && (cols * rows - 1) * 4 < n) cols += 1;
  const anchorI = 1, anchorJ = Math.min(1, rows - 0);
  const preferEastDiag = skewRad >= 0;
  const targetI = preferEastDiag ? Math.min(cols, anchorI + 1) : Math.max(0, anchorI - 1);
  const targetJ = anchorJ === 0 ? rows : 0;
  const cutLinear = effectivePreset === "skew_diagonal"
    ? Math.min(anchorJ, targetJ) * cols + Math.min(anchorI, targetI)
    : -1;
  const assignments = assignSpecsToBlocks(specs, cols, rows, rng, cutLinear);

  // Size each block from its pinwheel arms so plinths + alleys fit before any street is placed.
  const maxSpecW = Math.max(11, ...specs.map(d => d.W));
  const maxSpecD = Math.max(11, ...specs.map(d => d.D));
  const rawW = [], rawH = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bi = r * cols + c;
      const list = assignments[bi];
      const specAtCorner = (corner) => {
        const found = list.find(x => x.corner === corner);
        return found != null ? specs[found.specIdx] : null;
      };
      const N = specAtCorner("N"), E = specAtCorner("E"), S = specAtCorner("S"), W = specAtCorner("W");
      const maxD = Math.max(N ? N.D : 0, E ? E.D : 0, S ? S.D : 0, W ? W.D : 0, maxSpecD);
      const leanX = maxD * Math.abs(Math.tan(skewRad));
      const leanZ = maxD * Math.abs(Math.sin(skewRad));
      // Unassigned corners stay sized for any selected facade so reserve placement always fits.
      const needW = Math.max(
        (N ? N.W : maxSpecW) + (E ? E.D : maxSpecD) + (N ? leanX : 0),
        (S ? S.W : maxSpecW) + (W ? W.D : maxSpecD) + (S ? leanX : 0)
      ) + setback * 2 + armGap + 1.2;
      const needH = Math.max(
        (E ? E.W : maxSpecW) + (S ? S.D : maxSpecD) + (E ? leanZ : 0),
        (W ? W.W : maxSpecW) + (N ? N.D : maxSpecD) + (W ? leanZ : 0)
      ) + setback * 2 + armGap + 1.2;
      rawW[bi] = needW;
      rawH[bi] = needH;
    }
  }
  const curveAllowance = effectivePreset === "curved_crescent" ? Math.min(3.2, totalZEstimate(rawH) * 0.05) : 0;
  const colW = Array.from({ length: cols }, (_, c) => Math.max(...Array.from({ length: rows }, (_, r) => rawW[r * cols + c])));
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...Array.from({ length: cols }, (_, c) => rawH[r * cols + c])) + (curveAllowance > 0 ? curveAllowance * 2 + 0.6 : 0));

  const vHalf = Array.from({ length: cols + 1 }, (_, i) => (i > 0 && i < cols ? crossHalf + 0.15 : crossHalf));
  const mainRow = rows === 1 ? 1 : 1; // central E-W boulevard (south edge for 1-row districts)
  const hHalf = Array.from({ length: rows + 1 }, (_, j) => (j === mainRow || (rows === 1 && j === 0) ? mainHalf : crossHalf + 0.1));
  const vCategory = vHalf.map((_, i) => (i > 0 && i < cols ? "street" : "lane"));
  const hCategory = hHalf.map((h) => (Math.abs(h - mainHalf) < 1e-6 ? "boulevard" : "street"));

  const marginV = vHalf.map(h => h + curbW + walkW);
  const marginH = hHalf.map(h => h + curbW + walkW);
  const totalX = colW.reduce((s, w) => s + w, 0) + marginV.reduce((s, m) => s + m, 0);
  const totalZ = rowH.reduce((s, h) => s + h, 0) + marginH.reduce((s, m) => s + m, 0);

  const zMid = 0;
  const tanSkew = Math.tan(skewRad);
  const vx = [], hz = [];
  const blockBoxes = [];
  let xCur = -totalX * 0.5;
  const parcelX = [];
  for (let i = 0; i <= cols; i++) {
    vx.push(xCur);
    xCur += marginV[i];
    if (i < cols) {
      parcelX.push([xCur, xCur + colW[i]]);
      xCur += colW[i] + marginV[i + 1];
    }
  }
  let zCur = -totalZ * 0.5;
  const parcelZ = [];
  for (let j = 0; j <= rows; j++) {
    hz.push(zCur);
    zCur += marginH[j];
    if (j < rows) {
      parcelZ.push([zCur, zCur + rowH[j]]);
      zCur += rowH[j] + marginH[j + 1];
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const z0 = parcelZ[r][0], z1 = parcelZ[r][1];
      const xl0 = vx[c] + z0 * tanSkew + marginV[c];
      const xl1 = vx[c] + z1 * tanSkew + marginV[c];
      const xr0 = vx[c + 1] + z0 * tanSkew - marginV[c + 1];
      const xr1 = vx[c + 1] + z1 * tanSkew - marginV[c + 1];
      blockBoxes.push({
        c, r, z0, z1,
        x0: Math.min(xl0, xl1), x1: Math.max(xr0, xr1),
        parcelQuad: ensureWindingXZ([[xl0, z0], [xr0, z0], [xr1, z1], [xl1, z1]], true)
      });
    }
  }

  const vPointAtZ = (i, z) => [vx[i] + (z - zMid) * tanSkew, z];
  const vDir = vNorm([tanSkew, 1]);

  // ---- Street centerlines ----
  const streets = [];
  const xMin = vx[0] - Math.abs(tanSkew) * totalZ * 0.6 - 10;
  const xMax = vx[cols] + Math.abs(tanSkew) * totalZ * 0.6 + 10;
  const zMin = hz[0] - 10, zMax = hz[rows] + 10;
  const curveAmp = curveAllowance;

  for (let j = 0; j <= rows; j++) {
    const curvedBoulevard = curveAmp > 0 && j === mainRow;
    const pts = [];
    if (curvedBoulevard) {
      const steps = 36;
      for (let k = 0; k <= steps; k++) {
        const x = xMin + (xMax - xMin) * (k / steps);
        const u = (x / Math.max(1, totalX * 0.5));
        pts.push([x, hz[j] + curveAmp * Math.cos(u * Math.PI * 0.85)]);
      }
    } else {
      pts.push([xMin, hz[j]], [xMax, hz[j]]);
    }
    streets.push({ id: `H${j}`, axis: "h", index: j, halfW: hHalf[j], category: hCategory[j], pts, curved: curvedBoulevard });
  }
  for (let i = 0; i <= cols; i++) {
    streets.push({
      id: `V${i}`, axis: "v", index: i, halfW: vHalf[i], category: vCategory[i],
      pts: [vPointAtZ(i, zMin), vPointAtZ(i, zMax)], curved: false
    });
  }

  // Grid junctions first.
  const junctions = [];
  const junctionAtHV = new Map();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const hStreet = streets[j];
      const zBottom = hz[j] + (hStreet.curved ? curveAmp * Math.cos(((vx[i]) / Math.max(1, totalX * 0.5)) * Math.PI * 0.85) : 0);
      const center = vPointAtZ(i, zBottom);
      const jd = {
        id: junctions.length,
        key: `J${i}_${j}`,
        gridI: i, gridJ: j,
        center,
        boundaryX: i === 0 ? -1 : i === cols ? 1 : 0,
        boundaryZ: j === 0 ? -1 : j === rows ? 1 : 0,
        arms: []
      };
      junctionAtHV.set(`${i},${j}`, jd);
      junctions.push(jd);
    }
  }

  // Optional diagonal avenue: passes deliberately through an interior grid junction to create a
  // genuine 5/6-way N-junction while crossing other corridors at skewed 4-way quad junctions.
  let diagonal = null;
  let diagonalTargetJunction = null;
  if (effectivePreset === "skew_diagonal" && cols >= 2) {
    const anchor = junctionAtHV.get(`${anchorI},${anchorJ}`) || junctions[0];
    diagonalTargetJunction = junctionAtHV.get(`${targetI},${targetJ}`) || junctionAtHV.get(`${targetI === cols ? cols - 1 : targetI + 1},${targetJ}`);
    const dDir = vNorm(vSub(diagonalTargetJunction.center, anchor.center));
    const reach = Math.hypot(totalX, totalZ) * 1.2;
    diagonal = {
      id: "D0", axis: "diag", index: 0, halfW: mainHalf * 0.90, category: "boulevard",
      pts: [vSub(anchor.center, vScale(dDir, reach)), vAdd(anchor.center, vScale(dDir, reach))],
      curved: false, anchorJunctionId: anchor.id, targetJunctionId: diagonalTargetJunction.id
    };
    streets.push(diagonal);
  }

  // Build street split tables: each street records junction stations (arc-length from pts[0]).
  const splitTables = new Map(streets.map(s => [s.id, []]));
  const polylineLength = (pts) => {
    let L = 0;
    for (let k = 0; k < pts.length - 1; k++) L += vLen(vSub(pts[k + 1], pts[k]));
    return L;
  };
  const projectOnPolyline = (pts, p) => {
    let acc = 0, best = { s: 0, dist: Infinity, pt: pts[0], seg: 0, t: 0 };
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], e = vSub(b, a);
      const l2 = Math.max(1e-9, vDot(e, e));
      const t = Math.max(0, Math.min(1, vDot(vSub(p, a), e) / l2));
      const q = vAdd(a, vScale(e, t));
      const d = vLen(vSub(p, q));
      if (d < best.dist) best = { s: acc + Math.sqrt(l2) * t, dist: d, pt: q, seg: k, t };
      acc += Math.sqrt(l2);
    }
    return best;
  };
  const samplePolyline = (pts, s) => {
    let acc = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], e = vSub(b, a), len = vLen(e);
      if (s <= acc + len || k === pts.length - 2) {
        const t = Math.max(0, Math.min(1, (s - acc) / Math.max(1e-9, len)));
        return { pt: vAdd(a, vScale(e, t)), dir: vScale(e, 1 / Math.max(1e-9, len)) };
      }
      acc += len;
    }
    return { pt: pts[pts.length - 1], dir: vNorm(vSub(pts[pts.length - 1], pts[pts.length - 2])) };
  };

  for (const s of streets) splitTables.get(s.id).totalLen = polylineLength(s.pts);

  // Attach grid H/V arms.
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const jd = junctionAtHV.get(`${i},${j}`);
      const hs = streets[j], vs = streets[rows + 1 + i];
      const ph = projectOnPolyline(hs.pts, jd.center);
      const pv = projectOnPolyline(vs.pts, jd.center);
      jd.center = [(ph.pt[0] + pv.pt[0]) * 0.5, (ph.pt[1] + pv.pt[1]) * 0.5];
      const hTan = samplePolyline(hs.pts, ph.s).dir;
      const attach = (street, sVal, sign, halfW, dir, enabled) => {
        if (!enabled) return;
        const d = sign > 0 ? dir : vScale(dir, -1);
        const uid = `${street.id}@${jd.id}:${sign > 0 ? "+" : "-"}`;
        jd.arms.push({ uid, streetId: street.id, sign, s: sVal, halfW, category: street.category, dir: vNorm(d), ang: Math.atan2(d[1], d[0]), junctionId: jd.id });
        splitTables.get(street.id).push({ s: sVal, junctionId: jd.id, uid });
      };
      attach(hs, ph.s, -1, hs.halfW, hTan, i > 0);
      attach(hs, ph.s, +1, hs.halfW, hTan, i < cols);
      attach(vs, pv.s, -1, vs.halfW, vDir, j > 0);
      attach(vs, pv.s, +1, vs.halfW, vDir, j < rows);
    }
  }

  // Attach diagonal arms at anchor & corner target (genuine 5-way merges), plus well-spaced skewed 4-way crossings.
  if (diagonal) {
    const dTab = splitTables.get(diagonal.id);
    const dDir = vNorm(vSub(diagonal.pts[1], diagonal.pts[0]));
    const anchor = junctions[diagonal.anchorJunctionId];
    const target = junctions[diagonal.targetJunctionId];
    const sAnchor = projectOnPolyline(diagonal.pts, anchor.center).s;
    const sTarget = projectOnPolyline(diagonal.pts, target.center).s;
    const angleFree = (jd, dir) => {
      const a = Math.atan2(dir[1], dir[0]);
      return !jd.arms.some(ex => {
        const g = Math.abs(ccwGap(ex.ang, a));
        return Math.min(g, Math.PI * 2 - g) < 0.24;
      });
    };
    const addDiagArm = (jd, sVal, sign) => {
      const dir = vScale(dDir, sign);
      if (!angleFree(jd, dir)) return false;
      const uid = `${diagonal.id}@${jd.id}:${sign > 0 ? "+" : "-"}`;
      jd.arms.push({ uid, streetId: diagonal.id, sign, s: sVal, halfW: diagonal.halfW, category: diagonal.category, dir, ang: Math.atan2(dir[1], dir[0]), junctionId: jd.id });
      dTab.push({ s: sVal, junctionId: jd.id, uid });
      return true;
    };
    addDiagArm(anchor, sAnchor, +1);
    addDiagArm(target, sTarget, -1);

    for (const st of streets) {
      if (st.id === diagonal.id) continue;
      const stDir = st.axis === "v" ? vDir : [1, 0];
      const stPt = st.axis === "v" ? vPointAtZ(st.index, 0) : [0, hz[st.index]];
      const hit = intersectLinesXZ(anchor.center, dDir, stPt, stDir);
      if (!hit) continue;
      if (hit[1] < hz[0] + 1.0 || hit[1] > hz[rows] - 1.0) continue;
      const xLeftAtZ = vx[0] + (hit[1] - zMid) * tanSkew;
      const xRightAtZ = vx[cols] + (hit[1] - zMid) * tanSkew;
      if (hit[0] < Math.min(xLeftAtZ, xRightAtZ) + 1.0 || hit[0] > Math.max(xLeftAtZ, xRightAtZ) - 1.0) continue;
      let near = null, nearD = Infinity;
      for (const jd of junctions) {
        const dist = vLen(vSub(hit, jd.center));
        if (dist < nearD) { nearD = dist; near = jd; }
      }
      const projD = projectOnPolyline(diagonal.pts, hit);
      if (near && nearD < 20.0) {
        if (nearD > 1.5 && Math.abs(projD.s - sAnchor) > 19 && Math.abs(projD.s - sTarget) > 19) {
          addDiagArm(near, projectOnPolyline(diagonal.pts, near.center).s, -1);
          addDiagArm(near, projectOnPolyline(diagonal.pts, near.center).s, +1);
        }
        continue;
      }
      if (Math.abs(projD.s - sAnchor) < 19 || Math.abs(projD.s - sTarget) < 19) continue;
      const projSt = projectOnPolyline(st.pts, hit);
      if (projSt.dist > st.halfW + 2.0) continue;
      const tanSt = samplePolyline(st.pts, projSt.s).dir;
      if (!angleFree({ arms: [{ ang: Math.atan2(dDir[1], dDir[0]) }] }, tanSt) ||
          !angleFree({ arms: [{ ang: Math.atan2(-dDir[1], -dDir[0]) }] }, tanSt)) continue;
      const jd = {
        id: junctions.length, key: `JD_${st.id}`, gridI: -1, gridJ: -1,
        center: projSt.pt, boundaryX: 0, boundaryZ: 0, arms: [], diagonalCross: true
      };
      junctions.push(jd);
      for (const [street, sVal, dirBase, halfW, category] of [
        [st, projSt.s, tanSt, st.halfW, st.category],
        [diagonal, projD.s, dDir, diagonal.halfW, diagonal.category]
      ]) {
        for (const sign of [-1, 1]) {
          const dir = vScale(dirBase, sign);
          const uid = `${street.id}@${jd.id}:${sign > 0 ? "+" : "-"}`;
          jd.arms.push({ uid, streetId: street.id, sign, s: sVal, halfW, category, dir, ang: Math.atan2(dir[1], dir[0]), junctionId: jd.id });
          splitTables.get(street.id).push({ s: sVal, junctionId: jd.id, uid });
        }
      }
    }

    // Outward diagonal extensions become terminal gateway stub streets at anchor & target.
    for (const [jd, sign, label] of [[anchor, -1, "GD_A"], [target, +1, "GD_B"]]) {
      const dir = vScale(dDir, sign);
      if (!angleFree(jd, dir)) continue;
      const endPt = vAdd(jd.center, vScale(dir, 18.0));
      const stub = { id: label, axis: "stub", index: 0, halfW: diagonal.halfW, category: "boulevard", pts: [jd.center, endPt], curved: false, terminal: true };
      streets.push(stub);
      const uid = `${stub.id}@${jd.id}:+`;
      const tab = [{ s: 0, junctionId: jd.id, uid }];
      tab.totalLen = 18.0;
      splitTables.set(stub.id, tab);
      jd.arms.push({ uid, streetId: stub.id, sign: +1, s: 0, halfW: diagonal.halfW, category: "boulevard", dir, ang: Math.atan2(dir[1], dir[0]), junctionId: jd.id, terminal: true });
    }
    // Trim diagonal centreline to attached anchor..target range so no unlinked overhang remains.
    {
      const dCuts = dTab.slice().sort((a, b) => a.s - b.s);
      const sLo = dCuts[0].s, sHi = dCuts[dCuts.length - 1].s;
      diagonal.pts = [junctions[dCuts[0].junctionId].center, junctions[dCuts[dCuts.length - 1].junctionId].center];
      for (const c of dTab) c.s -= sLo;
      for (const jd of junctions) for (const a of jd.arms) if (a.streetId === diagonal.id) a.s -= sLo;
      dTab.totalLen = Math.max(1, sHi - sLo);
    }
  }

  // Corner gateway stubs turn outer L corners into clean 4-way quad junctions; mid-edge stays true 3-way T.
  const stubLen = 8.5;
  for (const jd of junctions.slice()) {
    if (jd.gridI < 0) continue;
    const cornerJunction = jd.boundaryX !== 0 && jd.boundaryZ !== 0;
    if (!cornerJunction) continue;
    const hs = streets[jd.gridJ], vs = streets[rows + 1 + jd.gridI];
    const hTan = samplePolyline(hs.pts, projectOnPolyline(hs.pts, jd.center).s).dir;
    for (const [baseDir, halfW, category, label] of [
      [vScale(hTan, jd.boundaryX), hs.halfW, hs.category, `GX${jd.id}`],
      [vScale(vDir, jd.boundaryZ), vs.halfW, vs.category, `GZ${jd.id}`]
    ]) {
      const dir = vNorm(baseDir);
      const endPt = vAdd(jd.center, vScale(dir, stubLen + Math.max(hs.halfW, vs.halfW)));
      const stub = { id: label, axis: "stub", index: 0, halfW, category, pts: [jd.center, endPt], curved: false, terminal: true };
      streets.push(stub);
      const tab = [{ s: 0, junctionId: jd.id, uid: `${stub.id}@${jd.id}:+` }];
      tab.totalLen = polylineLength(stub.pts);
      splitTables.set(stub.id, tab);
      jd.arms.push({ uid: `${stub.id}@${jd.id}:+`, streetId: stub.id, sign: +1, s: 0, halfW, category, dir, ang: Math.atan2(dir[1], dir[0]), junctionId: jd.id, terminal: true });
    }
  }

  // Resolve every junction miterPoly before cutting arm strips (arm columns depend on miterPoly split rule).
  for (const jd of junctions) {
    if (jd.arms.length >= 3) resolveJunctionGeometry(jd, curbW, walkW);
    else { jd.quads = []; jd.quadClean = false; jd.degree = jd.arms.length; jd.splitArms = false; jd.cornerSeams = []; }
  }

  // ---- Conforming road links between junction stations ----
  const links = [];
  for (const st of streets) {
    const tab = splitTables.get(st.id);
    if (!tab) continue;
    const cuts = tab.slice().sort((a, b) => a.s - b.s);
    const total = tab.totalLen;
    const startS = st.terminal ? 0 : Math.max(0, Math.min(...cuts.map(c => c.s)));
    const endS = st.terminal ? total : Math.min(total, Math.max(...cuts.map(c => c.s)));
    const points = cuts.filter(c => c.s >= startS - 1e-6 && c.s <= endS + 1e-6);
    for (let k = 0; k < points.length - 1; k++) {
      const cA = points[k], cB = points[k + 1];
      if (cB.s - cA.s < 2.0) continue;
      const jA = junctions[cA.junctionId], jB = junctions[cB.junctionId];
      const armA = jA.arms.find(a => a.uid === cA.uid);
      const armB = jB.arms.find(a => a.uid === cB.uid);
      if (!armA || !armB) continue;
      const lk = constructStraightOrCurvedLink(st, cA.s, cB.s, armA, jA, armB, jB, samplePolyline, false);
      if (lk) links.push(lk);
    }
    if (st.terminal && points.length === 1) {
      const cA = points[0], jA = junctions[cA.junctionId];
      const armA = jA.arms.find(a => a.uid === cA.uid);
      if (armA) {
        const lk = constructStraightOrCurvedLink(st, 0, total, armA, jA, null, null, samplePolyline, true);
        if (lk) links.push(lk);
      }
    }
  }

  if (curveAmp > 0) {
    const mainH = streets[mainRow];
    const walkOff = mainH.halfW + curbW + walkW;
    let minCurveZ = Infinity, maxCurveZ = -Infinity;
    for (const p of mainH.pts) { minCurveZ = Math.min(minCurveZ, p[1]); maxCurveZ = Math.max(maxCurveZ, p[1]); }
    for (const bb of blockBoxes) {
      if (bb.r < mainRow) bb.z1 = Math.min(bb.z1, minCurveZ - walkOff - 0.35);
      if (bb.r >= mainRow) bb.z0 = Math.max(bb.z0, maxCurveZ + walkOff + 0.35);
      const xl0 = vx[bb.c] + bb.z0 * tanSkew + marginV[bb.c];
      const xl1 = vx[bb.c] + bb.z1 * tanSkew + marginV[bb.c];
      const xr0 = vx[bb.c + 1] + bb.z0 * tanSkew - marginV[bb.c + 1];
      const xr1 = vx[bb.c + 1] + bb.z1 * tanSkew - marginV[bb.c + 1];
      bb.parcelQuad = ensureWindingXZ([[xl0, bb.z0], [xr0, bb.z0], [xr1, bb.z1], [xl1, bb.z1]], true);
    }
  }

  // ---- Blocks: parcel quads clipped by diagonal corridor + diagonal sidewalks ----
  const blocks = [];
  const placedLots = [];
  const unplaced = [];
  const diagWalkHalf = diagonal ? diagonal.halfW + curbW + walkW : 0;
  const diagPt = diagonal ? junctions[diagonal.anchorJunctionId].center : null;
  const diagDir = diagonal ? vNorm(vSub(diagonal.pts[1], diagonal.pts[0])) : null;
  const diagNorm = diagDir ? leftNormal(diagDir) : null;

  for (let bi = 0; bi < blockBoxes.length; bi++) {
    const bb = blockBoxes[bi];
    let parcelPolys = [bb.parcelQuad.map(p => [p[0], p[1]])];
    if (diagonal) {
      const pPos = vAdd(diagPt, vScale(diagNorm, diagWalkHalf));
      const pNeg = vAdd(diagPt, vScale(diagNorm, -diagWalkHalf));
      const next = [];
      for (const pp of parcelPolys) {
        const ccw = ensureWindingXZ(pp, true);
        const sidePos = cleanPolygonXZ(clipPolygonHalfPlaneXZ(ccw, pPos[0], pPos[1], pPos[0] + diagDir[0], pPos[1] + diagDir[1], true), 1e-6, false);
        const sideNeg = cleanPolygonXZ(clipPolygonHalfPlaneXZ(ccw, pNeg[0], pNeg[1], pNeg[0] + diagDir[0], pNeg[1] + diagDir[1], false), 1e-6, false);
        if (sidePos.length >= 3) next.push(ensureWindingXZ(sidePos, true));
        if (sideNeg.length >= 3) next.push(ensureWindingXZ(sideNeg, true));
      }
      parcelPolys = next;
    }
    if (curveAmp > 0) {
      const mainH = streets[mainRow];
      const walkOff = mainH.halfW + curbW + walkW;
      const xs = [];
      for (let k = 0; k <= 10; k++) xs.push((bb.x0 - 1.5) + (bb.x1 - bb.x0 + 3.0) * (k / 10));
      const curveAt = (x) => {
        const pr = projectOnPolyline(mainH.pts, [x, hz[mainRow]]);
        return samplePolyline(mainH.pts, pr.s).pt[1];
      };
      const topEdge = xs.map(x => [x, curveAt(x) - walkOff]);
      const botEdge = xs.map(x => [x, curveAt(x) + walkOff]);
      const carveSouthZ = Math.max(...botEdge.map(p => p[1])) + 1.5;
      const carveNorthZ = Math.min(...topEdge.map(p => p[1])) - 1.5;
      const northCarve = cleanPolygonXZ(topEdge.concat([[xs[xs.length - 1], carveSouthZ], [xs[0], carveSouthZ]]), 1e-6, false);
      const southCarve = cleanPolygonXZ(botEdge.concat([[xs[xs.length - 1], carveNorthZ], [xs[0], carveNorthZ]]), 1e-6, false);
      parcelPolys = subtractObstaclesXZ(parcelPolys, [northCarve, southCarve]);
    }

    const list = assignments[bi] || [];
    const blockPattern = PAVING_PATTERNS[(bi * 3 + Math.floor(rng() * PAVING_PATTERNS.length)) % PAVING_PATTERNS.length].id;
    const subParcels = [];
    for (let spi = 0; spi < parcelPolys.length; spi++) {
      const sp = parcelPolys[spi];
      if (Math.abs(signedAreaXZ(sp)) < 4.0) continue;
      subParcels.push(sp);
    }
    if (!subParcels.length) continue;

    const mainHForCurve = curveAmp > 0 ? streets[mainRow] : null;
    const walkOffCurve = mainHForCurve ? mainHForCurve.halfW + curbW + walkW : 0;
    let exactContainer = bb.parcelQuad;
    if (mainHForCurve) {
      const reach = walkOffCurve + curveAmp + Math.abs(hz[mainRow]) + 2.0;
      const zLo = bb.r >= mainRow ? Math.min(bb.z0, -reach) : bb.z0;
      const zHi = bb.r < mainRow ? Math.max(bb.z1, +reach) : bb.z1;
      exactContainer = ensureWindingXZ([[bb.parcelQuad[0][0], zLo], [bb.parcelQuad[1][0], zLo], [bb.parcelQuad[2][0], zHi], [bb.parcelQuad[3][0], zHi]], true);
    }
    const fitsBlockExact = (cand, containerPoly) => {
      if (!cand || !convexInsideSimpleClearanceXZ(cand.plinthPoly, exactContainer, 0.10)) return false;
      const pts = cand.plinthPoly;
      if (diagonal) {
        let mn = Infinity, mx = -Infinity;
        for (const p of pts) {
          const d = (p[0] - diagPt[0]) * diagNorm[0] + (p[1] - diagPt[1]) * diagNorm[1];
          mn = Math.min(mn, d); mx = Math.max(mx, d);
        }
        if (!(mn >= diagWalkHalf + 0.10 || mx <= -diagWalkHalf - 0.10)) return false;
      }
      if (mainHForCurve) {
        const blockNorth = bb.r < mainRow;
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k], q = pts[(k + 1) % pts.length];
          for (const f of [0, 0.5, 1]) {
            const sx = p[0] + (q[0] - p[0]) * f, sz = p[1] + (q[1] - p[1]) * f;
            const pr = projectOnPolyline(mainHForCurve.pts, [sx, sz]);
            const sm = samplePolyline(mainHForCurve.pts, pr.s);
            let nx = sm.dir[1], nz = -sm.dir[0];
            if (blockNorth ? nz > 0 : nz < 0) { nx = -nx; nz = -nz; }
            if ((sx - sm.pt[0]) * nx + (sz - sm.pt[1]) * nz < walkOffCurve + 0.10) return false;
          }
        }
      }
      return true;
    };
    const lotParcels = (diagonal && parcelPolys.length > 1) ? subParcels.filter(p => Math.abs(signedAreaXZ(p)) >= 60) : [bb.parcelQuad];

    const blockLots = [];
    for (const a of list) {
      const def = specs[a.specIdx];
      let chosen = null;
      if (lotParcels.length === 1) {
        const fullParcel = lotParcels[0];
        const rawCand = pinwheelCandidates(specs, list, fullParcel, setback, armGap).find(c => c.specIdx === a.specIdx);
        if (rawCand) {
          const noClash = (cand) => !placedLots.concat(blockLots).some(o => polyOverlapAreaXZ(cand.plinthPoly, o.plinthPoly) > 0.02);
          if (fitsBlockExact(rawCand, fullParcel) && noClash(rawCand)) chosen = rawCand;
          if (!chosen && curveAmp > 0 && ((bb.r < mainRow && a.corner === "S") || (bb.r >= mainRow && a.corner === "N"))) {
            for (const dAlong of [0, -2.0, 2.0, -4.0, 4.0, -6.5, 6.5, -9.0, 9.0]) {
              const curved = curveFrontageLot(rawCand, streets[mainRow], mainHalf + curbW + walkW, setback, samplePolyline, projectOnPolyline, dAlong);
              if (curved && fitsBlockExact(curved, fullParcel) && noClash(curved)) { chosen = curved; break; }
            }
          }
        }
      }
      if (!chosen && lotParcels.length === 1) {
        const rawCand = pinwheelCandidates(specs, [a], lotParcels[0], setback, armGap)[0];
        if (rawCand && fitsBlockExact(rawCand, lotParcels[0]) &&
            !placedLots.concat(blockLots).some(o => polyOverlapAreaXZ(rawCand.plinthPoly, o.plinthPoly) > 0.02)) chosen = rawCand;
      }
      if (!chosen) {
        const orderedParcels = lotParcels.slice().sort((p, q) => Math.abs(signedAreaXZ(q)) - Math.abs(signedAreaXZ(p)));
        for (const sp of orderedParcels) {
          chosen = fitLotOnParcelEdges(a.specIdx, def, sp, placedLots.concat(blockLots), setback, rng);
          if (chosen && !fitsBlockExact(chosen, sp)) chosen = null;
          if (chosen) break;
        }
      }
      if (chosen) {
        chosen.blockIdx = blocks.length;
        chosen.apronPattern = PAVING_PATTERNS[(PAVING_PATTERNS.findIndex(p => p.id === blockPattern) + 1 + blockLots.length * 3) % PAVING_PATTERNS.length].id;
        blockLots.push(chosen);
      } else unplaced.push(a.specIdx);
    }

    // Service alleys through pinwheel inter-arm gaps (connect street -> central court) + N-gon plaza island.
    const alleys = [];
    const pb0 = polygonBoundsXZ(subParcels[0]);
    const pinwheelPresent = blockLots.some(lt => lt.placementMode === "pinwheel" || lt.placementMode === "curve_frontage");
    if ((pinwheelPresent || blockLots.length >= 1) && lotParcels.length === 1) {
      const sp = lotParcels[0];
      const edges = parcelFrontageEdgesXZ(sp);
      const b = polygonBoundsXZ(sp);
      const byCorner = {};
      for (const lt of blockLots) byCorner[lt.blockCorner] = lt;
      const pushAlleyIfClear = (entry) => {
        if (!entry) return;
        const inner = entry.poly;
        const clearOfLots = !blockLots.some(lt => polyOverlapAreaXZ(lt.plinthPoly, inner) > 0.03);
        const clipped = intersectSimpleWithConvexXZ(sp, inner);
        const areaIn = clipped.reduce((sum, p) => sum + Math.abs(signedAreaXZ(p)), 0);
        if (clearOfLots && areaIn >= Math.abs(signedAreaXZ(inner)) - 1.2 && areaIn > alleyW * 6) alleys.push(entry);
      };
      if (edges) {
        const sinCorner = Math.abs(cross2D(edges.N.t[0], edges.N.t[1], edges.E.t[0], edges.E.t[1]));
        const perpW = sinCorner * edges.E.len;
        const perpH = sinCorner * edges.N.len;
        if (byCorner.N) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "N", edges.N, byCorner.N, byCorner.E, perpW, alleyW, setback));
        if (!alleys.length && byCorner.S) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "S", edges.S, byCorner.S, byCorner.W, perpW, alleyW, setback));
        if (!alleys.length && byCorner.E) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "E", edges.E, byCorner.E, byCorner.S, perpH, alleyW, setback));
        if (!alleys.length && byCorner.W) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "W", edges.W, byCorner.W, byCorner.N, perpH, alleyW, setback));
        if (byCorner.S && blockLots.length >= 3) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "S", edges.S, byCorner.S, byCorner.W, perpW, alleyW, setback));
        if (byCorner.W && blockLots.length >= 4) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "W", edges.W, byCorner.W, byCorner.N, perpH, alleyW, setback));
        if (byCorner.E && blockLots.length >= 4 && !byCorner.W) pushAlleyIfClear(constructPinwheelAlley(blocks.length, "E", edges.E, byCorner.E, byCorner.S, perpH, alleyW, setback));
      } else if (byCorner.N) {
        const lt = byCorner.N;
        const ax = Math.min(b.maxX - 4.4, lt.cx + lt.W * 0.5 + 0.55 + alleyW * 0.5);
        pushAlleyIfClear({ blockIdx: blocks.length, side: "N", poly: rectPolygonXZ(ax - alleyW * 0.5, ax + alleyW * 0.5, b.minZ - 0.05, b.minZ + Math.min(17.5, b.sz * 0.46)), mouth: [ax, b.minZ], outN: [0, -1], width: alleyW });
      }
    } else if (blockLots.length >= 2) {
      // Diagonal / N-gon block: service lane links two longest open edges through parcel centroid if clear.
      const sp = subParcels[0];
      const c = polygonCentroidXZ(sp);
      const b = polygonBoundsXZ(sp);
      const az = c[1];
      const cand = rectPolygonXZ(b.minX + 0.8, b.maxX - 0.8, az - alleyW * 0.5, az + alleyW * 0.5);
      if (!blockLots.some(lt => polyOverlapAreaXZ(lt.plinthPoly, cand) > 0.05) && polygonInsidePiecesXZ(cand, erodeSimplePolygonXZ(sp, 0.05))) {
        alleys.push({ blockIdx: blocks.length, side: "X", poly: cand, mouth: [b.minX, az], outN: [-1, 0], width: alleyW });
      }
    }

    // Central octagonal stone medallion (N-gon merge feature) where courtyard clearance allows.
    let medallion = null;
    const courtC = [pb0.cx, pb0.cz];
    const medR = 2.1;
    const medPoly = transformPolygonXZ(Array.from({ length: 8 }, (_, k) => {
      const a = Math.PI / 8 + k * Math.PI / 4;
      return [Math.cos(a) * medR, Math.sin(a) * medR];
    }), courtC[0], courtC[1], 0);
    if (polygonInsidePiecesXZ(medPoly, erodeSimplePolygonXZ(subParcels[0], 0.2)) &&
        !blockLots.some(lt => polyOverlapAreaXZ(lt.plinthPoly, medPoly) > 0.01) &&
        !alleys.some(al => polyOverlapAreaXZ(al.poly, medPoly) > 0.01)) {
      medallion = { poly: medPoly, inner: transformPolygonXZ(insetConvexXZ(medPoly, 0.55), 0, 0, 0) };
    }

    placedLots.push(...blockLots);
    blocks.push({
      id: blocks.length, c: bb.c, r: bb.r, box: bb, parcels: subParcels, lotParcels, fitsBlockExact,
      lots: blockLots, alleys, medallion, pavePattern: blockPattern
    });
  }

  // Reserve placement guarantee: every selected facade receives a valid street-facing lot.
  for (const specIdx of unplaced) {
    const def = specs[specIdx];
    let chosen = null;
    const ranked = blocks.slice().sort((a, b) => a.lots.length - b.lots.length);
    for (const blk of ranked) {
      const usedCorners = new Set(blk.lots.map(l => l.blockCorner));
      const sp0 = blk.lotParcels.slice().sort((p, q) => Math.abs(signedAreaXZ(q)) - Math.abs(signedAreaXZ(p)))[0];
      if (sp0 && blk.lotParcels.length === 1) {
        for (const corner of ["N", "E", "S", "W"]) {
          if (usedCorners.has(corner)) continue;
          const cand = pinwheelCandidates(specs, [{ specIdx, corner }], sp0, setback, armGap)[0];
          const hitsAlley = (c) => blk.alleys.some(al => polyOverlapAreaXZ(c.plinthPoly, al.poly) > 0.02) ||
            (blk.medallion && polyOverlapAreaXZ(c.plinthPoly, blk.medallion.poly) > 0.02);
          if (cand && blk.fitsBlockExact(cand, sp0) && !hitsAlley(cand) &&
              !placedLots.some(o => polyOverlapAreaXZ(cand.plinthPoly, o.plinthPoly) > 0.02)) { chosen = cand; break; }
          if (cand && curveAmp > 0 && ((blk.r < mainRow && corner === "S") || (blk.r >= mainRow && corner === "N"))) {
            for (const dAlong of [0, -2.0, 2.0, -4.0, 4.0, -6.5, 6.5, -9.0, 9.0]) {
              const curved = curveFrontageLot(cand, streets[mainRow], mainHalf + curbW + walkW, setback, samplePolyline, projectOnPolyline, dAlong);
              if (curved && blk.fitsBlockExact(curved, sp0) && !hitsAlley(curved) &&
                  !placedLots.some(o => polyOverlapAreaXZ(curved.plinthPoly, o.plinthPoly) > 0.02)) { chosen = curved; break; }
            }
            if (chosen) break;
          }
        }
      }
      if (chosen) {
        chosen.blockIdx = blk.id;
        chosen.apronPattern = PAVING_PATTERNS[(blk.id + blk.lots.length * 5 + 2) % PAVING_PATTERNS.length].id;
        blk.lots.push(chosen);
        placedLots.push(chosen);
        break;
      }
      for (const sp of blk.lotParcels.slice().sort((p, q) => Math.abs(signedAreaXZ(q)) - Math.abs(signedAreaXZ(p)))) {
        chosen = fitLotOnParcelEdges(specIdx, def, sp, placedLots, setback, rng);
        const hitsAlley = (c) => blk.alleys.some(al => polyOverlapAreaXZ(c.plinthPoly, al.poly) > 0.02);
        if (chosen && (!blk.fitsBlockExact(chosen, sp) || hitsAlley(chosen))) chosen = null;
        if (!chosen) chosen = fitLotOnParcelEdges(specIdx, def, sp, placedLots, setback + 2.2, rng);
        if (chosen && (!blk.fitsBlockExact(chosen, sp) || hitsAlley(chosen))) chosen = null;
        if (chosen) {
          chosen.blockIdx = blk.id;
          chosen.apronPattern = PAVING_PATTERNS[(blk.id + blk.lots.length * 5 + 2) % PAVING_PATTERNS.length].id;
          blk.lots.push(chosen);
          placedLots.push(chosen);
          break;
        }
      }
      if (chosen) break;
    }
  }

  // ---- Curbs, sidewalks, pedestrian ramps, vehicle alley crossovers ----
  const curbPieces = [];
  const walkBands = [];
  const ramps = [];
  const cornerLandings = [];

  // Vehicle crossovers are matched from block alley mouths to the nearest road arm side.
  const vehicleMouths = [];
  for (const blk of blocks) {
    for (const al of blk.alleys) {
      const match = nearestLinkSide(al.mouth, links, curbW, walkW);
      if (match) vehicleMouths.push({ ...match, alley: al, blockIdx: blk.id });
    }
  }

  for (const link of links) {
    const sA = link.armA ? Math.max(link.armA.stationStart, link.startS) : link.startS;
    const sB = link.armB ? Math.max(link.armB.stationStart, link.endS) : link.endS;
    const clearStart = Math.max(sA, link.seamClearStart) + 0.25;
    const clearEnd = link.terminalEnd ? sB - 0.6 : Math.min(sB, link.seamClearEnd) - 0.25;
    if (clearEnd - clearStart < 2.2) continue;

    for (const sideSign of [-1, 1]) {
      const sideName = sideSign > 0 ? "left" : "right";
      const seamStart = link.armA ? (sideSign > 0 ? link.armA.seamLeft : link.armA.seamRight) : null;
      const seamEnd = link.armB ? (sideSign > 0 ? link.armB.seamRight : link.armB.seamLeft) : null;

      // Pedestrian curb ramp near each non-terminal junction mouth.
      const mouths = [];
      if (link.armA && clearStart + 2.0 < clearEnd) mouths.push({ category: "pedestrian", sCenter: clearStart + 0.95, width: 1.55, run: 1.35, end: "a" });
      if (!link.terminalEnd && link.armB && clearEnd - 2.0 > clearStart) mouths.push({ category: "pedestrian", sCenter: clearEnd - 0.95, width: 1.55, run: 1.35, end: "b" });
      for (const vm of vehicleMouths) {
        if (vm.linkId === link.id && vm.sideSign === sideSign && vm.s > clearStart + 1.8 && vm.s < clearEnd - 1.8) {
          mouths.push({ category: "vehicle", sCenter: vm.s, width: vm.alley.width, run: curbW + walkW, end: "mid", blockIdx: vm.blockIdx });
        }
      }
      mouths.sort((a, b) => a.sCenter - b.sCenter);
      // Remove any pedestrian ramp too close to a vehicle crossover.
      const filtered = mouths.filter((m, i) => {
        if (m.category !== "pedestrian") return true;
        return !mouths.some((o, j) => j !== i && o.category === "vehicle" && Math.abs(o.sCenter - m.sCenter) < (o.width + m.width) * 0.5 + 0.5);
      });

      const holes = [];
      for (const m of filtered) {
        const fr = sampleLinkSection(link, m.sCenter);
        const inward = sideSign > 0 ? fr.nLeft : vScale(fr.nLeft, -1);
        const dRoad = link.halfW - 0.03;
        const dBack = link.halfW + curbW + m.run;
        const prismRun = curbW + m.run + 0.03;
        const yLow = GROUND_LEVELS.roadY + 0.006;
        const yHigh = m.category === "vehicle" ? GROUND_LEVELS.alleyY + 0.025 : GROUND_LEVELS.walkY;
        const centerAtRoad = vAdd(fr.c, vScale(inward, link.halfW));
        const prism = constructCurbRampQuad(
          centerAtRoad, fr.dir, inward, m.width, -0.03, curbW + m.run,
          yLow, yHigh, m.category === "vehicle" ? "rampConcrete" : "rampConcrete",
          { rampCategory: `${m.category}_ramp`, regionId: m.blockIdx ?? -1 }
        );
        const foot = rampFootprintXZ(centerAtRoad, fr.dir, inward, m.width, -0.03, curbW + m.run, 0.012);
        holes.push(foot);
        if (prism) {
          ramps.push({
            category: m.category, linkId: link.id, sideSign, sCenter: m.sCenter,
            width: m.width, run: prismRun, yHigh, yLow, prism, footprint: foot,
            inward, centerAtRoad, monotonicToRoad: yHigh > yLow
          });
        }
      }

      // Exact curb & sidewalk strips: clipped by junction seams, own carriageway quads/miters, then ramp holes.
      const jStartA = link.jA >= 0 ? junctions[link.jA] : null;
      const jEndB = link.jB >= 0 ? junctions[link.jB] : null;
      const roadCarve = [...link.quads];
      if (jStartA?.miterPoly?.length >= 3) roadCarve.push(jStartA.miterPoly);
      if (jEndB?.miterPoly?.length >= 3) roadCarve.push(jEndB.miterPoly);
      const curbStrip = constructSideBandPolygon(link, sideSign, 0, curbW, seamStart, seamEnd, "curb");
      const walkStrip = constructSideBandPolygon(link, sideSign, curbW, curbW + walkW, seamStart, seamEnd, "walk");
      const curbClear = curbStrip.length >= 3 ? subtractObstaclesXZ([curbStrip], roadCarve) : [];
      for (const cp of subtractObstaclesXZ(curbClear, holes)) {
        if (Math.abs(signedAreaXZ(cp)) > 0.004) {
          curbPieces.push({ poly: cp, linkId: link.id, category: link.category, mat: link.category === "boulevard" ? "curbGranite" : "curbStone" });
        }
      }
      if (walkStrip.length >= 3) {
        const yaw = Math.atan2(link.dir[1], link.dir[0]);
        const walkClear = subtractObstaclesXZ([walkStrip], roadCarve);
        for (const wp of walkClear) {
          if (Math.abs(signedAreaXZ(wp)) < 0.03) continue;
          walkBands.push({
            poly: wp, holes, linkId: link.id, sideName,
            pattern: link.category === "boulevard" ? "banded_courses" : (link.category === "lane" ? "running_bond" : "flagstone_grid"),
            lattice: { ox: link.pStart[0], oz: link.pStart[1], yaw }
          });
        }
      }
      void sideName;
    }
  }

  for (const jd of junctions) {
    // Clip corner curbs/landings against the junction miter + incident link end quads (exact on curved boulevards).
    const incidentRoad = [];
    if (jd.miterPoly && jd.miterPoly.length >= 3) incidentRoad.push(jd.miterPoly);
    for (const lk of links) {
      if (lk.jA === jd.id || lk.jB === jd.id) incidentRoad.push(...lk.quads);
    }
    for (const seam of jd.cornerSeams || []) {
      if (seam.curbQuad && seam.curbQuad.length >= 3) {
        for (const pc of subtractObstaclesXZ([seam.curbQuad], incidentRoad)) {
          if (Math.abs(signedAreaXZ(pc)) > 0.004) curbPieces.push({ poly: pc, linkId: -1, category: "junction", mat: "curbStone" });
        }
      }
      if (seam.landingPoly && seam.landingPoly.length >= 3) {
        for (const pc of subtractObstaclesXZ([seam.landingPoly], incidentRoad)) {
          if (Math.abs(signedAreaXZ(pc)) > 0.02) cornerLandings.push({ poly: pc, junctionId: jd.id });
        }
      }
    }
  }

  const bounds = computeNetworkBounds(junctions, links, blocks);
  const lotsBySpec = new Array(specs.length);
  for (const lt of placedLots) lotsBySpec[lt.specIdx] = lt;

  return {
    seed, specCount: specs.length, presetId, effectivePreset, rngSeed: (seed ^ 0x51f15e) + 17,
    curbW, walkW, setback, armGap, alleyW, mainHalf, crossHalf, skewRad, curveAmp,
    cols, rows, mainRow, totalX, totalZ, vx, hz, vDir, tanSkew,
    streets, junctions, links, blocks, lots: lotsBySpec, placedLots, unplacedSpecs: specs.map((_, i) => i).filter(i => !lotsBySpec[i]),
    curbPieces, walkBands, cornerLandings, ramps, vehicleMouths,
    diagonal: diagonal ? { pt: diagPt, dir: diagDir, halfW: diagonal.halfW, walkHalf: diagWalkHalf } : null,
    bounds
  };
}

function curveFrontageLot(lot, curveStreet, walkOff, setback, samplePolyline, projectOnPolyline, deltaS = 0) {
  const pr = projectOnPolyline(curveStreet.pts, [lot.cx, lot.cz]);
  const sm = samplePolyline(curveStreet.pts, pr.s + deltaS);
  const southSide = lot.cz > sm.pt[1];
  const outN = southSide ? [sm.dir[1], -sm.dir[0]] : [-sm.dir[1], sm.dir[0]];
  if ((southSide && outN[1] < 0) || (!southSide && outN[1] > 0)) { outN[0] *= -1; outN[1] *= -1; }
  const yaw = Math.atan2(-outN[0], -outN[1]);
  const cx = sm.pt[0] + outN[0] * (walkOff + setback + lot.D * 0.5);
  const cz = sm.pt[1] + outN[1] * (walkOff + setback + lot.D * 0.5);
  return { ...constructEdgeLot(lot.specIdx, { W: lot.W, D: lot.D }, lot.blockCorner, cx, cz, yaw), placementMode: "curve_frontage" };
}


function constructStraightOrCurvedLink(st, s0, s1, armA, jA, armB, jB, samplePolyline, terminalEnd) {
  const sm0 = samplePolyline(st.pts, s0);
  const dir = armA.dir;
  const pOrigin = jA.center;
  const pEndRaw = terminalEnd ? samplePolyline(st.pts, s1).pt : jB.center;
  const lengthAlong = Math.max(2.0, vDot(vSub(pEndRaw, pOrigin), dir));
  const nLeft = leftNormal(dir);
  const halfW = st.halfW;

  // Arc-length coordinate along arm direction from junction A centre.
  const startS = armA.stationStart;
  const endS = terminalEnd ? lengthAlong : Math.min(vDot(vSub(armB.capR, pOrigin), dir), vDot(vSub(armB.capL, pOrigin), dir));
  if (endS - startS < 1.4) return null;
  const span = endS - startS;
  const surf = ROAD_SURFACES[st.category] || ROAD_SURFACES.street;
  const nSpans = Math.max(1, Math.ceil(span / surf.panelLen));
  const twoCol = Boolean((jA && jA.splitArms) || (jB && jB.splitArms));

  const stations = [];
  for (let k = 0; k <= nSpans; k++) {
    const t = k / nSpans;
    const s = startS + span * t;
    let R, L, M = null, c;
    if (k === 0 && armA) {
      [R, L] = vDot(vSub(armA.capL, armA.capR), nLeft) >= 0 ? [armA.capR, armA.capL] : [armA.capL, armA.capR];
      c = vScale(vAdd(R, L), 0.5);
      if (twoCol) M = c;
    } else if (k === nSpans && !terminalEnd && armB) {
      [R, L] = vDot(vSub(armB.capL, armB.capR), nLeft) >= 0 ? [armB.capR, armB.capL] : [armB.capL, armB.capR];
      c = vScale(vAdd(R, L), 0.5);
      if (twoCol) M = c;
    } else if (st.curved) {
      const sCurve = s0 + (s1 - s0) * t;
      const sm = samplePolyline(st.pts, sCurve);
      c = sm.pt;
      const nl = leftNormal(sm.dir);
      R = vAdd(c, vScale(nl, -halfW));
      L = vAdd(c, vScale(nl, halfW));
      if (twoCol) M = c;
    } else {
      c = vAdd(pOrigin, vScale(dir, s));
      R = vAdd(c, vScale(nLeft, -halfW));
      L = vAdd(c, vScale(nLeft, halfW));
      if (twoCol) M = c;
    }
    stations.push({ s, c, R, M, L });
  }

  const quads = [];
  for (let k = 0; k < stations.length - 1; k++) {
    const a = stations[k], b = stations[k + 1];
    if (twoCol) {
      const q0 = cleanPolygonXZ([a.R, b.R, b.M, a.M], 1e-6, false);
      const q1 = cleanPolygonXZ([a.M, b.M, b.L, a.L], 1e-6, false);
      if (q0.length === 4) quads.push(ensureWindingXZ(q0, true));
      if (q1.length === 4) quads.push(ensureWindingXZ(q1, true));
    } else {
      const q = cleanPolygonXZ([a.R, b.R, b.L, a.L], 1e-6, false);
      if (q.length === 4) quads.push(ensureWindingXZ(q, true));
      else if (q.length >= 3) {
        // Skewed miter cap with >4 distinct points: split across width at midpoint for convex quads.
        const mA = vScale(vAdd(a.R, a.L), 0.5), mB = vScale(vAdd(b.R, b.L), 0.5);
        for (const part of convexPartitionXZ(q)) {
          if (part.length === 4) quads.push(part);
          else {
            const patch = constructJunctionQuadPatch(part, true);
            quads.push(...patch.quads);
          }
        }
        void mA; void mB;
      }
    }
  }

  const seamMaxStart = Math.max(
    armA?.seamLeft ? Math.max(vDot(vSub(armA.seamLeft.mWalk, pOrigin), dir), 0) : 0,
    armA?.seamRight ? Math.max(vDot(vSub(armA.seamRight.mWalk, pOrigin), dir), 0) : 0,
    startS
  );
  const seamMinEnd = terminalEnd ? endS : Math.min(
    armB?.seamLeft ? vDot(vSub(armB.seamLeft.mWalk, pOrigin), dir) : endS,
    armB?.seamRight ? vDot(vSub(armB.seamRight.mWalk, pOrigin), dir) : endS,
    endS
  );

  return {
    id: `L_${st.id}_${jA.id}_${terminalEnd ? "T" : jB.id}`,
    streetId: st.id, category: st.category, halfW, curved: st.curved,
    jA: jA.id, jB: terminalEnd ? -1 : jB.id, armA, armB, terminalEnd,
    dir, nLeft, pStart: pOrigin, pEnd: pEndRaw, s0, s1,
    startS, endS, lengthAlong, twoCol, stations, quads,
    seamClearStart: Math.max(startS, seamMaxStart),
    seamClearEnd: Math.max(startS + 1.0, seamMinEnd)
  };
}

function sampleLinkSection(link, s) {
  if (!link.curved) {
    return { c: vAdd(link.pStart, vScale(link.dir, s)), dir: link.dir, nLeft: link.nLeft };
  }
  const t = Math.max(0, Math.min(1, (s - link.startS) / Math.max(1e-6, link.endS - link.startS)));
  const fIdx = t * (link.stations.length - 1);
  const i0 = Math.min(link.stations.length - 2, Math.floor(fIdx));
  const f = fIdx - i0;
  const a = link.stations[i0], b = link.stations[i0 + 1];
  const c = vAdd(vScale(a.c, 1 - f), vScale(b.c, f));
  const dir = vNorm(vSub(b.c, a.c));
  return { c, dir, nLeft: leftNormal(dir) };
}

function pointOnLinkRoadEdge(link, s, sideSign, offset) {
  const fr = sampleLinkSection(link, s);
  const nSide = sideSign > 0 ? fr.nLeft : vScale(fr.nLeft, -1);
  return vAdd(fr.c, vScale(nSide, link.halfW + offset));
}

// Builds one exact side band (curb or sidewalk) clipped by junction bisector seams at both ends.
function constructSideBandPolygon(link, sideSign, off0, off1, seamStart, seamEnd, layer) {
  const s0 = link.startS, s1 = link.endS;
  if (s1 - s0 < 0.6) return [];
  const steps = link.curved ? Math.max(2, link.stations.length * 2) : 1;
  const inner = [], outer = [];
  for (let k = 0; k <= steps; k++) {
    const s = s0 + (s1 - s0) * (k / steps);
    inner.push(pointOnLinkRoadEdge(link, s, sideSign, off0));
    outer.push(pointOnLinkRoadEdge(link, s, sideSign, off1));
  }
  let poly = ensureWindingXZ(inner.concat(outer.slice().reverse()), true);
  if (poly.length < 3) return [];

  // Clip start end by bisector seam through (C -> mCurb) for curb or (mCurb -> mWalk) for sidewalk.
  const applySeam = (seam, keepForward) => {
    if (!seam) return;
    const seg = layer === "curb" ? seam.curbSeamA : seam.walkSeam;
    if (!seg || vLen(vSub(seg[1], seg[0])) < 1e-5) return;
    const d = vNorm(vSub(seg[1], seg[0]));
    // Determine which half-plane contains the link midpoint, then keep that side exactly.
    const mid = pointOnLinkRoadEdge(link, (s0 + s1) * 0.5, sideSign, (off0 + off1) * 0.5);
    const midSide = cross2D(d[0], d[1], mid[0] - seg[0][0], mid[1] - seg[0][1]) >= 0;
    poly = cleanPolygonXZ(clipPolygonHalfPlaneXZ(poly, seg[0][0], seg[0][1], seg[0][0] + d[0], seg[0][1] + d[1], midSide), 1e-6, false);
    if (poly.length >= 3) poly = ensureWindingXZ(poly, true);
    void keepForward;
  };
  applySeam(seamStart, true);
  applySeam(seamEnd, false);
  return poly;
}

function nearestLinkSide(mouth, links, curbW, walkW) {
  let best = null, bestD = Infinity;
  for (const link of links) {
    if (link.terminalEnd) continue;
    const nSteps = link.curved ? 24 : 12;
    for (let k = 1; k < nSteps; k++) {
      const s = link.startS + (link.endS - link.startS) * (k / nSteps);
      if (s < link.seamClearStart + 1.6 || s > link.seamClearEnd - 1.6) continue;
      const fr = sampleLinkSection(link, s);
      for (const sideSign of [-1, 1]) {
        const nSide = sideSign > 0 ? fr.nLeft : vScale(fr.nLeft, -1);
        const outerWalk = vAdd(fr.c, vScale(nSide, link.halfW + curbW + walkW));
        const d = vLen(vSub(mouth, outerWalk));
        if (d < bestD) bestD = d, best = { linkId: link.id, sideSign, s, dist: d };
      }
    }
  }
  return best && bestD < 2.2 ? best : null;
}

function computeNetworkBounds(junctions, links, blocks) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const eat = (p) => {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  };
  for (const jd of junctions) for (const q of jd.quads || []) q.forEach(eat);
  for (const lk of links) for (const st of lk.stations) { eat(st.R); eat(st.L); }
  for (const bk of blocks) for (const sp of bk.parcels) sp.forEach(eat);
  if (!Number.isFinite(minX)) { minX = -40; maxX = 40; minZ = -30; maxZ = 30; }
  return { minX, maxX, minZ, maxZ, sx: maxX - minX, sz: maxZ - minZ, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5 };
}

/* ------------------------------------------------------------------------------------------------------------------------
                                              GROUND SOLID CONSTRUCTION & AUDIT
------------------------------------------------------------------------------------------------------------------------ */

export function constructGroundNetworkSolids(network, seed, options = {}) {
  const rng = constructNetworkRng((seed ^ 0x7a11ce) + 91);
  const crackLevel = options.crackLevel ?? 2; // 0 Off, 1 Subtle, 2 Medium, 3 Heavy
  const crackSeverity = [0, 0.35, 0.62, 0.95][Math.max(0, Math.min(3, crackLevel))];
  const blastCutters = options.blastCutters || [];
  const prisms = [];
  const stats = {
    junctionCount: 0, junctionsByDegree: {}, junctionQuads: 0, junctionQuadClean: 0,
    roadArmQuads: 0, roadLinks: network.links.length,
    curbPrisms: 0, walkPrisms: 0, blockPrisms: 0, apronPrisms: 0, alleyPrisms: 0,
    pedRamps: 0, vehicleRamps: 0, lineCracks: 0, blastLineCracks: 0,
    alleyCount: 0, medallionCount: 0, windingFailures: 0
  };

  // Recessed district subgrade tray: sits below crack channels & expansion joints.
  const b = network.bounds;
  const tray = rectPolygonXZ(b.minX - 1.2, b.maxX + 1.2, b.minZ - 1.2, b.maxZ + 1.2);
  const trayPrism = constructGroundPrism(tray, GROUND_LEVELS.subgradeY, 0.30, "subgradeDust", { surfaceCategory: "subgrade" });
  prisms.push(trayPrism);

  // 1. Junction miter polygons: 100% clean convex quads, ZERO cracks inside junctions.
  const junctionPolys = [];
  for (const jd of network.junctions) {
    if (!jd.quads || !jd.quads.length) continue;
    stats.junctionCount++;
    stats.junctionsByDegree[jd.degree] = (stats.junctionsByDegree[jd.degree] || 0) + 1;
    if (jd.quadClean) stats.junctionQuadClean++;
    const surf = ROAD_SURFACES[jd.arms.find(a => a.category === "boulevard") ? "boulevard" : jd.arms[0]?.category] || ROAD_SURFACES.street;
    for (let qi = 0; qi < jd.quads.length; qi++) {
      const q = jd.quads[qi];
      junctionPolys.push(q);
      const mat = jd.arms.some(a => a.category === "boulevard") ? "roadAsphalt" : ((qi & 1) ? surf.matB : surf.matA);
      const pr = constructGroundPrism(q, GROUND_LEVELS.roadY + 0.002, 0.22, mat, {
        groundSection: "ground_junction", surfaceCategory: "junction_quad", junctionId: jd.id
      });
      if (pr) { prisms.push(pr); stats.junctionQuads++; }
    }
  }

  // Helper: blast proximity adds extra through-line cracks only (never Voronoi / rubble).
  const blastCrackCountFor = (poly) => {
    if (!blastCutters.length || crackLevel <= 0) return 0;
    const c = polygonCentroidXZ(poly);
    let extra = 0;
    for (const bc of blastCutters) {
      const reach = bc.reach * 1.35;
      const d = Math.hypot(c[0] - bc.x, c[1] - bc.z) + Math.max(0, bc.y - reach) * 0.6;
      if (d < reach) extra = Math.max(extra, d < reach * 0.65 ? 2 : 1);
    }
    return extra;
  };

  // 2. Road arm quad spans: expansion-panel quads with through-running jagged line cracks between junctions.
  for (const link of network.links) {
    const yaw = Math.atan2(link.dir[1], link.dir[0]);
    // Group consecutive arm quads into longer spans so cracks read as lines running through, not cell noise.
    const groupSize = Math.max(2, Math.min(4, link.quads.length));
    for (let g0 = 0; g0 < link.quads.length; g0 += groupSize) {
      const group = link.quads.slice(g0, g0 + groupSize);
      // Merge group quads across station seams into convex spans when collinear; otherwise crack per quad span.
      const mergedSpans = mergeQuadChainXZ(group);
      for (const spanPoly of mergedSpans) {
        const pieces = verifyConvexXZ(spanPoly, 1e-6) ? [ensureWindingXZ(spanPoly, true)] : convexPartitionXZ(spanPoly);
        for (const pc of pieces) {
          const area = Math.abs(signedAreaXZ(pc));
          if (area < 3.0) {
            appendRoadSurfaceBank(prisms, { pts: pc, faultDrop: 0, crackWalls: [] }, link.category, rng, {
              lattice: { ox: link.pStart[0], oz: link.pStart[1], yaw }
            });
            continue;
          }
          const nCracks = crackLevel > 0 ? (rng() < 0.30 + 0.22 * crackLevel ? 1 : 0) + (crackLevel >= 3 && area > 60 && rng() < 0.4 ? 1 : 0) : 0;
          const extra = blastCrackCountFor(pc);
          const banks = crackConvexRegionXZ(pc, rng, nCracks + extra, crackSeverity, {
            axisYaw: yaw, halfGap: 0.017, faultDrop: 0.015
          });
          const appliedRoadCracks = banks.length ? (banks[0].crackCount || 0) : 0;
          stats.lineCracks += appliedRoadCracks;
          if (extra > 0 && appliedRoadCracks > nCracks) stats.blastLineCracks += appliedRoadCracks - nCracks;
          for (const bk of banks) {
            appendRoadSurfaceBank(prisms, bk, link.category, rng, {
              lattice: { ox: link.pStart[0], oz: link.pStart[1], yaw }, regionId: link.jA
            });
          }
        }
      }
      stats.roadArmQuads += group.length;
    }
  }

  // 3. Curbs: segmented stone lengths with exact ramp / seam cuts.
  for (const cp of network.curbPieces) {
    const cells = subdivideAlongLongAxis(cp.poly, 2.6);
    for (const cell of cells) {
      const pr = constructGroundPrism(cell, GROUND_LEVELS.curbY, 0.24, cp.mat, { surfaceCategory: "curb" });
      if (pr) { prisms.push(pr); stats.curbPrisms++; }
    }
  }

  // 4. Sidewalks + junction corner landings: ramp holes already cut; line cracks run across bands.
  for (const wb of network.walkBands) {
    const pieces = subtractObstaclesXZ([wb.poly], wb.holes);
    for (const pc of pieces) {
      if (Math.abs(signedAreaXZ(pc)) < 0.08) continue;
      const nCracks = crackLevel > 0 && rng() < 0.20 * crackLevel ? 1 : 0;
      const banks = crackConvexRegionXZ(pc, rng, nCracks + blastCrackCountFor(pc), crackSeverity * 0.85, {
        axisYaw: wb.lattice.yaw, minSpan: 1.4, halfGap: 0.013, faultDrop: 0.011
      });
      stats.lineCracks += banks.length ? (banks[0].crackCount || 0) : 0;
      for (const bk of banks) {
        stats.walkPrisms += appendPatternPaving(prisms, bk, wb.pattern, rng, {
          yTop: GROUND_LEVELS.walkY, lattice: wb.lattice, joint: 0.020, scale: 0.85
        });
      }
    }
  }
  for (const cl of network.cornerLandings) {
    const parts = subtractObstaclesXZ([cl.poly], network.ramps.map(r => r.footprint));
    for (const pc of parts) {
      stats.walkPrisms += appendPatternPaving(prisms, { pts: pc, faultDrop: 0, crackWalls: [] }, "flagstone_grid", rng, {
        yTop: GROUND_LEVELS.walkY, joint: 0.018, regionId: cl.junctionId
      });
    }
  }

  // 5. Blocks: per-building aprons + alleys + N-gon medallion + per-block courtyard paving clipped around N-gon plinths.
  for (const blk of network.blocks) {
    for (const al of blk.alleys) {
      stats.alleyCount++;
      const ab = polygonBoundsXZ(al.poly);
      const yaw = ab.sx >= ab.sz ? 0 : Math.PI * 0.5;
      const parts = subtractObstaclesXZ([al.poly], blk.lots.map(lt => lt.plinthPoly));
      for (const pc of parts) {
        const banks = crackConvexRegionXZ(pc, rng, crackLevel >= 2 && rng() < 0.45 ? 1 : 0, crackSeverity * 0.8, {
          axisYaw: yaw, halfGap: 0.014, faultDrop: 0.012
        });
        stats.lineCracks += banks.length ? (banks[0].crackCount || 0) : 0;
        for (const bk of banks) {
          stats.alleyPrisms += appendPatternPaving(prisms, bk, "banded_courses", rng, {
            yTop: GROUND_LEVELS.alleyY, lattice: { ox: ab.cx, oz: ab.cz, yaw }, joint: 0.018,
            regionId: blk.id
          });
          // Tint alley pavers by swapping material to dedicated setts.
          for (let k = prisms.length - 1; k >= 0 && prisms[k].regionId === blk.id; k--) {
            if (prisms[k].surfaceCategory === "paver" && Math.abs(prisms[k].groundTopY - GROUND_LEVELS.alleyY) < 0.03) {
              prisms[k].matKind = prisms[k].matKind === "pavingBasalt" ? "alleySettAlt" : "alleySett";
            } else break;
          }
        }
      }
    }

    if (blk.medallion) {
      stats.medallionCount++;
      const ring = subtractConvexObstacleXZ(blk.medallion.poly, blk.medallion.inner);
      for (const rp of ring) {
        const pr = constructGroundPrism(rp, GROUND_LEVELS.lotY + 0.035, 0.22, "pavingBasalt", { surfaceCategory: "n_gon_ring", regionId: blk.id });
        if (pr) prisms.push(pr);
      }
      const innerParts = convexPartitionXZ(blk.medallion.inner);
      for (const ip of innerParts) {
        stats.blockPrisms += appendPatternPaving(prisms, { pts: ip, faultDrop: 0, crackWalls: [] }, "hex_pavers", rng, {
          yTop: GROUND_LEVELS.lotY + 0.032, joint: 0.016, regionId: blk.id
        });
      }
    }

    for (const sp of blk.parcels) {
      const obstaclePolys = blk.lots.map(lt => lt.plinthPoly).concat(blk.alleys.map(al => al.poly));
      if (blk.medallion) obstaclePolys.push(blk.medallion.poly);

      // Per-building apron zones take priority around each plinth, then block courtyard fills the rest.
      let remaining = [ensureWindingXZ(sp, true)];
      for (const lt of blk.lots) {
        const apronOuter = transformPolygonXZ(
          rectPolygonXZ(-(lt.W + 2.1) * 0.5, (lt.W + 2.1) * 0.5, -(lt.D + 2.3) * 0.5, (lt.D + 2.3) * 0.5),
          lt.cx, lt.cz, lt.yaw
        );
        const apronPiecesAll = [];
        for (const rem of remaining) {
          const ap = intersectSimpleWithConvexXZ(rem, apronOuter);
          apronPiecesAll.push(...ap);
        }
        const apronClear = subtractObstaclesXZ(apronPiecesAll, obstaclePolys);
        for (const apc of apronClear) {
          if (Math.abs(signedAreaXZ(apc)) < 0.10) continue;
          stats.apronPrisms += appendPatternPaving(prisms, { pts: apc, faultDrop: 0, crackWalls: [] }, lt.apronPattern, rng, {
            yTop: GROUND_LEVELS.lotY + 0.006, lattice: { ox: lt.cx, oz: lt.cz, yaw: lt.yaw }, joint: 0.020, regionId: blk.id
          });
        }
        remaining = subtractObstaclesXZ(remaining, [apronOuter]);
      }

      const courtPieces = subtractObstaclesXZ(remaining, obstaclePolys);
      const sb = polygonBoundsXZ(sp);
      const blockYaw = network.skewRad || 0;
      for (const cc of courtPieces) {
        if (Math.abs(signedAreaXZ(cc)) < 0.12) continue;
        const nCracks = crackLevel > 0 && Math.abs(signedAreaXZ(cc)) > 12 ? (rng() < 0.28 * crackLevel ? 1 : 0) : 0;
        const banks = crackConvexRegionXZ(cc, rng, nCracks + blastCrackCountFor(cc), crackSeverity * 0.9, {
          axisYaw: blockYaw + (rng() < 0.5 ? 0 : Math.PI * 0.5), halfGap: 0.014, faultDrop: 0.012
        });
        stats.lineCracks += banks.length ? (banks[0].crackCount || 0) : 0;
        for (const bk of banks) {
          stats.blockPrisms += appendPatternPaving(prisms, bk, blk.pavePattern, rng, {
            yTop: GROUND_LEVELS.lotY, lattice: { ox: sb.cx, oz: sb.cz, yaw: blockYaw }, joint: 0.024, regionId: blk.id
          });
        }
      }
    }
  }

  // 6. Crossing ramps (planar sloped quads).
  for (const rp of network.ramps) {
    if (!rp.prism) continue;
    prisms.push(rp.prism);
    if (rp.category === "vehicle") stats.vehicleRamps++;
    else stats.pedRamps++;
  }

  for (const pr of prisms) if (!verifyPrismWinding(pr)) stats.windingFailures++;
  stats.prismCount = prisms.length;
  stats.triangleCount = prisms.reduce((s, pr) => s + pr.faces.reduce((t, f) => t + Math.max(0, f.verts.length - 2), 0), 0);
  return { prisms, stats };
}

function intersectSimpleWithConvexXZ(simplePoly, convexPoly) {
  const parts = verifyConvexXZ(simplePoly, 1e-6) ? [ensureWindingXZ(simplePoly, true)] : convexPartitionXZ(simplePoly);
  const out = [];
  for (const p of parts) {
    const hit = intersectConvexXZ(p, convexPoly);
    if (hit.length >= 3 && Math.abs(signedAreaXZ(hit)) > AREA_EPS) out.push(hit);
  }
  return out;
}

// Merges consecutive arm quads sharing collinear full edges into longer convex spans before line-cracking.
function mergeQuadChainXZ(quads) {
  if (quads.length <= 1) return quads;
  const spans = [];
  let cur = quads[0];
  for (let i = 1; i < quads.length; i++) {
    const merged = tryMergeConvexPairXZ(cur, quads[i]);
    if (merged) cur = merged;
    else { spans.push(cur); cur = quads[i]; }
  }
  spans.push(cur);
  return spans;
}

function tryMergeConvexPairXZ(a, b) {
  const ptsA = ensureWindingXZ(a, true), ptsB = ensureWindingXZ(b, true);
  for (let i = 0; i < ptsA.length; i++) {
    const a0 = ptsA[i], a1 = ptsA[(i + 1) % ptsA.length];
    for (let j = 0; j < ptsB.length; j++) {
      const b0 = ptsB[j], b1 = ptsB[(j + 1) % ptsB.length];
      if (Math.hypot(a0[0] - b1[0], a0[1] - b1[1]) > 2e-4 || Math.hypot(a1[0] - b0[0], a1[1] - b0[1]) > 2e-4) continue;
      const loop = [];
      for (let k = 1; k < ptsA.length; k++) loop.push(ptsA[(i + k) % ptsA.length]);
      for (let k = 1; k < ptsB.length; k++) loop.push(ptsB[(j + k) % ptsB.length]);
      const clean = cleanPolygonXZ(loop, 1e-6, false);
      if (clean.length >= 3 && verifyConvexXZ(clean, 1e-5)) {
        const target = Math.abs(signedAreaXZ(ptsA)) + Math.abs(signedAreaXZ(ptsB));
        if (Math.abs(Math.abs(signedAreaXZ(clean)) - target) < 1e-3) return ensureWindingXZ(clean, true);
      }
    }
  }
  return null;
}

function subdivideAlongLongAxis(poly, maxLen) {
  const ccw = ensureWindingXZ(poly, true);
  if (ccw.length < 3) return [];
  const b = polygonBoundsXZ(ccw);
  if (Math.max(b.sx, b.sz) <= maxLen * 1.08) return [ccw];
  const out = [];
  const walk = (p, depth) => {
    const bb = polygonBoundsXZ(p);
    if (Math.max(bb.sx, bb.sz) <= maxLen * 1.08 || depth > 10) { out.push(p); return; }
    let A, B;
    if (bb.sx >= bb.sz) {
      const x = bb.cx;
      A = cleanPolygonXZ(clipPolygonHalfPlaneXZ(p, x, bb.minZ - 1, x, bb.maxZ + 1, true), 1e-6, false);
      B = cleanPolygonXZ(clipPolygonHalfPlaneXZ(p, x, bb.minZ - 1, x, bb.maxZ + 1, false), 1e-6, false);
    } else {
      const z = bb.cz;
      A = cleanPolygonXZ(clipPolygonHalfPlaneXZ(p, bb.minX - 1, z, bb.maxX + 1, z, true), 1e-6, false);
      B = cleanPolygonXZ(clipPolygonHalfPlaneXZ(p, bb.minX - 1, z, bb.maxX + 1, z, false), 1e-6, false);
    }
    if (A.length >= 3 && B.length >= 3) { walk(ensureWindingXZ(A, true), depth + 1); walk(ensureWindingXZ(B, true), depth + 1); }
    else out.push(p);
  };
  walk(ccw, 0);
  return out;
}

/* ------------------------------------------------------------------------------------------------------------------------
                                           HEIGHT LOOKUP FOR RUBBLE & SPLINTERS
------------------------------------------------------------------------------------------------------------------------ */

export function constructGroundHeightLookup(network, cellSize = 0.5) {
  const pad = 2.0;
  const minX = Math.floor((network.bounds.minX - pad) / cellSize) * cellSize;
  const minZ = Math.floor((network.bounds.minZ - pad) / cellSize) * cellSize;
  const nx = Math.max(4, Math.ceil((network.bounds.sx + pad * 2) / cellSize) + 1);
  const nz = Math.max(4, Math.ceil((network.bounds.sz + pad * 2) / cellSize) + 1);
  const heights = new Float32Array(nx * nz).fill(GROUND_LEVELS.subgradeY);

  const regions = [];
  for (const jd of network.junctions) for (const q of jd.quads || []) regions.push({ poly: q, y: GROUND_LEVELS.roadY + 0.002 });
  for (const lk of network.links) for (const q of lk.quads) regions.push({ poly: q, y: GROUND_LEVELS.roadY });
  for (const bk of network.blocks) {
    for (const sp of bk.parcels) regions.push({ poly: sp, y: GROUND_LEVELS.lotY });
    for (const al of bk.alleys) regions.push({ poly: al.poly, y: GROUND_LEVELS.alleyY });
  }
  for (const wb of network.walkBands) regions.push({ poly: wb.poly, y: GROUND_LEVELS.walkY });
  for (const cl of network.cornerLandings) regions.push({ poly: cl.poly, y: GROUND_LEVELS.walkY });
  for (const cp of network.curbPieces) regions.push({ poly: cp.poly, y: GROUND_LEVELS.curbY });
  for (const lt of network.placedLots) regions.push({ poly: lt.plinthPoly, y: GROUND_LEVELS.plinthY });
  const convexRegions = [];
  for (const r of regions) {
    const parts = verifyConvexXZ(r.poly, 1e-6) ? [ensureWindingXZ(r.poly, true)] : convexPartitionXZ(r.poly);
    for (const p of parts) {
      if (p.length >= 3) convexRegions.push({ poly: p, y: r.y, b: polygonBoundsXZ(p) });
    }
  }

  const rampEntries = network.ramps.map(rp => {
    const poly = ensureWindingXZ(rp.prism.faces[0].verts.map(v => [v[0], v[2]]), true);
    return { rp, poly, b: polygonBoundsXZ(poly) };
  });

  // Bucket flat regions and sloped ramps into 8 m tiles for O(local candidates) queries.
  const tileSize = 8;
  const tiles = new Map();
  const rampTiles = new Map();
  const tKey = (ix, iz) => `${ix},${iz}`;
  const insertIntoTiles = (bucket, entry) => {
    const x0 = Math.floor(entry.b.minX / tileSize), x1 = Math.floor(entry.b.maxX / tileSize);
    const z0 = Math.floor(entry.b.minZ / tileSize), z1 = Math.floor(entry.b.maxZ / tileSize);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = tKey(ix, iz);
      if (!bucket.has(k)) bucket.set(k, []);
      bucket.get(k).push(entry);
    }
  };
  for (const r of convexRegions) insertIntoTiles(tiles, r);
  for (const re of rampEntries) insertIntoTiles(rampTiles, re);

  const exactHeightAtXZ = (x, z) => {
    let y = GROUND_LEVELS.subgradeY;
    const k = tKey(Math.floor(x / tileSize), Math.floor(z / tileSize));
    const cand = tiles.get(k);
    if (cand) {
      for (const r of cand) {
        if (r.y <= y || x < r.b.minX || x > r.b.maxX || z < r.b.minZ || z > r.b.maxZ) continue;
        if (pointInConvexXZ(x, z, r.poly, 1e-5)) y = r.y;
      }
    }
    const rcand = rampTiles.get(k);
    if (rcand) {
      for (const re of rcand) {
        if (x < re.b.minX - 1e-4 || x > re.b.maxX + 1e-4 || z < re.b.minZ - 1e-4 || z > re.b.maxZ + 1e-4) continue;
        const py = rampHeightAtXZ(re.rp, re.poly, x, z);
        // Inside the sloped quad, the ramp replaces curb / walk / landing cut around its footprint.
        if (py != null) y = Math.max(py, GROUND_LEVELS.roadY);
      }
    }
    return y;
  };

  for (let iz = 0; iz < nz; iz++) {
    const z = minZ + iz * cellSize;
    for (let ix = 0; ix < nx; ix++) {
      heights[iz * nx + ix] = exactHeightAtXZ(minX + ix * cellSize, z);
    }
  }

  function sampleY(x, z) {
    return exactHeightAtXZ(x, z);
  }

  // Cannon Heightfield expects columns[xIndex][zIndex] with elementSize = cellSize.
  const cannonColumns = Array.from({ length: nx }, (_, ix) => Array.from({ length: nz }, (_, iz) => heights[iz * nx + ix]));
  return { minX, minZ, nx, nz, cellSize, heights, cannonColumns, sampleY };
}

function rampHeightAtXZ(rp, precomputedPoly, x, z) {
  const poly = precomputedPoly || ensureWindingXZ(rp.prism.faces[0].verts.map(v => [v[0], v[2]]), true);
  if (!pointInConvexXZ(x, z, poly, 1e-4)) return null;
  const along = vDot(vSub([x, z], rp.centerAtRoad), rp.inward); // [m] from road-edge toe into ramp run
  const t = Math.max(0, Math.min(1, (along + 0.03) / Math.max(1e-6, rp.run)));
  return rp.yLow + (rp.yHigh - rp.yLow) * t;
}

/* ------------------------------------------------------------------------------------------------------------------------
                                                      GEOMETRY AUDIT
------------------------------------------------------------------------------------------------------------------------ */

export function auditGroundNetwork(network, groundBuilt) {
  const { prisms, stats } = groundBuilt;
  const issues = [];

  for (const jd of network.junctions) {
    if (jd.degree < 3) continue;
    if (!jd.quadClean || !jd.quads.length) issues.push(`Junction ${jd.id} (${jd.label}) not clean quads`);
    for (const q of jd.quads) {
      if (q.length !== 4 || !verifyConvexXZ(q, 1e-5)) issues.push(`Junction ${jd.id} non-quad junction cell`);
    }
    // Miter area conservation: quads must sum to junction miter area.
    const miterArea = Math.abs(signedAreaXZ(jd.miterPoly));
    const quadArea = jd.quads.reduce((s, q) => s + Math.abs(signedAreaXZ(q)), 0);
    if (Math.abs(miterArea - quadArea) > Math.max(0.02, miterArea * 0.002)) {
      issues.push(`Junction ${jd.id} quad/miterPoly area ${quadArea.toFixed(3)} vs ${miterArea.toFixed(3)}`);
    }
  }

  let capFlushFailures = 0;
  for (const jd of network.junctions) {
    if (jd.degree < 3 || jd.miterPoly.length < 3) continue;
    for (const arm of jd.arms) {
      if (!arm.capR || !arm.capL) { capFlushFailures++; continue; }
      const distToMiter = (pt) => Math.min(...jd.miterPoly.map((p, k) => segmentDistanceXZ(pt, p, jd.miterPoly[(k + 1) % jd.miterPoly.length])));
      const mid = vScale(vAdd(arm.capR, arm.capL), 0.5);
      const capsOnMiterEdge = distToMiter(mid) <= 0.03 && distToMiter(arm.capR) <= 0.03 && distToMiter(arm.capL) <= 0.03;
      const capVec = vSub(arm.capL, arm.capR);
      const capLen = vLen(capVec);
      const slantSin = Math.abs(vDot(vNorm(capVec), arm.dir));
      if (!capsOnMiterEdge || slantSin > 0.75 || capLen < arm.halfW * 1.8 || capLen > arm.halfW * 3.0) capFlushFailures++;
    }
  }
  if (capFlushFailures > 0) issues.push(`${capFlushFailures} junction arm caps not flush/perpendicular`);

  let linkRibbonDefects = 0;
  let bowtieArmQuads = 0;
  for (const lk of network.links) {
    const cols = lk.stations[0]?.M ? 2 : 1;
    const nSpans = lk.stations.length - 1;
    let quadArea = 0;
    let droppedQuads = 0;
    for (const q of lk.quads) {
      const area = Math.abs(signedAreaXZ(q));
      quadArea += area;
      let fanArea = 0;
      for (let i = 1; i < q.length - 1; i++) {
        fanArea += Math.abs(cross2D(q[i][0] - q[0][0], q[i][1] - q[0][1], q[i + 1][0] - q[0][0], q[i + 1][1] - q[0][1])) * 0.5;
      }
      if (fanArea > area + 0.01) bowtieArmQuads++;
      if (area < 0.05) droppedQuads++;
    }
    if (lk.quads.length !== nSpans * cols || droppedQuads > 0 || quadArea < lk.halfW * 2 * (lk.endS - lk.startS) * 0.90 || bowtieArmQuads > 0) {
      linkRibbonDefects++;
    }
  }
  if (linkRibbonDefects > 0 || bowtieArmQuads > 0) {
    issues.push(`${linkRibbonDefects} link ribbon area defects / ${bowtieArmQuads} bowtie arm quads`);
  }

  // Junction prisms must never carry crack walls / fault drops.
  for (const pr of prisms) {
    if (pr.surfaceCategory === "junction_quad") {
      if (!pr.quadCell) issues.push(`Junction prism ${pr.junctionId} top not quad`);
      if (pr.faces.some(f => f.cut)) issues.push(`Junction prism ${pr.junctionId} has cut/crack face`);
    }
  }

  // Lot placement completeness + pairwise plinth non-overlap.
  const lots = network.placedLots;
  let overlapPairs = 0;
  for (let i = 0; i < lots.length; i++) {
    for (let j = i + 1; j < lots.length; j++) {
      if (polyOverlapAreaXZ(lots[i].plinthPoly, lots[j].plinthPoly) > 0.03) overlapPairs++;
    }
  }
  if (overlapPairs > 0) issues.push(`${overlapPairs} building plinth overlaps`);

  // Plinths must not intrude into carriageway (junction miters + road arm quads).
  let plinthRoadArea = 0;
  const roadPolys = [];
  for (const jd of network.junctions) roadPolys.push(...(jd.quads || []));
  for (const lk of network.links) roadPolys.push(...lk.quads);
  for (const lt of lots) {
    const pb = polygonBoundsXZ(lt.plinthPoly);
    for (const rp of roadPolys) {
      const rb = polygonBoundsXZ(rp);
      if (pb.minX > rb.maxX || pb.maxX < rb.minX || pb.minZ > rb.maxZ || pb.maxZ < rb.minZ) continue;
      plinthRoadArea += polyOverlapAreaXZ(lt.plinthPoly, rp);
    }
  }
  if (plinthRoadArea > 0.05) issues.push(`Plinth/road overlap ${plinthRoadArea.toFixed(3)} m2`);

  let curbRoadArea = 0;
  const checkRoadIntrusion = (poly) => {
    const parts = verifyConvexXZ(poly, 1e-6) ? [ensureWindingXZ(poly, true)] : convexPartitionXZ(poly);
    const pb = polygonBoundsXZ(poly);
    for (const part of parts) {
      for (const rp of roadPolys) {
        const rb = polygonBoundsXZ(rp);
        if (pb.minX > rb.maxX || pb.maxX < rb.minX || pb.minZ > rb.maxZ || pb.maxZ < rb.minZ) continue;
        const hit = intersectConvexXZ(part, rp);
        if (hit.length >= 3) curbRoadArea += Math.abs(signedAreaXZ(hit));
      }
    }
  };
  for (const cp of network.curbPieces) if (cp.poly.length >= 3) checkRoadIntrusion(cp.poly);
  for (const cl of network.cornerLandings) if (cl.poly.length >= 3) checkRoadIntrusion(cl.poly);
  for (const wb of network.walkBands) if (wb.poly.length >= 3) checkRoadIntrusion(wb.poly);
  if (curbRoadArea > 0.08) issues.push(`Curb/walk/landing carriageway intrusion ${curbRoadArea.toFixed(3)} m2`);

  const badRamps = network.ramps.filter(r => !r.monotonicToRoad || r.yHigh <= r.yLow + 0.03 || r.run < 0.9);
  if (badRamps.length) issues.push(`${badRamps.length} ramp slopes invalid`);
  if (stats.windingFailures) issues.push(`${stats.windingFailures} inverted ground prisms`);
  const missingLots = Math.max(0, network.specCount - lots.length);
  if (missingLots > 0) issues.push(`${missingLots} facades missing lots`);
  if (stats.alleyCount === 0) issues.push("No service alleys generated");
  if (stats.alleyCount > 0 && stats.vehicleRamps === 0) issues.push("Alleys generated without vehicle crossover ramps");
  if (!network.junctions.some(j => j.degree === 4)) issues.push("No 4-way intersection generated");
  if (stats.pedRamps < 4) issues.push("Too few pedestrian curb ramps");

  return {
    ok: issues.length === 0,
    issues,
    lotsPlaced: lots.length,
    missingLots,
    overlapPairs,
    plinthRoadArea,
    capFlushFailures,
    linkRibbonDefects,
    bowtieArmQuads,
    curbRoadArea,
    junctionDegreeCounts: stats.junctionsByDegree,
    junctionQuadRatio: stats.junctionCount ? stats.junctionQuadClean / stats.junctionCount : 0,
    quadJunctionCells: stats.junctionQuads,
    rampSlopeValid: network.ramps.length - badRamps.length,
    ...stats
  };
}

// Accepts either auditGroundNetwork(...) output or constructGroundNetworkSolids(...).stats for O(1) HUD refresh.
export function summarizeNetworkForHud(network, audit) {
  const deg = audit.junctionDegreeCounts || audit.junctionsByDegree || {};
  const degText = Object.keys(deg).sort((a, b) => Number(a) - Number(b)).map(k => `${deg[k]}×${k}-way`).join(" · ");
  return {
    roads: network.streets.filter(s => !s.terminal).length,
    links: network.links.length,
    junctions: audit.junctionCount,
    junctionBreakdown: degText,
    blocks: network.blocks.length,
    alleys: audit.alleyCount,
    pedRamps: audit.pedRamps,
    vehicleRamps: audit.vehicleRamps,
    lineCracks: audit.lineCracks,
    patterns: new Set(network.blocks.flatMap(b => [b.pavePattern, ...b.lots.map(l => l.apronPattern)])).size,
    lotsPlaced: network.placedLots.length,
    lotsRequested: network.specCount,
    prismCount: audit.prismCount ?? null,
    triangleCount: audit.triangleCount ?? null,
    blastLineCracks: audit.blastLineCracks ?? 0,
    bounds: network.bounds
  };
}

export { generateLineCrackPathsXZ, quantizeVertexKeyXZ, pointInPolygonXZ };
