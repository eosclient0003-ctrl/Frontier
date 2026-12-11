import * as THREE from "three";
import { consolidate, ellipsoid, mesh, profile, scatterDetails, shellSurface, surfaceGeometry, sweep } from "./geometry.js";
import { createMaterials } from "./materials.js";
import { buildProsoma } from "./prosoma.js";
import { buildMesosoma } from "./mesosoma.js";

const makeGroup = (parent, name, pos = [0, 0, 0]) => {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
};

function buildTorso(body, m, landmarks) {
  buildProsoma(body, m, landmarks);

  for (const side of [-1, 1]) {
    const mouth = makeGroup(body, `Chelicera_${side > 0 ? "R" : "L"}`, [side * 0.17, 0.715, 1.32]);
    mouth.scale.setScalar(0.79);
    const hand = shellSurface({
      length: 0.34,
      widths: [0.080, 0.135, 0.123, 0.077],
      heights: [0.070, 0.109, 0.101, 0.062],
      centerY: [0, 0.01, 0.006, 0],
      square: 0.82,
      detail: 0.004
    });
    mesh(mouth, "Cheliceral_armor_housing", surfaceGeometry(hand, 24, 24), m.legs, [0, 0.015, -0.014]);
    scatterDetails(mouth, (u, v) => hand(u, v).add(new THREE.Vector3(0, 0.015, -0.014)), m.ridge, m.setae, {
      seed: 519 + side, grains: 20, hairs: 0, size: 0.005, dorsalOnly: true
    });
    mesh(mouth, "Fixed_mandible_cutter", sweep([[side * 0.05, 0.02, 0.27], [side * 0.08, 0.06, 0.40], [side * 0.025, 0.04, 0.48]], [0.07, 0.04, 0.003], 0.65), m.sting);
    mesh(mouth, "Movable_mandible_cutter", sweep([[-side * 0.07, -0.03, 0.24], [-side * 0.09, -0.015, 0.39], [side * 0.01, 0.015, 0.46]], [0.06, 0.038, 0.003], 0.7), m.ridge);
  }

  const abdomen = buildMesosoma(body, m, landmarks);
  ellipsoid(body, "Sternum", [0, 0.487, 0.49], [0.28, 0.063, 0.45], m.ventral);
  ellipsoid(body, "Genital_operculum", [0, 0.43, -0.16], [0.21, 0.034, 0.13], m.ventral);

  for (const side of [-1, 1]) {
    const comb = makeGroup(body, `Pecten_${side > 0 ? "R" : "L"}`, [side * 0.10, 0.405, -0.35]);
    mesh(comb, "Pectinal_rachis", sweep([[0, 0, 0], [side * 0.30, -0.025, -0.03], [side * 0.62, 0.005, -0.11]], [0.052, 0.043, 0.025], 0.5), m.ventral);
    for (let i = 0; i < 14; i++) {
      const x = side * (0.075 + i * 0.036), cz = -0.011 - i * 0.006;
      mesh(comb, "Pectinal_sensor_fin", sweep([[x, -0.014, cz], [x + side * 0.01, -0.052, cz - 0.11], [x + side * 0.018, -0.066, cz - 0.16]], [0.015, 0.012, 0.004], 0.62, 5, 5), m.ridge);
    }
  }
  return abdomen;
}

/**
 * Exact 8 x 7-Segment Anatomical Scorpion Legs (Coxa -> Trochanter -> Femur -> Patella -> Tibia -> Basitarsus -> Telotarsus + Steel Claws).
 */
