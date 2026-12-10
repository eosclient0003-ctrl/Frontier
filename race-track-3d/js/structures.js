// Structures: grandstand, paddock, hexagon stadium, arrow islands, bridge, details.
import * as THREE from 'three';
import { buildRibbon, buildDisc, buildPatch, catPath, segmentBox, pointInPoly } from './builders.js';

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
};

/* ------------------------------------------------------ GRANDSTAND */
export function buildGrandstand(group, M) {
  const g = new THREE.Group();
  const x0 = -38, x1 = 35, len = x1 - x0, cx = (x0 + x1) / 2;
  // raked seating steps facing the track (south)
  for (let i = 0; i < 7; i++) {
    const h = 0.35 * (i + 1);
    const z = -30.6 - i * 0.72 - 0.36;
    g.add(box(len, h, 0.72, M.seat, cx, 5 + h / 2, z));
  }
  // arched white canopy modules with gaps (matches the reference's scalloped roof)
  const roofGeo = new THREE.CylinderGeometry(4.3, 4.3, 3.5, 20, 1, true, -Math.PI / 2, Math.PI);
  roofGeo.rotateZ(Math.PI / 2);
  const colGeo = new THREE.BoxGeometry(0.22, 2.3, 0.22);
  for (let x = x0 + 1.2; x <= x1 - 1.2; x += 4.1) {
    const roof = new THREE.Mesh(roofGeo, M.canopy);
    roof.position.set(x, 7.0, -33.6);   // pulled north so the runoff stripes stay visible
    roof.castShadow = true;
    g.add(roof);
    for (const dz of [-2.3, 2.1]) {
      const col = new THREE.Mesh(colGeo, M.metal);
      col.position.set(x, 6.15, -33.6 + dz);
      col.castShadow = true;
      g.add(col);
    }
  }
  group.add(g);
}

/* ------------------------------------------------- PADDOCK BUILDINGS */
export function buildPaddock(group, M) {
  const g = new THREE.Group();
  // long row of white service buildings between track and island edge (with a gateway gap)
  const rowCols = ['#e9eaec', '#d7dbde', '#c3c9ce', '#b9c2c8', '#dfe3e6'];
  let i = 0;
  for (let x = -33; x <= 18.5; x += 3.05, i++) {
    if (x > -9 && x < -2.5) continue; // gateway for the return lane
    const h = 1.3 + ((i * 37) % 5) * 0.24;
    const mat = new THREE.MeshStandardMaterial({ color: rowCols[i % rowCols.length], roughness: 0.75 });
    g.add(box(2.7, h, 2.4, mat, x, 5 + h / 2, -17.1));
    if (i % 3 === 0) g.add(box(1.4, 0.28, 1.2, M.metalDark, x, 5 + h + 0.14, -17.1));
  }
  // main exhibition hall
  g.add(box(12, 4.2, 8, M.bldgWhite, 1.8, 7.1, -10.5));
  for (let rx = -4.8; rx <= 4.8; rx += 2.4) g.add(box(0.45, 0.32, 8.1, M.bldgGrey, 1.8 + rx, 9.35, -10.5));
  g.add(box(2.2, 2.6, 0.3, M.metalDark, 1.8, 6.4, -6.4)); // big door
  // block buildings inside the paddock loop
  g.add(box(6, 3.2, 6, M.bldgWhite, 11.8, 6.6, -11));
  g.add(box(1.6, 0.5, 1.6, M.metalDark, 10.4, 8.45, -12.2));
  g.add(box(6.5, 3.6, 8, M.bldgGrey, 12, 6.8, -2));
  g.add(box(2.4, 0.4, 1.4, M.metalDark, 13, 8.8, 0.5));
  g.add(box(6, 3, 8, M.bldgWhite, -0.2, 6.5, -2));
  g.add(box(5, 2.6, 5, M.bldgGrey, 0, 6.3, 4));
  // courtyard paving accent
  g.add(box(3.4, 0.06, 3.4, M.paving, -3.6, 5.04, 4.6));
  group.add(g);
}

/* ---------------------------------------------------- HEXAGON STADIUM */
export function buildHexStadium(group, M) {
  const g = new THREE.Group();
  const cx = 29.3, cz = -4.2;
  // inner paved ring
  const ring = buildDisc(3.6, { y: 5.05, material: M.paving, segments: 6 });
  ring.position.set(cx, 5.05, cz);
  g.add(ring);
  // tiered hexagonal roof (olive/gold like the reference)
  const tiers = [
    { r: 3.0, h: 2.4, y: 6.2, c: '#8d8778' },
    { r: 3.6, h: 0.5, y: 7.65, c: '#9a8a46' },
    { r: 2.6, h: 0.7, y: 8.2, c: '#6e6234' },
    { r: 1.6, h: 0.5, y: 8.8, c: '#4c4526' },
  ];
  for (const t of tiers) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(t.r, t.r, t.h, 6),
      new THREE.MeshStandardMaterial({ color: t.c, roughness: 0.6, metalness: 0.15 })
    );
    m.position.set(cx, t.y, cz);
    m.rotation.y = Math.PI / 6;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  // small trees dotted around the hex plaza
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.add(tree(cx + Math.cos(a) * 4.6, cz + Math.sin(a) * 4.6, M, 0.55));
  }
  group.add(g);
}

