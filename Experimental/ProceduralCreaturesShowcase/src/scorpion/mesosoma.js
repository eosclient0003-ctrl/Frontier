import * as THREE from "three";
import { clamp, mesh, noise, profile, random, solidPlate, surfaceGeometry, sweep } from "./geometry.js";
import { addCuticleGrains, mapAnatomicalUVs } from "./prosoma.js";

export const ABDOMEN_LENGTHS = [0.21, 0.25, 0.29, 0.33, 0.34, 0.34, 0.34];
export const TERGITE_OVERLAP = 0.020;
const TOTAL_LENGTH = ABDOMEN_LENGTHS.reduce((a, b) => a + b, 0) - TERGITE_OVERLAP * 6;
const HALF_WIDTHS = [0.635, 0.78, 0.88, 0.93, 0.925, 0.87, 0.73, 0.455];
const DORSAL_HEIGHTS = [0.978, 1.037, 1.090, 1.111, 1.093, 1.065, 0.990, 0.875];
const ROOT_Y = 0.70;
const gaussian = (x, radius) => Math.exp(-(x / radius) * (x / radius));

const group = (parent, name, position = [0, 0, 0]) => {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(position[0], position[1], position[2]);
  parent.add(node);
  return node;
};

function surfaceNormal(surface, u, v) {
  const du = surface(Math.min(1, u + 0.0005), v).sub(surface(Math.max(0, u - 0.0005), v));
  const dv = surface(u, Math.min(1, v + 0.0005)).sub(surface(u, Math.max(0, v - 0.0005)));
  return dv.cross(du).normalize();
}

export function tergiteSurface(segment, start, length) {
  return (u, v) => {
    const s = clamp((start + u * length) / TOTAL_LENGTH);
    const across = Math.sin((v - 0.5) * Math.PI);
    const width = profile(HALF_WIDTHS, s) * (1 + 0.0025 * Math.sin(u * 7 + segment * 0.77) * across);
    const x = across * width;
    const lateralHeight = 0.637 - 0.020 * s;
    const height = profile(DORSAL_HEIGHTS, s);
    const arch = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(across), 3.15)), 0.58);
    const lip = 0.0065 * gaussian(u - 0.94, 0.048);
    const anteriorRebate = -0.012 * gaussian(u, 0.07);
    const fine = (noise(x * 41 + 8, (start + u * length) * 54, 7) - 0.5) * 0.00045;
    const keels = segment === 6 ? 0.026 * Math.sin(Math.PI * u) ** 1.3 * (gaussian(across - 0.44, 0.052) + gaussian(across + 0.44, 0.052)) : 0;
    const sigilla = segment > 0 && segment < 6 ? -0.0065 * gaussian(u - 0.40, 0.20) * (gaussian(across - 0.34, 0.12) + gaussian(across + 0.34, 0.12)) : 0;
    const mesoscopic = (noise(x * 21 + segment * 2.4, (start + u * length) * 34, 13) - 0.5) * 0.0023;
    const y = lateralHeight + (height - lateralHeight) * arch + (lip + anteriorRebate + fine + keels + sigilla + mesoscopic) * arch - ROOT_Y;
    const bow = 0.027 * (1 - across * across) * Math.sin(Math.PI * s * 0.9);
    return new THREE.Vector3(x, y, -u * length + bow);
  };
}

