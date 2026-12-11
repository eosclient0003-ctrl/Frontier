import * as THREE from "three";
import { buildForgedArmorTextures } from "./envUtils.js";

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _pDir = new THREE.Vector3();

/**
 * Shared high-craft industrial mecha materials (forged steel, oxidized bronze, piston chrome, furnace glow).
 */
export function buildMechaMaterials() {
  const tex = buildForgedArmorTextures("#4d535c", "#14171c");
  const armorSteel = new THREE.MeshStandardMaterial({
    color: 0x3b414a,
    map: tex.colorTex,
    bumpMap: tex.bumpTex,
    bumpScale: 0.14,
    roughnessMap: tex.roughTex,
    roughness: 0.34,
    metalness: 0.86
  });
  const trussSteel = new THREE.MeshStandardMaterial({
    color: 0x525963,
    bumpMap: tex.bumpTex,
    bumpScale: 0.08,
    roughness: 0.36,
    metalness: 0.88
  });
  const oxidizedBronze = new THREE.MeshStandardMaterial({
    color: 0xa66a38,
    bumpMap: tex.bumpTex,
    bumpScale: 0.10,
    roughness: 0.32,
    metalness: 0.88
  });
  const pistonChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.96
  });
  const innerSpine = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.56,
    metalness: 0.72
  });
  const conduitDark = new THREE.MeshStandardMaterial({
    color: 0x202329,
    roughness: 0.62,
    metalness: 0.45
  });
  const furnaceGlow = new THREE.MeshStandardMaterial({
    color: 0xff9238,
    emissive: 0xff4e08,
    emissiveIntensity: 2.8,
    roughness: 0.22
  });
  const hotFilament = new THREE.MeshBasicMaterial({ color: 0xffdf88 });
  const copperCoil = new THREE.MeshStandardMaterial({
    color: 0xd47632,
    roughness: 0.28,
    metalness: 0.90
  });

  return {
    armorSteel,
    trussSteel,
    oxidizedBronze,
    pistonChrome,
    innerSpine,
    conduitDark,
    furnaceGlow,
    hotFilament,
    copperCoil
  };
}

/**
 * Beveled armored tergite carapace plate (sculpted scorpion dorsal armor via ExtrudeGeometry).
 */
export function buildTergitePlateGeometry(width = 3.2, depth = 1.6, arch = 0.75) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.quadraticCurveTo(-hw * 0.72, arch * 1.15, 0, arch);
  shape.quadraticCurveTo(hw * 0.72, arch * 1.15, hw, 0);
  shape.lineTo(hw * 0.86, -0.22);
  shape.quadraticCurveTo(0, arch * 0.65, -hw * 0.86, -0.22);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.10,
    bevelThickness: 0.12
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted prosoma head-shield geometry (curved scorpion front carapace).
 */
export function buildProsomaShieldGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-2.6, -2.6);
  shape.lineTo(2.6, -2.6);
  shape.quadraticCurveTo(3.2, 0.4, 1.9, 2.8);
  shape.lineTo(0.8, 3.2);
  shape.lineTo(0.0, 2.5);
  shape.lineTo(-0.8, 3.2);
  shape.lineTo(-1.9, 2.8);
  shape.quadraticCurveTo(-3.2, 0.4, -2.6, -2.6);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.15,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.24,
    bevelThickness: 0.28
  });
  geo.rotateX(Math.PI * 0.5);
  geo.translate(0, 0.7, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Open structural lattice truss segment with side rails & diagonal oxidized-bronze cross-braces.
 */
export function createOpenTrussSegment(length, widthStart, widthEnd, depth, mats, bays = 4) {
  const truss = new THREE.Group();
  const railGeo = new THREE.BoxGeometry(0.14, depth, length);
  const halfSpan = 0.25 * (widthStart + widthEnd);
  const splayAng = Math.atan2((widthStart - widthEnd) * 0.5, length);
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, mats.trussSteel);
    rail.position.set(sx * halfSpan, 0, length * 0.5);
    rail.rotation.y = sx * splayAng;
    rail.castShadow = true;
    truss.add(rail);
  }

  const bayLen = length / bays;
  const strutGeo = new THREE.BoxGeometry(0.09, 0.09, 1.0);
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let b = 0; b < bays; b++) {
    const z0 = b * bayLen + 0.04;
    const z1 = (b + 1) * bayLen - 0.04;
    const w0 = THREE.MathUtils.lerp(widthStart, widthEnd, b / bays) * 0.5;
    const w1 = THREE.MathUtils.lerp(widthStart, widthEnd, (b + 1) / bays) * 0.5;
    const sx = (b % 2 === 0) ? 1 : -1;
    pA.set(-sx * w0, 0, z0);
    pB.set(sx * w1, 0, z1);
    dir.subVectors(pB, pA);
    const diag = new THREE.Mesh(strutGeo, mats.oxidizedBronze);
    diag.position.addVectors(pA, pB).multiplyScalar(0.5);
    diag.quaternion.setFromUnitVectors(Z_AXIS, dir.normalize());
    diag.scale.set(1, 1, pA.distanceTo(pB));
    truss.add(diag);
  }
  return truss;
}

