import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, reseedNoise, fbm3D, distToSeg2D, clamp, smoothstep } from '../math/noise.js';
import { generateFortressLayout, breachLaneX } from './fortressLayout.js';
import {
  createFortressStructureMaterial,
  createDDayGroundMaterial,
  createStormySkyDome
} from '../materials/ddayMaterials.js';

/**
 * Helper: paint vertex color + `aMatType` (0 = cast concrete, 1 = dark structural steel, 2 = painted olive armor)
 */
function tagPart(geo, r, g, b, matType = 0) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIdx.computeVertexNormals();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');

  const count = nonIdx.attributes.position.count;
  const cols = new Float32Array(count * 3);
  const mats = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    cols[i * 3 + 0] = r;
    cols[i * 3 + 1] = g;
    cols[i * 3 + 2] = b;
    mats[i] = matType;
  }

  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  nonIdx.setAttribute('aMatType', new THREE.BufferAttribute(mats, 1));
  return nonIdx;
}

function makeBox(w, h, d, x, y, z, r, g, b, matType = 0, rx = 0, ry = 0, rz = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return tagPart(geo, r, g, b, matType);
}

function makeCyl(rt, rb, h, segs, x, y, z, r, g, b, matType = 0, rx = 0, ry = 0, rz = 0) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return tagPart(geo, r, g, b, matType);
}

// Extrude a real (z,y) cross-section along X, allowing battered concrete faces,
// trapezoidal buttresses, bevelled coping and tapered steel glacis plates.
function makeProfilePrism(width, profile, x, y, z, r, g, b, matType = 0, bevel = 0) {
  const shape = new THREE.Shape();
  profile.forEach(([pz, py], i) => {
    if (i === 0) shape.moveTo(-pz, py);
    else shape.lineTo(-pz, py);
  });
  shape.closePath();
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 1
  });
  geo.rotateY(Math.PI * 0.5);
  geo.translate(x - depth * 0.5, y, z);
  return tagPart(geo, r, g, b, matType);
}

// Extruded 8-sided coping cap: the taper IN from both ends at the top makes
// a physical V-shaped expansion joint when modules are placed side by side.
function makeVNotchedCoping(w, h, d, x, y, z, r = 0.56, g = 0.57, b = 0.55) {
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.5 + 0.07, 0);
  shape.lineTo(w * 0.5 - 0.07, 0);
  shape.lineTo(w * 0.5, 0.09);
  shape.lineTo(w * 0.5 - 0.04, h * 0.54);
  shape.lineTo(w * 0.5 - 0.31, h);
  shape.lineTo(-w * 0.5 + 0.31, h);
  shape.lineTo(-w * 0.5 + 0.04, h * 0.54);
  shape.lineTo(-w * 0.5, 0.09);
  shape.closePath();
  const bevel = 0.055;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    steps: 1
  });
  geo.translate(x, y, z - d * 0.5 + bevel);
  return tagPart(geo, r, g, b, 0);
}

function makeBolt(x, y, z, radius = 0.065, axis = 'z') {
  return makeCyl(radius, radius * 1.03, 0.09, 6, x, y, z, 0.34, 0.32, 0.29, 1,
    axis === 'z' ? Math.PI * 0.5 : 0, axis === 'x' ? Math.PI * 0.5 : 0);
}

function makeBeamBetween(a, b, w, d, r, g, blue, matType = 1) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const geo = new THREE.BoxGeometry(w, direction.length(), d);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  geo.translate(...start.add(end).multiplyScalar(0.5).toArray());
  return tagPart(geo, r, g, blue, matType);
}

// ============================================================================
// DETAILED PROCEDURAL FORTIFICATION ASSET BUILDERS (ALL 8 USER REFERENCES!)
// ============================================================================

/**
 * 1. CZECH HEDGEHOG (Tschechenigel) — Welded 3-Axis Structural Angle-Iron Tank Obstacle
 *    with central gusset plates & rivets + wrapped barbed wire! (Atlantic Wall authentic)
 */
function buildCzechHedgehogGeometry() {
  const parts = [];
  const beamLength = 3.25;
  const flange = 0.20;
  const gauge = 0.047;

  // Rotating the (1,1,1) diagonal onto world-up gives EXACTLY three 90°
  // mutually perpendicular beams, with the -X, -Y and -Z tips all at y=0.
  const diagonal = new THREE.Vector3(1, 1, 1).normalize();
  const lean = new THREE.Quaternion().setFromUnitVectors(diagonal, new THREE.Vector3(0, 1, 0));
  const hubY = beamLength / (2 * Math.sqrt(3));
  const localAxes = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1)
  ];
  const up = new THREE.Vector3(0, 1, 0);

  // A single, genuinely L-shaped angle-iron cross section (not three crossing boxes).
  // Its main flange is shorter at both ends; exposed narrow ears produce the characteristic
  // notched Tschechenigel beam ends seen on real riveted tank obstacles.
  const angleShape = new THREE.Shape();
  const q = flange * 0.5;
  angleShape.moveTo(-q, -q);
  angleShape.lineTo(q, -q);
  angleShape.lineTo(q, -q + gauge);
  angleShape.lineTo(-q + gauge, -q + gauge);
  angleShape.lineTo(-q + gauge, q);
  angleShape.lineTo(-q, q);
  angleShape.closePath();

  for (const axis of localAxes) {
    const orient = lean.clone().multiply(new THREE.Quaternion().setFromUnitVectors(up, axis));
    const iron = new THREE.ExtrudeGeometry(angleShape, {
      depth: beamLength - 0.22, bevelEnabled: false, steps: 1
    });
    iron.rotateX(-Math.PI * 0.5); // extrusion direction becomes beam's local +Y axis
    iron.translate(0, -(beamLength - 0.22) * 0.5, 0);
    iron.applyQuaternion(orient);
    iron.translate(0, hubY, 0);
    parts.push(tagPart(iron, 0.24, 0.25, 0.25, 1));

    for (const sign of [-1, 1]) {
      const ear = new THREE.BoxGeometry(flange * 0.70, 0.17, gauge);
      ear.translate(0, sign * (beamLength * 0.5 - 0.082), -q + gauge * 0.5);
      ear.applyQuaternion(orient);
      ear.translate(0, hubY, 0);
      parts.push(tagPart(ear, 0.23, 0.23, 0.22, 1));

      // Two stout rivets at each beam end secure the angle-flange reinforcement.
      for (const offset of [-0.055, 0.055]) {
        const stud = new THREE.CylinderGeometry(0.045, 0.045, 0.075, 6);
        stud.rotateX(Math.PI * 0.5);
        stud.translate(offset, sign * (beamLength * 0.5 - 0.22), -q + gauge * 0.1);
        stud.applyQuaternion(orient);
        stud.translate(0, hubY, 0);
        parts.push(tagPart(stud, 0.37, 0.33, 0.27, 1));
      }
    }

    // Three notched anti-sink sole plates; pad lies HORIZONTAL even though its beam is tilted.
    const foot = axis.clone().multiplyScalar(-beamLength * 0.5).applyQuaternion(lean);
    const footShape = new THREE.Shape();
    [[-0.35, -0.26], [-0.13, -0.26], [0, -0.15], [0.13, -0.26],
      [0.35, -0.26], [0.35, 0.26], [0.13, 0.26], [0, 0.15],
      [-0.13, 0.26], [-0.35, 0.26]].forEach(([x, z], i) => {
      if (i === 0) footShape.moveTo(x, z);
      else footShape.lineTo(x, z);
    });
    footShape.closePath();
    const pad = new THREE.ExtrudeGeometry(footShape, { depth: 0.075, bevelEnabled: false });
    pad.rotateX(-Math.PI * 0.5);
    pad.rotateY(Math.atan2(foot.x, foot.z));
    pad.translate(foot.x, 0.016, foot.z);
    parts.push(tagPart(pad, 0.24, 0.25, 0.24, 1));
    for (const side of [-1, 1]) {
      parts.push(makeBolt(foot.x + side * 0.19, 0.105, foot.z, 0.05, 'y'));
    }
  }

  // Riveted triangular gussets brace each of the three beam intersections.
  for (let i = 0; i < 3; i++) {
    const xAxis = localAxes[i];
    const yAxis = localAxes[(i + 1) % 3];
    const normal = xAxis.clone().cross(yAxis);
    const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, normal);
    for (const sign of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(sign * 0.04, sign * 0.04);
      shape.lineTo(sign * 0.49, sign * 0.05);
      shape.lineTo(sign * 0.05, sign * 0.49);
      shape.closePath();
      const gusset = new THREE.ExtrudeGeometry(shape, { depth: 0.065, bevelEnabled: false });
      gusset.applyMatrix4(basis);
      gusset.applyQuaternion(lean);
      gusset.translate(0, hubY, 0);
      parts.push(tagPart(gusset, 0.19, 0.20, 0.20, 1));
      for (const [dx, dy] of [[0.32, 0.10], [0.10, 0.32]]) {
        const p = xAxis.clone().multiplyScalar(sign * dx)
          .addScaledVector(yAxis, sign * dy).applyQuaternion(lean);
        const stud = new THREE.CylinderGeometry(0.064, 0.064, 0.105, 6);
        stud.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, normal.clone().applyQuaternion(lean)));
        stud.translate(p.x, p.y + hubY, p.z);
        parts.push(tagPart(stud, 0.38, 0.34, 0.26, 1));
      }
    }
  }

  parts.push(makeCyl(0.25, 0.25, 0.30, 6, 0, hubY, 0, 0.19, 0.20, 0.20, 1));
  return mergeGeometries(parts, false);
}

/**
 * 2. HEAVY BARBED-WIRE ENTANGLEMENT & CONCERTINA RAZOR COILS ON STEEL SCREW-PICKETS
 *    (Zero sandbags — pure steel pickets & helical concertina wire!)
 */
function buildBarbedWireSectionGeometry() {
  const parts = [];
  const width = 5.4;

  // 3 angled steel X-pickets across the 5.4m span
  for (let i = -1; i <= 1; i++) {
    const px = i * 2.2;
    parts.push(makeCyl(0.035, 0.035, 1.65, 6, px, 0.65, 0, 0.20, 0.21, 0.22, 1, 0.38, 0, 0));
    parts.push(makeCyl(0.035, 0.035, 1.65, 6, px, 0.65, 0, 0.20, 0.21, 0.22, 1, -0.38, 0, 0));
  }

  // Double stacked concertina razor coils (approximated via dense series of angled steel rings)
  const ringCount = 14;
  for (let r = 0; r < ringCount; r++) {
    const x = -width * 0.5 + (r / (ringCount - 1)) * width;
    // Lower front & rear coils + top crown coil (triple-concertina pyramid!)
    const offsets = [
      [0.42, -0.28],
      [0.42, 0.28],
      [0.92, 0.0]
    ];
    for (const [cy, cz] of offsets) {
      const torus = new THREE.TorusGeometry(0.34, 0.018, 3, 8);
      torus.rotateY(Math.PI * 0.5 + ((r % 2) - 0.5) * 0.28);
      torus.translate(x, cy, cz);
      parts.push(tagPart(torus, 0.28, 0.29, 0.31, 1));
    }
  }

  // Horizontal tensioned barbed strands
  parts.push(makeCyl(0.014, 0.014, width + 0.3, 5, 0, 0.68, 0.32, 0.26, 0.27, 0.28, 1, 0, 0, Math.PI * 0.5));
  parts.push(makeCyl(0.014, 0.014, width + 0.3, 5, 0, 0.68, -0.32, 0.26, 0.27, 0.28, 1, 0, 0, Math.PI * 0.5));

  return mergeGeometries(parts, false);
}

/**
 * 3. DRAGON'S TEETH (Höckerlinie) — Staggered Truncated Reinforced Concrete Pyramids on Concrete Mat
 */
function buildDragonToothGeometry() {
  const parts = [];
  // Truncated 4-sided pyramid
  const tooth = new THREE.CylinderGeometry(0.28, 0.68, 1.38, 4);
  tooth.rotateY(Math.PI * 0.25);
  tooth.translate(0, 0.69, 0);
  parts.push(tagPart(tooth, 0.52, 0.53, 0.51, 0));

  // Sunken concrete foundation pad + top steel mine-hook loop
  parts.push(makeBox(1.35, 0.22, 1.35, 0, 0.08, 0, 0.44, 0.45, 0.43, 0));
  parts.push(makeBox(0.08, 0.14, 0.08, 0, 1.42, 0, 0.20, 0.18, 0.17, 1));

  return mergeGeometries(parts, false);
}

/**
 * 4. BUTTRESSED CONCRETE DEFENSIVE WALL SEGMENT (Directly from User Ref #2!)
 *    Thick cast concrete parapet wall with V-expansion notches on the bevelled coping,
 *    sloped exterior buttress piers, and tie-rod form detail.
 */
function buildButtressedConcreteWallGeometry() {
  const parts = [];
  const W = 9.0;
  const T = 0.86;
  const H = 2.65;

  // Cast-in-place slab + stepped continuous strip footing; individual coping blocks are
  // chamfered on every edge and slope away at joints to leave real, crisp V notches.
  parts.push(makeBox(W + 0.28, 0.34, T + 1.0, 0, 0.11, 0, 0.41, 0.43, 0.42));
  parts.push(makeBox(W, H - 0.12, T, 0, H * 0.5, 0, 0.54, 0.56, 0.55));
  for (let i = -1; i <= 1; i++) {
    parts.push(makeVNotchedCoping(2.95, 0.47, T + 0.28, i * 3.0, H - 0.06, 0));
    // Cast formwork stops / fine cold joints continue below the coping's V-notch.
    if (i !== 1) {
      parts.push(makeBox(0.046, 2.32, 0.018, i * 3.0 + 1.5, 1.35, T * 0.5 + 0.014,
        0.19, 0.20, 0.20, 1));
    }
  }

  // The distinctive sloped, trapezoidal rear buttresses and shorter front piers.
  for (const bx of [-3.45, 0, 3.45]) {
    parts.push(makeProfilePrism(0.86, [
      [-T * 0.5 - 1.68, 0.18], [-T * 0.5 + 0.10, 0.18],
      [-T * 0.5 + 0.10, 2.24], [-T * 0.5 - 0.25, 2.24]
    ], bx, 0, 0, 0.46, 0.48, 0.47, 0, 0.05));
    parts.push(makeProfilePrism(0.92, [
      [-1.06, 0], [-0.25, 0], [-0.24, 0.16], [-0.89, 0.16]
    ], bx, 2.23, 0, 0.57, 0.58, 0.56, 0));
    parts.push(makeProfilePrism(0.60, [
      [T * 0.5, 0.18], [T * 0.5 + 1.02, 0.18],
      [T * 0.5 + 0.20, 1.83], [T * 0.5, 1.83]
    ], bx, 0, 0, 0.45, 0.47, 0.46, 0, 0.045));
    parts.push(makeBox(0.70, 0.16, 0.47, bx, 1.85, T * 0.5 + 0.24, 0.57, 0.58, 0.57));
  }

  // Glacis apron: individually bolted steel sheathing, not a painted rectangular box.
  for (let p = -1; p <= 1; p++) {
    const cx = p * 2.96;
    parts.push(makeProfilePrism(2.72, [
      [T * 0.5 - 0.015, 0.33], [T * 0.5 + 0.31, 0.33],
      [T * 0.5 + 0.07, 1.11], [T * 0.5 - 0.015, 1.11]
    ], cx, 0, 0, 0.26, 0.27, 0.26, 1, 0.025));
    for (const ix of [-1.08, 1.08]) {
      parts.push(makeBolt(cx + ix, 0.58, T * 0.5 + 0.27, 0.060));
      parts.push(makeBolt(cx + ix, 0.98, T * 0.5 + 0.12, 0.060));
    }
  }

  // Recessed round form-tie holes in a repeated two-row casting pattern.  A slim
  // bevelled rim and black inset disc read as actual pinholes, not noise on the shader.
  for (const face of [-1, 1]) {
    for (const x of [-3.75, -2.25, -0.75, 0.75, 2.25, 3.75]) {
      for (const y of [1.42, 2.17]) {
        const faceZ = face * (T * 0.5 + 0.019);
        parts.push(makeCyl(0.095, 0.095, 0.025, 8, x, y, faceZ,
          0.29, 0.30, 0.29, 0, Math.PI * 0.5));
        parts.push(makeCyl(0.059, 0.059, 0.032, 8, x, y, face * (T * 0.5 + 0.041),
          0.045, 0.05, 0.055, 1, Math.PI * 0.5));
      }
    }
  }

  // Continuous rear rifle-step with an armored nosing and water drainage notches.
  parts.push(makeBox(W - 0.34, 0.22, 1.14, 0, 0.63, -1.0, 0.42, 0.44, 0.43));
  parts.push(makeBox(W - 0.34, 0.07, 0.16, 0, 0.77, -1.50, 0.26, 0.27, 0.27, 1));
  for (const x of [-3.0, 0, 3.0]) {
    parts.push(makeBox(0.13, 0.07, 0.28, x, 0.77, -1.47, 0.10, 0.11, 0.12, 1));
  }

  return mergeGeometries(parts, false);
}

