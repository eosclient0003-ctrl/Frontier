// ============================================================================================================================================
//                                                        PLANARPOLYGONPARTITION.MJS
// ============================================================================================================================================
// 🧩 Exact XZ convex/concave N-gon partitioning, obstacle subtraction, polyline crack channels, cell clipping, and vertex welding
// 📝 Coordinates are [x, z] in metres; signedAreaXZ > 0 denotes counter-clockwise winding in the (x, z) plane.

export const PLANAR_EPS = 1e-7;
export const AREA_EPS = 1e-5;

export function cross2D(ax, az, bx, bz) {
  return ax * bz - az * bx;
}

export function signedAreaXZ(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum * 0.5;
}

export function polygonBoundsXZ(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  return { minX, maxX, minZ, maxZ, sx: maxX - minX, sz: maxZ - minZ, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5 };
}

export function polygonCentroidXZ(pts) {
  const area = signedAreaXZ(pts);
  if (Math.abs(area) < PLANAR_EPS) {
    let cx = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cz += p[1]; }
    return [cx / Math.max(1, pts.length), cz / Math.max(1, pts.length)];
  }
  let cx = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const w = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * w;
    cz += (p[1] + q[1]) * w;
  }
  return [cx / (6 * area), cz / (6 * area)];
}

function distSqXZ(a, b) {
  const dx = a[0] - b[0], dz = a[1] - b[1];
  return dx * dx + dz * dz;
}

// Removes near-duplicate vertices; when keepCollinear is false also drops collinear middle vertices.
export function cleanPolygonXZ(pts, eps = 1e-6, keepCollinear = false) {
  if (!pts || pts.length < 3) return [];
  const out = [];
  for (const p of pts) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (!out.length || distSqXZ(out[out.length - 1], p) > eps * eps) out.push([p[0], p[1]]);
  }
  if (out.length > 1 && distSqXZ(out[0], out[out.length - 1]) <= eps * eps) out.pop();
  if (out.length < 3) return [];
  if (!keepCollinear) {
    let changed = true;
    while (changed && out.length >= 3) {
      changed = false;
      for (let i = 0; i < out.length; i++) {
        const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length];
        const ux = b[0] - a[0], uz = b[1] - a[1];
        const vx = c[0] - b[0], vz = c[1] - b[1];
        const len = Math.hypot(ux, uz) * Math.hypot(vx, vz);
        if (len > eps * eps && Math.abs(cross2D(ux, uz, vx, vz)) <= eps * Math.max(1, Math.sqrt(len)) &&
            ux * vx + uz * vz >= 0) {
          out.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
  }
  if (out.length < 3 || Math.abs(signedAreaXZ(out)) < AREA_EPS) return [];
  return out;
}

export function ensureWindingXZ(pts, ccw = true) {
  const clean = cleanPolygonXZ(pts, 1e-6, true);
  if (clean.length < 3) return [];
  const pos = signedAreaXZ(clean) > 0;
  return pos === ccw ? clean : clean.slice().reverse();
}

export function rectPolygonXZ(x0, x1, z0, z1) {
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

export function transformPolygonXZ(pts, cx, cz, yawRad) {
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  return pts.map(p => [cx + p[0] * c + p[1] * s, cz - p[0] * s + p[1] * c]);
}

export function localPointXZ(wx, wz, cx, cz, yawRad) {
  const dx = wx - cx, dz = wz - cz;
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  return [dx * c - dz * s, dx * s + dz * c];
}

export function verifyConvexXZ(pts, eps = 1e-6) {
  if (!pts || pts.length < 3) return false;
  const area = signedAreaXZ(pts);
  if (Math.abs(area) < AREA_EPS) return false;
  const sgn = area > 0 ? 1 : -1;
  let posTurns = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    if (distSqXZ(a, b) < eps * eps || distSqXZ(b, c) < eps * eps) return false;
    const cr = cross2D(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]) * sgn;
    if (cr < -eps) return false;
    if (cr > eps) posTurns++;
  }
  return posTurns >= 3;
}