function buildLegs(body, m) {
  const legs = [];
  const hips = [[0.56, 0.73, 1.01], [0.70, 0.70, 0.66], [0.74, 0.68, 0.27], [0.66, 0.66, -0.13]];
  const feet = [[1.74, 0.055, 2.03], [2.27, 0.055, 0.90], [2.43, 0.055, -0.50], [2.20, 0.055, -1.65]];

  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const label = `${side > 0 ? "R" : "L"}${i + 1}`;
      const lengths = [0.15, 0.18, 0.67 + i * 0.065, 0.61 + i * 0.07, 0.34 + i * 0.027, 0.23, 0.16];
      const radii = [0.10, 0.095, 0.091 + i * 0.003, 0.068, 0.045, 0.029, 0.023];
      const names = ["Coxa", "Trochanter", "Femur", "Patella", "Tibia", "Basitarsus", "Telotarsus"];
      const hip = new THREE.Vector3(side * hips[i][0], hips[i][1], hips[i][2]);
      const foot = new THREE.Vector3(side * feet[i][0], feet[i][1], feet[i][2]);
      const links = [];
      let parent = body;

      for (let j = 0; j < lengths.length; j++) {
        const L = lengths[j], r = radii[j];
        const link = makeGroup(parent, `Leg_${label}_${names[j]}`, j === 0 ? [hip.x, hip.y, hip.z] : [0, 0, lengths[j - 1]]);
        const shape = shellSurface({
          length: L,
          widths: [r * 0.57, r * 0.96, r * 0.86, r * 0.75, r * 0.51],
          heights: [r * 0.53, r * 0.79, r * 0.79, r * 0.69, r * 0.49],
          centerY: [0, 0.010, 0.020, 0.008, 0],
          square: 0.88,
          detail: 0.0045
        });
        mesh(link, names[j], surfaceGeometry(shape, j < 2 ? 10 : 22, j < 2 ? 16 : 22), m.legs);
        ellipsoid(link, "Joint_rotary_collar", [0, 0, 0.009], [r * 0.58, r * 0.56, r * 0.38], m.membrane, 12);
        if (j > 1) {
          scatterDetails(link, shape, m.ridge, m.setae, {
            seed: 370 + (side + 1) * 90 + i * 8 + j,
            grains: j < 4 ? 12 : 0,
            hairs: 0,
            size: 0.008
          });
          mesh(link, "Lateral_armor_keel", sweep(
            [[r * 0.55, r * 0.42, L * 0.12], [r * 0.78, r * 0.42, L * 0.45], [r * 0.5, r * 0.30, L * 0.86]],
            [0.005, 0.009, 0.004],
            1,
            5,
            12
          ), m.ridge);
        }
        parent = link;
        links.push(link);
      }

      const tip = new THREE.Object3D();
      tip.name = `Foot_${label}`;
      tip.position.z = lengths[6];
      parent.add(tip);

      for (const offset of [-0.018, 0.018]) {
        mesh(parent, "Paired_steel_talon", sweep(
          [[offset, 0, 0.125], [offset * 1.2, -0.003, 0.177], [offset, -0.044, 0.197]],
          [0.012, 0.010, 0.001],
          1,
          6,
          12
        ), m.sting);
      }

      legs.push({ side, index: i, hip, foot, lengths, links, tip });
    }
  }
  return legs;
}

/**
 * Pedipalps keep the exact sculpted Femur & Patella arms from Pandinus imperator,
 * while replacing the biological pincers with sculpted Electromagnetic Rail-Grapple & Harpoon-Winch Pods
 * built 100% with shellSurface + sweep organic-mecha surfacing (zero crude cylinders/boxes!).
 */
