import * as THREE from "three";

export const v3 = (v) => new THREE.Vector3(v[0], v[1], v[2]);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

export function random(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, z) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

export function noise(x, y, z = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const mix = THREE.MathUtils.lerp;
  return mix(
    mix(
      mix(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx),
      mix(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx),
      fy
    ),
    mix(
      mix(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx),
      mix(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx),
      fy
    ),
    fz
  );
}

/**
 * Self-contained BufferGeometry merger (compatible with any Three.js build).
 */
export function mergeGeometries(geometries) {
  if (!geometries || geometries.length === 0) return null;
  const attrs = Object.keys(geometries[0].attributes).filter(name =>
    geometries.every(g => g.attributes[name])
  );
  const arrays = {};
  for (const name of attrs) arrays[name] = [];
  const indices = [];
  let vertexOffset = 0;

  for (const g of geometries) {
    for (const name of attrs) {
      const attr = g.attributes[name];
      if (!attr) return null;
      const arr = attr.array;
      for (let i = 0; i < arr.length; i++) arrays[name].push(arr[i]);
    }
    const count = g.attributes.position.count;
    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) indices.push(idx[i] + vertexOffset);
    } else {
      for (let i = 0; i < count; i++) indices.push(i + vertexOffset);
    }
    vertexOffset += count;
  }

  const out = new THREE.BufferGeometry();
  for (const name of attrs) {
    const itemSize = geometries[0].attributes[name].itemSize;
    out.setAttribute(name, new THREE.Float32BufferAttribute(arrays[name], itemSize));
  }
  out.setIndex(indices);
  return out;
}