export function pointInConvexXZ(px, pz, polyCCW, eps = 1e-7) {
  for (let i = 0; i < polyCCW.length; i++) {
    const a = polyCCW[i], b = polyCCW[(i + 1) % polyCCW.length];
    if (cross2D(b[0] - a[0], b[1] - a[1], px - a[0], pz - a[1]) < -eps) return false;
  }
  return true;
}

export function pointInPolygonXZ(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (pointOnSegmentXZ(px, pz, a, b, 1e-7)) return true;
    if ((a[1] > pz) !== (b[1] > pz)) {
      const xInt = a[0] + ((pz - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      if (px < xInt) inside = !inside;
    }
  }
  return inside;
}

export function pointOnSegmentXZ(px, pz, a, b, eps = 1e-6) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  if (l2 < eps * eps) return distSqXZ([px, pz], a) <= eps * eps;
  const t = ((px - a[0]) * dx + (pz - a[1]) * dz) / l2;
  if (t < -eps || t > 1 + eps) return false;
  const cx = a[0] + dx * t, cz = a[1] + dz * t;
  return Math.hypot(px - cx, pz - cz) <= eps;
}

// Sutherland-Hodgman half-plane clip against directed line a->b.
// keepLeft=true retains cross(b-a, p-a) >= 0; keepLeft=false retains <= 0.
export function clipPolygonHalfPlaneXZ(pts, ax, az, bx, bz, keepLeft) {
  if (!pts || pts.length < 3) return [];
  const dx = bx - ax, dz = bz - az;
  if (Math.hypot(dx, dz) < PLANAR_EPS) return [];
  const side = (p) => cross2D(dx, dz, p[0] - ax, p[1] - az) * (keepLeft ? 1 : -1);
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const sp = side(p), sq = side(q);
    const inP = sp >= -PLANAR_EPS, inQ = sq >= -PLANAR_EPS;
    if (inP) out.push([p[0], p[1]]);
    if (inP !== inQ) {
      const denom = sp - sq;
      const t = Math.abs(denom) > 1e-14 ? sp / denom : 0.5;
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return cleanPolygonXZ(out, 1e-6, true);
}

// Exact convex ∩ convex intersection (CCW output).
export function intersectConvexXZ(subject, clipConvex) {
  let cur = ensureWindingXZ(subject, true);
  const clip = ensureWindingXZ(clipConvex, true);
  if (cur.length < 3 || clip.length < 3) return [];
  const sb = polygonBoundsXZ(cur), cb = polygonBoundsXZ(clip);
  if (sb.minX > cb.maxX + PLANAR_EPS || sb.maxX < cb.minX - PLANAR_EPS ||
      sb.minZ > cb.maxZ + PLANAR_EPS || sb.maxZ < cb.minZ - PLANAR_EPS) return [];
  for (let i = 0; i < clip.length && cur.length >= 3; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    cur = clipPolygonHalfPlaneXZ(cur, a[0], a[1], b[0], b[1], true);
  }
  cur = cleanPolygonXZ(cur, 1e-6, false);
  return cur.length >= 3 ? ensureWindingXZ(cur, true) : [];
}

// Exact convex \ convex difference: partitions subject along each CCW obstacle half-plane.
// Every returned piece is convex, pairwise non-overlapping, and strictly outside the obstacle interior.
export function subtractConvexObstacleXZ(subject, obstacle) {
  const sub = ensureWindingXZ(subject, true);
  const obs = ensureWindingXZ(obstacle, true);
  if (sub.length < 3) return [];
  if (obs.length < 3) return [sub];
  const sb = polygonBoundsXZ(sub), ob = polygonBoundsXZ(obs);
  if (ob.minX >= sb.maxX - PLANAR_EPS || ob.maxX <= sb.minX + PLANAR_EPS ||
      ob.minZ >= sb.maxZ - PLANAR_EPS || ob.maxZ <= sb.minZ + PLANAR_EPS) return [sub];

  let inner = sub;
  const leftovers = [];
  for (let i = 0; i < obs.length && inner.length >= 3; i++) {
    const a = obs[i], b = obs[(i + 1) % obs.length];
    const outside = cleanPolygonXZ(clipPolygonHalfPlaneXZ(inner, a[0], a[1], b[0], b[1], false), 1e-6, false);
    inner = clipPolygonHalfPlaneXZ(inner, a[0], a[1], b[0], b[1], true);
    if (outside.length >= 3 && Math.abs(signedAreaXZ(outside)) > AREA_EPS) {
      leftovers.push(ensureWindingXZ(outside, true));
    }
  }
  return leftovers;
}

function pointInTriangleXZ(p, a, b, c, eps = 1e-8) {
  const c1 = cross2D(b[0] - a[0], b[1] - a[1], p[0] - a[0], p[1] - a[1]);
  const c2 = cross2D(c[0] - b[0], c[1] - b[1], p[0] - b[0], p[1] - b[1]);
  const c3 = cross2D(a[0] - c[0], a[1] - c[1], p[0] - c[0], p[1] - c[1]);
  return c1 >= -eps && c2 >= -eps && c3 >= -eps;
}

// Ear-clipping triangulation of any simple N-gon (convex or concave, no holes).
export function triangulateSimplePolygonXZ(pts) {
  const poly = ensureWindingXZ(pts, true);
  const n = poly.length;
  if (n < 3) return { poly: [], triangles: [] };
  if (n === 3) return { poly, triangles: [[0, 1, 2]] };

  const idx = Array.from({ length: n }, (_, i) => i);
  const reflex = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
    reflex[i] = cross2D(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]) < -1e-8 ? 1 : 0;
  }

  const triangles = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n + 32) {
    let earFound = false;
    for (let k = 0; k < idx.length; k++) {
      const iPrev = idx[(k + idx.length - 1) % idx.length];
      const iCur = idx[k];
      const iNext = idx[(k + 1) % idx.length];
      const a = poly[iPrev], b = poly[iCur], c = poly[iNext];
      if (cross2D(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]) <= 1e-9) continue;
      let containsReflex = false;
      for (const r of idx) {
        if (!reflex[r] || r === iPrev || r === iCur || r === iNext) continue;
        if (pointInTriangleXZ(poly[r], a, b, c, 1e-9)) { containsReflex = true; break; }
      }
      if (containsReflex) continue;
      triangles.push([iPrev, iCur, iNext]);
      idx.splice(k, 1);
      earFound = true;
      break;
    }
    if (!earFound) {
      // Fallback for near-degenerate numeric corners: clip the convexest available corner.
      let bestK = -1, bestCross = -Infinity;
      for (let k = 0; k < idx.length; k++) {
        const a = poly[idx[(k + idx.length - 1) % idx.length]];
        const b = poly[idx[k]];
        const c = poly[idx[(k + 1) % idx.length]];
        const cr = cross2D(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]);
        if (cr > bestCross) { bestCross = cr; bestK = k; }
      }
      if (bestK < 0 || bestCross <= 1e-12) break;
      triangles.push([idx[(bestK + idx.length - 1) % idx.length], idx[bestK], idx[(bestK + 1) % idx.length]]);
      idx.splice(bestK, 1);
    }
  }
  if (idx.length === 3) triangles.push([idx[0], idx[1], idx[2]]);
  return { poly, triangles };
}