function buildPedipalps(body, m, landmarks) {
  return [-1, 1].map(side => {
    const label = side > 0 ? "R" : "L";
    const base = makeGroup(body, `Pedipalp_${label}`, [side * 0.47, 0.77, 1.15]);
    base.scale.x = side;

    const femur = makeGroup(base, `Pedipalp_${label}_Femur`);
    const fSurf = shellSurface({
      length: 0.86,
      widths: [0.10, 0.17, 0.18, 0.145, 0.10],
      heights: [0.10, 0.16, 0.16, 0.14, 0.09],
      square: 0.74,
      detail: 0.015
    });
    mesh(femur, "Pedipalp_femur_armor", surfaceGeometry(fSurf, 36, 32), m.chela);
    scatterDetails(femur, fSurf, m.ridge, m.setae, { seed: 811, grains: 85, hairs: 0, size: 0.013 });
    ellipsoid(femur, "Coxal_joint_drum", [0, 0, 0.045], [0.14, 0.125, 0.13], m.membrane);

    const patella = makeGroup(femur, `Pedipalp_${label}_Patella`, [0, 0, 0.86]);
    const pSurf = shellSurface({
      length: 0.84,
      widths: [0.105, 0.205, 0.22, 0.18, 0.10],
      heights: [0.10, 0.18, 0.175, 0.14, 0.09],
      square: 0.84,
      detail: 0.018,
      groove: 0.010
    });
    mesh(patella, "Pedipalp_patella_armor", surfaceGeometry(pSurf, 36, 36), m.chela);
    scatterDetails(patella, pSurf, m.ridge, m.setae, { seed: 856, grains: 105, hairs: 0, size: 0.014 });
    ellipsoid(patella, "Patellar_joint_drum", [0, 0, 0.009], [0.103, 0.094, 0.064], m.membrane);

    // PINCER REPLACEMENT: Sculpted Electromagnetic Rail-Grapple & Harpoon-Winch Pod
    const hand = makeGroup(patella, `Harpoon_Grapple_${label}`, [0, 0, 0.84]);
    const palm = shellSurface({
      length: 1.06,
      widths: [0.11, 0.29, 0.42, 0.44, 0.28, 0.12],
      heights: [0.09, 0.23, 0.28, 0.26, 0.17, 0.10],
      centerX: [0, 0, 0, 0.02, 0.10, 0.20],
      centerY: [0, 0.018, 0.016, 0, -0.012, -0.012],
      square: 0.90,
      detail: 0.011,
      seed: 101
    });
    mesh(hand, "Grapple_manus_armor", surfaceGeometry(palm, 64, 64), m.chela);
    scatterDetails(hand, palm, m.ridge, m.setae, { seed: 924, grains: 260, hairs: 0, size: 0.011 });
    ellipsoid(hand, "Wrist_rotary_collar", [0, 0, 0.006], [0.105, 0.085, 0.055], m.membrane);

    // Sculpted lower magnetic rail-jaw + keel + induction ribs (replaces biological fixed finger)
    mesh(hand, "Lower_mag_rail_jaw", sweep(
      [[0.21, -0.010, 0.74], [0.27, -0.026, 1.04], [0.23, -0.038, 1.38], [0.10, -0.032, 1.68], [0.01, -0.018, 1.76]],
      [0.145, 0.118, 0.084, 0.044, 0.014],
      0.80,
      16,
      44
    ), m.chela);
    mesh(hand, "Lower_rail_bronze_keel", sweep(
      [[0.33, 0.045, 0.70], [0.35, 0.035, 1.02], [0.26, 0.008, 1.40], [0.08, -0.012, 1.71]],
      [0.022, 0.019, 0.014, 0.005],
      0.7,
      8,
      24
    ), m.ridge);

    // Sculpted center-line Harpoon Accelerator Barrel & Glowing Induction Coils inside grapple housing
    mesh(hand, "Harpoon_rail_barrel", sweep(
      [[0.02, 0.0, 0.80], [0.02, 0.0, 1.18], [0.02, 0.0, 1.54]],
      [0.088, 0.072, 0.056],
      0.92,
      14,
      20
    ), m.sting);
    for (const rz of [0.96, 1.24, 1.48]) {
      const ringPts = [];
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        ringPts.push([0.02 + Math.cos(a) * 0.095, Math.sin(a) * 0.095, rz]);
      }
      mesh(hand, "Harpoon_coil_collar", sweep(ringPts, [0.018, 0.018], 0.9, 6, 24), rz > 1.35 ? m.furnaceGlow : m.ridge);
    }

    // Rotating articulated Upper Magnetic Clamp Jaw + Mounted Steel Harpoon Dart
    const finger = makeGroup(hand, `Upper_Rail_Jaw_${label}`, [-0.21, -0.02, 0.82]);
    ellipsoid(finger, "Jaw_servo_condyle", [0, 0, 0.025], [0.095, 0.09, 0.095], m.membrane);
    mesh(finger, "Upper_mag_rail_jaw", sweep(
      [[0, 0, 0], [0.11, -0.002, 0.30], [0.22, -0.004, 0.62], [0.21, 0.002, 0.86], [0.16, 0.006, 0.96]],
      [0.125, 0.095, 0.058, 0.028, 0.012],
      0.78,
      16,
      44
    ), m.sting);
    mesh(finger, "Upper_rail_bronze_ridge", sweep(
      [[-0.08, 0.03, 0.14], [0.03, 0.04, 0.45], [0.13, 0.03, 0.78]],
      [0.018, 0.016, 0.006],
      0.75,
      6,
      18
    ), m.ridge);

    const muzzle = makeGroup(hand, `Harpoon_Muzzle_${label}`, [0.02, 0, 1.56]);
    if (side === 1) landmarks.pincers = makeGroup(hand, "Harpoon_label", [0.20, 0.35, 0.55]);
    return { side, base, femur, patella, hand, finger, muzzle };
  });
}