export function buildMesosoma(body, m, landmarks) {
  const root = group(body, "Mesosoma", [0, ROOT_Y, -0.17]);
  const segments = [];
  let parent = root, start = 0;

  for (let i = 0; i < 7; i++) {
    const length = ABDOMEN_LENGTHS[i];
    const node = group(parent, `Tergite_${i + 1}`, i ? [0, 0, -segments[i - 1].advance] : [0, 0, 0]);
    const surface = tergiteSurface(i, start, length);
    const geometry = solidPlate(surface, i === 6 ? 34 : 28, 76, 0.023);
    mesh(node, `Dorsal_sclerite_${i + 1}`, geometry, m.tergite);
    addCuticleGrains(node, surface, m.ridge, 3229 + i * 113, 95, 0.0052);

    const membraneStart = start;
    const sideSurface = (u, v) => {
      const s = clamp((membraneStart + u * length) / TOTAL_LENGTH), a = v * Math.PI * 2;
      const side = Math.abs(Math.cos(a));
      const w = profile(HALF_WIDTHS, s) * 0.954 + (0.0038 * Math.sin(u * Math.PI * 15 + i * 0.7) + 0.002 * Math.sin(u * Math.PI * 27 + i * 1.13)) * side ** 8;
      return new THREE.Vector3(Math.cos(a) * w, -0.143 + Math.sin(a) * 0.116, -u * (length + 0.006));
    };
    const membraneGeometry = surfaceGeometry(sideSurface, 14, 28);
    const mi = membraneGeometry.index;
    for (let n = 0; n < mi.count; n += 3) {
      const t = mi.getX(n + 1);
      mi.setX(n + 1, mi.getX(n + 2));
      mi.setX(n + 2, t);
    }
    membraneGeometry.computeVertexNormals();
    mesh(node, `Pleura_${i + 1}`, membraneGeometry, m.pleura);

    // Bronze armored posterior trim lip on every tergite plate
    const rim = [];
    for (let j = 0; j <= 32; j++) {
      const p = surface(0.965, 0.015 + (j / 32) * 0.970);
      p.y += 0.002;
      rim.push([p.x, p.y, p.z]);
    }
    mesh(node, "Posterior_armor_trim", sweep(rim, [0.003, 0.006, 0.006, 0.003], 0.55, 5, 32), m.ridge);

    const rand = random(272 + i * 37);
    for (const side of [-1, 1]) {
      for (let g = 0; g < 10; g++) {
        const u = 0.09 + rand() * 0.83, v = side < 0 ? 0.06 + rand() * 0.065 : 0.875 + rand() * 0.065;
        const p = surface(u, v), normal = surfaceNormal(surface, u, v);
        const end = p.clone().addScaledVector(normal, 0.006 + rand() * 0.004);
        mesh(node, "Marginal_armor_rivet", sweep([[p.x, p.y, p.z], [end.x, end.y, end.z]], [0.005 + rand() * 0.003, 0.001], 0.9, 5, 3), m.ridge);
      }
    }

    if (i >= 2) {
      const ss = start;
      const sternite = (u, v) => {
        const a = (v * 2 - 1), s = clamp((ss + u * length) / TOTAL_LENGTH), w = profile(HALF_WIDTHS, s) * 0.76;
        return new THREE.Vector3(a * w, -0.248 + 0.031 * a * a, -(0.032 + u * (length - 0.045)));
      };
      mesh(node, `Sternite_${i + 1}`, solidPlate(sternite, 10, 22, 0.019, true), m.ventral);
      if (i < 6) {
        for (const side of [-1, 1]) {
          const w = profile(HALF_WIDTHS, (start + length * 0.5) / TOTAL_LENGTH);
          const x = side * w * 0.52;
          mesh(node, "Reactor_vent_slit", sweep([[x - side * 0.048, -0.239, -length * 0.40], [x + side * 0.040, -0.236, -length * 0.60]], [0.010, 0.007], 0.30, 6, 8), m.furnaceGlow);
        }
      }
    }

    const chartStart = start;
    mapAnatomicalUVs(node, m.tergite, p => {
      const s = clamp((chartStart - p.z) / TOTAL_LENGTH), w = profile(HALF_WIDTHS, s);
      return [0.5 + Math.asin(clamp(p.x / w, -0.99999, 0.99999)) / Math.PI, s];
    });

    segments.push({ node, length, advance: length - TERGITE_OVERLAP, start, dorsal: surface });
    start += length - TERGITE_OVERLAP;
    parent = node;
  }

  const last = segments[6];
  const socket = group(last.node, "Metasomal_socket", [0, 0.655 - ROOT_Y, -last.length + 0.020]);
  landmarks.mesosoma = group(segments[3].node, "Mesosoma_label", [0.58, 0.40, -0.16]);
  return { root, segments, socket };
}