/**
 * Bastion curtain module (Refs #3 & #7): sloped riveted glacis, steel joint
 * straps, firing steps, crenellated platforms, and two recessed firing ports.
 * These modules form a CONNECTED zig-zag line rather than scattered blocks.
 */
function buildBastionCurtainSegmentGeometry() {
  const parts = [];
  const W = 9.85;
  const front = 0.62;
  parts.push(makeBox(W, 2.85, 1.24, 0, 1.42, 0, 0.48, 0.50, 0.49));
  parts.push(makeProfilePrism(W, [
    [front, 0.04], [front + 1.18, 0.04],
    [front + 0.32, 2.45], [front, 2.45]
  ], 0, 0, 0, 0.42, 0.44, 0.43, 0, 0.04));

  // 3 separate sloped steel plates, with bolted vertical straps at each joint.
  for (const center of [-3.27, 0, 3.27]) {
    parts.push(makeProfilePrism(3.11, [
      [front + 0.32, 0.26], [front + 1.14, 0.26],
      [front + 0.35, 2.26], [front + 0.26, 2.26]
    ], center, 0, 0, 0.29, 0.30, 0.30, 1, 0.025));
    parts.push(makeVNotchedCoping(3.18, 0.34, 1.94, center, 2.82, -0.02));
    for (const side of [-1, 1]) {
      for (const y of [0.46, 1.05, 1.66, 2.17]) {
        parts.push(makeBolt(center + side * 1.38, y,
          front + 1.05 - y * 0.35, 0.068));
      }
    }
  }
  for (const x of [-3.27, 0, 3.27]) {
    parts.push(makeProfilePrism(0.22, [
      [front + 0.31, 0.12], [front + 1.25, 0.12],
      [front + 0.42, 2.40], [front + 0.27, 2.40]
    ], x + 1.62, 0, 0, 0.16, 0.18, 0.19, 1));
  }

  // Stepped concrete parapet on the gunner's side, roof crenellations & embrasures.
  parts.push(makeBox(W, 0.23, 1.35, 0, 1.06, -1.20, 0.41, 0.43, 0.42));
  parts.push(makeBox(W, 0.19, 1.10, 0, 1.56, -1.80, 0.47, 0.48, 0.46));
  for (const x of [-3.95, -2.14, -0.33, 1.48, 3.29]) {
    parts.push(makeBox(0.97, 0.78, 1.27, x, 3.31, -0.03, 0.48, 0.50, 0.49));
    parts.push(makeVNotchedCoping(1.07, 0.19, 1.52, x, 3.67, -0.03));
  }
  for (const x of [-2.45, 2.45]) {
    parts.push(makeBox(1.45, 0.38, 0.025, x, 2.04, front + 0.40, 0.055, 0.058, 0.062, 1));
    parts.push(makeBox(1.72, 0.08, 0.10, x, 2.28, front + 0.47, 0.26, 0.27, 0.27, 1));
    parts.push(makeBox(1.72, 0.08, 0.10, x, 1.82, front + 0.47, 0.26, 0.27, 0.27, 1));
  }
  return mergeGeometries(parts, false);
}

/** At each zig-zag salient, a small six-sided armored observation bastion. */
function buildBastionCornerGeometry() {
  const parts = [];
  parts.push(makeCyl(1.75, 2.18, 2.42, 6, 0, 1.20, 0, 0.43, 0.45, 0.44));
  parts.push(makeCyl(2.10, 2.10, 0.36, 6, 0, 2.56, 0, 0.53, 0.55, 0.53));
  parts.push(makeCyl(1.52, 1.52, 0.18, 6, 0, 2.82, 0, 0.17, 0.19, 0.21, 1));
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3;
    const x = Math.sin(a) * 1.78;
    const z = Math.cos(a) * 1.78;
    parts.push(makeBox(0.18, 2.12, 0.21, x, 1.25, z, 0.23, 0.23, 0.23, 1, 0, a));
    parts.push(makeBox(0.80, 0.25, 0.06, x, 1.84, z + Math.sign(z) * 0.11,
      0.06, 0.07, 0.08, 1, 0, a));
    parts.push(makeBolt(x, 0.50, z + Math.sign(z) * 0.17, 0.07));
  }
  return mergeGeometries(parts, false);
}

/**
 * 5. ARMORED AUTOCANNON TURRET PEDESTAL TOWER (Directly from User Ref #6!)
 *    Tapered olive-green armored pedestal tower with yellow/ochre base hazard band,
 *    split asymmetrical spaced gun shield, heavy long cannon barrel, and side smoke-discharger pods!
 */
function buildArmoredTurretGeometry(includeTallPedestal = true) {
  const parts = [];
  const olive = [0.29, 0.36, 0.23];
  const ochre = [0.70, 0.56, 0.23];
  let yBase = 0;

  if (includeTallPedestal) {
    parts.push(makeCyl(1.88, 2.00, 0.32, 12, 0, 0.13, 0, 0.43, 0.44, 0.42));
    // Ref #6: distinctly TAPERED multi-panel drum with its heavy ochre lower band.
    parts.push(makeCyl(1.17, 1.55, 3.12, 10, 0, 1.76, 0, ...olive, 2));
    parts.push(makeCyl(1.45, 1.56, 0.43, 10, 0, 0.50, 0, ...ochre, 2));
    parts.push(makeCyl(1.30, 1.40, 0.18, 10, 0, 1.13, 0, 0.14, 0.16, 0.16, 1));
    parts.push(makeCyl(1.25, 1.27, 0.24, 10, 0, 3.41, 0, 0.17, 0.20, 0.18, 1));
    parts.push(makeCyl(1.12, 1.12, 0.16, 12, 0, 3.60, 0, 0.48, 0.43, 0.27, 2));

    // Vertical panel seams follow the taper, with latches/rivet heads and recessed hatch.
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI * 2 / 10;
      const s = Math.sin(a);
      const c = Math.cos(a);
      parts.push(makeBeamBetween([s * 1.50, 0.75, c * 1.50],
        [s * 1.18, 3.20, c * 1.18], 0.085, 0.085, 0.15, 0.18, 0.15));
      for (const y of [1.36, 2.49]) {
        const rad = 1.55 - (y - 0.20) * 0.12;
        const stud = makeBolt(s * (rad + 0.06), y, c * (rad + 0.06), 0.062);
        parts.push(stud);
      }
    }
    parts.push(makeBox(0.88, 1.52, 0.07, 0, 2.18, 1.41, 0.19, 0.24, 0.19, 2));
    parts.push(makeBox(0.75, 0.07, 0.11, 0, 2.83, 1.47, 0.08, 0.09, 0.09, 1));
    for (const y of [1.57, 2.33]) {
      parts.push(makeBolt(-0.30, y, 1.47));
      parts.push(makeBolt(0.30, y, 1.47));
    }
    yBase = 3.58;
  }

  // Recessed neck ring, cylindrical trunnion axle & separate hydraulic yoke arms.
  parts.push(makeCyl(1.02, 1.11, 0.18, 12, 0, yBase + 0.08, 0, 0.14, 0.18, 0.17, 1));
  parts.push(makeCyl(0.84, 0.94, 0.35, 12, 0, yBase + 0.34, 0, ...olive, 2));
  parts.push(makeBox(1.92, 0.21, 1.72, 0, yBase + 0.35, 0.10, 0.17, 0.19, 0.18, 1));
  for (const sx of [-0.76, 0.76]) {
    parts.push(makeBox(0.23, 1.02, 1.65, sx, yBase + 0.80, 0.12, 0.24, 0.29, 0.22, 2, 0.08));
    parts.push(makeCyl(0.27, 0.27, 0.32, 10, sx * 1.10, yBase + 0.96,
      0.12, 0.18, 0.19, 0.18, 1, 0, 0, Math.PI * 0.5));
    parts.push(makeBeamBetween([sx, yBase + 0.38, -0.55],
      [sx, yBase + 1.00, 0.45], 0.12, 0.13, 0.17, 0.19, 0.18));
  }
  parts.push(makeBox(0.88, 0.79, 1.55, 0, yBase + 1.05, -0.22, ...olive, 2));
  parts.push(makeBox(0.70, 0.49, 0.14, 0, yBase + 1.06, 0.64, 0.12, 0.14, 0.13, 1));

  // Distinctively ASYMMETRIC curved spaced gun shield, assembled from angled facets.
  for (const [x, y, h, yaw] of [
    [-1.04, 1.10, 1.43, -0.31], [-0.55, 1.22, 1.67, -0.13],
    [0.50, 1.08, 1.32, 0.12], [0.99, 0.91, 1.09, 0.29]
  ]) {
    parts.push(makeBox(0.59, h, 0.17, x, yBase + y, 0.96,
      0.37, 0.43, 0.26, 2, -0.08, yaw));
    parts.push(makeBox(0.51, 0.075, 0.23, x, yBase + y + h * 0.5, 0.97,
      0.65, 0.53, 0.24, 2, -0.08, yaw));
    parts.push(makeBolt(x, yBase + y - h * 0.30, 1.08));
  }
  // Boxy right-hand ammo/sensor pod, sprung lid, shuttered lens & stripe.
  parts.push(makeBox(0.87, 0.78, 1.48, 1.35, yBase + 0.95, 0.08, 0.24, 0.29, 0.22, 2));
  parts.push(makeBox(0.94, 0.09, 1.58, 1.35, yBase + 1.39, 0.08, ...ochre, 2));
  parts.push(makeBox(0.83, 0.70, 0.12, 1.35, yBase + 0.94, 0.87, 0.60, 0.51, 0.26, 2));
  parts.push(makeCyl(0.13, 0.13, 0.09, 12, 1.52, yBase + 0.97, 0.95,
    0.055, 0.10, 0.13, 1, Math.PI * 0.5));
  for (const y of [yBase + 0.68, yBase + 1.23]) {
    parts.push(makeBolt(1.02, y, 0.95));
    parts.push(makeBolt(1.68, y, 0.95));
  }

  // Ref #6: six outward-angled smoke grenade tubes (2 × 3), each with dark open muzzle.
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const x = -1.22 - col * 0.16;
      const y = yBase + 1.20 + row * 0.19;
      const z = 0.24;
      parts.push(makeCyl(0.088, 0.105, 0.57, 9, x, y, z,
        0.27, 0.30, 0.27, 1, Math.PI * 0.39, -0.27, 0));
      parts.push(makeCyl(0.054, 0.054, 0.025, 9, x - 0.05, y + 0.10, z + 0.29,
        0.055, 0.06, 0.06, 1, Math.PI * 0.39, -0.27, 0));
    }
  }

  // Long autocannon barrel/shroud pointing to the beach (+Z). Yellow muzzle hood,
  // four separately visible brake apertures & a real dark bore on its end face.
  parts.push(makeCyl(0.19, 0.23, 4.10, 12, 0, yBase + 1.23, 2.40,
    0.15, 0.17, 0.17, 1, Math.PI * 0.5));
  parts.push(makeBox(0.48, 0.47, 2.34, 0, yBase + 1.23, 1.95,
    0.31, 0.37, 0.24, 2));
  for (const z of [1.18, 1.90, 2.62, 3.05]) {
    parts.push(makeBox(0.53, 0.045, 0.09, 0, yBase + 1.49, z, 0.17, 0.18, 0.17, 1));
  }
  parts.push(makeBox(0.61, 0.59, 0.68, 0, yBase + 1.23, 3.45, ...ochre, 2));
  parts.push(makeCyl(0.25, 0.25, 0.66, 12, 0, yBase + 1.23, 4.62,
    0.17, 0.18, 0.18, 1, Math.PI * 0.5));
  for (const z of [4.37, 4.66, 4.91]) {
    for (const side of [-1, 1]) {
      parts.push(makeBox(0.07, 0.10, 0.16, side * 0.20, yBase + 1.23, z,
        0.035, 0.038, 0.042, 1));
    }
  }
  parts.push(makeCyl(0.135, 0.135, 0.012, 12, 0, yBase + 1.23, 4.97,
    0.025, 0.028, 0.031, 1, Math.PI * 0.5));
  return mergeGeometries(parts, false);
}

/**
 * 6. OCTAGONAL FLAK / QUAD-GUN CASEMATE EMPLACEMENT + RADAR PARABOLIC DISH (Directly from User Ref #1!)
 *    Sloped octagonal concrete revetment walls with exterior steel ribs, access ladder, red stencil accent,
 *    quad-barrel heavy AA/AT turret on central steel grate mount, and adjacent concrete radar-dish bunker!
 */