/**
 * Curved ribbed hydraulic power conduit hose along a 3D CatmullRom spline.
 */
export function createRibbedConduit(points, radius, ribCount, mats) {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, radius, 10, false), mats.conduitDark);
  tube.castShadow = true;
  group.add(tube);

  const ribGeo = new THREE.TorusGeometry(radius * 1.12, radius * 0.22, 6, 12);
  const pVec = new THREE.Vector3();
  const tVec = new THREE.Vector3();
  for (let i = 1; i < ribCount; i++) {
    const u = i / ribCount;
    curve.getPointAt(u, pVec);
    curve.getTangentAt(u, tVec);
    const rib = new THREE.Mesh(ribGeo, i % 2 === 0 ? mats.oxidizedBronze : mats.trussSteel);
    rib.position.copy(pVec);
    rib.quaternion.setFromUnitVectors(Z_AXIS, tVec);
    group.add(rib);
  }
  return group;
}

/**
 * Multi-ring annular mecha optic sensor housing.
 */
export function createAnnularOptic(radius, mats) {
  const unit = new THREE.Group();
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.15, radius * 1.32, radius * 1.35, 16),
    mats.trussSteel
  );
  barrel.rotation.x = Math.PI * 0.5;
  barrel.castShadow = true;
  unit.add(barrel);

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.08, radius * 0.16, 8, 20), mats.oxidizedBronze);
  bezel.position.z = radius * 0.62;
  unit.add(bezel);

  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, radius * 0.16, 8, 20), mats.furnaceGlow);
  glowRing.position.z = radius * 0.68;
  unit.add(glowRing);

  const filament = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.56, radius * 0.06, 6, 16), mats.hotFilament);
  filament.position.z = radius * 0.71;
  unit.add(filament);

  return unit;
}

const _barrelGeo = new THREE.CylinderGeometry(0.13, 0.15, 1.0, 8);
_barrelGeo.translate(0, 0.5, 0);
_barrelGeo.rotateX(Math.PI * 0.5);

const _rodGeo = new THREE.CylinderGeometry(0.075, 0.075, 1.0, 8);
_rodGeo.translate(0, 0.5, 0);
_rodGeo.rotateX(Math.PI * 0.5);

export function createHydraulicPiston(mats, parentGroup, scale = 1.0) {
  const barrel = new THREE.Mesh(_barrelGeo, mats.oxidizedBronze);
  const rod = new THREE.Mesh(_rodGeo, mats.pistonChrome);
  barrel.scale.set(scale, scale, 1);
  rod.scale.set(scale, scale, 1);
  barrel.castShadow = true;
  parentGroup.add(barrel, rod);
  return { barrel, rod, scale };
}

export function updateHydraulicPiston(piston, ptA, ptB) {
  _pDir.subVectors(ptB, ptA);
  const dist = Math.max(0.05, _pDir.length());
  _pDir.divideScalar(dist);

  const barrelLen = dist * 0.56;
  piston.barrel.position.copy(ptA);
  piston.barrel.quaternion.setFromUnitVectors(Z_AXIS, _pDir);
  piston.barrel.scale.set(piston.scale, piston.scale, barrelLen);

  piston.rod.position.copy(ptB);
  piston.rod.quaternion.setFromUnitVectors(Z_AXIS, _pDir.clone().negate());
  piston.rod.scale.set(piston.scale, piston.scale, dist * 0.62);
}

/**
 * Complete 5-Part Sculpted Mechanical Scorpion Leg:
 * Coxa Hip Clevis -> Open-Truss Femur + Hydraulic Piston -> Armored Patella Knee ->
 * Sculpted Armor-Plated Tibia + Second Hydraulic Piston -> Dual-Prong Steel Talon Foot.
 */
