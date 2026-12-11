import * as THREE from "three";
import { ellipsoid, mesh, scatterDetails, shellSurface, solidPlate, surfaceGeometry, sweep } from "../scorpion/geometry.js";
import { createMaterials } from "../scorpion/materials.js";
import { finalizeSculptedRig, makeGroup } from "./rigHelpers.js";

/**
 * Mechanical Stag Beetle (Hydraulic Forklift Juggernaut) — 100% sculpted solidPlate / shellSurface / sweep anatomy.
 */
export function createStagBeetleRig() {
  const root = new THREE.Group();
  root.name = "Mecha_Stag_Beetle";
  const body = makeGroup(root, "Body", [0, 0.78, 0]);
  const m = createMaterials();

  // 1. Broad Armored Head + Elbowed Lamellate Antennae + Flanged Pronotum Shield
  const head = makeGroup(body, "Head_Assembly", [0, 0.04, 0.85]);
  const headHull = shellSurface({
    length: 0.78,
    widths: [0.54, 0.72, 0.68, 0.48],
    heights: [0.28, 0.34, 0.30, 0.20],
    centerY: [0, 0.02, 0, -0.03],
    square: 0.80,
    detail: 0.010,
    groove: 0.014,
    seed: 71
  });
  mesh(head, "Head_armor_capsule", surfaceGeometry(headHull, 32, 36), m.shell);
  scatterDetails(head, headHull, m.ridge, m.setae, { seed: 511, grains: 110, hairs: 0, size: 0.009, dorsalOnly: true });

  for (const side of [-1, 1]) {
    // Compound optics behind horn mounts
    ellipsoid(head, "Compound_optic", [side * 0.62, 0.06, 0.38], [0.10, 0.09, 0.11], m.eye, 14);
    // Elbowed lamellate stag-beetle antennae
    mesh(head, "Elbowed_antenna", sweep([
      [side * 0.46, 0.02, 0.62],
      [side * 0.86, 0.10, 0.80],
      [side * 1.05, 0.16, 0.56],
      [side * 1.18, 0.19, 0.44]
    ], [0.026, 0.020, 0.018, 0.028], 0.9, 8, 16), m.ridge);
  }

  // Twin Massive Branched Antler-Mandible Forklift Horns (rearing & hoisting unit!)
  const hornsGroup = makeGroup(head, "Forklift_Horns", [0, -0.02, 0.66]);
  for (const side of [-1, 1]) {
    const hornBase = makeGroup(hornsGroup, `Antler_Horn_${side > 0 ? "R" : "L"}`, [side * 0.36, 0, 0]);
    ellipsoid(hornBase, "Horn_hydraulic_drum", [0, 0, 0.05], [0.16, 0.14, 0.16], m.membrane, 14);

    // Sweeping curved primary antler beam
    const mainPts = [
      [0, 0, 0.04],
      [side * 0.28, -0.02, 0.48],
      [side * 0.40, 0.05, 1.02],
      [side * 0.28, 0.20, 1.52],
      [side * 0.06, 0.34, 1.88],
      [-side * 0.10, 0.42, 1.98]
    ];
    mesh(hornBase, "Primary_antler_horn", sweep(mainPts, [0.15, 0.125, 0.10, 0.08, 0.055, 0.012], 0.72, 14, 40), m.chela);
    mesh(hornBase, "Antler_dorsal_keel", sweep(
      mainPts.map(p => [p[0] + side * 0.04, p[1] + 0.05, p[2]]),
      [0.026, 0.024, 0.020, 0.015, 0.010, 0.003],
      0.8, 6, 24
    ), m.ridge);

    // Signature Stag Beetle branched inner fork tines (lower lift-fork + mid gripping tooth)
    mesh(hornBase, "Fork_tine_inner", sweep([
      [side * 0.36, 0.03, 0.88],
      [side * 0.16, 0.06, 1.04],
      [side * 0.04, 0.08, 1.14]
    ], [0.065, 0.045, 0.008], 0.78, 10, 14), m.sting);

    mesh(hornBase, "Fork_tine_upper", sweep([
      [side * 0.26, 0.20, 1.48],
      [side * 0.08, 0.26, 1.66],
      [-side * 0.04, 0.30, 1.72]
    ], [0.050, 0.034, 0.006], 0.78, 10, 12), m.sting);
  }
  const hoistPoint = makeGroup(hornsGroup, "Forklift_Hoist_Cradle", [0, 0.18, 1.38]);

  // Broad Flanged Pronotum Armor Collar
  const pronotum = makeGroup(body, "Pronotum", [0, 0.06, 0.25]);
  const proSurf = (u, v) => {
    const across = Math.sin((v - 0.5) * Math.PI);
    const w = 0.88 + 0.12 * Math.sin(u * Math.PI);
    const arch = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(across), 2.8)), 0.55);
    return new THREE.Vector3(across * w, -0.08 + 0.44 * arch, u * 0.76);
  };
  mesh(pronotum, "Pronotum_shield", solidPlate(proSurf, 24, 48, 0.028), m.shell);
  scatterDetails(pronotum, proSurf, m.ridge, m.setae, { seed: 619, grains: 110, hairs: 0, size: 0.009, dorsalOnly: true });

  // 2. Sculpted Abdomen Core + Glowing Reactor Spine + Split Hinged Elytra Wing-Shells + Inner Rotor Wings
  const abdomen = makeGroup(body, "Abdomen_Chassis", [0, 0.02, 0.25]);
  const coreHull = shellSurface({
    length: 1.56,
    widths: [0.80, 0.92, 0.88, 0.72, 0.42],
    heights: [0.36, 0.42, 0.38, 0.30, 0.18],
    centerY: [-0.08, -0.08, -0.08, -0.06, -0.04],
    square: 0.86,
    detail: 0.006
  });
  const coreGeo = surfaceGeometry(coreHull, 28, 32);
  coreGeo.rotateY(Math.PI);
  mesh(abdomen, "Armored_abdomen_tub", coreGeo, m.prosomalMembrane);

  // Glowing dorsal reactor turbine spine exposed when the elytra hinge open!
  mesh(abdomen, "Dorsal_reactor_core", sweep([
    [0, 0.22, -0.15], [0, 0.28, -0.65], [0, 0.24, -1.15]
  ], [0.16, 0.22, 0.12], 0.65, 10, 16), m.furnaceGlow);

  // Split Left & Right Hinged Elytra Shells + Folding Mechanical Flight Wings
  const elytra = [];
  const innerWings = [];
  for (const side of [-1, 1]) {
    const elyPivot = makeGroup(abdomen, `Elytron_${side > 0 ? "R" : "L"}`, [side * 0.04, 0.36, -0.02]);
    const elySurf = (u, v) => {
      // Half-dome shell covering one side of the beetle's back (u=0 front -> u=1 rear tip)
      const lat = v; // 0 = midline seam -> 1 = outer lateral flank
      const w = (0.86 * (1 - 0.58 * u * u)) * Math.sin(lat * Math.PI * 0.5);
      const drop = 0.46 * (1 - Math.cos(lat * Math.PI * 0.5)) + 0.22 * u * u;
      const flute = 0.012 * Math.sin(lat * Math.PI * 10);
      return new THREE.Vector3(side * w, -drop + flute, -u * 1.54);
    };
    mesh(elyPivot, "Elytron_armor_shell", solidPlate(elySurf, 26, 36, 0.024, side < 0), m.tergite);
    mesh(elyPivot, "Elytron_seam_trim", sweep([
      [side * 0.03, 0.01, -0.05], [side * 0.03, -0.02, -0.78], [side * 0.02, -0.22, -1.50]
    ], [0.016, 0.020, 0.008], 0.8, 6, 16), m.ridge);
    elytra.push({ pivot: elyPivot, side });

    // Folded inner mechanical membrane airfoil wing
    const wPivot = makeGroup(abdomen, `Inner_Wing_${side > 0 ? "R" : "L"}`, [side * 0.22, 0.26, -0.14]);
    const wingBlade = shellSurface({
      length: 1.55,
      widths: [0.08, 0.28, 0.34, 0.24, 0.06],
      heights: [0.02, 0.024, 0.022, 0.016, 0.008],
      square: 0.78,
      detail: 0.003
    });
    const wg = surfaceGeometry(wingBlade, 20, 18);
    wg.rotateY(side * Math.PI * 0.5);
    mesh(wPivot, "Mechanical_membrane_wing", wg, m.telson);
    innerWings.push({ pivot: wPivot, side });
  }

  // 3. 6 Heavy Multi-Segmented Tank-Walker Legs (with outer serrated Tibia spines!)
  const legs = [];
  const hipDefs = [
    [0.64, -0.10, 0.58, 1.52, -0.22, 1.38],
    [0.72, -0.12, 0.04, 1.76, -0.22, 0.04],
    [0.68, -0.12, -0.52, 1.62, -0.22, -1.32]
  ];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const [hx, hy, hz, fx, fy, fz] = hipDefs[i];
      const lengths = [0.24, 0.72 + i * 0.05, 0.70 + i * 0.05, 0.34];
      const radii = [0.125, 0.135, 0.095, 0.052];
      const hip = new THREE.Vector3(side * hx, hy, hz);
      const foot = new THREE.Vector3(side * fx, fy - 0.56, fz);
      const links = [];
      let p = body;

      for (let j = 0; j < lengths.length; j++) {
        const L = lengths[j], r = radii[j];
        const link = makeGroup(p, `Beetle_Leg_${side > 0 ? "R" : "L"}${i + 1}_${j}`, j === 0 ? [hip.x, hip.y, hip.z] : [0, 0, lengths[j - 1]]);
        mesh(link, `Leg_seg_${j}`, surfaceGeometry(shellSurface({
          length: L, widths: [r * 0.65, r, r * 0.9, r * 0.58], heights: [r * 0.58, r * 0.88, r * 0.82, r * 0.52], square: 0.86, detail: 0.006
        }), 16, 18), m.legs);
        ellipsoid(link, "Rotary_collar", [0, 0, 0.01], [r * 0.7, r * 0.65, r * 0.45], m.membrane, 12);
        if (j === 2) {
          // Serrated tibial armor spines along outer edge
          for (let s = 0; s < 3; s++) {
            const sz = L * (0.28 + s * 0.26);
            mesh(link, "Tibial_spur", sweep(
              [[side * r * 0.6, 0, sz], [side * (r + 0.11), -0.02, sz + 0.06]],
              [0.026, 0.003], 0.8, 6, 5
            ), m.ridge);
          }
        }
        p = link;
        links.push(link);
      }
      for (const sx of [-0.025, 0.025]) {
        mesh(p, "Tarsal_claw", sweep(
          [[sx, 0, lengths[3] * 0.82], [sx * 1.4, -0.02, lengths[3] + 0.09], [sx, -0.09, lengths[3] + 0.14]],
          [0.022, 0.016, 0.002], 0.8, 6, 8
        ), m.sting);
      }
      legs.push({ side, index: i, hip, foot, lengths, links });
    }
  }

  const parts = finalizeSculptedRig(root);
  return {
    root,
    body,
    head,
    hornsGroup,
    hoistPoint,
    elytra,
    innerWings,
    legs,
    materials: m,
    stats: { parts }
  };
}