function mergeIndexLoops(loopA, loopB) {
  // Find shared directed diagonal a->b in loopA and b->a in loopB.
  for (let i = 0; i < loopA.length; i++) {
    const a = loopA[i], b = loopA[(i + 1) % loopA.length];
    for (let j = 0; j < loopB.length; j++) {
      if (loopB[j] === b && loopB[(j + 1) % loopB.length] === a) {
        const partA = [];
        for (let k = (i + 1) % loopA.length; ; k = (k + 1) % loopA.length) {
          partA.push(loopA[k]);
          if (loopA[k] === a) break;
        }
        const partB = [];
        for (let k = (j + 1) % loopB.length; ; k = (k + 1) % loopB.length) {
          partB.push(loopB[k]);
          if (loopB[k] === b) break;
        }
        return partA.slice(0, -1).concat(partB.slice(0, -1));
      }
    }
  }
  return null;
}

// Hertel-Mehlhorn convex partition: triangulates any simple N-gon then removes diagonals
// whenever the merged boundary remains strictly convex. Handles concave N-gon obstacles & blocks.
export function convexPartitionXZ(pts) {
  const { poly, triangles } = triangulateSimplePolygonXZ(pts);
  if (poly.length < 3 || !triangles.length) return [];
  const loops = triangles.map(t => t.slice());
  let merged = true;
  while (merged) {
    merged = false;
    outer:
    for (let i = 0; i < loops.length; i++) {
      for (let j = i + 1; j < loops.length; j++) {
        const candLoop = mergeIndexLoops(loops[i], loops[j]);
        if (!candLoop || candLoop.length < 3) continue;
        const seen = new Set(candLoop);
        if (seen.size !== candLoop.length) continue;
        const candPts = cleanPolygonXZ(candLoop.map(k => poly[k]), 1e-7, false);
        if (candPts.length < 3) continue;
        const areaTarget = Math.abs(signedAreaXZ(loops[i].map(k => poly[k]))) + Math.abs(signedAreaXZ(loops[j].map(k => poly[k])));
        if (Math.abs(Math.abs(signedAreaXZ(candPts)) - areaTarget) > 1e-4) continue;
        if (!verifyConvexXZ(candPts, 1e-7)) continue;
        loops[i] = ensureWindingXZ(candPts, true).map(p => {
          let best = 0, bestD = Infinity;
          for (let k = 0; k < poly.length; k++) {
            const d = distSqXZ(poly[k], p);
            if (d < bestD) { bestD = d; best = k; }
          }
          return best;
        });
        loops.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }
  const out = [];
  for (const loop of loops) {
    const p = cleanPolygonXZ(loop.map(k => poly[k]), 1e-6, false);
    if (p.length >= 3 && Math.abs(signedAreaXZ(p)) > AREA_EPS) out.push(ensureWindingXZ(p, true));
  }
  return out;
}

// Subtracts arbitrary simple N-gon obstacles (convex or concave) from arbitrary simple N-gon regions.
export function subtractObstaclesXZ(regions, obstacles) {
  let pieces = [];
  for (const r of regions) {
    if (!r || r.length < 3) continue;
    if (verifyConvexXZ(r, 1e-7)) pieces.push(ensureWindingXZ(r, true));
    else pieces.push(...convexPartitionXZ(r));
  }
  const convexObs = [];
  for (const o of obstacles || []) {
    if (!o || o.length < 3 || Math.abs(signedAreaXZ(o)) < AREA_EPS) continue;
    if (verifyConvexXZ(o, 1e-7)) convexObs.push(ensureWindingXZ(o, true));
    else convexObs.push(...convexPartitionXZ(o));
  }
  for (const obs of convexObs) {
    const next = [];
    for (const p of pieces) next.push(...subtractConvexObstacleXZ(p, obs));
    pieces = next;
    if (!pieces.length) break;
  }
  return pieces;
}

// Clips a pattern cell (quad, domino, hexagon, N-gon) against convex region pieces.
export function clipCellAgainstRegionXZ(cell, convexRegionPieces) {
  const out = [];
  const cellCCW = ensureWindingXZ(cell, true);
  if (cellCCW.length < 3) return out;
  for (const region of convexRegionPieces) {
    const hit = intersectConvexXZ(cellCCW, region);
    if (hit.length >= 3 && Math.abs(signedAreaXZ(hit)) > AREA_EPS) out.push(hit);
  }
  return out;
}

// Guillotine quad subdivision of a convex polygon along its longest axis; preserves convex pieces.
export function subdivideConvexQuadsXZ(pts, maxSpan) {
  const out = [];
  const start = ensureWindingXZ(pts, true);
  if (start.length < 3) return out;
  const walk = (poly, depth) => {
    const b = polygonBoundsXZ(poly);
    if ((b.sx <= maxSpan * 1.05 && b.sz <= maxSpan * 1.05) || depth > 12) { out.push(poly); return; }
    if (b.sx >= b.sz) {
      const mx = b.cx;
      const left = cleanPolygonXZ(clipPolygonHalfPlaneXZ(poly, mx, b.minZ - 1, mx, b.maxZ + 1, true), 1e-6, false);
      const right = cleanPolygonXZ(clipPolygonHalfPlaneXZ(poly, mx, b.minZ - 1, mx, b.maxZ + 1, false), 1e-6, false);
      if (left.length >= 3 && right.length >= 3) { walk(ensureWindingXZ(left, true), depth + 1); walk(ensureWindingXZ(right, true), depth + 1); return; }
    } else {
      const mz = b.cz;
      const low = cleanPolygonXZ(clipPolygonHalfPlaneXZ(poly, b.minX - 1, mz, b.maxX + 1, mz, true), 1e-6, false);
      const high = cleanPolygonXZ(clipPolygonHalfPlaneXZ(poly, b.minX - 1, mz, b.maxX + 1, mz, false), 1e-6, false);
      if (low.length >= 3 && high.length >= 3) { walk(ensureWindingXZ(low, true), depth + 1); walk(ensureWindingXZ(high, true), depth + 1); return; }
    }
    out.push(poly);
  };
  walk(start, 0);
  return out;
}

// Splits any convex junction N-gon into clean quads:
// - N === 4 and convex: keeps the exact single quad [C0, C1, C2, C3].
// - otherwise: centroid + edge midpoints produce N conforming quads [Ci, Mi, G, M(i-1)].
// Returns edge midpoints so incident road arms split across width without T-vertices.
export function constructJunctionQuadPatch(corePts, forceFan = false) {
  const miterPoly = ensureWindingXZ(cleanPolygonXZ(corePts, 1e-6, false), true);
  if (miterPoly.length < 3) return { miterPoly: [], quads: [], midpoints: [], splitArms: false };
  if (miterPoly.length === 4 && !forceFan && verifyConvexXZ(miterPoly, 1e-6)) {
    return { miterPoly, quads: [miterPoly], midpoints: miterPoly.map(() => null), splitArms: false };
  }
  const g = polygonCentroidXZ(miterPoly);
  if (!pointInConvexXZ(g[0], g[1], miterPoly, -1e-7) && !pointInPolygonXZ(g[0], g[1], miterPoly)) {
    const avg = miterPoly.reduce((s, p) => [s[0] + p[0] / miterPoly.length, s[1] + p[1] / miterPoly.length], [0, 0]);
    g[0] = avg[0]; g[1] = avg[1];
  }
  const midpoints = miterPoly.map((p, i) => {
    const q = miterPoly[(i + 1) % miterPoly.length];
    return [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5];
  });
  const quads = [];
  for (let i = 0; i < miterPoly.length; i++) {
    const prevM = midpoints[(i + miterPoly.length - 1) % miterPoly.length];
    const quad = cleanPolygonXZ([miterPoly[i], midpoints[i], g, prevM], 1e-6, false);
    if (quad.length === 4 && verifyConvexXZ(quad, 1e-6)) quads.push(ensureWindingXZ(quad, true));
    else if (quad.length >= 3) {
      // Deeply skewed miter corner: pull centre toward vertex average until every sub-quad is convex.
      quads.length = 0;
      break;
    }
  }
  if (!quads.length) {
    const avg = miterPoly.reduce((s, p) => [s[0] + p[0] / miterPoly.length, s[1] + p[1] / miterPoly.length], [0, 0]);
    for (let blend = 0.35; blend <= 0.95 && !quads.length; blend += 0.15) {
      const gc = [g[0] + (avg[0] - g[0]) * blend, g[1] + (avg[1] - g[1]) * blend];
      for (let i = 0; i < miterPoly.length; i++) {
        const prevM = midpoints[(i + miterPoly.length - 1) % miterPoly.length];
        const quad = cleanPolygonXZ([miterPoly[i], midpoints[i], gc, prevM], 1e-6, false);
        if (quad.length === 4 && verifyConvexXZ(quad, 1e-6)) quads.push(ensureWindingXZ(quad, true));
        else { quads.length = 0; break; }
      }
    }
  }
  return { miterPoly, quads, midpoints, splitArms: true };
}

// Ray from origin o along unit dir d against convex CCW polygon; returns largest forward exit t.
export function rayExitConvexXZ(ox, oz, dx, dz, polyCCW) {
  let tEnter = -Infinity, tExit = Infinity;
  for (let i = 0; i < polyCCW.length; i++) {
    const a = polyCCW[i], b = polyCCW[(i + 1) % polyCCW.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const nx = -ez, nz = ex; // inward normal for CCW in (x, z)
    const denom = nx * dx + nz * dz;
    const num = nx * (ox - a[0]) + nz * (oz - a[1]);
    if (Math.abs(denom) < 1e-12) {
      if (num < -1e-7) return null;
      continue;
    }
    const t = -num / denom;
    if (denom > 0) { if (t > tEnter) tEnter = t; }
    else { if (t < tExit) tExit = t; }
    if (tEnter > tExit + 1e-9) return null;
  }
  return { tEnter, tExit };
}

// Builds convex channel pieces (segment quads + miter bend triangles) around a jagged crack polyline.
export function constructCrackChannelXZ(path, halfGap) {
  if (path.length < 2) return [];
  const n = path.length;
  const dirs = [], norms = [], lens = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = path[i + 1][0] - path[i][0], dz = path[i + 1][1] - path[i][1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return [];
    dirs.push([dx / len, dz / len]);
    norms.push([-dz / len, dx / len]);
    lens.push(len);
  }
  const offsetAt = (i, sgn) => {
    if (i === 0) return [path[0][0] + sgn * norms[0][0] * halfGap, path[0][1] + sgn * norms[0][1] * halfGap];
    if (i === n - 1) {
      const nm = norms[n - 2];
      return [path[i][0] + sgn * nm[0] * halfGap, path[i][1] + sgn * nm[1] * halfGap];
    }
    const n0 = norms[i - 1], n1 = norms[i];
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { mx = n1[0]; mz = n1[1]; } else { mx /= ml; mz /= ml; }
    const scale = Math.min(2.2, 1 / Math.max(0.45, mx * n1[0] + mz * n1[1]));
    return [path[i][0] + sgn * mx * halfGap * scale, path[i][1] + sgn * mz * halfGap * scale];
  };
  const left = [], right = [];
  for (let i = 0; i < n; i++) { left.push(offsetAt(i, 1)); right.push(offsetAt(i, -1)); }

  const pieces = [];
  for (let i = 0; i < n - 1; i++) {
    const quad = cleanPolygonXZ([left[i], left[i + 1], right[i + 1], right[i]], 1e-7, false);
    if (quad.length >= 3 && Math.abs(signedAreaXZ(quad)) > 1e-7) {
      if (verifyConvexXZ(quad, 1e-7)) pieces.push(ensureWindingXZ(quad, true));
      else {
        // Very sharp hairpin: triangulate the quad into two exact triangles.
        pieces.push(ensureWindingXZ([left[i], left[i + 1], right[i + 1]], true));
        pieces.push(ensureWindingXZ([left[i], right[i + 1], right[i]], true));
      }
    }
  }
  for (let i = 1; i < n - 1; i++) {
    const turn = cross2D(dirs[i - 1][0], dirs[i - 1][1], dirs[i][0], dirs[i][1]);
    // Connect previous segment's outer bank endpoint, bend vertex, and miter point.
    const prevOuter = turn > 0
      ? [path[i][0] - norms[i - 1][0] * halfGap, path[i][1] - norms[i - 1][1] * halfGap]
      : [path[i][0] + norms[i - 1][0] * halfGap, path[i][1] + norms[i - 1][1] * halfGap];
    const currOuter = turn > 0 ? right[i] : left[i];
    const wedge = cleanPolygonXZ([prevOuter, path[i], currOuter], 1e-7, false);
    if (wedge.length === 3 && Math.abs(signedAreaXZ(wedge)) > 1e-7) pieces.push(ensureWindingXZ(wedge, true));
  }
  return { pieces, left, right };
}

// Extends a jagged polyline to the convex polygon boundary, subtracts its narrow channel,
// and tags one bank with a downward fault lip plus exact crack-wall segments for dark cut faces.
export function fractureConvexLineCrackXZ(polyPts, path, halfGap = 0.016, faultDrop = 0.012) {
  const poly = ensureWindingXZ(polyPts, true);
  if (poly.length < 3 || path.length < 2) return [{ pts: poly, faultDrop: 0, crackWalls: [] }];
  const b = polygonBoundsXZ(poly);
  const reach = Math.hypot(b.sx, b.sz) * 2 + 4;

  const d0x = path[1][0] - path[0][0], d0z = path[1][1] - path[0][1];
  const l0 = Math.hypot(d0x, d0z) || 1;
  const dn = path[path.length - 1], dp = path[path.length - 2];
  const dNx = dn[0] - dp[0], dNz = dn[1] - dp[1];
  const lN = Math.hypot(dNx, dNz) || 1;

  const start = [path[0][0] - (d0x / l0) * reach, path[0][1] - (d0z / l0) * reach];
  const end = [dn[0] + (dNx / lN) * reach, dn[1] + (dNz / lN) * reach];
  const extPath = [start, ...path.map(p => [p[0], p[1]]), end];

  const channel = constructCrackChannelXZ(extPath, halfGap);
  if (!channel.pieces.length) return [{ pts: poly, faultDrop: 0, crackWalls: [] }];
  const clippedChannel = [];
  for (const cp of channel.pieces) {
    const hit = intersectConvexXZ(cp, poly);
    if (hit.length >= 3 && Math.abs(signedAreaXZ(hit)) > 1e-6) clippedChannel.push(hit);
  }
  if (!clippedChannel.length) return [{ pts: poly, faultDrop: 0, crackWalls: [] }];

  const banks = subtractObstaclesXZ([poly], clippedChannel);
  const walls = [];
  for (let i = 0; i < channel.left.length - 1; i++) {
    walls.push([channel.left[i], channel.left[i + 1]]);
    walls.push([channel.right[i], channel.right[i + 1]]);
  }

  return banks.map(bank => {
    const c = polygonCentroidXZ(bank);
    let angSum = 0;
    for (let i = 0; i < extPath.length - 1; i++) {
      const ux = extPath[i][0] - c[0], uz = extPath[i][1] - c[1];
      const vx = extPath[i + 1][0] - c[0], vz = extPath[i + 1][1] - c[1];
      angSum += Math.atan2(cross2D(ux, uz, vx, vz), ux * vx + uz * vz);
    }
    return {
      pts: bank,
      faultDrop: angSum < 0 ? -Math.abs(faultDrop) : 0,
      crackWalls: walls
    };
  });
}

export function quantizeVertexKeyXZ(p, grid = 1e-4) {
  return `${Math.round(p[0] / grid)},${Math.round(p[1] / grid)}`;
}

// Counts conforming / T-vertex / open-boundary edge incidence across polygon cells after welding.
export function auditPolygonEdgeWeldingXZ(polys, grid = 1e-4, tol = 2e-3) {
  const edges = [];
  const pointOnOther = (p, a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-12) return false;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2;
    if (t <= tol || t >= 1 - tol) return false;
    return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t)) <= tol;
  };
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      edges.push({ a, b, ka: quantizeVertexKeyXZ(a, grid), kb: quantizeVertexKeyXZ(b, grid) });
    }
  }
  const buckets = new Map();
  const bucketKey = (p) => `${Math.floor(p[0] / 0.5)},${Math.floor(p[1] / 0.5)}`;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const k = bucketKey([(e.a[0] + e.b[0]) * 0.5, (e.a[1] + e.b[1]) * 0.5]);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(i);
  }
  let exactPairs = 0, tVertices = 0, boundaryEdges = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const mx = (e.a[0] + e.b[0]) * 0.5, mz = (e.a[1] + e.b[1]) * 0.5;
    let paired = false;
    for (let ox = -1; ox <= 1 && !paired; ox++) {
      for (let oz = -1; oz <= 1 && !paired; oz++) {
        const cand = buckets.get(`${Math.floor(mx / 0.5) + ox},${Math.floor(mz / 0.5) + oz}`) || [];
        for (const j of cand) {
          if (j === i) continue;
          const f = edges[j];
          if ((e.ka === f.kb && e.kb === f.ka) ||
              (distSqXZ(e.a, f.b) <= tol * tol && distSqXZ(e.b, f.a) <= tol * tol)) { paired = true; exactPairs++; break; }
          if ((pointOnOther(e.a, f.a, f.b) && pointOnOther(e.b, f.a, f.b)) ||
              (pointOnOther(f.a, e.a, e.b) && pointOnOther(f.b, e.a, e.b))) { tVertices++; }
        }
      }
    }
    if (!paired) boundaryEdges++;
  }
  return { edgeCount: edges.length, exactPairs: exactPairs >> 1, tVertices: tVertices >> 1, boundaryEdges };
}