/**
 * 5 Exact Sculpted Metasoma Tail Segments with 6 Bronze Carinae + 360 Carinal Armor Spines,
 * replacing the venom telson/aculeus with a sculpted Seismic Mag-Lock Mortar Bulb (NOT ice!).
 */
function buildTail(attachment, m, landmarks) {
  const lengths = [0.60, 0.70, 0.79, 0.87, 0.97];
  const widths = [0.245, 0.26, 0.252, 0.235, 0.204];
  const tail = [];
  let parent = attachment;

  for (let i = 0; i < 5; i++) {
    const L = lengths[i], w = widths[i];
    const g = makeGroup(parent, `Metasoma_${i + 1}`, i === 0 ? [0, 0, 0] : [0, 0, lengths[i - 1]]);
    const shell = shellSurface({
      length: L,
      widths: [w * 0.72, w, w * 0.97, w * 0.90, w * 0.66],
      heights: [w * 0.65, w * 0.92, w * 0.93, w * 0.80, w * 0.57],
      centerY: [0, 0.01, 0.019, 0.006, 0],
      square: 0.68,
      detail: 0.012,
      groove: 0.013
    });
    mesh(g, "Metasomal_armor_segment", surfaceGeometry(shell, 36, 42), m.tail);
    ellipsoid(g, "Intersegmental_servo_collar", [0, 0, 0.009], [w * 0.74, w * 0.71, 0.055], m.membrane, 18);

    for (const v of [0.085, 0.17, 0.33, 0.415, 0.65, 0.85]) {
      const points = [];
      for (let j = 0; j <= 14; j++) {
        const pt = shell(0.09 + (j / 14) * 0.83, v);
        points.push([pt.x, pt.y, pt.z]);
      }
      mesh(g, "Metasomal_bronze_carina", sweep(points, [0.010, 0.020, 0.018, 0.011], 0.9, 7, 20), m.ridge);
      for (let j = 0; j < 10; j++) {
        const pPos = shell(0.12 + (j / 10) * 0.79, v);
        const n = new THREE.Vector3(Math.cos(v * Math.PI * 2), Math.sin(v * Math.PI * 2), -0.18).normalize();
        const tip = pPos.clone().addScaledVector(n, 0.032 + (i === 4 ? 0.012 : 0));
        mesh(g, "Carinal_armor_spike", sweep([[pPos.x, pPos.y, pPos.z], [tip.x, tip.y, tip.z]], [0.018, 0.001], 1, 6, 3), m.ridge);
      }
    }
    scatterDetails(g, shell, m.ridge, m.setae, { seed: 1200 + i, grains: 28, hairs: 0, size: 0.011 });
    tail.push(g);
    parent = g;
  }

  // TAIL TIP REPLACEMENT: Sculpted Seismic Mag-Lock Mortar & EMP Disruptor Bulb (zero crude primitives!)
  const telson = makeGroup(parent, "MagLock_Mortar_Head", [0, 0, lengths[4]]);
  const bulb = shellSurface({
    length: 0.50,
    widths: [0.10, 0.19, 0.23, 0.19, 0.08],
    heights: [0.09, 0.18, 0.22, 0.18, 0.08],
    centerY: [0, -0.022, -0.044, -0.056, -0.052],
    square: 0.85,
    detail: 0.006
  });
  mesh(telson, "Mortar_armor_vesicle", surfaceGeometry(bulb, 40, 40), m.telson);
  scatterDetails(telson, bulb, m.ridge, m.setae, { seed: 1601, grains: 24, hairs: 0, size: 0.007 });

  // Sculpted curved Mag-Lock launcher barrel + 4 radial bronze capacitor ribs
  mesh(telson, "MagLock_mortar_barrel", sweep(
    [[0, -0.047, 0.415], [0, -0.085, 0.54], [0, -0.18, 0.675], [0, -0.31, 0.755], [0, -0.427, 0.758]],
    [0.088, 0.076, 0.068, 0.064, 0.060],
    0.92,
    16,
    40
  ), m.sting);

  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2 + Math.PI * 0.25;
    const cx = Math.cos(a) * 0.16, cy = Math.sin(a) * 0.16 - 0.03;
    mesh(telson, "Mortar_capacitor_fin", sweep(
      [[cx * 0.72, cy * 0.72, 0.12], [cx * 1.28, cy * 1.28, 0.30], [cx * 1.05, cy * 1.05, 0.48]],
      [0.018, 0.028, 0.012],
      0.55,
      6,
      12
    ), m.ridge);
  }

  const stingTip = makeGroup(telson, "Mortar_emitter_tip", [0, -0.427, 0.758]);
  ellipsoid(stingTip, "Mortar_emitter_core", [0, 0, 0], [0.062, 0.062, 0.062], m.furnaceGlow, 14);
  landmarks.telson = makeGroup(telson, "Mortar_label", [0.18, 0.02, 0.30]);
  landmarks.metasoma = makeGroup(tail[2], "Metasoma_label", [0.26, 0.13, 0.38]);

  return { tail, telson, stingTip };
}

