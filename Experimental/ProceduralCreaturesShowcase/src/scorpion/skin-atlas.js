import * as THREE from "three";
import { clamp, noise, random, smooth } from "./geometry.js";

const gaussian = (x, r) => Math.exp(-(x * x) / (r * r));

/**
 * Anatomical-space PBR micro-armor & pore relief atlas (from Pandinus imperator model,
 * tinted for forged gunmetal-titanium mechanical carapace plates).
 */
export function createSkinAtlas(region, size = 512) {
  const rand = random(region === "prosoma" ? 19783 : 61329);
  const height = new Float32Array(size * size);
  const relief = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const head = region === "prosoma";
  const widthAt = (s) => head
    ? 0.84 + 0.13 * Math.sin(s * Math.PI) - 0.12 * smooth((s - 0.78) / 0.22)
    : 0.72 + 0.26 * Math.sin(Math.PI * s) - 0.21 * smooth((s - 0.80) / 0.2);
  const edgeAt = (u, s) => smooth((Math.abs(u * 2 - 1) / widthAt(s) - 0.49) / 0.43);

  const cells = head ? 68 : 80, cell = size / cells;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const px = (cx + 0.12 + 0.76 * rand()) * cell;
      const py = (cy + 0.12 + 0.76 * rand()) * cell;
      const u = px / size, s = py / size, edge = edgeAt(u, s);
      if (rand() > (head ? 0.47 + edge * 0.47 : 0.58 + edge * 0.34)) continue;
      const r = (head ? 1.4 : 1.2) + rand() * (head ? 1.8 : 1.5) + edge * 0.5;
      const amplitude = (0.08 + rand() * 0.16) * (head ? 0.46 + edge * 1.1 : 0.38 + edge * 0.90);
      const limit = Math.ceil(r * 2.2);
      for (let dy = -limit; dy <= limit; dy++) {
        for (let dx = -limit; dx <= limit; dx++) {
          const x = Math.floor(px) + dx, y = Math.floor(py) + dy;
          if (x < 0 || x >= size || y < 0 || y >= size) continue;
          const d = ((x - px) ** 2 + (y - py) ** 2) / (r * r);
          const h = amplitude * Math.exp(-d * 1.25);
          height[y * size + x] += h;
          relief[y * size + x] += h;
        }
      }
    }
  }

  const pits = head ? 1200 : 2000;
  for (let i = 0; i < pits; i++) {
    const px = rand() * size, py = rand() * size, radius = 0.65 + rand() * 0.65;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = Math.floor(px) + dx, y = Math.floor(py) + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) {
          height[y * size + x] -= 0.07 * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (radius * radius));
        }
      }
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1), s = y / (size - 1), across = u * 2 - 1, i = y * size + x;
      const edge = edgeAt(u, s);
      const broad = noise(u * 12 + (head ? 1 : 7), s * 15, 3);
      const medium = noise(u * 64, s * 71, 19), fine = rand();
      const polish = head
        ? gaussian(across, 0.39) * gaussian(s - 0.59, 0.31)
        : gaussian(across, 0.52) * (0.72 + 0.28 * Math.sin(s * 17));
      const warm = edge * 0.55 + 0.20 * smooth((broad - 0.58) / 0.24);
      // Machined bright titanium-steel armor plating with bronze-tinted beveled edges
      const base = 132 + broad * 30 + medium * 10 + edge * 20 - polish * 10;
      color.set([
        Math.round(Math.min(255, base + warm * 34)),
        Math.round(Math.min(255, base + 6 + warm * 10)),
        Math.round(Math.min(255, base + 14 - warm * 12)),
        255
      ], i * 4);
      const r = clamp(0.32 + edge * 0.14 - polish * 0.10 + (broad - 0.5) * 0.06 - relief[i] * 0.10);
      const rough = Math.round(r * 255);
      roughness.set([rough, rough, rough, 255], i * 4);
      height[i] += (medium - 0.5) * 0.025 + (fine - 0.5) * 0.014;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = height[y * size + Math.min(size - 1, x + 1)] - height[y * size + Math.max(0, x - 1)];
      const dy = height[Math.min(size - 1, y + 1) * size + x] - height[Math.max(0, y - 1) * size + x];
      const n = new THREE.Vector3(-dx * 3.4, -dy * 3.4, 1).normalize();
      normal.set([
        Math.round((n.x * 0.5 + 0.5) * 255),
        Math.round((n.y * 0.5 + 0.5) * 255),
        Math.round((n.z * 0.5 + 0.5) * 255),
        255
      ], i * 4);
    }
  }

  const make = (data, channel, srgb = false) => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.name = `${region}_${channel}_${size}`;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    color: make(color, "pigmentation", true),
    roughness: make(roughness, "roughness"),
    normal: make(normal, "pores_and_microdomes")
  };
}
