import * as THREE from "three";
import { noise, random } from "./geometry.js";
import { createSkinAtlas } from "./skin-atlas.js";

function cuticleMaps(size = 512) {
  const heights = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const normals = new Uint8Array(size * size * 4);
  const rand = random(1941);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const broad = noise(x * 0.13, y * 0.13, 2);
      const fine = noise(x * 0.49, y * 0.49, 9);
      heights[i] = broad * 0.60 + fine * 0.28 + rand() * 0.12;
      const r = Math.round(76 + broad * 56 + fine * 20);
      rough.set([r, r, r, 255], i * 4);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = heights[y * size + (x + 1) % size] - heights[y * size + (x + size - 1) % size];
      const dy = heights[((y + 1) % size) * size + x] - heights[((y + size - 1) % size) * size + x];
      const n = new THREE.Vector3(-dx * 2.8, -dy * 2.8, 1).normalize();
      normals.set([
        Math.round((n.x * 0.5 + 0.5) * 255),
        Math.round((n.y * 0.5 + 0.5) * 255),
        Math.round((n.z * 0.5 + 0.5) * 255),
        255
      ], (y * size + x) * 4);
    }
  }
  const texture = (data, name) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.name = name;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    t.anisotropy = 4;
    return t;
  };
  return { normal: texture(normals, "Armor_microrelief"), roughness: texture(rough, "Armor_roughness") };
}

/**
 * Gleaming Titanium, Brushed Gunmetal, Polished Gold-Bronze & Furnace Optic PBR Materials.
 */
export function createMaterials() {
  const maps = cuticleMaps();
  const alloy = (name, color, roughness, metalness, normalScale) => new THREE.MeshPhysicalMaterial({
    name,
    color,
    roughness,
    metalness,
    clearcoat: 0.48,
    clearcoatRoughness: 0.18,
    normalMap: maps.normal,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: maps.roughness,
    envMapIntensity: 1.05
  });

  const headMaps = createSkinAtlas("prosoma", 768);
  const abdominalMaps = createSkinAtlas("mesosoma", 768);
  const regionalArmor = (name, m, roughness, metalness) => new THREE.MeshPhysicalMaterial({
    name,
    color: "#ffffff",
    map: m.color,
    normalMap: m.normal,
    roughnessMap: m.roughness,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness,
    metalness,
    clearcoat: 0.50,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.1
  });

  const shell = regionalArmor("Mecha_prosomal_armor", headMaps, 0.30, 0.72);
  const tergite = regionalArmor("Mecha_tergite_armor", abdominalMaps, 0.32, 0.72);
  tergite.normalScale.set(0.50, 0.50);
  tergite.vertexColors = true;

  const pleura = new THREE.MeshStandardMaterial({
    name: "Pleural_hydraulic_bellows",
    color: "#3a404a",
    roughness: 0.48,
    metalness: 0.55
  });
  const chela = alloy("Mecha_arm_housing", "#7b8594", 0.28, 0.74, 0.32);
  const legs = alloy("Mecha_leg_titanium", "#707a88", 0.30, 0.74, 0.28);
  const tail = alloy("Mecha_metasoma_armor", "#687280", 0.28, 0.76, 0.34);
  const ridge = alloy("Polished_bronze_carinae", "#db9348", 0.22, 0.86, 0.22);
  const membrane = new THREE.MeshStandardMaterial({
    name: "Copper_rotary_joint",
    color: "#cf7234",
    roughness: 0.24,
    metalness: 0.85
  });
  const prosomalMembrane = new THREE.MeshStandardMaterial({
    name: "Inner_chassis_frame",
    color: "#323842",
    roughness: 0.45,
    metalness: 0.68
  });
  const ventral = alloy("Ventral_chassis_plates", "#525b68", 0.38, 0.68, 0.20);
  const telson = alloy("Copper_mortar_housing", "#d47c38", 0.24, 0.86, 0.22);
  const sting = new THREE.MeshPhysicalMaterial({
    name: "Piston_chrome_steel",
    color: "#eef4fc",
    metalness: 0.90,
    roughness: 0.12,
    clearcoat: 0.4
  });
  const eye = new THREE.MeshStandardMaterial({
    name: "Furnace_optics",
    color: "#ffa440",
    emissive: "#ff5a0a",
    emissiveIntensity: 3.0,
    roughness: 0.14
  });
  const furnaceGlow = new THREE.MeshStandardMaterial({
    name: "Furnace_emitter",
    color: "#ffb652",
    emissive: "#ff5508",
    emissiveIntensity: 2.8,
    roughness: 0.18
  });
  const setae = new THREE.MeshStandardMaterial({
    name: "Micro_antenna_whiskers",
    color: "#b89f82",
    roughness: 0.42,
    metalness: 0.60
  });

  return {
    shell,
    tergite,
    pleura,
    prosomalMembrane,
    chela,
    legs,
    tail,
    ridge,
    membrane,
    ventral,
    telson,
    sting,
    eye,
    furnaceGlow,
    setae
  };
}
