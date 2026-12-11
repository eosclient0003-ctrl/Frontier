import * as THREE from "three";
import { clamp, profile, smooth } from "./geometry.js";
import { solveTailTarget, evaluateTail } from "./tail-ik.js";

const axisZ = new THREE.Vector3(0, 0, 1);

export const GAIT = { period: 1.4, duty: 0.68, stride: 0.62, lift: 0.16 };

export function footCycle(time, index, side) {
  const lag = [0, 0.51, 0.08, 0.59][index];
  const phase = ((time / GAIT.period + lag + (side < 0 ? 0.5 : 0)) % 1 + 1) % 1;
  const stance = phase < GAIT.duty;
  if (stance) return { z: GAIT.stride * (0.5 - phase / GAIT.duty), y: 0, stance, phase };
  const swing = (phase - GAIT.duty) / (1 - GAIT.duty);
  return {
    z: GAIT.stride * (-0.5 + smooth(swing)),
    y: GAIT.lift * Math.pow(Math.sin(Math.PI * swing), 1.5),
    stance,
    phase
  };
}

export function solveKnee(start, end, l1, l2) {
  const delta = end.clone().sub(start), rawDistance = delta.length();
  const distance = clamp(rawDistance, Math.abs(l1 - l2) + 0.0001, l1 + l2 - 0.0001);
  const direction = delta.normalize();
  const a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pole = new THREE.Vector3(0, 1, 0).addScaledVector(direction, -direction.y).normalize();
  return start.clone().addScaledVector(direction, a).addScaledVector(pole, height);
}

/**
 * Pose an anatomical 7-segment scorpion leg (Coxa -> Trochanter -> Femur -> Patella -> Tibia -> Basitarsus -> Telotarsus)
 * given a foot target in body-local space.
 */
export function poseLeg(leg, footLocal) {
  const { hip, lengths } = leg;
  const horizontal = footLocal.clone().sub(hip).setY(0).normalize();
  const proximal = horizontal.clone().multiplyScalar(0.993).setY(0.115).normalize();
  const p0 = hip.clone();
  const p1 = p0.clone().addScaledVector(proximal, lengths[0]);
  const p2 = p1.clone().addScaledVector(proximal, lengths[1]);
  const tibiaDir = horizontal.clone().multiplyScalar(0.74).setY(-0.67).normalize();
  const basiDir = horizontal.clone().multiplyScalar(0.96).setY(-0.28).normalize();
  const teloDir = horizontal.clone().multiplyScalar(0.995).setY(-0.10).normalize();
  const p6 = footLocal.clone().addScaledVector(teloDir, -lengths[6]);
  const p5 = p6.clone().addScaledVector(basiDir, -lengths[5]);
  const p4 = p5.clone().addScaledVector(tibiaDir, -lengths[4]);
  const p3 = solveKnee(p2, p4, lengths[2], lengths[3]);
  const points = [p0, p1, p2, p3, p4, p5, p6, footLocal];
  let prev = new THREE.Quaternion();
  for (let i = 0; i < leg.links.length; i++) {
    const direction = points[i + 1].clone().sub(points[i]).normalize();
    const world = new THREE.Quaternion().setFromUnitVectors(axisZ, direction);
    leg.links[i].quaternion.copy(prev.clone().invert().multiply(world)).normalize();
    prev = world;
  }
}

export function frameQuaternion(forward, up = new THREE.Vector3(0, 1, 0)) {
  const z = forward.clone().normalize();
  const x = up.clone().cross(z).normalize();
  const y = z.clone().cross(x).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).normalize();
}