function buildOctagonalGunBunkerGeometry() {
  const parts = [];
  const apothem = 5.15;
  const segW = 4.27; // 2 * 5.15 * tan(22.5°): precisely joining octagonal facets
  const wallH = 2.78;

  function radialPart(geo, a, r = apothem) {
    geo.rotateY(a);
    geo.translate(Math.sin(a) * r, 0, Math.cos(a) * r);
    parts.push(geo);
  }

  // A genuine HOLLOW 8-sided ring, each side cast as a sloped cross-section.
  // Omit the NORTH rear facet to make a walk-in ladder / ammunition entry.
  for (let s = 0; s < 8; s++) {
    if (s === 4) continue;
    const a = s * Math.PI * 0.25;
    radialPart(makeProfilePrism(segW, [
      [-0.58, 0.05], [0.94, 0.05], [0.41, wallH], [-0.45, wallH]
    ], 0, 0, 0, 0.51, 0.53, 0.51, 0, 0.055), a);
    radialPart(makeVNotchedCoping(segW - 0.06, 0.29, 1.10,
      0, wallH - 0.08, -0.05), a);
    radialPart(makeBox(segW - 0.20, 0.11, 0.15, 0, 1.32, -0.65,
      0.22, 0.24, 0.24, 1), a);

    // Dark bolted sloping I-ribs reinforce every outside facet joint (Ref #1).
    for (const x of [-segW * 0.47, segW * 0.47]) {
      radialPart(makeProfilePrism(0.16, [
        [0.41, 0.10], [1.02, 0.10], [0.51, wallH - 0.12], [0.39, wallH - 0.12]
      ], x, 0, 0, 0.23, 0.22, 0.22, 1), a);
      for (const y of [0.32, 1.10, 2.02, 2.55]) {
        radialPart(makeBolt(x, y, 0.93 - y * 0.18, 0.065), a);
      }
    }
    // Wall drainage scuppers & inset form-tie pinholes above plate height.
    for (const x of [-1.1, 0, 1.1]) {
      radialPart(makeCyl(0.065, 0.065, 0.03, 8, x, 2.39, 0.53,
        0.035, 0.038, 0.04, 1, Math.PI * 0.5), a);
    }
  }

  // Low reinforcing curb, lower recessed floor & steel grating in concentric zones.
  parts.push(makeCyl(4.63, 4.76, 0.42, 8, 0, 0.22, 0, 0.39, 0.40, 0.39));
  parts.push(makeCyl(4.18, 4.18, 0.08, 8, 0, 0.46, 0, 0.18, 0.19, 0.19, 1));
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.58;
    const run = Math.sqrt(4.0 * 4.0 - x * x);
    parts.push(makeBox(0.052, 0.035, run * 2, x, 0.52, 0, 0.30, 0.29, 0.27, 1));
    parts.push(makeBox(run * 2, 0.034, 0.052, 0, 0.54, x, 0.33, 0.32, 0.29, 1));
  }
  for (let s = 0; s < 8; s++) {
    const a = s * Math.PI / 4;
    parts.push(makeBeamBetween([Math.sin(a) * 2.1, 0.55, Math.cos(a) * 2.1],
      [Math.sin(a) * 4.28, 0.55, Math.cos(a) * 4.28],
      0.10, 0.12, 0.15, 0.16, 0.16));
  }

  // Rear opening: two heavily anchored ladder stiles and nine inset rungs.
  for (const x of [-0.55, 0.55]) {
    parts.push(makeBox(0.12, 2.62, 0.15, x, 1.32, -5.66,
      0.22, 0.23, 0.24, 1));
  }
  for (let r = 0; r < 9; r++) {
    parts.push(makeBox(1.18, 0.075, 0.16, 0, 0.24 + r * 0.285, -5.68,
      0.32, 0.30, 0.27, 1));
  }
  // Matching short exterior escape ladder on the beach-facing wall.
  for (const x of [-0.46, 0.46]) {
    parts.push(makeBox(0.10, 2.42, 0.11, x, 1.24, 6.12, 0.25, 0.24, 0.23, 1));
  }
  for (let r = 0; r < 7; r++) {
    parts.push(makeBox(1.00, 0.07, 0.12, 0, 0.31 + r * 0.34, 6.14,
      0.30, 0.29, 0.27, 1));
  }
  // Cast/stencilled emplacement number 22 on the free face beside the ladder.
  for (const cx of [1.02, 1.68]) {
    for (const dy of [-0.33, 0, 0.33]) {
      parts.push(makeBox(0.40, 0.056, 0.043, cx, 1.47 + dy, 5.87,
        0.77, 0.78, 0.74, 1));
    }
    parts.push(makeBox(0.06, 0.36, 0.045, cx + 0.20, 1.64, 5.85,
      0.77, 0.78, 0.74, 1));
    parts.push(makeBox(0.06, 0.36, 0.045, cx - 0.20, 1.30, 5.93,
      0.77, 0.78, 0.74, 1));
  }

  // Eight-sided turret traverse pedestal, ring gear, oil drums and quad-gun mount.
  parts.push(makeCyl(2.12, 2.44, 0.76, 8, 0, 0.91, 0, 0.42, 0.43, 0.41));
  parts.push(makeCyl(1.94, 1.94, 0.14, 16, 0, 1.40, 0, 0.16, 0.18, 0.17, 1));
  parts.push(makeCyl(1.51, 1.64, 0.67, 10, 0, 1.78, 0, 0.28, 0.34, 0.25, 2));
  parts.push(makeBox(2.40, 0.85, 2.05, 0, 2.34, -0.20, 0.30, 0.36, 0.27, 2));
  for (const side of [-1, 1]) {
    // Exposed ammo drum, breech shroud, recoil ram, and a canted outer gun shield.
    parts.push(makeCyl(0.48, 0.48, 0.31, 12, side * 1.42, 2.36, -0.25,
      0.24, 0.28, 0.24, 2, 0, 0, Math.PI * 0.5));
    parts.push(makeCyl(0.32, 0.32, 0.34, 12, side * 1.53, 2.36, -0.25,
      0.17, 0.19, 0.18, 1, 0, 0, Math.PI * 0.5));
    parts.push(makeBox(0.47, 0.91, 1.60, side * 0.81, 2.37, 0.22,
      0.27, 0.31, 0.25, 2));
    parts.push(makeBox(0.34, 1.14, 0.15, side * 1.34, 2.55, 1.03,
      0.29, 0.32, 0.26, 2, 0, side * -0.14));
  }
  for (const x of [-0.78, 0.78]) {
    for (const y of [2.17, 2.59]) {
      parts.push(makeCyl(0.105, 0.16, 4.28, 10, x, y, 2.23,
        0.14, 0.16, 0.16, 1, Math.PI * 0.5));
      parts.push(makeCyl(0.18, 0.18, 0.40, 10, x, y, 4.18,
        0.20, 0.21, 0.20, 1, Math.PI * 0.5));
      parts.push(makeCyl(0.072, 0.072, 0.015, 10, x, y, 4.40,
        0.025, 0.028, 0.03, 1, Math.PI * 0.5));
      parts.push(makeBox(0.19, 0.10, 0.32, x, y + 0.23, 1.63,
        0.42, 0.41, 0.33, 2));
    }
  }

  // Sloped side fire-control / radar block, precast roof, steel plaque and relief wings.
  parts.push(makeProfilePrism(4.05, [
    [-2.42, 0.06], [2.06, 0.06], [1.69, 2.38], [-1.88, 2.38]
  ], -7.62, 0, -0.52, 0.51, 0.53, 0.51, 0, 0.05));
  parts.push(makeVNotchedCoping(4.48, 0.31, 4.32, -7.62, 2.31, -0.52));
  parts.push(makeBox(2.12, 0.92, 0.08, -7.62, 1.35, 1.38,
    0.23, 0.23, 0.22, 1));
  for (const side of [-1, 1]) {
    parts.push(makeBeamBetween([-7.62, 1.75, 1.44],
      [-7.62 + side * 0.83, 1.37, 1.44], 0.10, 0.10,
      0.61, 0.59, 0.48, 1));
    parts.push(makeBeamBetween([-7.62, 1.65, 1.44],
      [-7.62 + side * 0.76, 1.51, 1.44], 0.07, 0.08,
      0.58, 0.55, 0.46, 1));
    parts.push(makeBolt(-7.62 + side * 0.91, 1.06, 1.48));
  }

  // Parabolic radar dish with thick rim, radial stays & receiver feed, held well
  // above the roof by a visibly articulated pedestal and bearing gimbal.
  parts.push(makeCyl(0.22, 0.37, 1.31, 10, -7.62, 3.13, -0.55,
    0.24, 0.25, 0.25, 1));
  parts.push(makeCyl(0.48, 0.48, 0.25, 12, -7.62, 3.73, -0.55,
    0.18, 0.19, 0.20, 1, 0, 0, Math.PI * 0.5));
  const dish = new THREE.SphereGeometry(1.39, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48);
  dish.rotateX(Math.PI * 0.5);
  dish.translate(-7.62, 4.20, 0.03);
  parts.push(tagPart(dish, 0.29, 0.31, 0.31, 1));
  const rim = new THREE.TorusGeometry(1.38, 0.075, 6, 24);
  rim.translate(-7.62, 4.20, 0.08);
  parts.push(tagPart(rim, 0.18, 0.20, 0.21, 1));
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    parts.push(makeBeamBetween([-7.62 + Math.sin(a) * 1.27, 4.20 + Math.cos(a) * 1.27, 0.06],
      [-7.62, 4.20, 0.99], 0.035, 0.035, 0.18, 0.19, 0.18));
  }
  parts.push(makeCyl(0.10, 0.10, 0.78, 10, -7.62, 4.20, 1.30,
    0.30, 0.30, 0.27, 1, Math.PI * 0.5));
  parts.push(makeCyl(0.17, 0.17, 0.12, 10, -7.62, 4.20, 1.77,
    0.15, 0.17, 0.18, 1, Math.PI * 0.5));

  return mergeGeometries(parts, false);
}

/**
 * 7. ZIG-ZAG BASTION CURTAIN WALL + ARTILLERY CASEMATES (Directly from User Ref #3 & Ref #7!)
 *    Angled faceted bastion glacis wall with steel seam straps and firing casemate embrasures.
 */
function buildBastionCasemateBunkerGeometry() {
  const parts = [];

  // Regelbau-derived plan: splayed footprint, thick lower hull, flanking
  // trapezoidal cheeks and an actual shadowed embrasure between the cheeks.
  parts.push(makeBox(10.8, 0.40, 8.85, 0, 0.13, -0.12, 0.38, 0.40, 0.39));
  parts.push(makeProfilePrism(10.10, [
    [-3.75, 0.18], [4.52, 0.18], [3.64, 1.81], [-3.60, 1.81]
  ], 0, 0, 0, 0.47, 0.49, 0.47, 0, 0.08));
  for (const side of [-1, 1]) {
    const x = side * 3.40;
    parts.push(makeProfilePrism(3.05, [
      [-3.65, 1.61], [3.70, 1.61], [4.21, 3.67], [-3.65, 3.67]
    ], x, 0, 0, 0.46, 0.48, 0.46, 0, 0.07));
    parts.push(makeProfilePrism(1.02, [
      [3.53, 0.28], [5.23, 0.28], [4.11, 3.28], [3.53, 3.28]
    ], side * 4.62, 0, 0, 0.38, 0.41, 0.40, 0, 0.04));
    // Sliding armored blast shutter seated in each angled cheek.
    parts.push(makeBox(0.94, 0.47, 0.07, side * 3.42, 2.50, 4.18,
      0.06, 0.07, 0.08, 1));
    for (const y of [2.21, 2.80]) {
      parts.push(makeBolt(side * 2.95, y, 4.23));
      parts.push(makeBolt(side * 3.90, y, 4.23));
    }
  }
  // Black recess behind inset steel jambs, stepped shield and gun barrel.
  parts.push(makeBox(2.48, 1.06, 0.08, 0, 2.52, 3.48,
    0.025, 0.028, 0.031, 1));
  parts.push(makeBox(2.78, 0.14, 0.23, 0, 3.09, 3.73, 0.20, 0.21, 0.21, 1));
  parts.push(makeBox(2.78, 0.14, 0.23, 0, 1.95, 3.73, 0.20, 0.21, 0.21, 1));
  for (const side of [-1, 1]) {
    parts.push(makeBox(0.19, 1.04, 0.20, side * 1.34, 2.53, 3.79,
      0.24, 0.25, 0.24, 1));
    parts.push(makeBolt(side * 1.46, 2.96, 3.94));
    parts.push(makeBolt(side * 1.46, 2.11, 3.94));
  }
  parts.push(makeCyl(0.21, 0.25, 3.40, 12, 0, 2.51, 4.53,
    0.17, 0.18, 0.18, 1, Math.PI * 0.5));
  parts.push(makeCyl(0.31, 0.31, 0.39, 12, 0, 2.51, 6.06,
    0.24, 0.24, 0.22, 1, Math.PI * 0.5));
  parts.push(makeCyl(0.13, 0.13, 0.02, 12, 0, 2.51, 6.27,
    0.025, 0.028, 0.03, 1, Math.PI * 0.5));

  // Sloped bolted front glacis: FOUR separate armour plates + full-height seam straps.
  for (const x of [-3.75, -1.25, 1.25, 3.75]) {
    parts.push(makeProfilePrism(2.30, [
      [4.31, 0.36], [4.67, 0.36], [3.77, 1.64], [3.55, 1.64]
    ], x, 0, 0, 0.29, 0.29, 0.28, 1, 0.018));
    for (const dx of [-0.94, 0.94]) {
      parts.push(makeBolt(x + dx, 0.48, 4.61));
      parts.push(makeBolt(x + dx, 1.48, 3.86));
    }
  }
  for (const x of [-4.98, -2.5, 0, 2.5, 4.98]) {
    parts.push(makeProfilePrism(0.13, [
      [4.37, 0.20], [4.79, 0.20], [3.85, 1.75], [3.58, 1.75]
    ], x, 0, 0, 0.16, 0.17, 0.17, 1));
  }

  // Three nested, chamfered 1.5m overhanging blast-roof tiers.  Dark lower
  // soffit line and cast drip-edge make the opening read as recessed, not a box.
  parts.push(makeBox(11.35, 0.16, 9.43, 0, 3.57, 0.34,
    0.11, 0.13, 0.14, 1));
  parts.push(makeProfilePrism(11.55, [
    [-4.40, 3.61], [5.28, 3.61], [5.14, 4.58], [-4.26, 4.58]
  ], 0, 0, 0, 0.54, 0.56, 0.54, 0, 0.09));
  parts.push(makeVNotchedCoping(8.75, 0.48, 7.95, 0, 4.56, -0.32));
  parts.push(makeBox(6.60, 0.34, 5.85, 0, 5.13, -0.73,
    0.43, 0.45, 0.44));
  parts.push(makeBox(11.58, 0.15, 0.20, 0, 3.73, 5.32,
    0.24, 0.25, 0.24, 1));
  for (const x of [-4.88, -2.45, 0, 2.45, 4.88]) {
    parts.push(makeBox(0.13, 0.18, 0.64, x, 3.72, 5.16,
      0.18, 0.18, 0.18, 1));
  }

  // Rear dogleg blast entrance, hinged armor door, locking bars & vent stacks.
  parts.push(makeBox(3.35, 2.70, 0.82, 2.40, 2.07, -3.82,
    0.45, 0.46, 0.44));
  parts.push(makeBox(1.22, 2.42, 0.08, 2.55, 1.77, -4.27,
    0.045, 0.05, 0.054, 1));
  parts.push(makeBox(1.10, 2.36, 0.17, 2.56, 1.77, -4.36,
    0.18, 0.21, 0.20, 1));
  for (const y of [0.96, 1.75, 2.54]) {
    parts.push(makeBox(1.12, 0.12, 0.20, 2.56, y, -4.43,
      0.32, 0.31, 0.29, 1));
    parts.push(makeBolt(2.13, y, -4.56));
    parts.push(makeBolt(2.98, y, -4.56));
  }
  parts.push(makeBox(0.38, 1.38, 2.27, 1.05, 1.09, -5.34,
    0.44, 0.46, 0.44));
  for (const [x, h] of [[-2.80, 1.12], [-1.50, 0.74]]) {
    parts.push(makeCyl(0.19, 0.25, h, 10, x, 5.26 + h * 0.5, -1.70,
      0.22, 0.24, 0.23, 1));
    parts.push(makeCyl(0.32, 0.32, 0.11, 10, x, 5.26 + h,
      -1.70, 0.13, 0.15, 0.15, 1));
  }
  return mergeGeometries(parts, false);
}

/** Cast a faceted bunker footprint as REAL polygonal concrete, not a box. */
function makeFootprintSlab(points, y, height, color, matType = 0) {
  const outline = new THREE.Shape();
  points.forEach(([x, z], index) => {
    if (index === 0) outline.moveTo(x, -z);
    else outline.lineTo(x, -z);
  });
  outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: height, steps: 1, bevelEnabled: false
  });
  geometry.rotateX(-Math.PI * 0.5);
  geometry.translate(0, y, 0);
  return tagPart(geometry, ...color, matType);
}

/** Two different angled command posts, sheltered INSIDE the seed-made redoubts.
 * Their 9-sided roof plan, tapered armored cheeks and faceted observation
 * cupola echo the photographed infantry-command and stepped gun-emplacement
 * references. The only obstacles around them are concrete, steel and wire. */
function buildFacetedCommandPostGeometry(alternate = false) {
  const parts = [];
  const footprint = alternate
    ? [[-8, -5], [-8, 1], [-4, 5], [1, 7], [6, 5],
      [9, 0], [8, -5], [4, -7], [-5, -7]]
    : [[-8, -6], [-9, -1], [-6, 4], [-2, 7], [4, 7],
      [8, 3], [9, -3], [5, -7], [-5, -7]];
  const roof = footprint.map(([x, z]) => [x * 1.10, z * 1.08]);
  parts.push(makeFootprintSlab(footprint.map(([x, z]) => [x * 1.05, z * 1.05]),
    -0.10, 0.38, [0.36, 0.38, 0.37]));
  parts.push(makeFootprintSlab(footprint, 0.23, alternate ? 3.55 : 3.12,
    [0.45, 0.48, 0.47]));

  // A shadowed continuous observation band, armored coping and a two-tier
  // faceted overhanging roof rather than a simple rectangular pillbox lid.
  parts.push(makeFootprintSlab(roof, alternate ? 3.69 : 3.26, 0.27,
    [0.15, 0.17, 0.18], 1));
  parts.push(makeFootprintSlab(roof, alternate ? 3.97 : 3.55, 0.72,
    [0.53, 0.55, 0.53]));
  parts.push(makeFootprintSlab(roof.map(([x, z]) => [x * 0.84, z * 0.82]),
    alternate ? 4.70 : 4.26, 0.36, [0.40, 0.43, 0.42]));

  // Front facets each have a sunken dark firing slit, armored sill and small
  // vertical steel ribs aligned to THAT facet's actual angled normal.
  const faceEdges = [[2, 3], [3, 4], [4, 5]];
  for (const [start, end] of faceEdges) {
    const [ax, az] = footprint[start];
    const [bx, bz] = footprint[end];
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.hypot(dx, dz);
    const yaw = -Math.atan2(dz, dx);
    const cx = (ax + bx) * 0.5 + Math.sin(yaw) * 0.09;
    const cz = (az + bz) * 0.5 + Math.cos(yaw) * 0.09;
    const slitY = alternate ? 2.30 : 2.00;
    parts.push(makeBox(length * 0.63, 0.39, 0.07, cx, slitY, cz,
      0.025, 0.032, 0.038, 1, 0, yaw));
    for (const sy of [-1, 1]) {
      const px = cx + sy * length * 0.32 * Math.cos(yaw);
      const pz = cz - sy * length * 0.32 * Math.sin(yaw);
      parts.push(makeBox(0.15, 0.60, 0.26, px, slitY, pz,
        0.18, 0.20, 0.20, 1, 0, yaw));
    }
    parts.push(makeBox(length * 0.75, 0.12, 0.29, cx, slitY - 0.29, cz,
      0.29, 0.30, 0.29, 1, 0, yaw));
  }

  // Angled blast cheeks shield the central aperture; the roof-level cupola
  // and its panel seams make this a different silhouette from the Regelbau.
  for (const side of [-1, 1]) {
    parts.push(makeProfilePrism(0.77, [
      [4.5, 0.26], [7.24, 0.26], [5.96, 3.08], [4.52, 3.08]
    ], side * 6.03, 0, 0, 0.38, 0.41, 0.40, 0, 0.04));
    parts.push(makeBox(0.26, 0.50, 0.46, side * 6.28,
      alternate ? 3.84 : 3.51, 4.18, 0.17, 0.19, 0.20, 1));
  }
  parts.push(makeCyl(alternate ? 2.32 : 1.82, 2.70, 1.06, 7,
    0, alternate ? 5.34 : 4.86, -0.85, 0.25, 0.29, 0.28, 1));
  parts.push(makeCyl(alternate ? 2.45 : 1.98, 2.45, 0.29, 7,
    0, alternate ? 6.03 : 5.54, -0.85, 0.49, 0.51, 0.49));
  for (const x of [-1.42, 0, 1.42]) {
    parts.push(makeBox(0.91, 0.20, 0.10, x, alternate ? 5.42 : 4.94,
      1.24, 0.025, 0.03, 0.036, 1));
  }

  // Rear dogleg access without sandbags or vehicle props.
  parts.push(makeBox(1.84, 2.22, 0.09, 3.10, 1.27, -7.19,
    0.07, 0.08, 0.09, 1));
  parts.push(makeBox(2.38, 0.25, 0.43, 3.10, 2.45, -7.32,
    0.24, 0.25, 0.25, 1));
  for (const sy of [0.63, 1.25, 1.86]) {
    parts.push(makeBox(1.65, 0.10, 0.18, 3.10, sy, -7.33,
      0.27, 0.29, 0.28, 1));
  }
  return mergeGeometries(parts, false);
}

