import * as THREE from "three";
import {
  clamp,
  ellipsoid,
  mesh,
  noise,
  profile,
  random,
  shellSurface,
  smooth,
  solidPlate,
  surfaceGeometry,
  sweep
} from "./geometry.js";

export const CARAPACE_LENGTH = 1.58;
export const CARAPACE_HALF_WIDTH = 0.815;
const gaussian = (x, radius) => Math.exp(-(x / radius) * (x / radius));
const grainGeometry = new THREE.SphereGeometry(1, 6, 4);

export const carapaceSurface = (u, v) => {
  const angle = v * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
  const width = profile([0.605, 0.746, 0.793, 0.760, 0.677, 0.555], u);
  const x = Math.sign(c) * Math.pow(Math.abs(c), 0.80) * width;
  const h = s >= 0 ? profile([0.19, 0.285, 0.338, 0.335, 0.265, 0.185], u) : profile([0.17, 0.215, 0.228, 0.206, 0.160], u);
  let y = Math.sign(s) * Math.pow(Math.abs(s), 0.76) * h + profile([0, 0, 0.013, 0.013, 0.005, -0.005], u);
  let z = u * CARAPACE_LENGTH;
  if (s > 0) {
    const top = Math.pow(s, 0.58);
    const eyeMound = 0.036 * gaussian(x, 0.180) * gaussian(u - 0.635, 0.092);
    const medianSulcus = -0.023 * gaussian(x, 0.028) * smooth((0.61 - u) / 0.17) * smooth(u / 0.10);
    const posteriorField = Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 0.11) / 0.52))) ** 1.2;
    const branch = 0.071 + Math.max(0, 0.61 - u) * 0.67;
    const pairedSulci = -0.013 * posteriorField * (gaussian(x - branch, 0.027) + gaussian(x + branch, 0.027));
    const frontalFields = 0.014 * gaussian(u - 0.85, 0.18) * (gaussian(x - 0.26, 0.15) + gaussian(x + 0.26, 0.15));
    const anteriorSulci = -0.008 * gaussian(u - 0.82, 0.19) * (gaussian(x - (0.12 + Math.max(0, u - 0.64) * 0.49), 0.042) + gaussian(x + (0.12 + Math.max(0, u - 0.64) * 0.49), 0.042));
    const ocularCleft = -0.010 * gaussian(x, 0.026) * gaussian(u - 0.665, 0.09);
    const sculpture = (noise(x * 24 + 7, u * 41, 4) - 0.5) * 0.0028 + (noise(x * 7, u * 9, 11) - 0.5) * 0.002;
    y += (eyeMound + medianSulcus + pairedSulci + frontalFields + anteriorSulci + ocularCleft + sculpture) * top;
    z -= 0.085 * gaussian(x, 0.17) * smooth((u - 0.83) / 0.17) * Math.pow(s, 0.35);
  }
  return new THREE.Vector3(x, y, z);
};

export function patchNormal(surface, u, v) {
  const du = surface(Math.min(1, u + 0.0005), v).sub(surface(Math.max(0, u - 0.0005), v));
  const dv = surface(u, Math.min(1, v + 0.0005)).sub(surface(u, Math.max(0, v - 0.0005)));
  return dv.cross(du).normalize();
}

export function addCuticleGrains(parent, surface, material, seed, count, size = 0.0065) {
  const rand = random(seed), geometries = [];
  const q = new THREE.Quaternion(), matrix = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  for (let accepted = 0, attempts = 0; accepted < count && attempts < count * 12; attempts++) {
    const u = 0.055 + rand() * 0.89, v = 0.026 + rand() * 0.948;
    const marginal = Math.abs(v * 2 - 1);
    if (rand() > 0.22 + 0.78 * marginal ** 1.4) continue;
    const p = surface(u, v), n = patchNormal(surface, u, v);
    const r = size * (0.6 + rand() * 0.6) * (0.82 + marginal * 0.3);
    q.setFromUnitVectors(up, n).normalize();
    matrix.compose(p.addScaledVector(n, -0.0007), q, new THREE.Vector3(r, r * (0.28 + rand() * 0.16), r * (0.75 + rand() * 0.32)));
    geometries.push(grainGeometry.clone().applyMatrix4(matrix));
    accepted++;
  }
  const geometry = mergeGeometriesFallback(geometries);
  geometries.forEach(g => g.dispose());
  if (!geometry) return null;
  if (material.vertexColors) {
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3).fill(0.9), 3));
  }
  return mesh(parent, "Mesoscopic_armor_rivets", geometry, material);
}

