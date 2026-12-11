import * as THREE from "three";
import { ellipsoid, mesh, scatterDetails, shellSurface, solidPlate, surfaceGeometry, sweep } from "../scorpion/geometry.js";
import { createMaterials } from "../scorpion/materials.js";
import { finalizeSculptedRig, makeGroup } from "./rigHelpers.js";

/**
 * Mechanical Pistol Shrimp (Acoustic Cavitation Shock-Walker) — 100% sculpted shellSurface / solidPlate / sweep anatomy.
 */
export function createPistolShrimpRig() {
  const root = new THREE.Group();
  root.name = "Mecha_Pistol_Shrimp";
  const body = makeGroup(root, "Body", [0, 0.85, 0]);
  const m = createMaterials();

  // 1. Sleek Hydrodynamic Cephalothorax Carapace + Rostrum Spike + Stalked Optics + Long Swept Antennae
  const thorax = makeGroup(body, "Cephalothorax", [0, 0.05, 0.2]);
  const carapaceSurf = (u, v) => {
    const a = (v - 0.5) * Math.PI;
    const w = THREE.MathUtils.lerp(0.56, 0.34, u) * (1.0 + 0.14 * Math.sin(u * Math.PI));
    const h = THREE.MathUtils.lerp(0.46, 0.32, u);
    const x = Math.sin(a) * w;
    const y = Math.cos(a) * h - 0.08;
    const rostrum = (1 - Math.abs(v - 0.5) * 2) ** 3 * Math.max(0, u - 0.72) * 0.95;
    return new THREE.Vector3(x, y, u * 1.45 + rostrum);
  };
  mesh(thorax, "Cephalothorax_carapace", solidPlate(carapaceSurf, 36, 56, 0.025), m.shell);
  scatterDetails(thorax, carapaceSurf, m.ridge, m.setae, { seed: 221, grains: 130, hairs: 0, size: 0.008, dorsalOnly: true });

  const innerHull = shellSurface({
    length: 1.38,
    widths: [0.48, 0.50, 0.44, 0.28],
    heights: [0.34, 0.36, 0.32, 0.20],
    centerY: [-0.08, -0.06, -0.06, -0.04],
    square: 0.85,
    detail: 0.004
  });
  mesh(thorax, "Ventral_chassis", surfaceGeometry(innerHull, 24, 28), m.prosomalMembrane);

  // Stalked compound eyes + twin long arched sweep antennae
  for (const side of [-1, 1]) {
    const eyeStalk = makeGroup(thorax, `Optic_Stalk_${side > 0 ? "R" : "L"}`, [side * 0.16, 0.10, 1.36]);
    mesh(eyeStalk, "Stalk_strut", sweep([[0, 0, 0], [side * 0.06, 0.04, 0.14]], [0.036, 0.030], 1, 8, 6), m.membrane);
    ellipsoid(eyeStalk, "Compound_optic", [side * 0.07, 0.045, 0.16], [0.065, 0.062, 0.068], m.eye, 14);

    mesh(thorax, "Whisker_antenna", sweep([
      [side * 0.18, -0.02, 1.44],
      [side * 0.55, 0.25, 1.85],
      [side * 0.95, 0.65, 1.25],
      [side * 1.15, 0.85, -0.25],
      [side * 1.05, 0.72, -1.65]
    ], [0.035, 0.026, 0.018, 0.010, 0.003], 1, 8, 28), m.ridge);
  }

  // 2. 6 Articulated Overlapping Abdominal Somites + 5-Blade Tail Fan (Telson + 4 Uropods)
  const tailRoot = makeGroup(body, "Abdomen_Tail", [0, 0.04, 0.25]);
  const somiteLengths = [0.38, 0.40, 0.42, 0.40, 0.38, 0.36];
  const somiteWidths = [0.54, 0.56, 0.52, 0.45, 0.36, 0.27];
  const abdomenSegs = [];
  let parent = tailRoot;

  for (let i = 0; i < somiteLengths.length; i++) {
    const L = somiteLengths[i];
    const w0 = somiteWidths[i];
    const w1 = somiteWidths[Math.min(somiteLengths.length - 1, i + 1)] * 0.96;
    const seg = makeGroup(parent, `Somite_${i + 1}`, i === 0 ? [0, 0, 0] : [0, 0, -(somiteLengths[i - 1] - 0.04)]);
    const surf = (u, v) => {
      const a = (v - 0.5) * Math.PI;
      const w = THREE.MathUtils.lerp(w0, w1, u);
      const h = w * 0.86;
      return new THREE.Vector3(Math.sin(a) * w, Math.cos(a) * h - 0.12, -u * L);
    };
    mesh(seg, `Somite_armor_${i + 1}`, solidPlate(surf, 18, 36, 0.022), m.tergite);
    ellipsoid(seg, "Somite_joint", [0, -0.06, -0.02], [w0 * 0.78, w0 * 0.56, 0.08], m.pleura, 14);
    mesh(seg, "Somite_bronze_rim", sweep([
      [-w1 * 0.88, -0.08, -L * 0.92],
      [0, w1 * 0.74, -L * 0.92],
      [w1 * 0.88, -0.08, -L * 0.92]
    ], [0.012, 0.018, 0.012], 0.8, 6, 16), m.ridge);
    abdomenSegs.push(seg);
    parent = seg;
  }

  // 5-Blade Airfoil Tail Fan (Center Telson + 4 Splayed Uropod Fins)
  const tailFan = makeGroup(parent, "Tail_Fan", [0, -0.04, -somiteLengths[5]]);
  const bladeAngles = [-0.62, -0.30, 0, 0.30, 0.62];
  for (let b = 0; b < bladeAngles.length; b++) {
    const fin = makeGroup(tailFan, `Tail_Blade_${b}`, [0, 0, 0]);
    fin.rotation.y = bladeAngles[b];
    const bladeSurf = shellSurface({
      length: b === 2 ? 0.68 : 0.62,
      widths: [0.06, 0.14, 0.16, 0.11, 0.04],
      heights: [0.025, 0.028, 0.024, 0.018, 0.008],
      square: 0.78,
      detail: 0.003
    });
    const bg = surfaceGeometry(bladeSurf, 18, 18);
    bg.rotateY(Math.PI);
    mesh(fin, "Airfoil_tail_blade", bg, b % 2 === 0 ? m.telson : m.chela);
  }

  // 3. Asymmetric Signature Claws: MASSIVE Right Cavitation Snapper Claw + Slender Left Balance Claw
  // Right Major Cavitation Snapper
  const snapArm = makeGroup(body, "Snapper_Arm_R", [0.46, -0.10, 1.32]);
  const merusR = makeGroup(snapArm, "Snapper_Merus_R", [0, 0, 0]);
  mesh(merusR, "Merus_shell", surfaceGeometry(shellSurface({
    length: 0.56, widths: [0.10, 0.16, 0.14, 0.11], heights: [0.10, 0.15, 0.13, 0.10], square: 0.85, detail: 0.007
  }), 22, 22), m.chela);
  ellipsoid(merusR, "Merus_collar", [0, 0, 0.02], [0.12, 0.11, 0.10], m.membrane, 12);

  const palmPivot = makeGroup(merusR, "Snapper_Palm_R", [0, 0.04, 0.56]);
  // Massive swollen asymmetric snapping chamber!
  const giantPalm = shellSurface({
    length: 1.24,
    widths: [0.13, 0.38, 0.48, 0.42, 0.24, 0.09],
    heights: [0.12, 0.34, 0.42, 0.36, 0.20, 0.08],
    centerX: [0, 0.04, 0.08, 0.06, 0.02, -0.04],
    centerY: [0, 0.03, 0.04, 0.01, -0.02, -0.02],
    square: 0.88,
    detail: 0.010,
    seed: 55
  });
  mesh(palmPivot, "Giant_snapper_chamber", surfaceGeometry(giantPalm, 48, 48), m.chela);
  scatterDetails(palmPivot, giantPalm, m.ridge, m.setae, { seed: 912, grains: 180, hairs: 0, size: 0.011 });

  // Glowing acoustic pressure reservoir window + bronze reinforcement ribs on giant claw
  ellipsoid(palmPivot, "Acoustic_pressure_core", [0.14, 0.06, 0.62], [0.22, 0.18, 0.34], m.furnaceGlow, 16);
  mesh(palmPivot, "Snapper_dorsal_keel", sweep([
    [0.02, 0.28, 0.22], [0.08, 0.40, 0.56], [0.06, 0.34, 0.92], [-0.04, 0.16, 1.20]
  ], [0.028, 0.034, 0.026, 0.010], 0.8, 8, 20), m.ridge);

  // Fixed anvil jaw + plunger socket
  mesh(palmPivot, "Anvil_socket_jaw", sweep([
    [0.04, -0.04, 0.96], [0.0, -0.08, 1.26], [-0.08, -0.05, 1.56], [-0.14, 0.02, 1.72]
  ], [0.14, 0.11, 0.072, 0.018], 0.82, 12, 24), m.telson);

  // Articulated Cocking Dactyl Hammer (rotates back to charge, snaps shut to fire cavitation shock-cone!)
  const dactylHammer = makeGroup(palmPivot, "Dactyl_Hammer_R", [-0.20, 0.08, 0.98]);
  ellipsoid(dactylHammer, "Hammer_hinge_drum", [0, 0, 0.02], [0.12, 0.11, 0.11], m.membrane, 14);
  mesh(dactylHammer, "Dactyl_hammer_blade", sweep([
    [0, 0, 0], [-0.06, 0.12, 0.26], [-0.02, 0.10, 0.54], [0.08, -0.04, 0.72]
  ], [0.12, 0.105, 0.075, 0.025], 0.8, 12, 22), m.sting);
  // Cavitation plunger pin protruding into socket
  mesh(dactylHammer, "Cavitation_plunger", sweep([
    [0.04, -0.02, 0.42], [0.06, -0.14, 0.46]
  ], [0.045, 0.036], 1, 8, 6), m.furnaceGlow);

  const muzzlePoint = makeGroup(palmPivot, "Cavitation_Muzzle", [-0.12, 0.0, 1.66]);

  // Left Minor Balance Claw
  const minorArm = makeGroup(body, "Minor_Arm_L", [-0.40, -0.14, 1.32]);
  mesh(minorArm, "Minor_merus", surfaceGeometry(shellSurface({
    length: 0.48, widths: [0.06, 0.08, 0.06], heights: [0.06, 0.08, 0.06], square: 0.85
  }), 16, 16), m.legs);
  const minorPalm = makeGroup(minorArm, "Minor_Palm_L", [0, 0, 0.48]);
  mesh(minorPalm, "Minor_hand", surfaceGeometry(shellSurface({
    length: 0.52, widths: [0.06, 0.11, 0.08, 0.03], heights: [0.05, 0.09, 0.07, 0.03], square: 0.85
  }), 18, 18), m.chela);
  mesh(minorPalm, "Minor_jaw_1", sweep([[0.02, 0, 0.44], [0.01, -0.02, 0.70]], [0.03, 0.005], 0.8, 8, 10), m.sting);
  mesh(minorPalm, "Minor_jaw_2", sweep([[-0.03, 0.02, 0.44], [-0.01, 0.01, 0.68]], [0.026, 0.004], 0.8, 8, 10), m.ridge);

  // 4. 8 Slender Articulated Walking Legs
  const legs = [];
  const legZ = [1.08, 0.78, 0.48, 0.18];
  const footZ = [1.45, 0.85, 0.25, -0.35];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const lengths = [0.16, 0.56 + i * 0.03, 0.54 + i * 0.03, 0.26];
      const radii = [0.065, 0.060, 0.044, 0.026];
      const hip = new THREE.Vector3(side * 0.44, -0.18, legZ[i]);
      const foot = new THREE.Vector3(side * (1.28 + (i === 1 || i === 2 ? 0.14 : 0)), -0.85, footZ[i]);
      const links = [];
      let p = body;
      for (let j = 0; j < lengths.length; j++) {
        const L = lengths[j], r = radii[j];
        const link = makeGroup(p, `Shrimp_Leg_${side > 0 ? "R" : "L"}${i + 1}_${j}`, j === 0 ? [hip.x, hip.y, hip.z] : [0, 0, lengths[j - 1]]);
        mesh(link, `Leg_seg_${j}`, surfaceGeometry(shellSurface({
          length: L, widths: [r * 0.65, r, r * 0.85, r * 0.55], heights: [r * 0.6, r * 0.9, r * 0.8, r * 0.5], square: 0.85, detail: 0.003
        }), 12, 14), m.legs);
        ellipsoid(link, "Joint_collar", [0, 0, 0.01], [r * 0.7, r * 0.65, r * 0.45], m.membrane, 10);
        p = link;
        links.push(link);
      }
      legs.push({ side, index: i, hip, foot, lengths, links });
    }
  }

  const parts = finalizeSculptedRig(root);
  return {
    root,
    body,
    thorax,
    abdomenSegs,
    tailFan,
    snapArm,
    palmPivot,
    dactylHammer,
    muzzlePoint,
    minorArm,
    legs,
    materials: m,
    stats: { parts }
  };
}