/**
 * 8. THREE-DEEP MEGA-CITADEL: 129 x 28m modular tiles = 3,612m left to right.
 *    Outer curtain (24m), inner fortress (53m crest), final citadel (88m crest).
 *    Templates are instanced in small cullable chunks, not merged into a 3.6km
 *    geometry: we preserve close-up detail AND a real screen-wide horizon.
 */
const CITADEL_TILE_W = 28;
const CITADEL_TILE_COUNT = 129; // odd => tile centered on x=0; 3612m total

const CITADEL_TIERS = [
  { name: 'OUTER BASTION', dz: 0, baseY: 0, height: 24, thick: 9.2, crest: 24 },
  { name: 'INNER CURTAIN', dz: -36, baseY: 6, height: 47, thick: 11.6, crest: 53 },
  { name: 'CITADEL KEEP', dz: -78, baseY: 16, height: 72, thick: 15.0, crest: 88 }
];

function buildCitadelCurtainTileGeometry(tier, tierIndex) {
  const parts = [];
  const W = CITADEL_TILE_W;
  const { height: H, baseY: Y, thick: T } = tier;
  const face = T * 0.5;
  const concrete = tierIndex === 0 ? [0.45, 0.48, 0.47]
    : tierIndex === 1 ? [0.48, 0.51, 0.50] : [0.52, 0.54, 0.53];

  // Cast curtain, REAL sloping glacis and a second battered shoulder above it.
  parts.push(makeBox(W + 0.10, H, T, 0, Y + H * 0.5, 0, ...concrete));
  parts.push(makeProfilePrism(W + 0.10, [
    [face - 0.2, Y], [face + 5.0, Y],
    [face + 1.3, Y + H * 0.36], [face - 0.2, Y + H * 0.36]
  ], 0, 0, 0, 0.38, 0.41, 0.40));
  parts.push(makeProfilePrism(W + 0.04, [
    [face - 0.02, Y + H * 0.54], [face + 1.54, Y + H * 0.54],
    [face + 0.42, Y + H * 0.89], [face - 0.02, Y + H * 0.89]
  ], 0, 0, 0, 0.39, 0.42, 0.42));

  // Deep concrete buttresses & black steel channel insets.  Five repetitions
  // WITHIN every tile provide the ribbed AP2/4 facade from user Ref #8.
  for (const x of [-11.2, -5.6, 0, 5.6, 11.2]) {
    parts.push(makeProfilePrism(0.92, [
      [face + 0.35, Y + 0.16], [face + 3.38, Y + 0.16],
      [face + 1.52, Y + H * 0.91], [face + 0.32, Y + H * 0.91]
    ], x, 0, 0, 0.33, 0.36, 0.36, 0, 0.055));
    parts.push(makeProfilePrism(0.22, [
      [face + 3.42, Y + 0.88], [face + 3.56, Y + 0.88],
      [face + 1.60, Y + H * 0.88], [face + 1.43, Y + H * 0.88]
    ], x, 0, 0, 0.16, 0.18, 0.19, 1));
    // Panel form-tie bolt recesses and corroded armor rivets on each rib.
    for (const f of [0.22, 0.43, 0.66, 0.84]) {
      const by = Y + H * f;
      parts.push(makeBolt(x, by, face + 3.54 - f * 2.0, 0.10));
    }
  }

  // Broad steel-riveted lower glacis plates.  Their bolts are in real space.
  for (const px of [-8.4, 0, 8.4]) {
    parts.push(makeProfilePrism(7.78, [
      [face + 2.26, Y + 0.55], [face + 4.55, Y + 0.55],
      [face + 2.18, Y + H * 0.33], [face + 1.78, Y + H * 0.33]
    ], px, 0, 0, 0.26, 0.28, 0.28, 1, 0.035));
    for (const side of [-1, 1]) {
      parts.push(makeBolt(px + side * 3.60, Y + 1.55, face + 4.36, 0.10));
      parts.push(makeBolt(px + side * 3.60, Y + H * 0.28, face + 2.50, 0.10));
    }
  }
  // Bolted steel vertical expansion strap joins adjacent modular tiles.
  for (const side of [-1, 1]) {
    const x = side * (W * 0.5 - 0.15);
    parts.push(makeBox(0.28, H * 0.89, 0.29, x, Y + H * 0.47,
      face + 0.32, 0.17, 0.19, 0.20, 1));
    for (const f of [0.14, 0.36, 0.59, 0.80]) {
      parts.push(makeBolt(x, Y + H * f, face + 0.50, 0.10));
    }
  }

  // Dark recessed gunports, framed casemate apertures & continuous mid-deck.
  for (const x of [-8.3, 8.3]) {
    const portY = Y + H * 0.73;
    parts.push(makeBox(1.75, 0.45, 0.065, x, portY, face + 0.59,
      0.025, 0.03, 0.036, 1));
    for (const s of [-1, 1]) {
      parts.push(makeBox(0.15, 0.60, 0.22, x + s * 0.97, portY,
        face + 0.64, 0.26, 0.27, 0.27, 1));
    }
    parts.push(makeBox(2.25, 0.12, 0.20, x, portY + 0.32, face + 0.64,
      0.25, 0.27, 0.27, 1));
  }
  const deckY = Y + H * 0.55;
  parts.push(makeBox(W + 0.10, 0.62, 3.80, 0, deckY, face + 1.36,
    0.20, 0.23, 0.24, 1));
  parts.push(makeBox(W + 0.10, 0.21, 0.17, 0, deckY + 1.52, face + 3.23,
    0.20, 0.22, 0.23, 1));
  for (const x of [-13.4, -8.6, -3.8, 1.0, 5.8, 10.6, 13.4]) {
    parts.push(makeBox(0.14, 2.10, 0.15, x, deckY + 1.05,
      face + 3.23, 0.18, 0.20, 0.21, 1));
  }

  // Deep cornice, upper patrol catwalk & fully crenellated fighting crest.
  parts.push(makeProfilePrism(W + 0.12, [
    [-T * 0.5 - 0.75, Y + H - 0.40],
    [face + 0.85, Y + H - 0.40],
    [face + 1.44, Y + H + 1.40],
    [-T * 0.5 - 1.14, Y + H + 1.40]
  ], 0, 0, 0, 0.47, 0.50, 0.49));
  parts.push(makeBox(W + 0.10, 0.13, 0.17, 0, Y + H + 1.46,
    face + 1.07, 0.16, 0.18, 0.19, 1));
  for (let i = 0; i < 7; i++) {
    const x = -12 + i * 4;
    parts.push(makeBox(2.65, 1.35, 1.23, x, Y + H + 2.07,
      face + 0.86, 0.43, 0.45, 0.45));
    parts.push(makeVNotchedCoping(2.72, 0.19, 1.44, x,
      Y + H + 2.74, face + 0.86));
  }

  if (tierIndex === 0) {
    // Angled double concertina wire on the OUTER crest; repeated per 28m tile.
    for (const x of [-10.5, -3.5, 3.5, 10.5]) {
      const coil = new THREE.TorusGeometry(0.91, 0.04, 5, 10);
      coil.rotateY(0.52);
      coil.translate(x, Y + H + 4.05, face + 0.48);
      parts.push(tagPart(coil, 0.26, 0.28, 0.29, 1));
    }
  }
  return mergeGeometries(parts, false);
}

// Small 3D-lettered "AP2-4" plaque on the cantilevered Ref #8 watchtower.
function appendWatchtowerSign(parts, y, z) {
  parts.push(makeBox(4.12, 1.43, 0.12, 0, y, z,
    0.09, 0.14, 0.18, 1));
  const strokes = {
    A: ['top', 'middle', 'upperL', 'upperR', 'lowerL', 'lowerR'],
    P: ['top', 'middle', 'upperL', 'upperR', 'lowerL'],
    2: ['top', 'upperR', 'middle', 'lowerL', 'bottom'],
    '-': ['middle'],
    4: ['upperL', 'upperR', 'middle', 'lowerR']
  };
  const xOffsets = [-1.52, -0.77, 0, 0.77, 1.52];
  'AP2-4'.split('').forEach((letter, i) => {
    const cx = xOffsets[i];
    for (const stroke of strokes[letter]) {
      if (stroke === 'top' || stroke === 'middle' || stroke === 'bottom') {
        const dy = stroke === 'top' ? 0.35 : stroke === 'bottom' ? -0.36 : 0;
        parts.push(makeBox(0.44, 0.064, 0.06, cx, y + dy, z + 0.09,
          0.83, 0.86, 0.84, 1));
      } else {
        const dx = stroke.endsWith('L') ? -0.21 : 0.21;
        const dy = stroke.startsWith('upper') ? 0.18 : -0.18;
        parts.push(makeBox(0.065, 0.39, 0.06, cx + dx, y + dy, z + 0.09,
          0.83, 0.86, 0.84, 1));
      }
    }
  });
}

function buildWallSentinelTowerGeometry(tier, tierIndex) {
  const parts = [];
  const H = tier.height;
  const Y = tier.baseY;
  const face = tier.thick * 0.5;
  const front = face + 2.6;

  // Hexagonal integrated bastion pier below a narrow armored elevator shaft.
  parts.push(makeCyl(4.40, 5.35, H + 2.5, 6, 0,
    Y + (H + 2.5) * 0.5, front, 0.42, 0.45, 0.44));
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3;
    parts.push(makeBox(0.18, H * 0.75, 0.30,
      Math.sin(a) * 4.45, Y + H * 0.49,
      front + Math.cos(a) * 4.50, 0.18, 0.19, 0.20, 1, 0, a));
  }
  const shaftY = Y + H + 11.0;
  parts.push(makeBox(5.24, 19.0, 5.15, 0, shaftY,
    front - 0.55, 0.49, 0.52, 0.51));
  // Mid-shaft cantilevered observation deck; ribbed cantilever corbels.
  for (const x of [-3.34, 3.34]) {
    parts.push(makeBeamBetween([x * 0.55, Y + H + 4.70, front + 0.2],
      [x, Y + H + 6.6, front + 3.95], 0.26, 0.29,
      0.20, 0.22, 0.23));
  }
  parts.push(makeBox(11.65, 0.64, 10.10, 0, Y + H + 7.0,
    front + 0.80, 0.20, 0.22, 0.23, 1));
  parts.push(makeBox(11.65, 0.13, 0.15, 0, Y + H + 8.24,
    front + 5.78, 0.18, 0.19, 0.20, 1));
  for (const x of [-5.70, -2.88, 0, 2.88, 5.70]) {
    parts.push(makeBox(0.14, 1.68, 0.15, x, Y + H + 7.83,
      front + 5.76, 0.17, 0.19, 0.20, 1));
  }
  for (const x of [-5.68, 5.68]) {
    parts.push(makeBox(0.15, 1.68, 10.0, x, Y + H + 7.83,
      front + 0.78, 0.18, 0.20, 0.21, 1));
  }

  // Four projecting horizontal louvers and a plaque identifying AP2-4 towers.
  for (let lv = 0; lv < 4; lv++) {
    parts.push(makeBox(5.85, 0.30, 5.65, 0, Y + H + 10.7 + lv * 1.18,
      front - 0.55, 0.17, 0.19, 0.21, 1));
  }
  appendWatchtowerSign(parts, Y + H + 16.40, front + 2.13);
  parts.push(makeBox(6.0, 4.42, 5.9, 0, Y + H + 22.10,
    front - 0.55, 0.15, 0.18, 0.20, 1));
  parts.push(makeBox(7.45, 0.49, 7.20, 0, Y + H + 24.33,
    front - 0.55, 0.43, 0.46, 0.45));
  // Twin vertical floodlight masts are THE recognisable sentinel silhouette.
  for (const side of [-1, 1]) {
    const x = side * 3.12;
    parts.push(makeBox(0.51, 8.20, 0.55, x, Y + H + 25.95,
      front + 2.25, 0.78, 0.83, 0.84, 1));
    parts.push(makeBox(0.89, 1.11, 0.68, x, Y + H + 28.90,
      front + 2.66, 0.96, 0.97, 0.93, 1));
    parts.push(makeBox(0.62, 0.85, 0.025, x, Y + H + 28.90,
      front + 3.02, 0.80, 0.89, 0.92, 1));
  }
  if (tierIndex === 0) {
    parts.push(makeBox(1.15, 1.22, 0.14, 0, Y + H + 8.82,
      front + 5.83, 0.08, 0.09, 0.10, 1));
  }
  return mergeGeometries(parts, false);
}

function appendGateNumber(parts, x, y, z) {
  // Physical industrial "01" on the gate's overhead Ref #4 gantry.
  for (const sy of [-1, 1]) {
    parts.push(makeBox(0.10, 1.0, 0.12, x - 0.69 + sy * 0.30,
      y, z, 0.79, 0.73, 0.60, 1));
  }
  for (const dy of [-0.50, 0.50]) {
    parts.push(makeBox(0.70, 0.10, 0.12, x - 0.69,
      y + dy, z, 0.79, 0.73, 0.60, 1));
  }
  parts.push(makeBox(0.13, 1.12, 0.12, x + 0.62, y, z,
    0.79, 0.73, 0.60, 1));
  parts.push(makeBox(0.45, 0.10, 0.12, x + 0.56, y - 0.51, z,
    0.79, 0.73, 0.60, 1));
}