function mergeGeometriesFallback(geometries) {
  if (!geometries.length) return null;
  const pos = [], norm = [], uv = [], idx = [];
  let vOff = 0;
  for (const g of geometries) {
    const p = g.getAttribute("position").array;
    const n = g.getAttribute("normal").array;
    const u = g.getAttribute("uv").array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (let i = 0; i < n.length; i++) norm.push(n[i]);
    for (let i = 0; i < u.length; i++) uv.push(u[i]);
    const gIdx = g.getIndex();
    if (gIdx) {
      for (let i = 0; i < gIdx.count; i++) idx.push(gIdx.getX(i) + vOff);
    } else {
      for (let i = 0; i < p.length / 3; i++) idx.push(i + vOff);
    }
    vOff += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

export function mapAnatomicalUVs(parent, material, uvAt) {
  for (const child of parent.children) {
    if (!(child instanceof THREE.Mesh) || child.material !== material) continue;
    child.updateMatrix();
    const position = child.geometry.getAttribute("position"), uv = [], p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(child.matrix);
      const pair = uvAt(p);
      uv.push(pair[0], pair[1]);
    }
    child.geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  }
}

export function buildProsoma(body, m, landmarks) {
  const prosoma = new THREE.Group();
  prosoma.name = "Prosoma";
  prosoma.position.set(0, 0.77, -0.20);
  body.add(prosoma);

  const dorsal = (u, v) => carapaceSurface(u, v * 0.5);
  mesh(prosoma, "Sculpted_carapace", solidPlate(dorsal, 88, 96, 0.027), m.shell);
  const underbody = shellSurface({
    length: 1.49,
    widths: [0.56, 0.712, 0.74, 0.66, 0.465],
    heights: [0.13, 0.165, 0.17, 0.15, 0.10],
    centerY: [-0.075, -0.082, -0.080, -0.075, -0.052],
    square: 0.86,
    detail: 0.0025
  });
  mesh(prosoma, "Prosomal_arthrodial_core", surfaceGeometry(underbody, 36, 48), m.prosomalMembrane);
  addCuticleGrains(prosoma, dorsal, m.ridge, 7539, 540, 0.0067);

  for (const side of [-1, 1]) {
    const edge = [];
    for (let i = 0; i <= 36; i++) {
      const p = carapaceSurface(0.018 + (i / 36) * 0.957, side > 0 ? 0.020 : 0.480);
      edge.push([p.x, p.y, p.z]);
    }
    mesh(prosoma, "Carapace_lateral_rim", sweep(edge, [0.006, 0.010, 0.011, 0.008, 0.004], 0.65, 6, 36), m.ridge);

    // Armored dorsal hydraulic conduit sweeping over the shoulder ridge
    const conduit = [
      [side * 0.22, 0.27, 0.25],
      [side * 0.44, 0.31, 0.62],
      [side * 0.56, 0.26, 1.05],
      [side * 0.46, 0.19, 1.38]
    ];
    mesh(prosoma, "Prosoma_hydraulic_conduit", sweep(conduit, [0.018, 0.024, 0.022, 0.016], 0.85, 8, 18), m.membrane);

    const label = side > 0 ? "R" : "L";
    const width = profile([0.605, 0.746, 0.793, 0.760, 0.677, 0.555], 0.635);
    const v = Math.acos(side * Math.pow(0.091 / width, 1 / 0.80)) / (2 * Math.PI);
    const p = carapaceSurface(0.635, v), n = patchNormal(dorsal, 0.635, v * 2);
    const eye = new THREE.Group();
    eye.name = `Median_eye_${label}`;
    eye.position.copy(p).addScaledVector(n, 0.010);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).normalize();
    prosoma.add(eye);
    ellipsoid(eye, "Median_ocellus", [0, 0.004, 0], [0.042, 0.026, 0.036], m.eye, 18);

    const socketPts = [];
    for (let j = 0; j <= 24; j++) {
      const a = (j / 24) * 2 * Math.PI;
      socketPts.push([Math.cos(a) * 0.044, -0.001, Math.sin(a) * 0.039]);
    }
    mesh(eye, "Ocular_bezel_rim", sweep(socketPts, [0.005, 0.005], 0.75, 5, 24), m.ridge);

    for (let i = 0; i < 3; i++) {
      const u = 0.938 - i * 0.054, lv = side > 0 ? 0.051 + i * 0.007 : 0.449 - i * 0.007;
      const point = carapaceSurface(u, lv), normal = patchNormal(dorsal, u, lv * 2);
      const lSocket = new THREE.Group();
      lSocket.name = `Lateral_eye_${label}_${i + 1}`;
      lSocket.position.copy(point).addScaledVector(normal, 0.009);
      lSocket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
      prosoma.add(lSocket);
      ellipsoid(lSocket, "Lateral_ocellus", [0, 0, 0], [0.022 - i * 0.002, 0.015, 0.025 - i * 0.002], m.eye, 12);
    }
  }

  mapAnatomicalUVs(prosoma, m.shell, p => {
    const s = clamp(p.z / CARAPACE_LENGTH);
    const w = profile([0.605, 0.746, 0.793, 0.760, 0.677, 0.555], s);
    const h = profile([0.19, 0.285, 0.338, 0.335, 0.265, 0.185], s);
    const centre = profile([0, 0, 0.013, 0.013, 0.005, -0.005], s);
    const theta = Math.atan2(Math.abs((p.y - centre) / h), p.x / w);
    return [1 - theta / Math.PI, s];
  });

  const label = new THREE.Group();
  label.name = "Carapace_label";
  label.position.set(0, 0.44, 0.72);
  prosoma.add(label);
  landmarks.carapace = label;
  return prosoma;
}