export function posePalpFrame(p, rig, frame, localContact = new THREE.Vector3(0, 0, 1.35)) {
  const handFrame = new THREE.Quaternion().setFromEuler(new THREE.Euler(frame.pitch, frame.yaw, frame.roll, "YXZ"));
  const scale = rig.root.scale.x || 1;
  const offset = localContact.clone().applyQuaternion(handFrame).multiplyScalar(scale);
  offset.x *= p.side;
  const wrist = frame.contact.clone().sub(offset);
  const inverseBody = rig.body.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bodyWorldPos = rig.body.getWorldPosition(new THREE.Vector3());
  const end = wrist.sub(bodyWorldPos).multiplyScalar(1.0 / scale).applyQuaternion(inverseBody).sub(p.base.position);
  end.x *= p.side;

  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(handFrame);
  forward.x *= p.side;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(handFrame);
  up.x *= p.side;
  forward.applyQuaternion(inverseBody);
  up.applyQuaternion(inverseBody);
  forward.x *= p.side;
  up.x *= p.side;
  const desired = frameQuaternion(forward, up);

  const l1 = 0.86, l2 = 0.84;
  const distance = clamp(end.length(), 0.15, l1 + l2 - 0.00005);
  if (end.length() > distance) end.setLength(distance);
  const direction = end.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const rawPole = new THREE.Vector3(1, 0.11, -0.55);
  const pole = rawPole.clone().addScaledVector(direction, -rawPole.dot(direction)).normalize();
  const height = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const elbow = direction.clone().multiplyScalar(a).addScaledVector(pole, height);

  const femurWorld = frameQuaternion(elbow);
  const patellaWorld = frameQuaternion(end.clone().sub(elbow));
  p.femur.quaternion.copy(femurWorld);
  p.patella.quaternion.copy(femurWorld.clone().invert().multiply(patellaWorld)).normalize();
  p.hand.quaternion.copy(patellaWorld.clone().invert().multiply(desired)).normalize();
  p.finger.rotation.set(0, frame.jawAngle ?? -0.28, 0);
}

export function dorsalEnvelope(z) {
  if (z >= -0.20) {
    const u = clamp((z + 0.20) / 1.58);
    return 0.77 + profile([0.19, 0.30, 0.36, 0.31, 0.16], u) + profile([0, 0.015, 0.035, 0.02, 0], u);
  }
  return profile([0.978, 1.037, 1.090, 1.111, 1.093, 1.065, 0.990, 0.875], clamp((-z - 0.17) / 1.98));
}

export function solveTailWorld(rig, targetWorld, telsonAngle, preferred) {
  const socket = rig.mesosoma.socket;
  const origin = socket.getWorldPosition(new THREE.Vector3());
  const local = socket.worldToLocal(targetWorld.clone());
  const requestedYaw = Math.atan2(local.x, local.z);
  const yaw = clamp(requestedYaw, -0.78, 0.78);
  const socketQ = socket.getWorldQuaternion(new THREE.Quaternion());
  const horizontal = targetWorld.clone().sub(origin).setY(0);
  if (horizontal.lengthSq() < 1e-6) horizontal.set(0, 0, 1);
  horizontal.normalize();
  const forward = new THREE.Vector3(horizontal.x * Math.cos(telsonAngle), -Math.sin(telsonAngle), horizontal.z * Math.cos(telsonAngle));
  forward.applyQuaternion(socketQ.clone().invert()).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const angle = Math.atan2(-forward.y, forward.z);
  const relative = rig.body.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(socketQ);
  const originBody = rig.body.worldToLocal(origin.clone());
  const yAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(relative);
  const zAxis = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(relative);

  const solved = solveTailTarget(local.y, Math.hypot(local.x, local.z), angle, preferred, (y, z, part) => {
    const p = originBody.clone().addScaledVector(yAxis, y).addScaledVector(zAxis, z);
    if (p.z < -1.94 || p.z > 1.32 || Math.abs(p.x) > 0.78) return null;
    const r = [0.245, 0.26, 0.252, 0.235, 0.204][part] * 0.90;
    return { penetration: dorsalEnvelope(p.z) + r + 0.025 - p.y, gradientY: yAxis.y, gradientZ: zAxis.y };
  });
  const end = evaluateTail(solved.rotations).end;
  const point = socket.localToWorld(new THREE.Vector3(Math.sin(yaw) * end.z, end.y, Math.cos(yaw) * end.z));
  return { rotations: solved.rotations, yaw, point, error: point.distanceTo(targetWorld) };
}

export function applyTailFrame(rig, frame) {
  rig.tail.forEach((node, i) => node.rotation.set(frame.rotations[i], i === 0 ? frame.yaw : 0, 0, "YXZ"));
  rig.telson.rotation.set(frame.rotations[5], 0, 0);
}