export function surfaceGeometry(surface, rings = 56, sides = 64) {
  const positions = [], uvs = [], colors = [], indices = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    for (let j = 0; j <= sides; j++) {
      const v = j / sides;
      const p = surface(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push(v * 2, u * 2);
      const n = noise(p.x * 15 + 1, p.y * 15, p.z * 15) * 0.11 + noise(p.x * 5, p.y * 5, p.z * 5) * 0.10;
      const shade = 0.78 + n;
      colors.push(shade * 1.02, shade, shade * 0.96);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  for (const end of [0, rings]) {
    const center = new THREE.Vector3();
    for (let j = 0; j < sides; j++) center.add(surface(end / rings, j / sides));
    center.divideScalar(sides);
    const ci = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, end / rings);
    colors.push(0.85, 0.84, 0.81);
    for (let j = 0; j < sides; j++) {
      const a = end * (sides + 1) + j;
      if (end === 0) indices.push(ci, a + 1, a);
      else indices.push(ci, a, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function profile(values, t) {
  const p = clamp(t) * (values.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = values[Math.max(0, i - 1)];
  const b = values[i];
  const c = values[Math.min(values.length - 1, i + 1)];
  const d = values[Math.min(values.length - 1, i + 2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

export function shellSurface(o) {
  return (u, v) => {
    const angle = v * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
    const p = o.square ?? 1;
    const w = Math.max(0.002, profile(o.widths, u));
    const h = Math.max(0.002, profile(o.heights, u));
    let x = Math.sign(c) * Math.pow(Math.abs(c), p) * w;
    let y = Math.sign(s) * Math.pow(Math.abs(s), p) * h;
    const z = u * o.length;
    const grain = (noise(x * 55 + (o.seed ?? 0), y * 55, z * 55) - 0.5) * (o.detail ?? 0.006);
    const ripples = (noise(x * 11, y * 11, z * 11) - 0.5) * (o.detail ?? 0.006) * 0.4;
    const ends = Math.sin(Math.PI * u) ** 0.3;
    x += c * (grain + ripples) * ends;
    y += s * (grain + ripples) * ends;
    if (s > 0) y -= (o.groove ?? 0) * Math.exp(-x * x / 0.007) * Math.sin(Math.PI * u);
    y += profile(o.centerY ?? [0, 0], u);
    x += profile(o.centerX ?? [0, 0], u);
    return new THREE.Vector3(x, y, z);
  };
}

export function mesh(parent, name, g, material, position = [0, 0, 0]) {
  const m = new THREE.Mesh(g, material);
  m.name = name;
  m.position.set(position[0], position[1], position[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function ellipsoid(parent, name, pos, scale, material, detail = 20) {
  const g = new THREE.SphereGeometry(1, detail, Math.max(8, Math.round(detail * 0.7)));
  g.scale(scale[0], scale[1], scale[2]);
  return mesh(parent, name, g, material, pos);
}

export function sweep(points, radii, flatten = 1, sides = 10, steps = 28) {
  const curve = new THREE.CatmullRomCurve3(points.map(v3));
  const frames = curve.computeFrenetFrames(steps, false);
  return surfaceGeometry((u, v) => {
    const fi = Math.min(steps, Math.round(u * steps));
    const a = 2 * Math.PI * v;
    const r = Math.max(0.0007, profile(radii, u));
    return curve.getPoint(u)
      .addScaledVector(frames.normals[fi], Math.cos(a) * r)
      .addScaledVector(frames.binormals[fi], Math.sin(a) * r * flatten);
  }, steps, sides);
}

const unitGrain = new THREE.SphereGeometry(1, 7, 5);
export function scatterDetails(parent, surface, material, hairMaterial, options) {
  const rand = random(options.seed);
  const grains = [], hairs = [];
  const quat = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const getPoint = () => {
    const u = 0.06 + rand() * 0.88;
    const v = options.dorsalOnly ? 0.035 + rand() * 0.43 : rand();
    const p = surface(u, v);
    const a = surface(Math.min(0.999, u + 0.001), v).sub(p);
    const b = surface(u, v + 0.001).sub(p);
    const n = b.cross(a).normalize();
    return { p, n };
  };
  for (let i = 0; i < options.grains; i++) {
    const { p, n } = getPoint();
    const size = (options.size ?? 0.013) * (0.6 + rand() * 0.8);
    quat.setFromUnitVectors(up, n);
    matrix.compose(p.addScaledVector(n, -0.002), quat, new THREE.Vector3(size, size * 0.48, size));
    grains.push(unitGrain.clone().applyMatrix4(matrix));
  }
  for (let i = 0; i < options.hairs; i++) {
    const { p, n } = getPoint();
    const len = (options.hairLength ?? 0.1) * (0.45 + rand() * 0.7);
    const dir = n.clone().add(new THREE.Vector3((rand() - 0.5) * 0.5, 0.16, -0.45)).normalize();
    const mid = p.clone().addScaledVector(dir, len * 0.6);
    const tip = p.clone().addScaledVector(dir, len).addScaledVector(n, 0.016);
    hairs.push(sweep([[p.x, p.y, p.z], [mid.x, mid.y, mid.z], [tip.x, tip.y, tip.z]], [0.0024, 0.0016, 0.0003], 1, 4, 3));
  }
  if (grains.length) {
    mesh(parent, "Cuticular_granulation", mergeGeometries(grains), material);
    grains.forEach(g => g.dispose());
  }
  if (hairs.length) {
    mesh(parent, "Sensory_setae", mergeGeometries(hairs), hairMaterial);
    hairs.forEach(g => g.dispose());
  }
}

export function consolidate(root) {
  const groups = [];
  root.traverse(o => { if (o instanceof THREE.Group) groups.push(o); });
  for (const g of groups) {
    const batches = new Map();
    for (const child of g.children) {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
      const list = batches.get(child.material) ?? [];
      list.push(child);
      batches.set(child.material, list);
    }
    for (const [mat, list] of batches) {
      if (list.length < 2) continue;
      const hasColors = list.every(m => m.geometry.hasAttribute("color"));
      const geometries = list.map(m => {
        m.updateMatrix();
        const geom = m.geometry.clone().applyMatrix4(m.matrix);
        if (!geom.index) {
          const inds = Array.from({ length: geom.getAttribute("position").count }, (_, i) => i);
          geom.setIndex(inds);
        }
        if (!hasColors) geom.deleteAttribute("color");
        return geom;
      });
      const combined = mergeGeometries(geometries);
      if (combined) {
        for (const item of list) { g.remove(item); item.geometry.dispose(); }
        mesh(g, `${g.name}_surface`, combined, mat);
      }
      geometries.forEach(geom => geom.dispose());
    }
  }
}

function surfaceNormal(surface, u, v) {
  const du = surface(Math.min(1, u + 0.0005), v).sub(surface(Math.max(0, u - 0.0005), v));
  const dv = surface(u, Math.min(1, v + 0.0005)).sub(surface(u, Math.max(0, v - 0.0005)));
  return dv.cross(du).normalize();
}

export function solidPlate(surface, rows = 28, cols = 64, thickness = 0.024, ventral = false) {
  const pos = [], uv = [], color = [], index = [];
  const stride = cols + 1, layerSize = (rows + 1) * stride;
  for (let layer = 0; layer < 2; layer++) {
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const u = row / rows, v = col / cols, p = surface(u, v);
        if (layer) p.addScaledVector(surfaceNormal(surface, u, v), ventral ? thickness : -thickness);
        pos.push(p.x, p.y, p.z);
        uv.push(p.x * 1.8, p.z * 1.8);
        const edge = Math.pow(Math.abs(2 * v - 1), 5);
        const grain = noise(p.x * 13 + 4, p.z * 27, p.y * 17);
        const shade = layer ? 0.55 : 0.86 + 0.11 * grain - 0.07 * edge;
        color.push(clamp(shade + edge * 0.045), clamp(shade - edge * 0.012), clamp(shade * 0.92 - edge * 0.03));
      }
    }
  }
  const tri = (a, b, c) => (ventral ? index.push(a, c, b) : index.push(a, b, c));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = row * stride + col, b = a + stride;
      tri(a, a + 1, b);
      tri(a + 1, b + 1, b);
      tri(a + layerSize, b + layerSize, a + 1 + layerSize);
      tri(a + 1 + layerSize, b + layerSize, b + 1 + layerSize);
    }
  }
  const edge = (a, b) => { tri(a, a + layerSize, b); tri(b, a + layerSize, b + layerSize); };
  for (let c = 0; c < cols; c++) { edge(c + 1, c); edge(rows * stride + c, rows * stride + c + 1); }
  for (let r = 0; r < rows; r++) { edge(r * stride, (r + 1) * stride); edge((r + 1) * stride + cols, r * stride + cols); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