function buildCitadelGatehouseGeometry(tier) {
  const parts = [];
  const { height: H, baseY: Y, thick: T } = tier;
  const face = T * 0.5;
  const doorH = Math.min(29, H * 0.68 + 2);
  const pierH = H + 9;
  const doorZ = face + 0.12;
  const portalHalfWidth = 9.1;

  // A wall tile is OMITTED at each gate; massive twin piers and lintel are
  // built INSTEAD of hiding solid concrete behind the supposedly open portal.
  for (const side of [-1, 1]) {
    const x = side * 11.58;
    parts.push(makeProfilePrism(5.20, [
      [-T * 0.5 - 1.3, Y], [face + 5.0, Y],
      [face + 1.75, Y + pierH], [-T * 0.5 - 0.90, Y + pierH]
    ], x, 0, 0, 0.43, 0.46, 0.45, 0, 0.075));
    parts.push(makeProfilePrism(0.90, [
      [face + 4.85, Y + 0.4], [face + 5.19, Y + 0.4],
      [face + 1.80, Y + pierH - 0.3], [face + 1.49, Y + pierH - 0.3]
    ], x, 0, 0, 0.16, 0.18, 0.19, 1));
    for (const h of [0.17, 0.40, 0.64, 0.83]) {
      parts.push(makeBolt(x, Y + pierH * h,
        face + 4.95 - h * 3.0, 0.10));
    }
    // Pier's raised watch cupola, steel shutters and front-facing searchlight.
    parts.push(makeBox(4.60, 3.31, 4.72, x, Y + pierH + 1.57,
      0.75, 0.19, 0.22, 0.24, 1));
    parts.push(makeVNotchedCoping(4.9, 0.45, 5.1,
      x, Y + pierH + 3.22, 0.75));
    parts.push(makeBox(2.75, 0.65, 0.08, x, Y + pierH + 1.36,
      3.14, 0.045, 0.05, 0.06, 1));

    const lightX = side * (portalHalfWidth + 0.98);
    parts.push(makeCyl(0.20, 0.30, 12.15, 10, lightX,
      Y + 6.1, face + 7.9, 0.17, 0.18, 0.20, 1));
    parts.push(makeBox(1.16, 0.86, 1.08, lightX, Y + 12.30,
      face + 8.05, 0.84, 0.89, 0.91, 1));
    parts.push(makeBox(0.82, 0.60, 0.04, lightX, Y + 12.30,
      face + 8.61, 0.96, 0.99, 0.95, 1));
  }
  // The continuous lintel arches over a REAL 18.2m-wide gated opening.
  parts.push(makeBox(18.4, Math.max(4.2, H - doorH + 3.0), T + 1.20,
    0, Y + (doorH + H + 3.0) * 0.5, 0,
    0.45, 0.48, 0.47));
  parts.push(makeBox(20.10, 1.03, T + 3.10, 0, Y + H + 2.65,
    0.45, 0.35, 0.38, 0.39));
  parts.push(makeBox(20.20, 0.16, 0.24, 0, Y + H + 1.99,
    face + 1.60, 0.15, 0.17, 0.18, 1));

  // A real OPEN 2.9m centre gap through each gatehouse, rather than a sealed
  // dark wall behind the doors. Deep steel jambs/soffit frame the tunnel.
  for (const side of [-1, 1]) {
    parts.push(makeBox(0.22, doorH, T + 1.1, side * 9.0,
      Y + doorH * 0.5, 0, 0.085, 0.095, 0.10, 1));
  }
  parts.push(makeBox(18.2, 0.18, T + 1.1, 0, Y + doorH - 0.10,
    0, 0.11, 0.13, 0.14, 1));
  for (const side of [-1, 1]) {
    const x = side * 5.25;
    parts.push(makeBox(7.65, doorH - 0.16, 0.70, x,
      Y + doorH * 0.5, doorZ, 0.15, 0.18, 0.20, 1));
    for (const dx of [-3.22, -1.60, 0, 1.60, 3.22]) {
      parts.push(makeBox(0.15, doorH - 0.28, 0.18, x + dx,
        Y + doorH * 0.5, doorZ + 0.40,
        0.22, 0.24, 0.26, 1));
      for (const y of [Y + 1.6, Y + doorH * 0.50, Y + doorH - 1.55]) {
        parts.push(makeBolt(x + dx, y, doorZ + 0.52, 0.095));
      }
    }
    for (let r = 1; r < 6; r++) {
      parts.push(makeBox(7.52, 0.30, 0.86, x,
        Y + (r / 6) * doorH, doorZ + 0.15,
        0.12, 0.15, 0.17, 1));
    }
    for (let t = 0; t < 7; t++) {
      parts.push(makeBox(0.32, 0.70, 0.78,
        side * 1.48, Y + 1.75 + t * ((doorH - 3.6) / 7),
        doorZ + 0.15, 0.28, 0.29, 0.29, 1));
    }
  }
  // Warm inner-edge strips make the passage readable at a distance without
  // placing opaque geometry across the actual opening.
  for (const side of [-1, 1]) {
    parts.push(makeBox(0.10, doorH - 0.26, 0.09, side * 1.58,
      Y + doorH * 0.5, doorZ - 0.39, 0.93, 0.72, 0.37, 2));
  }

  // High medallion/seal & overhead number gantry (Refs #4 and #5).
  const sealY = Y + doorH + (H - doorH) * 0.49;
  parts.push(makeCyl(3.15, 3.15, 0.28, 24, 0, sealY,
    face + 1.26, 0.65, 0.53, 0.29, 2, Math.PI * 0.5));
  parts.push(makeCyl(2.62, 2.62, 0.37, 24, 0, sealY,
    face + 1.49, 0.10, 0.17, 0.23, 2, Math.PI * 0.5));
  parts.push(makeBox(1.82, 1.20, 0.46, 0, sealY,
    face + 1.71, 0.75, 0.73, 0.62));
  for (const side of [-1, 1]) {
    parts.push(makeBeamBetween([0, sealY + 0.53, face + 1.79],
      [side * 1.90, sealY - 0.47, face + 1.79],
      0.15, 0.17, 0.64, 0.61, 0.48, 1));
  }
  const gantryY = Y + pierH + 4.6;
  parts.push(makeBox(24.8, 1.28, 1.22, 0, gantryY, face + 0.94,
    0.21, 0.24, 0.26, 1));
  for (const side of [-1, 1]) {
    parts.push(makeBeamBetween([side * 9.8, Y + pierH + 0.10, face + 0.94],
      [side * 11.4, gantryY, face + 0.94],
      0.42, 0.44, 0.18, 0.20, 0.22));
  }
  appendGateNumber(parts, 0, gantryY, face + 1.62);
  for (const x of [-8.5, -4.2, 0, 4.2, 8.5]) {
    const coil = new THREE.TorusGeometry(1.0, 0.047, 5, 12);
    coil.rotateY(0.42);
    coil.translate(x, Y + H + 4.25, face + 0.20);
    parts.push(tagPart(coil, 0.26, 0.28, 0.30, 1));
  }
  return mergeGeometries(parts, false);
}

function buildWallBastionGeometry(tier) {
  const parts = [];
  const { height: H, baseY: Y, thick: T } = tier;
  const front = T * 0.5 + 5.25;
  parts.push(makeCyl(6.0, 7.85, H + 0.8, 8,
    0, Y + (H + 0.8) * 0.5, front, 0.43, 0.46, 0.45));
  parts.push(makeCyl(6.85, 6.85, 0.62, 8,
    0, Y + H + 0.45, front, 0.23, 0.25, 0.26, 1));
  parts.push(makeCyl(5.53, 5.53, 0.14, 8,
    0, Y + H + 0.82, front, 0.44, 0.46, 0.45));
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI * 0.25;
    const x = Math.sin(a) * 6.56;
    const z = front + Math.cos(a) * 6.56;
    parts.push(makeBox(0.28, H * 0.93, 0.40, x,
      Y + H * 0.50, z, 0.19, 0.21, 0.22, 1, 0, a));
    for (const h of [0.20, 0.48, 0.78]) {
      parts.push(makeBolt(x, Y + H * h, z + 0.24, 0.085));
    }
    if (k % 2 === 0) {
      parts.push(makeBox(1.18, 0.57, 0.10, x,
        Y + H * 0.69, z + 0.30, 0.030, 0.034, 0.038, 1, 0, a));
      parts.push(makeBox(2.20, 1.12, 1.22, Math.sin(a) * 5.5,
        Y + H + 1.35, front + Math.cos(a) * 5.5, 0.40, 0.43, 0.43));
    }
  }
  return mergeGeometries(parts, false);
}

function buildKillCourtTileGeometry(y, zCenter) {
  const parts = [];
  const W = CITADEL_TILE_W;
  parts.push(makeBox(W + 0.08, 0.20, 20.0,
    0, y + 0.10, zCenter, 0.37, 0.39, 0.39));
  // 3 drainage/grating troughs and transverse painted lane joints.
  for (const z of [-7, 0, 7]) {
    parts.push(makeBox(W - 0.5, 0.065, 0.64, 0,
      y + 0.25, zCenter + z, 0.10, 0.12, 0.13, 1));
    for (let k = -6; k <= 6; k++) {
      parts.push(makeBox(0.095, 0.080, 0.60, k * 2.08,
        y + 0.30, zCenter + z, 0.29, 0.30, 0.30, 1));
    }
  }
  return mergeGeometries(parts, false);
}

function buildGiantDestinationWallComplex(wallZ, gatePositionsX) {
  const packs = [];
  const gateGeometries = [];
  const centerTile = Math.floor(CITADEL_TILE_COUNT / 2);
  const centers = Array.from({ length: CITADEL_TILE_COUNT },
    (_, i) => (i - centerTile) * CITADEL_TILE_W);
  const gates = new Set(gatePositionsX.map((x) => Math.round(x / CITADEL_TILE_W)));
  const totalSpanX = CITADEL_TILE_W * CITADEL_TILE_COUNT;

  CITADEL_TIERS.forEach((tier, tierIndex) => {
    const tileGeometry = buildCitadelCurtainTileGeometry(tier, tierIndex);
    packs.push({
      role: 'curtain', tierIndex,
      geometry: tileGeometry,
      transforms: centers.filter((x) => !gates.has(Math.round(x / CITADEL_TILE_W)))
        .map((x) => ({ x, y: 0, z: wallZ + tier.dz }))
    });

    const gateGeometry = buildCitadelGatehouseGeometry(tier);
    for (const gx of gatePositionsX) {
      gateGeometries.push({ geometry: gateGeometry, x: gx, z: wallZ + tier.dz, tierIndex });
    }

    // Ref #8 watchtowers every 112m outer / 224m inner; rear crown
    // reinforced by eight-sided articulated bastion turrets every 224m.
    if (tierIndex < 2) {
      const every = tierIndex === 0 ? 4 : 8;
      packs.push({
        role: 'watchtower', tierIndex,
        geometry: buildWallSentinelTowerGeometry(tier, tierIndex),
        transforms: centers.filter((x, i) => i % every === 0 &&
          ![...gates].some((g) => Math.abs(x / CITADEL_TILE_W - g) <= 1))
          .map((x) => ({ x, y: 0, z: wallZ + tier.dz }))
      });
    }
    const bastionInterval = tierIndex === 2 ? 6 : 8;
    packs.push({
      role: 'wall-bastion', tierIndex,
      geometry: buildWallBastionGeometry(tier),
      transforms: centers.filter((x, i) => i % bastionInterval === 2 &&
        ![...gates].some((g) => Math.abs(x / CITADEL_TILE_W - g) <= 1))
        .map((x) => ({ x, y: 0, z: wallZ + tier.dz }))
    });
  });

  // The three raised foundations are SPLIT at every gate centre so the
  // apparent entrances are genuine traversable corridors, not opaque 6m /
  // 16m blocks hidden just behind their open doors. Real sloped concrete
  // causeways join the two higher floors in each illuminated entrance lane.
  const foundationParts = [
    makeBox(totalSpanX, 1.8, 173, 0, -0.90, wallZ - 65.0,
      0.34, 0.36, 0.36)
  ];
  const corridorHalfWidth = 3.6;
  const gateXsSorted = [...gatePositionsX].sort((a, b) => a - b);
  function addTerraceWithGateSlots(height, depth, zCenter, color) {
    let begin = -totalSpanX * 0.5;
    for (const gateX of gateXsSorted) {
      const stop = gateX - corridorHalfWidth;
      if (stop > begin) {
        const width = stop - begin;
        foundationParts.push(makeBox(width, height, depth,
          begin + width * 0.5, height * 0.5, zCenter, ...color));
      }
      begin = gateX + corridorHalfWidth;
    }
    const end = totalSpanX * 0.5;
    if (end > begin) {
      foundationParts.push(makeBox(end - begin, height, depth,
        (begin + end) * 0.5, height * 0.5, zCenter, ...color));
    }
  }
  addTerraceWithGateSlots(6.15, 36, wallZ - 44,
    [0.39, 0.42, 0.41]);
  addTerraceWithGateSlots(16.1, 106, wallZ - 115,
    [0.42, 0.45, 0.44]);

  for (const gateX of gateXsSorted) {
    // First rising court: 0.34m at -13m -> 6.35m at -34m.
    foundationParts.push(makeProfilePrism(7.2, [
      [-34, 0.03], [-13, 0.03], [-13, 0.34], [-34, 6.35]
    ], gateX, 0, wallZ, 0.38, 0.41, 0.40));
    foundationParts.push(makeBox(7.2, 6.35, 28,
      gateX, 3.175, wallZ - 48, 0.38, 0.41, 0.40));

    // Second rising court: 6.5m at -52m -> 16.3m at -70m.
    foundationParts.push(makeProfilePrism(7.2, [
      [-70, 6.16], [-52, 6.16], [-52, 6.50], [-70, 16.30]
    ], gateX, 0, wallZ, 0.42, 0.44, 0.43));
    foundationParts.push(makeBox(7.2, 16.30, 98,
      gateX, 8.15, wallZ - 119, 0.42, 0.44, 0.43));

    // Low riveted guard curbs articulate the sloping causeway edges.
    for (const side of [-1, 1]) {
      const x = gateX + side * 3.37;
      foundationParts.push(makeBeamBetween([x, 0.63, wallZ - 13],
        [x, 6.64, wallZ - 34], 0.14, 0.15,
        0.17, 0.19, 0.20));
      foundationParts.push(makeBeamBetween([x, 6.79, wallZ - 52],
        [x, 16.58, wallZ - 70], 0.14, 0.15,
        0.17, 0.19, 0.20));
    }
  }
  const foundation = mergeGeometries(foundationParts, false);

  packs.push({
    role: 'kill-court', tierIndex: 0,
    geometry: buildKillCourtTileGeometry(0, -17),
    transforms: centers.map((x) => ({ x, y: 0, z: wallZ }))
  });
  packs.push({
    role: 'kill-court', tierIndex: 1,
    geometry: buildKillCourtTileGeometry(6.16, -59),
    transforms: centers.map((x) => ({ x, y: 0, z: wallZ }))
  });

  return {
    packs,
    gateGeometries,
    foundation,
    totalSpanX,
    wallLayers: CITADEL_TIERS.map((t) => ({
      name: t.name, z: wallZ + t.dz, crestY: t.crest
    }))
  };
}

// ============================================================================
// MAIN PROCEDURAL D-DAY IMPENETRABLE FORTRESS GENERATOR
// ============================================================================

/**
 * Generate a complete, unique procedural D-Day Impenetrable Fortress Sector!
 * - `lengthMultiplier` (0.75x .. 5.0x) scales the battlefield depth from the landing beach all the way to the Giant Wall!
 *   (1x = ~180m assault depth; 2x = ~340m; 3x = ~500m; 4x = ~660m; 5x = ~820m!)
 * - Zero vehicles, zero sandbags — 100% dense interlocking fortifications, zig-zag concrete-lined trenches,
 *   Czech hedgehogs, Dragon's teeth, razor-wire belts, buttressed concrete walls, octagonal radar/AA gun pits,
 *   armored pedestal turrets, bastion casemates, and the Colossal Destination Wall with multiple floodlit gatehouses!
 */