/* ------------------------------------------------------- TREES etc. */
export function tree(x, z, M, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * s, 0.13 * s, 0.7 * s, 6), M.trunk);
  trunk.position.y = 5 + 0.35 * s;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.62 * s, 10, 8), M.leaf);
  crown.position.y = 5 + 0.95 * s;
  crown.scale.y = 0.85;
  crown.castShadow = true;
  g.add(trunk, crown);
  g.position.set(x, 0, z);
  return g;
}

export function buildCourtyardTrees(group, M) {
  const spots = [
    [-3.5, 3.5, 0.9], [-3.8, 6.2, 0.7], [3.6, 6.4, 0.8], [6.6, 6.2, 0.7],
    [-4.4, -3.2, 0.75], [10.6, 6.4, 0.7], [13.6, 5.6, 0.6], [-4.6, 1.2, 0.65],
  ];
  for (const [x, z, s] of spots) group.add(tree(x, z, M, s));
}

/* --------------------------------------------------- ARROW ISLANDS */
export function triOutline(cx) {
  return [
    [cx - 7.5, 13.5], [cx + 7.5, 13.5], [cx + 7.5, 19.0],
    [cx + 0.9, 37.0], [cx + 0.9, 41.5],
    [cx - 0.9, 41.5], [cx - 0.9, 37.0], [cx - 7.5, 19.0],
  ];
}

export function buildArrowIsland(group, M, cx) {
  const g = new THREE.Group();
  const gz = 22.0; // garden heart (north half where the island is widest)
  // garden heart
  const garden = buildDisc(2.4, { y: 5.09, material: M.garden });
  garden.position.set(cx, 5.09, gz);
  g.add(garden);
  // little white pavilion with pyramid roof
  g.add(box(1.3, 1.0, 1.3, M.bldgWhite, cx, 5.59, gz));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.7, 4), M.roofDark);
  roof.position.set(cx, 6.44, gz);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);
  // trees around the garden
  const ts = [[-1.3, -0.9], [1.3, -1.0], [-1.1, 1.3], [1.2, 1.2], [0, -1.7]];
  for (const [dx, dz] of ts) g.add(tree(cx + dx, gz + dz, M, 0.55));
  group.add(g);
}

export function arrowLoop(cx) {
  return [
    [cx + 0.0, 16.1], [cx + 2.7, 20.0], [cx + 2.7, 25.0], [cx + 1.3, 27.8],
    [cx + 0.0, 28.8], [cx - 1.3, 27.8], [cx - 2.7, 25.0], [cx - 2.7, 20.0],
  ];
}

/* --------------------------------------------------------- BRIDGE */
export function buildBridge(group, M) {
  const g = new THREE.Group();
  // deck from island edge heading east
  g.add(box(7.4, 1.0, 4.2, M.deck, 47.0, 4.54, -0.6));
  g.add(box(7.4, 0.55, 0.22, M.rail, 47.0, 5.3, -2.6));
  g.add(box(7.4, 0.55, 0.22, M.rail, 47.0, 5.3, 1.4));
  for (const px of [45.2, 48.6]) {
    g.add(box(0.7, 7.5, 0.7, M.pier, px, 0.75, -0.6));
  }
  group.add(g);
}

/* ------------------------------------- CAUSEWAYS (spine + walkways) */
export function buildCauseway(group, M, pts, { width = 4.5, deckY = 4.54, walk = false, isLand }) {
  const g = new THREE.Group();
  const path = catPath(pts, { segs: Math.max(24, pts.length * 14), y: 0 });
  const deckW = walk ? 1.7 : width + 1.1;
  const deckH = walk ? 0.5 : 1.0;
  const deckTop = walk ? 2.9 : 5.04;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const seg = segmentBox(a.x, a.z, b.x, b.z, {
      width: deckW, height: deckH, y: deckTop - deckH / 2, material: M.deck,
    });
    if (seg) g.add(seg);
    // pillars only where the span is over open water
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (!isLand(mx, mz) && len > 1.4) {
      const pierH = walk ? 4.6 : 7.2;
      const pierY = (walk ? 2.65 : 4.05) - pierH / 2;
      const pier = box(walk ? 0.4 : 0.7, pierH, walk ? 0.4 : 0.7, M.pier, mx, pierY, mz);
      g.add(pier);
    }
  }
  group.add(g);
  return g;
}

