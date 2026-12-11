import * as THREE from "three";
import { ellipsoid, mesh, scatterDetails, shellSurface, solidPlate, surfaceGeometry, sweep } from "../scorpion/geometry.js";
import { createMaterials } from "../scorpion/materials.js";
import { finalizeSculptedRig, makeGroup } from "./rigHelpers.js";

/**
 * Mechanical Antlion (Centrifuge Funnel-Dredger) — 100% sculpted shellSurface / solidPlate / sweep anatomy.
 */
export function createAntlionRig() {
  const root = new THREE.Group();
  root.name = "Mecha_Antlion_Dredger";
  const body = makeGroup(root, "Body", [0, 0.72, 0]);
  const m = createMaterials();

  // 1. Wide Flat Armored Head Capsule + Prothorax Collar
  const head = makeGroup(body, "Cephalic_Head", [0, 0.04, 0.75]);
  const headShell = shellSurface({
    length: 0.92,
    widths: [0.46, 0.68, 0.74, 0.66, 0.50],
    heights: [0.22, 0.28, 0.30, 0.24, 0.16],
    centerY: [0, 0.02, 0.02, 0, -0.02],
    square: 0.76,
    detail: 0.010,
    groove: 0.014,
    seed: 11
  });
  mesh(head, "Head_armor_shield", surfaceGeometry(headShell, 36, 40), m.shell);
  scatterDetails(head, headShell, m.ridge, m.setae, { seed: 401, grains: 140, hairs: 0, size: 0.009, dorsalOnly: true });

  // Compound eye clusters + glowing amber sensor arrays + swept segmented antennae
  for (const side of [-1, 1]) {
    const eyeTurret = makeGroup(head, `Optic_Cluster_${side > 0 ? "R" : "L"}`, [side * 0.58, 0.14, 0.56]);
    ellipsoid(eyeTurret, "Optic_housing", [0, 0, 0], [0.14, 0.11, 0.15], m.ridge, 14);
    for (let k = 0; k < 3; k++) {
      ellipsoid(eyeTurret, "Ocellus", [side * 0.06, 0.02 + (k - 1) * 0.03, 0.04 + (k - 1) * 0.045], [0.055, 0.045, 0.045], m.eye, 10);
    }
    mesh(head, "Sensory_antenna", sweep([
      [side * 0.42, 0.12, 0.74],
      [side * 0.76, 0.24, 1.04],
      [side * 1.05, 0.38, 1.24],
      [side * 1.22, 0.44, 1.12]
    ], [0.028, 0.022, 0.014, 0.004], 0.9, 8, 18), m.ridge);
  }

  // 2. Twin Massive Curved Sickle Auger-Mandibles (with 7 serrated inner teeth + dorsal bronze keel!)
  const jaws = [];
  for (const side of [-1, 1]) {
    const jawPivot = makeGroup(head, `Auger_Mandible_${side > 0 ? "R" : "L"}`, [side * 0.38, -0.02, 0.84]);
    ellipsoid(jawPivot, "Mandible_rotary_drum", [0, 0, 0.04], [0.16, 0.13, 0.14], m.membrane, 14);

    const pts = [
      [0, 0, 0.04],
      [side * 0.34, 0.02, 0.46],
      [side * 0.44, 0.06, 0.98],
      [side * 0.24, 0.09, 1.48],
      [-side * 0.10, 0.08, 1.82]
    ];
    mesh(jawPivot, "Sickle_mandible_blade", sweep(pts, [0.14, 0.13, 0.10, 0.065, 0.012], 0.56, 14, 36), m.chela);
    mesh(jawPivot, "Mandible_bronze_keel", sweep(
      pts.map(p => [p[0] + side * 0.06, p[1] + 0.05, p[2]]),
      [0.024, 0.028, 0.022, 0.014, 0.003],
      0.8, 6, 24
    ), m.ridge);

    // 7 sharp inward-curved auger teeth along inner cutting edge
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    for (let t = 0; t < 7; t++) {
      const u = 0.22 + t * 0.095;
      const p = curve.getPoint(u);
      const tip = p.clone().add(new THREE.Vector3(-side * (0.24 - t * 0.015), 0.01, 0.10));
      mesh(jawPivot, "Auger_tooth", sweep(
        [[p.x, p.y, p.z], [tip.x, tip.y, tip.z]],
        [0.042 - t * 0.003, 0.003],
        0.75, 6, 6
      ), m.sting);
    }
    jaws.push({ pivot: jawPivot, side });
  }

  // 3. Prothorax Armored Bridge + Wide 7-Plate Segmented Abdomen + Tail Auger Cone
  const thorax = makeGroup(body, "Prothorax", [0, 0, 0.15]);
  const thoraxShell = shellSurface({
    length: 0.72,
    widths: [0.58, 0.68, 0.62, 0.48],
    heights: [0.30, 0.34, 0.30, 0.24],
    square: 0.80,
    detail: 0.008
  });
  mesh(thorax, "Prothorax_hull", surfaceGeometry(thoraxShell, 28, 32), m.legs);
  ellipsoid(thorax, "Neck_bellows", [0, 0.02, 0.62], [0.42, 0.20, 0.14], m.pleura, 16);

  const abdomenRoot = makeGroup(body, "Abdomen", [0, 0.05, 0.22]);
  const segCount = 7;
  const segWidths = [0.68, 0.96, 1.12, 1.08, 0.90, 0.64, 0.36];
  const segLengths = [0.34, 0.38, 0.42, 0.42, 0.38, 0.34, 0.34];
  const abdomenSegs = [];
  let curParent = abdomenRoot;

  for (let i = 0; i < segCount; i++) {
    const L = segLengths[i];
    const w0 = segWidths[i];
    const w1 = segWidths[Math.min(segCount - 1, i + 1)] * 0.96;
    const seg = makeGroup(curParent, `Abdomen_Tergite_${i + 1}`, i === 0 ? [0, 0, 0] : [0, 0, -(segLengths[i - 1] - 0.05)]);

    const plateSurf = (u, v) => {
      const across = Math.sin((v - 0.5) * Math.PI);
      const w = THREE.MathUtils.lerp(w0, w1, u);
      const h = (0.44 + (i === 2 ? 0.08 : 0)) * (1.0 - i * 0.06);
      const arch = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(across), 3.0)), 0.58);
      return new THREE.Vector3(across * w, -0.06 + h * arch, -u * L);
    };
    mesh(seg, `Tergite_plate_${i + 1}`, solidPlate(plateSurf, 20, 44, 0.026), m.tergite);
    scatterDetails(seg, plateSurf, m.ridge, m.setae, { seed: 700 + i * 29, grains: 48, hairs: 0, size: 0.008, dorsalOnly: true });

    // Lower armored hull bellows + glowing turbine cooling vent
    const under = shellSurface({
      length: L * 0.96,
      widths: [w0 * 0.88, (w0 + w1) * 0.46, w1 * 0.86],
      heights: [0.28, 0.32, 0.24],
      centerY: [-0.08, -0.10, -0.08],
      square: 0.84,
      detail: 0.005
    });
    const underGeo = surfaceGeometry(under, 14, 24);
    underGeo.rotateY(Math.PI);
    mesh(seg, `Sternite_core_${i + 1}`, underGeo, m.pleura);

    if (i > 0 && i < 6) {
      for (const sx of [-1, 1]) {
        mesh(seg, "Heat_vent_slit", sweep(
          [[sx * w0 * 0.78, -0.04, -L * 0.25], [sx * w1 * 0.82, -0.04, -L * 0.72]],
          [0.016, 0.012], 0.4, 6, 8
        ), m.furnaceGlow);
      }
    }
    abdomenSegs.push(seg);
    curParent = seg;
  }

  // Rear centrifuge auger-anchor spike at tail tip
  mesh(curParent, "Tail_dredge_anchor", sweep(
    [[0, -0.02, -0.26], [0, -0.06, -0.58], [0, -0.10, -0.86]],
    [0.14, 0.075, 0.006],
    0.85, 10, 14
  ), m.ridge);

  // 4. 6 Multi-Jointed Spade-Burrowing Legs (Coxa -> Femur -> Tibia -> Tarsus + Digging Spurs)
  const legs = [];
  const hipDefs = [
    [0.54, -0.06, 0.62, 1.38, -0.18, 1.48],
    [0.64, -0.08, 0.22, 1.64, -0.18, 0.24],
    [0.62, -0.10, -0.24, 1.56, -0.18, -1.06]
  ];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const [hx, hy, hz, fx, fy, fz] = hipDefs[i];
      const lengths = [0.22, 0.68 + i * 0.06, 0.66 + i * 0.06, 0.34];
      const radii = [0.11, 0.115, 0.085, 0.048];
      const hip = new THREE.Vector3(side * hx, hy, hz);
      const foot = new THREE.Vector3(side * fx, fy - 0.54, fz);
      const links = [];
      let p = body;

      for (let j = 0; j < lengths.length; j++) {
        const L = lengths[j], r = radii[j];
        const link = makeGroup(p, `Antlion_Leg_${side > 0 ? "R" : "L"}${i + 1}_${j}`, j === 0 ? [hip.x, hip.y, hip.z] : [0, 0, lengths[j - 1]]);
        const surf = shellSurface({
          length: L,
          widths: [r * 0.6, r, r * 0.88, r * 0.55],
          heights: [r * 0.55, r * 0.85, r * 0.78, r * 0.48],
          square: 0.86,
          detail: 0.005
        });
        mesh(link, `Leg_seg_${j}`, surfaceGeometry(surf, 16, 18), m.legs);
        ellipsoid(link, "Rotary_collar", [0, 0, 0.01], [r * 0.65, r * 0.62, r * 0.42], m.membrane, 12);
        if (j === 1 || j === 2) {
          mesh(link, "Spade_keel", sweep(
            [[r * 0.5, r * 0.4, L * 0.12], [r * 0.85, r * 0.45, L * 0.5], [r * 0.5, r * 0.3, L * 0.88]],
            [0.012, 0.022, 0.008], 0.8, 6, 10
          ), m.ridge);
        }
        p = link;
        links.push(link);
      }
      // Curved burrowing spade claws at tarsus tip
      for (const sx of [-0.024, 0.024]) {
        mesh(p, "Spade_talon", sweep(
          [[sx, 0, lengths[3] * 0.8], [sx * 1.4, -0.02, lengths[3] + 0.08], [sx, -0.09, lengths[3] + 0.14]],
          [0.022, 0.016, 0.002], 0.8, 6, 8
        ), m.sting);
      }
      legs.push({ side, index: i, hip, foot, lengths, links });
    }
  }

  const parts = finalizeSculptedRig(root);
  return { root, body, head, jaws, abdomenRoot, abdomenSegs, legs, materials: m, stats: { parts } };
}
