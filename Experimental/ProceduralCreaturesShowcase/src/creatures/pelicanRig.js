import * as THREE from "three";
import { ellipsoid, mesh, scatterDetails, shellSurface, solidPlate, surfaceGeometry, sweep } from "../scorpion/geometry.js";
import { createMaterials } from "../scorpion/materials.js";
import { finalizeSculptedRig, makeGroup } from "./rigHelpers.js";

/**
 * Mechanical Pelican / Heron (Airdrop Scoop-Bomber) — 100% sculpted shellSurface / solidPlate / sweep anatomy.
 */
export function createPelicanRig() {
  const root = new THREE.Group();
  root.name = "Mecha_Pelican_Heron";
  const body = makeGroup(root, "Body", [0, 0, 0]);
  const m = createMaterials();

  // 1. Streamlined Avian Fuselage Torso + Ventral Keel + Layered Tail Fan
  const torsoHull = shellSurface({
    length: 2.35,
    widths: [0.18, 0.44, 0.56, 0.48, 0.24, 0.08],
    heights: [0.16, 0.38, 0.48, 0.42, 0.22, 0.08],
    centerY: [0.06, 0.02, -0.02, 0.02, 0.08, 0.12],
    square: 0.72,
    detail: 0.008,
    groove: 0.012,
    seed: 31
  });
  const torsoGeo = surfaceGeometry(torsoHull, 40, 44);
  torsoGeo.translate(0, 0, -1.10);
  mesh(body, "Avian_fuselage", torsoGeo, m.shell);

  // Dorsal turbine cowling + ventral armored keel
  mesh(body, "Dorsal_spine_rib", sweep([
    [0, 0.30, 0.72], [0, 0.46, 0.15], [0, 0.40, -0.55], [0, 0.20, -1.05]
  ], [0.06, 0.09, 0.07, 0.03], 0.8, 8, 20), m.ridge);
  mesh(body, "Ventral_keel_fin", sweep([
    [0, -0.22, 0.70], [0, -0.42, 0.15], [0, -0.32, -0.55]
  ], [0.05, 0.075, 0.03], 0.8, 8, 16), m.tergite);

  // 5-Blade Airfoil Tail Stabilizer Fan
  const tailFan = makeGroup(body, "Tail_Stabilizer", [0, 0.12, -1.08]);
  for (let b = -2; b <= 2; b++) {
    const f = makeGroup(tailFan, `Tail_Feather_${b + 2}`, [0, 0, 0]);
    f.rotation.y = b * 0.18;
    const fGeo = surfaceGeometry(shellSurface({
      length: 0.92 - Math.abs(b) * 0.08,
      widths: [0.04, 0.10, 0.11, 0.07, 0.02],
      heights: [0.016, 0.018, 0.015, 0.012, 0.006],
      square: 0.76
    }), 16, 14);
    fGeo.rotateY(Math.PI);
    mesh(f, "Tail_airfoil", fGeo, b % 2 === 0 ? m.tergite : m.chela);
  }

  // 2. Articulated 5-Segment S-Curve Crane Neck + Crested Head + Expandable Scoop-Beak Pouch
  const neckSegs = [];
  let np = makeGroup(body, "Neck_Root", [0, 0.16, 1.05]);
  const neckLens = [0.34, 0.34, 0.32, 0.30, 0.28];
  const neckRadii = [0.16, 0.14, 0.125, 0.11, 0.095];
  for (let i = 0; i < neckLens.length; i++) {
    const L = neckLens[i], r = neckRadii[i];
    const seg = makeGroup(np, `Neck_Seg_${i + 1}`, i === 0 ? [0, 0, 0] : [0, 0, neckLens[i - 1] - 0.03]);
    mesh(seg, "Neck_vertebra_casing", surfaceGeometry(shellSurface({
      length: L, widths: [r * 0.95, r * 1.05, r * 0.85], heights: [r * 0.9, r, r * 0.8], square: 0.82, detail: 0.004
    }), 16, 18), i % 2 === 0 ? m.tergite : m.legs);
    ellipsoid(seg, "Neck_bellows_ring", [0, 0, 0.02], [r * 0.88, r * 0.85, 0.06], m.membrane, 12);
    neckSegs.push(seg);
    np = seg;
  }

  // Crested Heron-Pelican Head
  const head = makeGroup(np, "Head", [0, 0.04, neckLens[4] - 0.02]);
  mesh(head, "Cranium_shell", surfaceGeometry(shellSurface({
    length: 0.52, widths: [0.11, 0.16, 0.15, 0.09], heights: [0.11, 0.15, 0.13, 0.07], square: 0.82, detail: 0.005
  }), 22, 24), m.shell);
  // Swept Heron occipital head-crest plumes
  mesh(head, "Heron_head_crest", sweep([
    [0, 0.12, 0.14], [0, 0.20, -0.18], [0, 0.17, -0.56], [0, 0.12, -0.78]
  ], [0.045, 0.032, 0.018, 0.004], 0.8, 8, 16), m.ridge);
  for (const side of [-1, 1]) {
    ellipsoid(head, "Optic_sensor", [side * 0.13, 0.05, 0.30], [0.048, 0.045, 0.052], m.eye, 14);
  }

  // Long Tapered Hooked Upper Beak
  mesh(head, "Upper_scoop_beak", sweep([
    [0, 0.03, 0.44], [0, 0.02, 0.95], [0, -0.01, 1.48], [0, -0.09, 1.72]
  ], [0.105, 0.075, 0.042, 0.006], 0.72, 12, 28), m.chela);
  mesh(head, "Beak_dorsal_ridge", sweep([
    [0, 0.11, 0.46], [0, 0.08, 1.05], [0, 0.02, 1.56]
  ], [0.020, 0.014, 0.005], 0.8, 6, 16), m.ridge);

  // Hinged Lower Jaw + Expandable Ribbed Pelican Cargo Pouch!
  const lowerJaw = makeGroup(head, "Lower_Beak_Jaw", [0, -0.04, 0.38]);
  for (const side of [-1, 1]) {
    mesh(lowerJaw, "Mandible_frame_rail", sweep([
      [side * 0.09, 0, 0], [side * 0.08, -0.02, 0.56], [side * 0.03, -0.02, 1.08], [0, 0.01, 1.28]
    ], [0.028, 0.022, 0.016, 0.008], 0.8, 8, 18), m.ridge);
  }
  // Ribbed expanding scoop-pouch basket
  const pouch = makeGroup(lowerJaw, "Scoop_Pouch", [0, -0.02, 0.10]);
  const pouchSurf = (u, v) => {
    const a = (v - 0.5) * Math.PI; // -pi/2 .. +pi/2 underbelly
    const w = 0.12 * Math.sin(u * Math.PI) + 0.04;
    const depth = 0.34 * Math.sin(u * Math.PI) + 0.03;
    const rib = 0.014 * Math.sin(u * Math.PI * 10);
    return new THREE.Vector3(Math.sin(a) * w, -Math.cos(a) * (depth + rib), u * 1.15);
  };
  mesh(pouch, "Expandable_cargo_pouch", solidPlate(pouchSurf, 24, 28, 0.014), m.furnaceGlow);
  const pouchCenter = makeGroup(pouch, "Pouch_Payload_Mount", [0, -0.18, 0.56]);

  // 3. Twin Multi-Jointed Airfoil Wings (Shoulder -> Elbow -> Wrist + 9 Individual Swept Feathers!)
  const wings = [];
  for (const side of [-1, 1]) {
    const shoulder = makeGroup(body, `Wing_Shoulder_${side > 0 ? "R" : "L"}`, [side * 0.44, 0.18, 0.32]);
    ellipsoid(shoulder, "Shoulder_gimbal", [0, 0, 0], [0.16, 0.15, 0.16], m.membrane, 12);

    // Inner wing spar (Shoulder -> Elbow)
    const innerLen = 1.45;
    const innerSpar = surfaceGeometry(shellSurface({
      length: innerLen, widths: [0.14, 0.18, 0.15, 0.11], heights: [0.08, 0.09, 0.075, 0.06], square: 0.78
    }), 18, 18);
    innerSpar.rotateY(side * Math.PI * 0.5);
    mesh(shoulder, "Wing_humerus_spar", innerSpar, m.tergite);

    // Secondary airfoil feathers along inner wing
    for (let f = 0; f < 4; f++) {
      const fGeo = surfaceGeometry(shellSurface({
        length: 0.96 - f * 0.04, widths: [0.05, 0.11, 0.10, 0.03], heights: [0.014, 0.016, 0.012, 0.006], square: 0.78
      }), 14, 12);
      fGeo.rotateY(Math.PI);
      fGeo.translate(side * (0.28 + f * 0.30), -0.02, -0.05);
      mesh(shoulder, `Secondary_feather_${f}`, fGeo, f % 2 === 0 ? m.chela : m.telson);
    }

    // Outer wing forearm (Elbow -> Wrist)
    const elbow = makeGroup(shoulder, `Wing_Elbow_${side > 0 ? "R" : "L"}`, [side * innerLen, 0, 0]);
    ellipsoid(elbow, "Elbow_hinge", [0, 0, 0], [0.11, 0.10, 0.12], m.membrane, 10);
    const outerLen = 1.55;
    const outerSpar = surfaceGeometry(shellSurface({
      length: outerLen, widths: [0.11, 0.13, 0.09, 0.04], heights: [0.06, 0.065, 0.045, 0.025], square: 0.78
    }), 18, 18);
    outerSpar.rotateY(side * Math.PI * 0.5);
    mesh(elbow, "Wing_forearm_spar", outerSpar, m.shell);

    // 5 Primary swept wingtip airfoil feathers fanning outward!
    for (let f = 0; f < 5; f++) {
      const prim = makeGroup(elbow, `Primary_Feather_${f}`, [side * (0.35 + f * 0.28), 0, -0.04]);
      prim.rotation.y = side * (0.08 + f * 0.14);
      const pGeo = surfaceGeometry(shellSurface({
        length: 1.08 + (f === 2 ? 0.12 : -Math.abs(f - 2) * 0.06),
        widths: [0.045, 0.095, 0.085, 0.022],
        heights: [0.014, 0.015, 0.012, 0.005],
        square: 0.78
      }), 14, 12);
      pGeo.rotateY(Math.PI);
      mesh(prim, "Primary_airfoil_blade", pGeo, f % 2 === 0 ? m.chela : m.ridge);
    }
    wings.push({ side, shoulder, elbow });
  }

  // 4. Twin Articulated Heron Landing Legs (Thigh -> Shin -> 3-Toe Talons)
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = makeGroup(body, `Leg_Hip_${side > 0 ? "R" : "L"}`, [side * 0.26, -0.26, -0.22]);
    mesh(hip, "Thigh_strut", surfaceGeometry(shellSurface({
      length: 0.62, widths: [0.09, 0.11, 0.07], heights: [0.08, 0.10, 0.065], square: 0.85
    }), 14, 14), m.legs);
    const knee = makeGroup(hip, `Leg_Knee_${side > 0 ? "R" : "L"}`, [0, 0, 0.62]);
    ellipsoid(knee, "Knee_drum", [0, 0, 0], [0.075, 0.075, 0.075], m.membrane, 10);
    mesh(knee, "Tarsus_strut", surfaceGeometry(shellSurface({
      length: 0.76, widths: [0.06, 0.065, 0.045], heights: [0.055, 0.06, 0.042], square: 0.85
    }), 14, 14), m.legs);
    const foot = makeGroup(knee, `Talon_Foot_${side > 0 ? "R" : "L"}`, [0, 0, 0.76]);
    for (const ang of [-0.42, 0, 0.42]) {
      mesh(foot, "Talon_toe", sweep([
        [0, 0, 0], [Math.sin(ang) * 0.14, -0.02, Math.cos(ang) * 0.18], [Math.sin(ang) * 0.22, -0.08, Math.cos(ang) * 0.28]
      ], [0.024, 0.018, 0.004], 0.8, 6, 8), m.sting);
    }
    legs.push({ side, hip, knee, foot });
  }

  const parts = finalizeSculptedRig(root);
  return {
    root,
    body,
    neckSegs,
    head,
    lowerJaw,
    pouch,
    pouchCenter,
    wings,
    legs,
    materials: m,
    stats: { parts }
  };
}