export function buildProceduralDDayWorld(scene, seed, lengthMultiplier = 2.0, ddayUniforms) {
  reseedNoise(seed);
  const rng = mulberry32(seed);
  const lenMult = clamp(Number(lengthMultiplier) || 2.0, 0.75, 5.0);

  const worldGroup = new THREE.Group();
  const colliders = []; // Circular & box obstacles for realistic player walking/sprint collision!

  // Battlefield dimensions:
  // Width X: [-145 .. +145] (290m wide impenetrable front!)
  // Length Z: Beach Start at +halfSpanZ -> Giant Destination Wall at -halfSpanZ!
  const halfWidthX = 140.0;
  const halfSpanZ = Math.round(85.0 * lenMult); // 2x => ±170m = 340m assault run to the Giant Wall!
  const wallZ = -halfSpanZ;
  const startBeachZ = halfSpanZ;
  const totalLengthMeters = Math.round(halfSpanZ * 2);

  // Five floodlit entrances span the PLAYABLE 280m beach approach, so several
  // gates are in view at once. Six additional paired entrances continue toward
  // either horizon for Unreal FreeLook exploration. All 17 replace actual 28m
  // curtain tiles at identical X locations on ALL three defensive tiers.
  const approachGatePositionsX = [0, -112, -56, 56, 112];
  const remoteGates = [];
  for (const tile of [9, 19, 29, 39, 49, 59]) {
    remoteGates.push(-tile * CITADEL_TILE_W, tile * CITADEL_TILE_W);
  }
  const gatePositionsX = [...approachGatePositionsX, ...remoteGates]
    .sort((a, b) => a - b);
  const numGates = gatePositionsX.length;

  // ============================================================================
  // 1. GENERATE ZIG-ZAG TRENCH NETWORK & SHELL CRATERS
  // ============================================================================
  // Seeded architectural site plan: varied bastion footprints, enclosed
  // command courts, open flank arms and broken multi-turn trench branches.
  // Its lane clipping is shared by the structural meshes and collision map.
  const layout = generateFortressLayout({
    seed, lengthMultiplier: lenMult, halfWidthX, wallZ, startBeachZ,
    approachGatePositionsX
  });
  const { trenchBeltZs, trenchSegments, strongpoints, wallPaths,
    wallSegments } = layout;
  const craters = [];

  // Anti-tank ditch breaks at five individual bridge/causeway approaches.
  const ditchZ = wallZ + 22.0;
  let dCursor = -halfWidthX;
  for (const gx of [...approachGatePositionsX].sort((a, b) => a - b)) {
    if (gx - 9.0 > dCursor + 4.0) {
      trenchSegments.push({ ax: dCursor, az: ditchZ, bx: gx - 9.0, bz: ditchZ, width: 5.2, depth: 3.1 });
    }
    dCursor = gx + 9.0;
  }
  if (halfWidthX > dCursor + 4.0) {
    trenchSegments.push({ ax: dCursor, az: ditchZ, bx: halfWidthX, bz: ditchZ, width: 5.2, depth: 3.1 });
  }

  // Artillery shell craters across the no-man's-land approach
  const craterCount = Math.round(42 * lenMult);
  for (let c = 0; c < craterCount; c++) {
    craters.push({
      x: (rng() - 0.5) * (halfWidthX * 1.85),
      z: wallZ + 32.0 + rng() * (totalLengthMeters - 46.0),
      radius: 2.6 + rng() * 3.8,
      depth: 0.75 + rng() * 0.85
    });
  }

  // A seeded collection of broad, asymmetric coastal bluffs and a lateral
  // ridge. These are REAL terrain elevations in the mesh (not a shader trick).
  // Independent RNG keeps the same hills if obstacle counts change later.
  const elevationRng = mulberry32((seed ^ 0x7a9c562d) >>> 0);
  const hillRows = Math.max(3, Math.round(lenMult * 1.4) + 2);
  const hills = [];
  for (let row = 0; row < hillRows; row++) {
    const along = 0.17 + (row / (hillRows - 1)) * 0.65;
    for (const col of [-1, 0, 1]) {
      hills.push({
        x: col * 96 + (elevationRng() - 0.5) * 39,
        z: startBeachZ - along * totalLengthMeters +
          (elevationRng() - 0.5) * Math.min(25, totalLengthMeters * 0.09),
        radiusX: 36 + elevationRng() * 19,
        radiusZ: Math.min(71, Math.max(31, totalLengthMeters / (hillRows * 1.65))) +
          elevationRng() * 17,
        height: (col === 0 ? 7.2 : 9.0) + elevationRng() * (col === 0 ? 5.6 : 7.3)
      });
    }
  }

  function sampleNaturalTerrainHeight(x, z) {
    const north = clamp((startBeachZ - z) / Math.max(totalLengthMeters, 1), 0, 1.1);
    const base = -1.2 + north * 3.4;
    const rolling = fbm3D(x * 0.013, 0.36, z * 0.014, 3) * 5.2 +
      fbm3D(x * 0.047, 0.16, z * 0.042, 2) * 0.55;
    const ridgeZ = wallZ + totalLengthMeters * 0.56 + Math.sin(x * 0.025) * 13;
    const ridge = 4.5 * Math.exp(-Math.pow((z - ridgeZ) / 32, 2)) *
      (0.82 + 0.18 * Math.cos(x * 0.034));

    let hillRise = 0;
    for (const hill of hills) {
      const dx = (x - hill.x) / hill.radiusX;
      const dz = (z - hill.z) / hill.radiusZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < 7) hillRise += hill.height * Math.exp(-1.8 * d2);
    }
    // Gently graded sally valleys preserve a clear line of sight from the
    // beach to each gate. Hill shoulders still crest on both sides of a lane.
    let gateDistance = Infinity;
    for (const gateX of gatePositionsX) {
      gateDistance = Math.min(gateDistance, Math.abs(x - gateX));
    }
    const valley = 0.55 + 0.45 * smoothstep(6, 24, gateDistance);
    const apronBlend = smoothstep(wallZ + 9, wallZ + 53, z);
    let height = base + (rolling + ridge + hillRise * valley) * apronBlend;

    // The five main entrances and the distant fly-to gates are connected to
    // level paved thresholds by long, smooth causeways rather than vertical
    // jumps. The ditch is carved separately and has gaps at the five lanes.
    const approach = smoothstep(wallZ + 52, wallZ + 7, z) *
      (1 - smoothstep(7, 17, gateDistance));
    height += (0.33 - height) * approach;
    return height;
  }

  // Grade a broad architectural foundation for EACH polygonal strongpoint
  // before cutting its communication trenches. Connected angled walls then
  // share one buildable court instead of joining across raw 6m hill steps.
  // The feather stops BEFORE the winding paths to all five gatehouses.
  const courtLevels = strongpoints.map((site) => ({
    x: site.x, z: site.z,
    y: sampleNaturalTerrainHeight(site.x, site.z)
  }));
  function sampleUncarvedTerrainHeight(x, z) {
    let height = sampleNaturalTerrainHeight(x, z);
    for (const court of courtLevels) {
      const dx = Math.abs(x - court.x);
      const dz = Math.abs(z - court.z);
      if (dx >= 28 || dz >= 26) continue;
      const courtBlend = (1 - smoothstep(19, 28, dx)) *
        (1 - smoothstep(18, 26, dz));
      if (courtBlend <= 0) continue;
      let laneDistance = Infinity;
      for (const gx of approachGatePositionsX) {
        laneDistance = Math.min(laneDistance,
          Math.abs(x - breachLaneX(gx, z, wallZ)));
      }
      const protectedBlend = courtBlend * smoothstep(5.5, 8.5, laneDistance);
      height += (court.y - height) * protectedBlend;
    }
    return height;
  }

  // Bake the hills, trenches and craters into a shared heightfield. All terrain
  // queries, obstacle foundations and the visible mesh use this SAME grid.
  const GNX = 168;
  const GNZ = Math.min(340, Math.max(140, Math.round(totalLengthMeters / 1.85)));
  const G_MIN_X = -156.0;
  const G_SPAN_X = 312.0;
  const G_MIN_Z = wallZ - 32.0;
  const G_SPAN_Z = totalLengthMeters + 68.0;

  const SX = GNX + 1;
  const SZ = GNZ + 1;
  const heightGrid = new Float32Array(SX * SZ);
  const trenchMaskGrid = new Float32Array(SX * SZ);

  for (let j = 0; j < SZ; j++) {
    const z = G_MIN_Z + (j / GNZ) * G_SPAN_Z;
    for (let i = 0; i < SX; i++) {
      const x = G_MIN_X + (i / GNX) * G_SPAN_X;
      const idx = j * SX + i;

      // True raised hill/bluff geometry, smoothly graded down at gate thresholds.
      let h = sampleUncarvedTerrainHeight(x, z);

      // Carve zig-zag trenches & anti-tank ditch with concrete parapet lip!
      let tMask = 0.0;
      let maxCarve = 0.0;
      let maxLip = 0.0;

      for (let t = 0; t < trenchSegments.length; t++) {
        const seg = trenchSegments[t];
        if (z < Math.min(seg.az, seg.bz) - 9.0 || z > Math.max(seg.az, seg.bz) + 9.0) continue;
        const { dist } = distToSeg2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        if (dist < seg.width + 2.2) {
          const carve = (1.0 - smoothstep(seg.width * 0.55, seg.width * 1.05, dist)) * seg.depth;
          const lip =
            smoothstep(seg.width * 0.85, seg.width * 1.25, dist) *
            (1.0 - smoothstep(seg.width * 1.25, seg.width + 2.1, dist)) *
            0.42;
          if (carve > maxCarve) maxCarve = carve;
          if (lip > maxLip) maxLip = lip;
          if (dist < seg.width * 1.15) tMask = Math.max(tMask, 1.0 - smoothstep(seg.width * 0.4, seg.width * 1.15, dist));
        }
      }

      // Carve shell craters (with raised ejecta rim) outside trenches
      if (maxCarve < 0.2) {
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          if (Math.abs(z - cr.z) > cr.radius * 1.6) continue;
          const d = Math.hypot(x - cr.x, z - cr.z) / cr.radius;
          if (d < 1.45) {
            const bowl = Math.max(0.0, 1.0 - d * d) * cr.depth;
            const rim = Math.exp(-Math.pow((d - 1.05) * 3.5, 2.0)) * cr.depth * 0.28;
            h += rim - bowl;
          }
        }
      }

      h = h - maxCarve + maxLip;

      // Concrete fortress apron immediately in front of Giant Wall & Gate causeways
      if (z < wallZ + 17.0) {
        tMask = Math.max(tMask, smoothstep(wallZ + 17.0, wallZ + 8.0, z));
      }

      heightGrid[idx] = h;
      trenchMaskGrid[idx] = clamp(tMask, 0.0, 1.0);
    }
  }

  function sampleGroundHeight(x, z) {
    const fx = clamp(((x - G_MIN_X) / G_SPAN_X) * GNX, 0, GNX - 1e-4);
    const fz = clamp(((z - G_MIN_Z) / G_SPAN_Z) * GNZ, 0, GNZ - 1e-4);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const idx = j * SX + i;
    const a = heightGrid[idx] + (heightGrid[idx + 1] - heightGrid[idx]) * tx;
    const b = heightGrid[idx + SX] + (heightGrid[idx + SX + 1] - heightGrid[idx + SX]) * tx;
    return a + (b - a) * tz;
  }

  function sampleWalkHeight(x, z) {
    if (z >= wallZ + 7.0) return sampleGroundHeight(x, z);

    // Each of the three floors has an actual ramp under the gate corridor.
    // This is separate from the coastal height grid, which ends near the
    // first curtain; grounded navigation uses the very same floor heights
    // that the cast-concrete foundation meshes were built at.
    const behind = wallZ - z;
    let laneFloor;
    if (behind < 13) laneFloor = 0.34;
    else if (behind < 34) laneFloor = 0.34 + (behind - 13) * (6.01 / 21);
    else if (behind < 52) laneFloor = 6.35;
    else if (behind < 70) laneFloor = 6.50 + (behind - 52) * (9.80 / 18);
    else laneFloor = 16.30;

    let nearestGateDistance = Infinity;
    for (const gateX of approachGatePositionsX) {
      nearestGateDistance = Math.min(nearestGateDistance, Math.abs(x - gateX));
    }
    const normalFloor = behind < 26 ? 0.34 : behind < 62 ? 6.15 : 16.10;
    const inCauseway = 1 - smoothstep(2.9, 4.8, nearestGateDistance);
    return normalFloor + (laneFloor - normalFloor) * inCauseway;
  }

  function sampleTrenchMask(x, z) {
    const fx = clamp(((x - G_MIN_X) / G_SPAN_X) * GNX, 0, GNX - 1e-4);
    const fz = clamp(((z - G_MIN_Z) / G_SPAN_Z) * GNZ, 0, GNZ - 1e-4);
    const i = Math.round(fx);
    const j = Math.round(fz);
    return trenchMaskGrid[j * SX + i];
  }

  // Build High-Resolution Coastal Battlefield & Trench Mesh
  const groundGeo = new THREE.PlaneGeometry(G_SPAN_X, G_SPAN_Z, GNX, GNZ);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(G_MIN_X + G_SPAN_X * 0.5, 0, G_MIN_Z + G_SPAN_Z * 0.5);

  const gPos = groundGeo.attributes.position;
  const gCols = new Float32Array(gPos.count * 3);
  const gTrench = new Float32Array(gPos.count);

  for (let k = 0; k < gPos.count; k++) {
    const vx = gPos.getX(k);
    const vz = gPos.getZ(k);
    const vy = sampleGroundHeight(vx, vz);
    const tm = sampleTrenchMask(vx, vz);
    gPos.setY(k, vy);
    gTrench[k] = tm;
    const aoShade = tm > 0.4 ? 0.78 : 1.0;
    gCols[k * 3 + 0] = aoShade;
    gCols[k * 3 + 1] = aoShade;
    gCols[k * 3 + 2] = aoShade;
  }
  groundGeo.computeVertexNormals();
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gCols, 3));
  groundGeo.setAttribute('aTrenchMask', new THREE.BufferAttribute(gTrench, 1));

  const groundMat = createDDayGroundMaterial(ddayUniforms);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  worldGroup.add(groundMesh);

  // Low-poly weathered coastal flanks continue underneath the ENTIRE 3.6km
  // wall array. Flying sideways in Unreal FreeLook never reveals empty space
  // immediately beyond the detailed 280m assault sector.
  const flankOuterX = CITADEL_TILE_W * CITADEL_TILE_COUNT * 0.5 + 65.0;
  const flankInnerX = G_SPAN_X * 0.5;
  const flankMeshes = [];
  for (const side of [-1, 1]) {
    const flankW = flankOuterX - flankInnerX;
    const flank = new THREE.PlaneGeometry(flankW, G_SPAN_Z, 56,
      Math.min(142, Math.ceil(totalLengthMeters / 4)));
    flank.rotateX(-Math.PI * 0.5);
    flank.translate(side * (flankInnerX + flankW * 0.5), 0,
      G_MIN_Z + G_SPAN_Z * 0.5);
    const fp = flank.attributes.position;
    const colors = new Float32Array(fp.count * 3).fill(1);
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i);
      const z = fp.getZ(i);
      const outerH = sampleUncarvedTerrainHeight(x, z);
      const edgeH = sampleGroundHeight(side * (flankInnerX - 0.001), z);
      const blend = smoothstep(flankInnerX, flankInnerX + 32, Math.abs(x));
      fp.setY(i, edgeH + (outerH - edgeH) * blend);
    }
    flank.computeVertexNormals();
    flank.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    flank.setAttribute('aTrenchMask', new THREE.BufferAttribute(new Float32Array(fp.count), 1));
    const flankMesh = new THREE.Mesh(flank, groundMat);
    flankMesh.receiveShadow = true;
    worldGroup.add(flankMesh);
    flankMeshes.push(flankMesh);
  }

  // Outer storm-sea water plane behind the beach (+Z > startBeachZ + 12)
  const surfGeo = new THREE.PlaneGeometry(CITADEL_TILE_W * CITADEL_TILE_COUNT + 300, 520);
  surfGeo.rotateX(-Math.PI / 2);
  surfGeo.translate(0, -1.45, startBeachZ + 262.0);
  const surfMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c33,
    roughness: 0.24,
    metalness: 0.65
  });
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  worldGroup.add(surfMesh);

  // Stormy Normandy Sky Dome
  const skyDome = createStormySkyDome(ddayUniforms);
  worldGroup.add(skyDome);

  // Volumetric-style Searchlight Cone Beams sweeping from the Colossal Wall Watchtowers!
  const searchlightBeams = [];
  const coneGeo = new THREE.ConeGeometry(8.5, 68.0, 20, 1, true);
  coneGeo.translate(0, -34.0, 0);
  coneGeo.rotateX(-Math.PI * 0.5);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: 0.016,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  // ============================================================================
  // 2. INSTANCED LAYERED IMPENETRABLE DEFENCES (NO VEHICLES, NO SANDBAGS!)
  // ============================================================================
  const structMat = createFortressStructureMaterial(ddayUniforms);

  function addInstancedObstacles(geo, transforms, role = 'obstacle', tierIndex = -1) {
    if (!transforms.length) return null;
    const im = new THREE.InstancedMesh(geo, structMat, transforms.length);
    im.userData.fortificationRole = role;
    im.userData.tierIndex = tierIndex;
    // Sub-centimetre wire shadows would cost millions of extra vertices for
    // no perceptible contact shading; solid hedgehogs and walls still cast.
    im.castShadow = role !== 'concertina';
    im.receiveShadow = role !== 'concertina';
    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0);
      dummy.scale.set(t.sx ?? t.s ?? 1.0,
        t.sy ?? t.s ?? 1.0, t.sz ?? t.s ?? 1.0);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    worldGroup.add(im);
    return im;
  }

  // Helper: check if (x,z) sits inside a carved trench so obstacles stand proudly on solid banks!
  function isClearOfTrench(x, z) {
    return sampleTrenchMask(x, z) < 0.30;
  }

  // Additional seeded, broken arcs keep the foreshore defenses from
  // reading as repetitive ruler-straight rows from the air or the beach.
  const obstacleRng = mulberry32((seed ^ 0x596eed91) >>> 0);
  const nearStrongpoint = (x, z, rx = 20, rz = 20) =>
    strongpoints.some((site) => Math.abs(x - site.x) < rx &&
      Math.abs(z - site.z) < rz);
  const onBreach = (x, z, margin = 6.4) =>
    layout.isOnBreachPath(x, z, margin);

  // A. Czech hedgehogs in discontinuous, S-curved obstacle fields.
  const hedgehogTransforms = [];
  const numHedgehogRows = Math.max(4, Math.round(4.3 * lenMult));
  for (let r = 0; r < numHedgehogRows; r++) {
    const baseZ = startBeachZ - 8.0 -
      (r / Math.max(1, numHedgehogRows - 1)) * (totalLengthMeters - 83);
    const phase = obstacleRng() * Math.PI * 2;
    const amplitude = 4.2 + obstacleRng() * 3.2;
    for (let x = -halfWidthX + 6; x <= halfWidthX - 6;
      x += 4.6 + obstacleRng() * 1.8) {
      if (Math.sin(x * 0.048 + phase) < -0.64 || obstacleRng() < 0.08) continue;
      const jx = x + (obstacleRng() - 0.5) * 2.2;
      const jz = baseZ + Math.sin(jx * 0.027 + phase) * amplitude +
        (obstacleRng() - 0.5) * 2.3;
      if (onBreach(jx, jz, 7.2) || nearStrongpoint(jx, jz) ||
          !isClearOfTrench(jx, jz)) continue;
      hedgehogTransforms.push({ x: jx,
        y: sampleGroundHeight(jx, jz) - 0.08, z: jz,
        ry: obstacleRng() * Math.PI * 2, s: 0.88 + obstacleRng() * 0.28 });
      colliders.push({ type: 'circle', x: jx, z: jz, r: 1.15 });
    }
  }

  // B. Staggered dragon's teeth now defend crescent-shaped, patchy zones.
  const toothTransforms = [];
  const numToothBelts = Math.max(2, Math.round(1.8 * lenMult));
  for (let b = 0; b < numToothBelts; b++) {
    const beltZ = startBeachZ -
      (0.26 + b / Math.max(1, numToothBelts - 1) * 0.48) * totalLengthMeters;
    const phase = obstacleRng() * Math.PI * 2;
    for (let row = 0; row < 3; row++) {
      const stagger = (row % 2) * 1.25;
      for (let x = -halfWidthX + 8 + stagger;
        x <= halfWidthX - 8; x += 2.65) {
        if (Math.sin(x * 0.067 + phase + row * 0.08) < -0.57) continue;
        const z = beltZ - row * 2.35 +
          Math.sin(x * 0.025 + phase) * (4.0 + b % 3) +
          (obstacleRng() - 0.5) * 0.55;
        if (onBreach(x, z, 7.1) || nearStrongpoint(x, z, 20, 19) ||
            !isClearOfTrench(x, z)) continue;
        toothTransforms.push({ x, y: sampleGroundHeight(x, z) - 0.08,
          z, ry: (obstacleRng() - 0.5) * 0.16,
          s: 0.82 + row * 0.15 });
      }
    }
  }

  // C. Concave and convex concrete redoubts are REAL joined polygonal traces.
  // Each wall instance scales to its individual angled segment. Collision,
  // grading and the radar use the exact same endpoints, NOT an axis-aligned
  // approximation to what the player can see.
  const wallSegTransforms = [];
  const bastionWallTransforms = [];
  const cornerBastionTransforms = [];
  for (let i = 0; i < wallSegments.length; i++) {
    const seg = wallSegments[i];
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const length = Math.hypot(dx, dz);
    const yaw = -Math.atan2(dz, dx);
    const isBastion = seg.kind === 'redoubt' &&
      ((i + seg.siteId) % 3 === 0);
    const t = {
      x: (seg.ax + seg.bx) * 0.5,
      z: (seg.az + seg.bz) * 0.5,
      y: Math.min(sampleGroundHeight(seg.ax, seg.az),
        sampleGroundHeight(seg.bx, seg.bz)) - 0.16,
      ry: yaw, sx: (length + 0.18) / (isBastion ? 9.85 : 9.0),
      sy: 1, sz: 1, length, ...seg
    };
    (isBastion ? bastionWallTransforms : wallSegTransforms).push(t);
    colliders.push({ type: 'segment', ...seg,
      r: isBastion ? 1.65 : 1.48 });
  }
  for (const path of wallPaths) {
    for (let i = 1; i < path.points.length - 1; i++) {
      const point = path.points[i];
      if (i % 2 === 1 && i !== Math.floor(path.points.length / 2)) continue;
      if (onBreach(point.x, point.z, 8.0)) continue;
      cornerBastionTransforms.push({
        x: point.x, z: point.z,
        y: sampleGroundHeight(point.x, point.z) - 0.16,
        ry: (obstacleRng() - 0.5) * 0.35
      });
      colliders.push({ type: 'circle', x: point.x, z: point.z, r: 2.08 });
    }
  }

  // D. Wire follows the FRONT FACETS of the shaped redoubts instead of
  // spanning each map depth in another monotonous horizontal strip.
  const wireTransforms = [];
  for (const seg of wallSegments) {
    if (seg.kind !== 'redoubt') continue;
    const yaw = -Math.atan2(seg.bz - seg.az, seg.bx - seg.ax);
    const x = (seg.ax + seg.bx) * 0.5 + Math.sin(yaw) * 3.7;
    const z = (seg.az + seg.bz) * 0.5 + Math.cos(yaw) * 3.7;
    if (onBreach(x, z, 8.0) || !isClearOfTrench(x, z)) continue;
    wireTransforms.push({ x, z, y: sampleGroundHeight(x, z) - 0.05,
      ry: yaw, s: 0.86 });
    colliders.push({ type: 'circle', x, z, r: 1.25 });
  }

  // E. The actual bunker occupying each court changes by seed and location:
  // octagonal gun pit, faceted infantry command post (two roof variants),
  // stepped Regelbau casemate, or armored autocannon emplacement. A subset
  // gets an off-axis sentry tower as a separate compound-defense element.
  const turretTransforms = [];
  const octBunkerTransforms = [];
  const casemateTransforms = [];
  const commandTransforms = [];
  const alternateCommandTransforms = [];
  for (const site of strongpoints) {
    const { x, z } = site;
    const gy = sampleGroundHeight(x, z);
    const ry = site.yaw;
    if (site.bunker === 'octagonal-gun-pit') {
      octBunkerTransforms.push({ x, z, y: gy - 0.18, ry, s: 0.95 });
      colliders.push({ type: 'box', x, z, hx: 9.4, hz: 6.6, ry });
    } else if (site.bunker === 'regelbau-casemate') {
      casemateTransforms.push({ x, z, y: gy - 0.20, ry, s: 1.0 });
      colliders.push({ type: 'box', x, z, hx: 5.7, hz: 5.8, ry });
    } else if (site.bunker === 'infantry-command') {
      commandTransforms.push({ x, z, y: gy - 0.16, ry, s: 1.0 });
      colliders.push({ type: 'box', x, z, hx: 9.1, hz: 7.5, ry });
    } else if (site.bunker === 'alternate-command') {
      alternateCommandTransforms.push({ x, z, y: gy - 0.16,
        ry, s: 1.0 });
      colliders.push({ type: 'box', x, z, hx: 9.1, hz: 7.5, ry });
    } else {
      turretTransforms.push({ x, z, y: gy - 0.12, ry, s: 1.05 });
      colliders.push({ type: 'circle', x, z, r: 2.10 });
    }

    if (site.bunker === 'octagonal-gun-pit' ||
        site.bunker === 'regelbau-casemate') {
      // The compact satellite pedestal sits just behind the right return,
      // inside the 30m court but outside the wide radar block's left wing.
      const tx = x + 11.9;
      const tz = z - 4.7;
      if (!onBreach(tx, tz, 8.4)) {
        turretTransforms.push({ x: tx, z: tz,
          y: sampleGroundHeight(tx, tz) - 0.12, ry: ry + 0.19,
          s: 0.92 });
        colliders.push({ type: 'circle', x: tx, z: tz, r: 1.95 });
      }
    }
  }

  // Graded concrete pads keep hollow gun-pit floors, crenellated parapets
  // and bunker entrances ABOVE the newly raised hill surface. Terraform the
  // same baked grid used by walking collision and the rendered ground mesh:
  // no floating weapons, buried gun barrels or texture-only impostor hills.
  const stamps = [];
  function addPad(transforms, hx, hz, embedded, priority = 1) {
    for (const t of transforms) {
      stamps.push({
        x: t.x, z: t.z, y: t.y + embedded,
        hx: t.length ? t.length * 0.5 + 0.24 : hx,
        hz, yaw: t.ry || 0, priority
      });
    }
  }
  addPad(wallSegTransforms, 4.7, 1.65, 0.16);
  addPad(bastionWallTransforms, 4.9, 2.0, 0.16);
  addPad(cornerBastionTransforms, 2.15, 2.15, 0.16);
  addPad(octBunkerTransforms, 9.5, 6.1, 0.18, 3);
  addPad(casemateTransforms, 5.7, 5.6, 0.20, 2.5);
  addPad(commandTransforms, 9.1, 7.5, 0.16, 2.7);
  addPad(alternateCommandTransforms, 9.1, 7.5, 0.16, 2.7);
  addPad(turretTransforms, 2.0, 2.0, 0.12, 1.5);
  const totalPads = SX * SZ;
  const weightedHeights = new Float32Array(totalPads);
  const padWeights = new Float32Array(totalPads);
  const influences = new Float32Array(totalPads);
  const gridDX = G_SPAN_X / GNX;
  const gridDZ = G_SPAN_Z / GNZ;
  for (const stamp of stamps) {
    const reach = Math.hypot(stamp.hx, stamp.hz) + 3.5;
    const i0 = Math.max(0, Math.floor((stamp.x - reach - G_MIN_X) / gridDX));
    const i1 = Math.min(GNX, Math.ceil((stamp.x + reach - G_MIN_X) / gridDX));
    const j0 = Math.max(0, Math.floor((stamp.z - reach - G_MIN_Z) / gridDZ));
    const j1 = Math.min(GNZ, Math.ceil((stamp.z + reach - G_MIN_Z) / gridDZ));
    const ca = Math.cos(stamp.yaw);
    const sa = Math.sin(stamp.yaw);
    for (let j = j0; j <= j1; j++) {
      const dz = G_MIN_Z + j * gridDZ - stamp.z;
      for (let i = i0; i <= i1; i++) {
        const dx = G_MIN_X + i * gridDX - stamp.x;
        const localX = dx * ca - dz * sa;
        const localZ = dx * sa + dz * ca;
        const outside = Math.hypot(
          Math.max(0, Math.abs(localX) - stamp.hx),
          Math.max(0, Math.abs(localZ) - stamp.hz)
        );
        if (outside >= 3.5) continue;
        const influence = 1 - smoothstep(0.15, 3.5, outside);
        const idx = j * SX + i;
        const weight = influence * stamp.priority;
        weightedHeights[idx] += stamp.y * weight;
        padWeights[idx] += weight;
        influences[idx] = Math.max(influences[idx], influence);
      }
    }
  }
  for (let i = 0; i < totalPads; i++) {
    if (padWeights[i] > 0) {
      const oldY = heightGrid[i];
      const gradedY = weightedHeights[i] / padWeights[i];
      heightGrid[i] = oldY + (gradedY - oldY) * influences[i];
    }
  }

  // Connected parapets often bridge two different hill heights. Shave only
  // the uphill side of their immediate footings, leaving the ridges between
  // firing lines intact rather than burying the V-notched coping in earth.
  const wallCaps = [...wallSegTransforms, ...bastionWallTransforms]
    .map((t) => ({ ...t, cap: sampleGroundHeight(t.x, t.z) + 0.64 }));
  for (const stamp of wallCaps) {
    const halfRun = stamp.length * 0.5 + 0.25;
    const reach = Math.hypot(halfRun, 2.0) + 2.6;
    const i0 = Math.max(0, Math.floor((stamp.x - reach - G_MIN_X) / gridDX));
    const i1 = Math.min(GNX, Math.ceil((stamp.x + reach - G_MIN_X) / gridDX));
    const j0 = Math.max(0, Math.floor((stamp.z - reach - G_MIN_Z) / gridDZ));
    const j1 = Math.min(GNZ, Math.ceil((stamp.z + reach - G_MIN_Z) / gridDZ));
    const ca = Math.cos(stamp.ry || 0);
    const sa = Math.sin(stamp.ry || 0);
    for (let j = j0; j <= j1; j++) {
      const dz = G_MIN_Z + j * gridDZ - stamp.z;
      for (let i = i0; i <= i1; i++) {
        const dx = G_MIN_X + i * gridDX - stamp.x;
        const localX = dx * ca - dz * sa;
        const localZ = dx * sa + dz * ca;
        const outside = Math.hypot(
          Math.max(0, Math.abs(localX) - halfRun),
          Math.max(0, Math.abs(localZ) - 1.85)
        );
        if (outside >= 2.6) continue;
        const idx = j * SX + i;
        const cut = Math.max(0, heightGrid[idx] - stamp.cap);
        heightGrid[idx] -= cut * (1 - smoothstep(0.10, 2.6, outside));
      }
    }
  }

  // Re-seat all instanced obstacle foundations after grading; even tiny
  // hedgehog feet should follow the final mesh rather than an old sample.
  for (const [transforms, embed] of [
    [hedgehogTransforms, 0.08], [toothTransforms, 0.08],
    [wireTransforms, 0.05], [wallSegTransforms, 0.16],
    [bastionWallTransforms, 0.16], [cornerBastionTransforms, 0.16],
    [octBunkerTransforms, 0.18], [casemateTransforms, 0.20],
    [commandTransforms, 0.16], [alternateCommandTransforms, 0.16],
    [turretTransforms, 0.12]
  ]) {
    for (const t of transforms) {
      t.y = sampleGroundHeight(t.x, t.z) - embed;
    }
  }

  for (let i = 0; i < gPos.count; i++) {
    gPos.setY(i, sampleGroundHeight(gPos.getX(i), gPos.getZ(i)));
  }
  gPos.needsUpdate = true;
  groundGeo.computeVertexNormals();
  groundGeo.computeBoundingSphere();
  for (const mesh of flankMeshes) {
    const fp = mesh.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i);
      const z = fp.getZ(i);
      const side = Math.sign(x) || 1;
      const edgeH = sampleGroundHeight(side * (flankInnerX - 0.001), z);
      const outerH = sampleUncarvedTerrainHeight(x, z);
      const blend = smoothstep(flankInnerX, flankInnerX + 32, Math.abs(x));
      fp.setY(i, edgeH + (outerH - edgeH) * blend);
    }
    fp.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  }

  addInstancedObstacles(buildCzechHedgehogGeometry(), hedgehogTransforms, 'hedgehog');
  addInstancedObstacles(buildDragonToothGeometry(), toothTransforms, 'dragons-teeth');
  addInstancedObstacles(buildBarbedWireSectionGeometry(), wireTransforms, 'concertina');
  addInstancedObstacles(buildButtressedConcreteWallGeometry(), wallSegTransforms, 'parapet');
  addInstancedObstacles(buildBastionCurtainSegmentGeometry(), bastionWallTransforms, 'bastion-wall');
  addInstancedObstacles(buildBastionCornerGeometry(), cornerBastionTransforms, 'corner-bastion');
  addInstancedObstacles(buildArmoredTurretGeometry(true), turretTransforms, 'autocannon');
  addInstancedObstacles(buildOctagonalGunBunkerGeometry(), octBunkerTransforms, 'octagonal-gun-pit');
  addInstancedObstacles(buildBastionCasemateBunkerGeometry(), casemateTransforms, 'regelbau-casemate');
  addInstancedObstacles(buildFacetedCommandPostGeometry(), commandTransforms, 'infantry-command');
  addInstancedObstacles(buildFacetedCommandPostGeometry(true),
    alternateCommandTransforms, 'alternate-command');

  // ============================================================================
  // 3. ARRAY 129 CONNECTED TILES ACROSS 3.6 KILOMETRES IN THREE DEEP TIERS!
  // ============================================================================
  const citadel = buildGiantDestinationWallComplex(wallZ, gatePositionsX);
  const foundationMesh = new THREE.Mesh(citadel.foundation, structMat);
  foundationMesh.userData.fortificationRole = 'citadel-foundation';
  foundationMesh.receiveShadow = true;
  worldGroup.add(foundationMesh);

  // A separate 8-tile instanced draw unit can frustum-cull its section of the
  // horizon; one 3.6km merged mesh/instance would draw every tile every frame.
  for (const pack of citadel.packs) {
    if (!pack.transforms.length) {
      pack.geometry.dispose();
      continue;
    }
    for (let i = 0; i < pack.transforms.length; i += 8) {
      addInstancedObstacles(pack.geometry, pack.transforms.slice(i, i + 8),
        pack.role, pack.tierIndex);
    }
  }
  for (const gate of citadel.gateGeometries) {
    const mesh = new THREE.Mesh(gate.geometry, structMat);
    mesh.position.set(gate.x, 0, gate.z);
    mesh.userData.fortificationRole = 'gatehouse';
    mesh.userData.tierIndex = gate.tierIndex;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
  }

  // Foot Scout collision below respects the narrow real portal openings;
  // Unreal FreeLook still ignores ALL colliders and can fly anywhere.

  // Every gate on every wall tier keeps its own visible, glowing pair of
  // floodlight fixtures. One instanced lens mesh + one instanced soft halo
  // covers ALL 102 housings without creating 102 expensive dynamic lights.
  const lampTransforms = [];
  for (const tier of CITADEL_TIERS) {
    for (const gx of gatePositionsX) {
      for (const side of [-1, 1]) {
        lampTransforms.push({
          x: gx + side * 10.08,
          y: tier.baseY + 12.30,
          z: wallZ + tier.dz + tier.thick * 0.5 + 8.69
        });
      }
    }
  }
  const lampMat = new THREE.MeshBasicMaterial({
    color: 0xd9f4ff, toneMapped: false, side: THREE.DoubleSide
  });
  const lensGeo = new THREE.PlaneGeometry(0.80, 0.58);
  const lampMesh = new THREE.InstancedMesh(lensGeo, lampMat, lampTransforms.length);
  lampMesh.userData.fortificationRole = 'gate-floodlights';
  const lampDummy = new THREE.Object3D();
  for (let i = 0; i < lampTransforms.length; i++) {
    const { x, y, z } = lampTransforms[i];
    lampDummy.position.set(x, y, z);
    lampDummy.updateMatrix();
    lampMesh.setMatrixAt(i, lampDummy.matrix);
  }
  lampMesh.instanceMatrix.needsUpdate = true;
  lampMesh.frustumCulled = false; // Keep far light pairs visible along the full wall.
  worldGroup.add(lampMesh);

  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uCoastalFogDensity: ddayUniforms.uCoastalFogDensity },
    vertexShader: /* glsl */ `
      varying vec2 vGlowUV;
      varying float vGlowDistance;
      void main() {
        vGlowUV = uv;
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        vec4 wp = modelMatrix * local;
        vGlowDistance = length(wp.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCoastalFogDensity;
      varying vec2 vGlowUV;
      varying float vGlowDistance;
      void main() {
        float r = length(vGlowUV - vec2(0.5)) * 2.0;
        float glow = pow(max(0.0, 1.0 - r), 3.2);
        float mist = exp(-vGlowDistance * uCoastalFogDensity * 0.45);
        gl_FragColor = vec4(0.61, 0.83, 1.0, glow * mist * 0.46);
      }
    `
  });
  const haloGeo = new THREE.PlaneGeometry(3.3, 3.3);
  const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, lampTransforms.length);
  haloMesh.userData.fortificationRole = 'gate-light-halos';
  for (let i = 0; i < lampTransforms.length; i++) {
    const { x, y, z } = lampTransforms[i];
    lampDummy.position.set(x, y, z + 0.08);
    lampDummy.updateMatrix();
    haloMesh.setMatrixAt(i, lampDummy.matrix);
  }
  haloMesh.instanceMatrix.needsUpdate = true;
  haloMesh.frustumCulled = false;
  worldGroup.add(haloMesh);

  // Pool just TWO gate sets of actual PointLights, reassigning them to the
  // closest gateways as FreeLook moves. Hundreds of real lights would slow
  // every material shader even when the player is nowhere near those gates.
  const activeGateLights = [];
  for (let i = 0; i < 2; i++) {
    const crack = new THREE.PointLight(0xffb454, 18.0, 28.0, 1.6);
    const left = new THREE.PointLight(0xd8f0ff, 14.0, 34.0, 1.5);
    const right = new THREE.PointLight(0xd8f0ff, 14.0, 34.0, 1.5);
    worldGroup.add(crack, left, right);
    activeGateLights.push({ crack, left, right });
  }
  // Only six moving light cones are needed; the actual floodlight bodies and
  // emissive halos are still present at each of the 17 x 3 gatehouses.
  for (let i = 0; i < 6; i++) {
    const beam = new THREE.Mesh(coneGeo, coneMat);
    beam.frustumCulled = false;
    worldGroup.add(beam);
    searchlightBeams.push({
      mesh: beam,
      side: i % 2 === 0 ? -1 : 1,
      phase: rng() * Math.PI * 2
    });
  }

  scene.add(worldGroup);

  // ============================================================================
  // 4. BUILD 5 CURATED VIEWPOINT PRESETS + RADAR DATA FOR THIS D-DAY SEED!
  // ============================================================================
  const mainGateX = approachGatePositionsX[0];
  const midBeltZ = trenchBeltZs[Math.floor(trenchBeltZs.length * 0.5)] || 0;
  const sampleOct = octBunkerTransforms[0] || { x: 0, y: 0, z: midBeltZ };
  const sampleTurret = turretTransforms[0] || { x: 18, y: 0, z: midBeltZ };
  const frontSite = strongpoints.find((site) =>
    site.belt === 0 && Math.abs(site.x) < 37) || strongpoints[0];
  const featuredCourt = strongpoints.find((site) =>
    site.courtyard && site.belt === Math.min(1, layout.numDefenseBelts - 1)) ||
    frontSite;

  const presets = [
    {
      name: '1 · Seeded Assault Overview · Beach to Bastions',
      pos: new THREE.Vector3(mainGateX,
        sampleGroundHeight(mainGateX, startBeachZ - 13) + 43,
        startBeachZ - 13),
      lookAt: new THREE.Vector3(frontSite.x * 0.25,
        sampleGroundHeight(frontSite.x, frontSite.z) + 2,
        frontSite.z - 15)
    },
    {
      name: '2 · Angled Strongpoint & Trench Court',
      pos: new THREE.Vector3(featuredCourt.x + 22,
        sampleGroundHeight(featuredCourt.x + 22, featuredCourt.z + 32) + 29,
        featuredCourt.z + 32),
      lookAt: new THREE.Vector3(featuredCourt.x,
        sampleGroundHeight(featuredCourt.x, featuredCourt.z) + 2.6,
        featuredCourt.z)
    },
    {
      name: '3 · Octagonal Radar & Quad-Gun Bunker',
      pos: new THREE.Vector3(sampleOct.x + 8.5, sampleOct.y + 3.6, sampleOct.z + 13.5),
      lookAt: new THREE.Vector3(sampleOct.x - 1.5, sampleOct.y + 2.4, sampleOct.z)
    },
    {
      name: '4 · Armored Autocannon Turret Line',
      pos: new THREE.Vector3(sampleTurret.x - 4.8, sampleTurret.y + 2.8, sampleTurret.z + 8.2),
      lookAt: new THREE.Vector3(sampleTurret.x, sampleTurret.y + 4.2, sampleTurret.z)
    },
    {
      name: '5 · Five Floodlit Gates & Three-Tier Wall',
      pos: new THREE.Vector3(mainGateX,
        sampleGroundHeight(mainGateX, wallZ + 140.0) + 20.0, wallZ + 140.0),
      lookAt: new THREE.Vector3(mainGateX, 21.0, wallZ - 18.0)
    }
  ];

  // G cycles through ALL five reachable, floodlit front-line entrances,
  // instead of sending the visitor back through the five general viewpoints.
  const gatePresets = approachGatePositionsX.map((gx, i) => ({
    name: `Gate ${String(i + 1).padStart(2, '0')} · Floodlit Citadel Entrance`,
    pos: new THREE.Vector3(gx, sampleGroundHeight(gx, wallZ + 48) + 4.6,
      wallZ + 48),
    lookAt: new THREE.Vector3(gx, 19.0, wallZ - 6)
  }));

  // Auto-Scout path weaving from the Beachhead through trenches/obstacles right up to the central floodlit Gate 01!
  const autoRoute = [
    { x: mainGateX * 0.3, z: startBeachZ - 4.0 },
    ...trenchBeltZs.map((tz) => ({
      x: breachLaneX(mainGateX, tz + 2.0, wallZ),
      z: tz + 2.0
    })),
    { x: mainGateX, z: wallZ + 34.0 },
    { x: mainGateX, z: wallZ + 14.0 }
  ];

  return {
    seed,
    lengthMultiplier: lenMult,
    totalLengthMeters,
    halfWidthX,
    halfSpanZ,
    wallZ,
    startBeachZ,
    gateCount: numGates,
    approachGateCount: approachGatePositionsX.length,
    gatePositionsX,
    approachGatePositionsX,
    gateLampCount: lampTransforms.length,
    hills,
    wallSpanX: citadel.totalSpanX,
    wallTileWidth: CITADEL_TILE_W,
    wallTileCount: CITADEL_TILE_COUNT,
    wallLayers: citadel.wallLayers,
    trenchSegments,
    defenseBelts: trenchBeltZs,
    strongpoints,
    wallPaths,
    wallSegments,
    isOnBreachPath: layout.isOnBreachPath,
    octBunkerTransforms,
    turretTransforms,
    casemateTransforms,
    commandTransforms,
    alternateCommandTransforms,
    wallSegTransforms: [...wallSegTransforms, ...bastionWallTransforms],
    bastionWallTransforms,
    cornerBastionTransforms,
    hedgehogTransforms,
    toothTransforms,
    wireTransforms,
    hedgehogCount: hedgehogTransforms.length,
    wireCount: wireTransforms.length,
    toothCount: toothTransforms.length,
    presets,
    gatePresets,
    autoRoute,
    sampleGroundHeight,
    sampleWalkHeight,
    update(camera) {
      const t = ddayUniforms.uTime?.value ?? 0;
      const lightsOn = (ddayUniforms.uTorchOn?.value ?? 1.0) > 0.5;
      const viewerX = camera?.position.x ?? 0;
      const viewerZ = camera?.position.z ?? startBeachZ;
      const nearby = gatePositionsX
        .map((x) => ({ x, distance: Math.abs(x - viewerX) }))
        .sort((a, b) => a.distance - b.distance);
      const tier = CITADEL_TIERS.reduce((best, option) =>
        Math.abs(wallZ + option.dz - viewerZ) <
          Math.abs(wallZ + best.dz - viewerZ) ? option : best);
      const tierZ = wallZ + tier.dz;
      const front = tier.thick * 0.5;

      lampMesh.visible = lightsOn;
      haloMesh.visible = lightsOn;
      for (let i = 0; i < activeGateLights.length; i++) {
        const gx = nearby[i].x;
        const { crack, left, right } = activeGateLights[i];
        crack.position.set(gx, tier.baseY + 5.5, tierZ + front - 2.3);
        left.position.set(gx - 10.08, tier.baseY + 12.3,
          tierZ + front + 8.1);
        right.position.set(gx + 10.08, tier.baseY + 12.3,
          tierZ + front + 8.1);
        crack.visible = left.visible = right.visible = lightsOn &&
          nearby[i].distance < 190 && Math.abs(viewerZ - tierZ) < 155;
      }

      // Fade the swept cones when close, so they never wash out the detailed
      // raised gates, seams, floodlight housings or the gate ramp surface.
      for (let i = 0; i < searchlightBeams.length; i++) {
        const b = searchlightBeams[i];
        const gate = nearby[Math.floor(i / 2)];
        b.mesh.visible = lightsOn && gate.distance < 240 &&
          viewerZ - tierZ > 110;
        if (b.mesh.visible) {
          b.mesh.position.set(gate.x + b.side * 12.8,
            tier.baseY + tier.height + 4.5, tierZ + front + 2.2);
          b.mesh.rotation.x = 0.42 + Math.cos(t * 0.38 + b.phase) * 0.08;
          b.mesh.rotation.y = b.side * -0.24 +
            Math.sin(t * 0.55 + b.phase) * 0.42;
        }
      }
    },
    resolveCollision(pos, previousPosition = null) {
      pos.x = clamp(pos.x, -halfWidthX + 4.0, halfWidthX - 4.0);
      pos.z = clamp(pos.z, wallZ - 167.0, startBeachZ + 18.0);

      // Two or three constraint passes resolve acute corners shared by
      // adjacent sloping facets without leaving the player inside either.
      for (let pass = 0; pass < 3; pass++) {
        const beforeX = pos.x;
        const beforeZ = pos.z;
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (c.type === 'circle') {
            let dx = pos.x - c.x;
            let dz = pos.z - c.z;
            let d = Math.hypot(dx, dz);
            if (d < c.r + 0.65) {
              if (d < 1e-5) {
                dx = (previousPosition?.x ?? c.x + 1) - c.x;
                dz = (previousPosition?.z ?? c.z) - c.z;
                d = Math.hypot(dx, dz) || 1;
              }
              const push = c.r + 0.65 - Math.hypot(pos.x - c.x, pos.z - c.z);
              pos.x += (dx / d) * push;
              pos.z += (dz / d) * push;
            }
          } else if (c.type === 'segment') {
            const { dist, h } = distToSeg2D(pos.x, pos.z,
              c.ax, c.az, c.bx, c.bz);
            const clearance = c.r + 0.65;
            if (dist < clearance) {
              let dx = pos.x - (c.ax + (c.bx - c.ax) * h);
              let dz = pos.z - (c.az + (c.bz - c.az) * h);
              if (dist < 1e-5) {
                // Land exactly on a facet? Push toward the side we entered.
                dx = -(c.bz - c.az);
                dz = c.bx - c.ax;
                const prevSide = previousPosition &&
                  (previousPosition.x - c.ax) * dx +
                  (previousPosition.z - c.az) * dz;
                if (prevSide < 0) { dx *= -1; dz *= -1; }
              }
              const inv = 1 / (Math.hypot(dx, dz) || 1);
              pos.x += dx * inv * (clearance - dist);
              pos.z += dz * inv * (clearance - dist);
            }
          } else if (c.type === 'box') {
            // Bunker footprint rotates with the actual faceted mesh, instead
            // of leaving invisible axis-aligned walls at every angled court.
            const ca = Math.cos(c.ry || 0);
            const sa = Math.sin(c.ry || 0);
            const dx = pos.x - c.x;
            const dz = pos.z - c.z;
            const lx = dx * ca - dz * sa;
            const lz = dx * sa + dz * ca;
            const ox = c.hx + 0.65 - Math.abs(lx);
            const oz = c.hz + 0.65 - Math.abs(lz);
            if (ox > 0 && oz > 0) {
              if (ox < oz) {
                const push = Math.sign(lx || 1) * ox;
                pos.x += push * ca;
                pos.z -= push * sa;
              } else {
                const push = Math.sign(lz || 1) * oz;
                pos.x += push * sa;
                pos.z += push * ca;
              }
            }
          }
        }
        if (Math.hypot(pos.x - beforeX, pos.z - beforeZ) < 1e-4) break;
      }

      // Three separate solid curtains; ONLY the central, door-width passage
      // at an approach gate permits grounded traversal in either direction.
      // Use the previous position to reject the side of the wall that the
      // player entered, instead of teleporting them across it.
      for (const tier of CITADEL_TIERS) {
        const tierZ = wallZ + tier.dz;
        // The third terrace begins before the rear curtain's glacis; stop
        // walkers at its 16m retaining face unless they use the gate ramp.
        const front = tier === CITADEL_TIERS[2]
          ? wallZ - 61.0 : tierZ + tier.thick * 0.5 + 5.0;
        const rear = tierZ - tier.thick * 0.5 - 1.0;
        if (pos.z >= front || pos.z <= rear) continue;
        const inEntrance = approachGatePositionsX.some((gateX) =>
          Math.abs(pos.x - gateX) < 0.82);
        if (inEntrance) continue;
        if (previousPosition?.z >= front) pos.z = front;
        else if (previousPosition?.z <= rear) pos.z = rear;
        else pos.z = pos.z > tierZ ? front : rear;
      }
    },
    dispose() {
      scene.remove(worldGroup);
      const released = new Set();
      worldGroup.traverse((obj) => {
        if (obj.geometry && !released.has(obj.geometry)) {
          released.add(obj.geometry);
          obj.geometry.dispose();
        }
      });
      groundMat.dispose();
      surfMat.dispose();
      structMat.dispose();
      coneMat.dispose();
      lampMat.dispose();
      haloMat.dispose();
      skyDome.material.dispose();
    }
  };
}