export function createMechaScorpionLeg(mats, femurLen, tibiaLen, scene) {
  const root = new THREE.Group();
  scene.add(root);

  // 1. Hip Coxa Clevis + Chrome Axle
  const coxaGroup = new THREE.Group();
  const clevis = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.95), mats.innerSpine);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.15, 10), mats.pistonChrome);
  axle.rotation.z = Math.PI * 0.5;
  coxaGroup.add(clevis, axle);
  root.add(coxaGroup);

  // 2. Open-Truss Femur Boom + Armored Dorsal Guard
  const femurGroup = new THREE.Group();
  const femurTruss = createOpenTrussSegment(femurLen, 0.78, 0.54, 0.42, mats, 4);
  femurGroup.add(femurTruss);
  const femurPlate = new THREE.Mesh(buildTergitePlateGeometry(0.82, femurLen * 0.68, 0.28), mats.armorSteel);
  femurPlate.position.set(0, 0.22, femurLen * 0.48);
  femurPlate.castShadow = true;
  femurGroup.add(femurPlate);
  root.add(femurGroup);

  // 3. Armored Patella Knee Drum & Shield
  const kneeGroup = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.78, 12), mats.oxidizedBronze);
  drum.rotation.z = Math.PI * 0.5;
  const kneePin = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.98, 10), mats.pistonChrome);
  kneePin.rotation.z = Math.PI * 0.5;
  const kneeShield = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.05, 5), mats.armorSteel);
  kneeShield.rotation.x = -Math.PI * 0.25;
  kneeShield.position.set(0, 0.38, 0.22);
  kneeShield.castShadow = true;
  kneeGroup.add(drum, kneePin, kneeShield);
  root.add(kneeGroup);

  // 4. Tapered Dual-Plate Armor Tibia Foreleg
  const tibiaGroup = new THREE.Group();
  const tibiaTruss = createOpenTrussSegment(tibiaLen, 0.54, 0.26, 0.34, mats, 4);
  tibiaGroup.add(tibiaTruss);
  const shinGuard = new THREE.Mesh(buildTergitePlateGeometry(0.58, tibiaLen * 0.72, 0.22), mats.armorSteel);
  shinGuard.position.set(0, 0.16, tibiaLen * 0.45);
  shinGuard.castShadow = true;
  tibiaGroup.add(shinGuard);
  root.add(tibiaGroup);

  // 5. Articulated Dual-Prong Steel Talon Foot
  const footGroup = new THREE.Group();
  const ankleDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 8), mats.oxidizedBronze);
  ankleDrum.rotation.z = Math.PI * 0.5;
  footGroup.add(ankleDrum);
  for (const sx of [-0.18, 0.18]) {
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.15, 5), mats.pistonChrome);
    prong.rotation.x = Math.PI * 0.62;
    prong.position.set(sx, -0.25, 0.35);
    prong.castShadow = true;
    footGroup.add(prong);
  }
  const heelSpur = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 4), mats.oxidizedBronze);
  heelSpur.rotation.x = -Math.PI * 0.65;
  heelSpur.position.set(0, -0.22, -0.28);
  footGroup.add(heelSpur);
  root.add(footGroup);

  // Dual Hydraulic Actuators (Hip->Femur & Femur->Tibia)
  const hipPiston = createHydraulicPiston(mats, root, 1.15);
  const kneePiston = createHydraulicPiston(mats, root, 1.0);

  return {
    root,
    coxaGroup,
    femurGroup,
    kneeGroup,
    tibiaGroup,
    footGroup,
    hipPiston,
    kneePiston,
    femurLen,
    tibiaLen
  };
}

const _legFwd = new THREE.Vector3();
const _legLook = new THREE.Vector3();
const _pistA = new THREE.Vector3();
const _pistB = new THREE.Vector3();

/**
 * Orient all 5 sculpted mechanical leg assemblies + both live hydraulic pistons cleanly from hip->knee->foot.
 */
export function updateMechaScorpionLeg(rig, hipPos, kneePos, footPos, bodyUp, sideSign) {
  rig.coxaGroup.position.copy(hipPos);
  _legLook.copy(kneePos);
  rig.coxaGroup.lookAt(_legLook);

  // Femur oriented Hip -> Knee
  rig.femurGroup.position.copy(hipPos);
  rig.femurGroup.lookAt(kneePos);

  // Knee shield oriented cleanly at joint
  rig.kneeGroup.position.copy(kneePos);
  _legFwd.subVectors(footPos, hipPos).normalize();
  _legLook.copy(kneePos).add(_legFwd);
  rig.kneeGroup.lookAt(_legLook);

  // Tibia oriented Knee -> Foot
  rig.tibiaGroup.position.copy(kneePos);
  rig.tibiaGroup.lookAt(footPos);

  // Foot planted at ground contact
  rig.footGroup.position.copy(footPos);
  _legFwd.subVectors(footPos, hipPos);
  _legFwd.y = 0;
  if (_legFwd.lengthSq() < 1e-4) _legFwd.set(sideSign, 0, 0);
  _legFwd.normalize();
  rig.footGroup.lookAt(footPos.x + _legFwd.x, footPos.y, footPos.z + _legFwd.z);

  // Hydraulic Hip Piston: below clevis -> mid-underside of femur
  _pistA.copy(hipPos).addScaledVector(bodyUp, -0.68);
  _pistB.lerpVectors(hipPos, kneePos, 0.55).addScaledVector(bodyUp, -0.25);
  updateHydraulicPiston(rig.hipPiston, _pistA, _pistB);

  // Hydraulic Knee Piston: upper femur truss -> upper tibia shin
  _pistA.lerpVectors(hipPos, kneePos, 0.45).addScaledVector(bodyUp, 0.42);
  _pistB.lerpVectors(kneePos, footPos, 0.36).addScaledVector(bodyUp, 0.24);
  updateHydraulicPiston(rig.kneePiston, _pistA, _pistB);
}
