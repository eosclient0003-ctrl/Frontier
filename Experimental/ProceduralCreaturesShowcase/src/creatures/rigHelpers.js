import * as THREE from "three";
import { clamp, consolidate, smooth } from "../scorpion/geometry.js";

const axisZ = new THREE.Vector3(0, 0, 1);

export function makeGroup(parent, name, pos = [0, 0, 0]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
}

/**
 * Tripod gait for 6-legged insects (Antlion, Stag Beetle) & wave gait for 8-legged Shrimp.
 */
export function arthropodFootCycle(time, index, side, legPairs = 3) {
  const period = 1.15;
  const duty = 0.64;
  const stride = 0.56;
  const lift = 0.22;
  const offset = legPairs === 3
    ? (index % 2 === 0 ? 0.0 : 0.5)
    : [0.0, 0.52, 0.12, 0.64][index % 4];
  const phase = ((time / period + offset + (side < 0 ? 0.5 : 0)) % 1 + 1) % 1;
  const stance = phase < duty;
  if (stance) {
    return { z: stride * (0.5 - phase / duty), y: 0, stance, phase };
  }
  const swing = (phase - duty) / (1 - duty);
  return {
    z: stride * (-0.5 + smooth(swing)),
    y: lift * Math.pow(Math.sin(Math.PI * swing), 1.45),
    stance,
    phase
  };
}

/**
 * Analytic 2-bone knee solve with customizable outward/upward pole bias.
 */
export function solveArchedKnee(start, end, l1, l2, poleDir) {
  const delta = end.clone().sub(start);
  const rawDistance = delta.length();
  const distance = clamp(rawDistance, Math.abs(l1 - l2) + 0.0005, l1 + l2 - 0.0005);
  const direction = delta.normalize();
  const a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const orthoPole = poleDir.clone().addScaledVector(direction, -poleDir.dot(direction));
  if (orthoPole.lengthSq() < 1e-5) orthoPole.set(0, 1, 0);
  orthoPole.normalize();
  return start.clone().addScaledVector(direction, a).addScaledVector(orthoPole, height);
}

/**
 * Pose a 4-link arthropod leg (Coxa -> Femur -> Tibia -> Tarsus) given a foot target in body-local space.
 */
export function poseArthropodLeg(leg, footLocal) {
  const { hip, lengths, side } = leg;
  const horiz = footLocal.clone().sub(hip).setY(0);
  if (horiz.lengthSq() < 1e-5) horiz.set(side, 0, 0);
  horiz.normalize();

  const coxaDir = horiz.clone().multiplyScalar(0.95).setY(0.30).normalize();
  const tarsusDir = horiz.clone().multiplyScalar(0.96).setY(-0.28).normalize();

  const p0 = hip.clone();
  const p1 = p0.clone().addScaledVector(coxaDir, lengths[0]);
  const p3 = footLocal.clone().addScaledVector(tarsusDir, -lengths[3]);
  const pole = new THREE.Vector3(side * 0.25, 1.0, 0).normalize();
  const p2 = solveArchedKnee(p1, p3, lengths[1], lengths[2], pole);

  const pts = [p0, p1, p2, p3, footLocal];
  let prev = new THREE.Quaternion();
  for (let i = 0; i < leg.links.length; i++) {
    const dir = pts[i + 1].clone().sub(pts[i]).normalize();
    const worldQ = new THREE.Quaternion().setFromUnitVectors(axisZ, dir);
    leg.links[i].quaternion.copy(prev.clone().invert().multiply(worldQ)).normalize();
    prev = worldQ;
  }
}

/**
 * Consolidate static sibling meshes per group and compute explicit orthonormal tangents for PBR normal maps.
 */
export function finalizeSculptedRig(root) {
  consolidate(root);
  let parts = 0;
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material;
      if (mat && mat.normalMap && obj.geometry.getAttribute("uv")) {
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
  return parts;
}
