// Geometry builders: smooth path sampling, road ribbons, island extrusions, discs…
import * as THREE from 'three';

/** Sample a Catmull-Rom curve through [x,z] pairs (optionally with y). Returns Vector3[]. */
export function catPath(pts, { closed = false, segs = 400, y = null } = {}) {
  const v = pts.map(p => new THREE.Vector3(p[0], p.length > 2 ? p[2] : (y ?? 0), p[1]));
  const curve = new THREE.CatmullRomCurve3(v, closed, 'centripetal', 0.5);
  const out = curve.getPoints(segs);
  if (closed && out.length > 1 && out[0].distanceTo(out[out.length - 1]) < 1e-4) out.pop();
  return out;
}

/**
 * Build a flat road ribbon along a polyline of Vector3.
 * 3 vertices per cross-section (left, centre+camber, right) so the track has crown camber.
 */
export function buildRibbon(points, {
  width = 5, camber = 0.1, uvRepeat = 6, closed = false, material,
} = {}) {
  const n = points.length;
  const hw = width / 2;
  const pos = new Float32Array(n * 3 * 3);
  const uv = new Float32Array(n * 3 * 2);
  const idx = [];
  const uArr = new Float32Array(n);
  for (let i = 1; i < n; i++) uArr[i] = uArr[i - 1] + points[i].distanceTo(points[i - 1]);

  for (let i = 0; i < n; i++) {
    const p = points[i];
    const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x, tz = next.z - prev.z;
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    const o = i * 3;
    pos[o * 3 + 0] = p.x + nx * hw; pos[o * 3 + 1] = p.y;               pos[o * 3 + 2] = p.z + nz * hw;
    pos[o * 3 + 3] = p.x;          pos[o * 3 + 4] = p.y + camber;       pos[o * 3 + 5] = p.z;
    pos[o * 3 + 6] = p.x - nx * hw; pos[o * 3 + 7] = p.y;               pos[o * 3 + 8] = p.z - nz * hw;
    const u = uArr[i] / uvRepeat;
    uv[o * 2 + 0] = u; uv[o * 2 + 1] = 0;
    uv[o * 2 + 2] = u; uv[o * 2 + 3] = 0.5;
    uv[o * 2 + 4] = u; uv[o * 2 + 5] = 1;
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = i * 3, b = ((i + 1) % n) * 3;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
    idx.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Extrude a flat island from world-space [x,z] outline points. materialIndex 0=top, 1=cliff. */
export function buildIsland(outline, { topY = 5, depth = 10, topMat, sideMat }) {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], -p[1])));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2);          // shape plane -> XZ, extrusion -> +Y
  geo.translate(0, topY - depth, 0);  // top cap lands exactly on topY
  const mesh = new THREE.Mesh(geo, [topMat, sideMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Flat disc (filler patch / garden) lying at height y. */
export function buildDisc(radius, { y = 5.04, material, segments = 48 } = {}) {
  const g = new THREE.CircleGeometry(radius, segments);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** Flat polygon patch from world [x,z] points. */
export function buildPatch(points, { y = 5.04, material } = {}) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** Point-in-polygon test on [x,z] outline. */
export function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > pt[1]) !== (zj > pt[1]) &&
        pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Offset a closed polygon outward by d along vertex angle bisectors. */
export function offsetPolygon(poly, d) {
  const n = poly.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i], a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n];
    let n1x = p[0] - a[0], n1z = p[1] - a[1];
    let n2x = b[0] - p[0], n2z = b[1] - p[1];
    const l1 = Math.hypot(n1x, n1z) || 1, l2 = Math.hypot(n2x, n2z) || 1;
    n1x /= l1; n1z /= l1; n2x /= l2; n2z /= l2;
    // outward normal of CCW/CW polygon — flip by sign of cross
    const cross = n1x * n2z - n1z * n2x;
    const s = cross > 0 ? 1 : -1;
    let bx = -(n1z + n2z) * s, bz = (n1x + n2x) * s;
    const bl = Math.hypot(bx, bz) || 1;
    bx /= bl; bz /= bl;
    out.push([p[0] + bx * d, p[1] + bz * d]);
  }
  return out;
}

/** A solid box segment oriented along a 2D direction (for causeway decks). */
export function segmentBox(ax, az, bx, bz, { width, height, y, material }) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) return null;
  const g = new THREE.BoxGeometry(len + 0.25, height, width);
  const m = new THREE.Mesh(g, material);
  m.position.set((ax + bx) / 2, y, (az + bz) / 2);
  m.rotation.y = Math.atan2(-dz, dx);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