/* --------------------------------------------- GANTRY / S/F / GRID */
export function buildStartFinish(group, M, checkerMat) {
  const g = new THREE.Group();
  const x = 31.8, z = -24.2;
  // checker paint
  const chk = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 2.4), checkerMat);
  chk.rotation.x = -Math.PI / 2;
  chk.position.set(x, 5.19, z);
  g.add(chk);
  // grid slots (staggered two columns behind the line)
  for (let i = 0; i < 8; i++) {
    const gx = x - 2.6 - i * 1.9;
    g.add(box(1.7, 0.05, 0.55, M.paint, gx, 5.19, z - 2.9));
    g.add(box(1.7, 0.05, 0.55, M.paint, gx, 5.19, z + 2.9));
  }
  // gantry over the line
  g.add(box(0.35, 4.2, 0.35, M.metalDark, x, 7.1, z - 3.5));
  g.add(box(0.35, 4.2, 0.35, M.metalDark, x, 7.1, z + 3.5));
  g.add(box(0.5, 0.9, 7.4, M.metalDark, x, 9.3, z));
  g.add(box(0.18, 1.0, 4.6, M.banner, x, 8.3, z));
  group.add(g);
}

/* ---------------------------------------- OFFSHORE DETAILS */
export function buildOffshore(group, M) {
  const g = new THREE.Group();
  // three floating storage tanks off the north-east corner
  const tanks = [[31.5, -37.6], [34.8, -37.9], [38.1, -37.4]];
  for (const [x, z] of tanks) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(1.55, 18, 14), M.white);
    s.position.set(x, 0.35, z);
    s.castShadow = true;
    g.add(s);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.1, 8, 24), M.red);
    band.rotation.x = Math.PI / 2;
    band.position.set(x, 0.55, z);
    g.add(band);
  }
  // thin service walkway linking tanks to the island
  g.add(box(0.9, 0.28, 3.4, M.deck, 34.8, 1.5, -36.1));
  g.add(box(0.35, 2.6, 0.35, M.pier, 34.8, 0.2, -36.1));
  // two concrete sea platforms with radar domes (south-west)
  const plats = [[-27.7, 4.5, 2.4], [-25.3, 2.0, 2.2], [-29.7, 7.2, 1.8]];
  for (const [x, z, r] of plats) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 4, 24), M.cliff);
    cyl.position.set(x, 0.5, z);
    cyl.castShadow = true; cyl.receiveShadow = true;
    g.add(cyl);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.3, 24), M.paving);
    cap.position.set(x, 2.45, z);
    cap.receiveShadow = true;
    g.add(cap);
    // white domes
    const d1 = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.white);
    d1.position.set(x - r * 0.3, 2.6, z - r * 0.25);
    d1.castShadow = true;
    g.add(d1);
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.white);
    d2.position.set(x + r * 0.4, 2.6, z + r * 0.3);
    d2.castShadow = true;
    g.add(d2);
    g.add(box(0.7, 0.9, 0.7, M.metalDark, x, 3.0, z));
  }
  // red navigation buoys around the arrow islands
  const buoys = [[-44.5, 40.5], [-35.5, 43.0], [-9.5, 41.5], [1.5, 43.2], [50.5, 6.5]];
  for (const [x, z] of buoys) {
    const b = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 10), M.red);
    b.position.set(x, 0.3, z);
    b.castShadow = true;
    g.add(b);
  }
  // comms masts on the island
  for (const [x, z] of [[-36.5, -13.2], [20.5, -13.6]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 8), M.white);
    mast.position.set(x, 8.5, z);
    mast.castShadow = true;
    g.add(mast);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), M.red);
    tip.position.set(x, 12.1, z);
    g.add(tip);
  }
  group.add(g);
}

/* ------------------------------------------------ FOAM RINGS */
export function buildFoamRing(group, outline, foamMat, { width = 3.4, y = 0.16, offset = 1.3 } = {}) {
  const outer = /* simple outward offset via bisector */ (() => {
    const n = outline.length, out = [];
    for (let i = 0; i < n; i++) {
      const p = outline[i], a = outline[(i - 1 + n) % n], b = outline[(i + 1) % n];
      let n1x = p[0] - a[0], n1z = p[1] - a[1];
      let n2x = b[0] - p[0], n2z = b[1] - p[1];
      const l1 = Math.hypot(n1x, n1z) || 1, l2 = Math.hypot(n2x, n2z) || 1;
      n1x /= l1; n1z /= l1; n2x /= l2; n2z /= l2;
      const cross = n1x * n2z - n1z * n2x;
      const s = cross > 0 ? 1 : -1;
      let bx = -(n1z + n2z) * s, bz = (n1x + n2x) * s;
      const bl = Math.hypot(bx, bz) || 1;
      out.push([p[0] + (bx / bl) * offset, p[1] + (bz / bl) * offset]);
    }
    return out;
  })();
  const pts = catPath(outer, { closed: true, segs: outer.length * 8, y });
  const ring = buildRibbon(pts, { width, camber: 0, uvRepeat: 4, closed: true, material: foamMat });
  ring.renderOrder = 2;
  group.add(ring);
}

export { pointInPoly };