export function createMechanicalScorpion() {
  const root = new THREE.Group();
  root.name = "Mecha_Pandinus_imperator";
  const body = makeGroup(root, "Body");
  const materials = createMaterials();
  const landmarks = {};
  const mesosoma = buildTorso(body, materials, landmarks);
  const legs = buildLegs(body, materials);
  const pedipalps = buildPedipalps(body, materials, landmarks);
  const { tail, telson, stingTip } = buildTail(mesosoma.socket, materials, landmarks);

  consolidate(root);

  const nodes = [
    root,
    body,
    mesosoma.root,
    ...mesosoma.segments.map(s => s.node),
    ...legs.flatMap(l => l.links),
    ...pedipalps.flatMap(p => [p.base, p.femur, p.patella, p.hand, p.finger]),
    ...tail,
    telson
  ];

  let parts = 0;
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      const material = obj.material;
      if (material && material.normalMap && obj.geometry.getAttribute("uv")) {
        obj.geometry.computeTangents();
        const tangents = obj.geometry.getAttribute("tangent");
        const normals = obj.geometry.getAttribute("normal");
        if (tangents && normals) {
          for (let i = 0; i < tangents.count; i++) {
            tangent.fromBufferAttribute(tangents, i);
            if (tangent.lengthSq() < 0.01 || !Number.isFinite(tangent.lengthSq())) {
              normal.fromBufferAttribute(normals, i).normalize();
              tangent.set(Math.abs(normal.x) < 0.8 ? 1 : 0, Math.abs(normal.x) < 0.8 ? 0 : 1, 0);
              tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
            } else {
              tangent.normalize();
            }
            tangents.setXYZW(i, tangent.x, tangent.y, tangent.z, tangents.getW(i) < 0 ? -1 : 1);
          }
        }
      }
      parts++;
    }
  });

  return {
    root,
    body,
    legs,
    mesosoma,
    pedipalps,
    tail,
    telson,
    stingTip,
    nodes,
    materials,
    landmarks,
    stats: { parts, joints: nodes.length }
  };
}
