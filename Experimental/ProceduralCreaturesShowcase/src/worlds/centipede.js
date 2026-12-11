import * as THREE from "three";
import {
  mulberry32,
  solve2BoneIK,
  setBoneInstanceMatrix,
  setChainSegmentMatrix,
  buildForgedArmorTextures,
  createSkyDome,
  buildTerrainMesh
} from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";

export function createCentipedeWorld(seed = 1) {
  const rng = mulberry32(seed + 101);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x2a1812, 0.0022);

  const sunDir = new THREE.Vector3(0.45, 0.36, -0.82).normalize();
  const sky = createSkyDome({
    zenith: 0x160d0b,
    mid: 0x452218,
    horizon: 0xb95328,
    sunColor: 0xffb36b,
    sunDir,
    cloudIntensity: 0.55
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xe07e4a, 0x26120c, 1.15));
  const sun = new THREE.DirectionalLight(0xffb878, 3.0);
  sun.position.copy(sunDir).multiplyScalar(220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -120;
  sun.shadow.camera.right = 120;
  sun.shadow.camera.top = 120;
  sun.shadow.camera.bottom = -120;
  scene.add(sun);

  const magmaLight = new THREE.PointLight(0xff5214, 3.5, 170, 1.4);
  magmaLight.position.set(0, 6, 0);
  scene.add(magmaLight);

  const boulders = [];
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + rng() * 0.25;
    const rad = 28 + rng() * 115;
    boulders.push({ x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, r: 3.2 + rng() * 4.8, h: 2.2 + rng() * 3.6 });
  }

  function baseTerrainY(x, z) {
    const dist = Math.hypot(x, z);
    const canyonFloor = Math.sin(x * 0.045) * 1.4 + Math.cos(z * 0.052) * 1.3;
    const rawShelf = Math.max(0, (dist - 58) * 0.22);
    const stepped = Math.floor(rawShelf / 3.4) * 3.4 + (rawShelf % 3.4) * 0.25;
    const fissure = -2.8 * Math.exp(-(x * x) / 38.0);
    return canyonFloor + stepped + fissure;
  }

  function heightAt(x, z) {
    let h = baseTerrainY(x, z);
    for (let i = 0; i < boulders.length; i++) {
      const b = boulders[i];
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.r) h = Math.max(h, baseTerrainY(b.x, b.z) + b.h * (1 - (d / b.r) ** 2));
    }
    return h;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: baseTerrainY,
    roughness: 0.92,
    metalness: 0.14,
    colorFn: (x, y, z, out) => {
      const fissureGlow = Math.exp(-(x * x) / 28.0);
      if (fissureGlow > 0.35) out.setRGB(0.82 * fissureGlow, 0.22 * fissureGlow, 0.04);
      else {
        const shelfTint = THREE.MathUtils.clamp((y + 2) / 18, 0, 1);
        out.setRGB(0.14 + shelfTint * 0.12, 0.11 + shelfTint * 0.07, 0.10 + shelfTint * 0.06);
      }
    }
  });
  scene.add(terrain);

  const lavaGeo = new THREE.PlaneGeometry(7.2, 420, 4, 48);
  lavaGeo.rotateX(-Math.PI / 2);
  scene.add(new THREE.Mesh(lavaGeo, new THREE.MeshBasicMaterial({ color: 0xff5a18, transparent: true, opacity: 0.72 })).translateY(-2.1));

  const basaltMat = new THREE.MeshStandardMaterial({ color: 0x2a2321, roughness: 0.88, metalness: 0.18, flatShading: true });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x6b3a24, roughness: 0.72, metalness: 0.68 });
  const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
  for (const b of boulders) {
    const m = new THREE.Mesh(boulderGeo, basaltMat);
    m.scale.set(b.r, b.h * 0.85, b.r * 0.9);
    m.position.set(b.x, baseTerrainY(b.x, b.z) + b.h * 0.3, b.z);
    m.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.4);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  for (let i = -2; i <= 2; i++) {
    const rz = i * 48;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(150, 1.4, 2.2), rustMat);
    beam.position.set(0, 15.5 + (i % 2) * 3.5, rz);
    beam.rotation.y = (i % 2 === 0 ? 0.18 : -0.14);
    beam.castShadow = true;
    scene.add(beam);
    for (const sx of [-52, 52]) {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 20, 6), rustMat);
      pylon.position.set(sx, baseTerrainY(sx, rz) + 9, rz);
      pylon.castShadow = true;
      scene.add(pylon);
    }
  }

  const EMBER_COUNT = 220;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  for (let i = 0; i < EMBER_COUNT; i++) {
    emberPos[i * 3] = (rng() - 0.5) * 220;
    emberPos[i * 3 + 1] = 1 + rng() * 38;
    emberPos[i * 3 + 2] = (rng() - 0.5) * 220;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  scene.add(new THREE.Points(emberGeo, new THREE.PointsMaterial({ color: 0xff8a30, size: 0.95, transparent: true, opacity: 0.85 })));

  // ============================================================================
  // FORGED ARMOR MECHANICAL RAIL-CENTIPEDE (24 SEGMENTS + 48 ARTICULATED IK LEGS)
  // ============================================================================
  const SEG_COUNT = 24;
  const SEG_SPACING = 3.8;
  const L1 = 5.2;
  const L2 = 6.0;

  const armorTex = buildForgedArmorTextures("#5f5752", "#1b1614");
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x706863,
    map: armorTex.colorTex,
    bumpMap: armorTex.bumpTex,
    bumpScale: 0.12,
    roughnessMap: armorTex.roughTex,
    roughness: 0.38,
    metalness: 0.82
  });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97336, roughness: 0.32, metalness: 0.86 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.18, metalness: 0.94 });
  const furnaceMat = new THREE.MeshStandardMaterial({
    color: 0xff7020,
    emissive: 0xff4800,
    emissiveIntensity: 2.5,
    roughness: 0.25
  });

  // Overlapping beveled dorsal carapace plates + inner glowing boiler core + spine ridges
  const cowlGeo = new THREE.CylinderGeometry(2.1, 2.45, 3.6, 8, 1, false, -Math.PI * 0.72, Math.PI * 1.44);
  cowlGeo.rotateZ(Math.PI / 2);
  cowlGeo.rotateY(Math.PI / 2);
  const cowlInst = new THREE.InstancedMesh(cowlGeo, hullMat, SEG_COUNT);
  cowlInst.castShadow = true;

  const coreGeo = new THREE.CylinderGeometry(1.35, 1.35, 3.4, 10);
  coreGeo.rotateX(Math.PI / 2);
  const coreInst = new THREE.InstancedMesh(coreGeo, furnaceMat, SEG_COUNT);

  const finGeo = new THREE.ConeGeometry(0.65, 2.4, 4);
  const finInst = new THREE.InstancedMesh(finGeo, copperMat, SEG_COUNT);
  finInst.castShadow = true;

  scene.add(coreInst, cowlInst, finInst);

  // 48 Articulated 2-Bone IK Legs (upper armored femur + chrome knee knuckle + serrated lower tibia + claw pad)
  const LEG_COUNT = SEG_COUNT * 2;
  const femurGeo = new THREE.BoxGeometry(0.55, 1.0, 0.75);
  const tibiaGeo = new THREE.CylinderGeometry(0.24, 0.14, 1.0, 6);
  const kneeGeo = new THREE.SphereGeometry(0.42, 8, 8);
  const clawGeo = new THREE.ConeGeometry(0.45, 1.25, 5);
  const upperInst = new THREE.InstancedMesh(femurGeo, hullMat, LEG_COUNT);
  const kneeInst = new THREE.InstancedMesh(kneeGeo, chromeMat, LEG_COUNT);
  const lowerInst = new THREE.InstancedMesh(tibiaGeo, copperMat, LEG_COUNT);
  const clawInst = new THREE.InstancedMesh(clawGeo, chromeMat, LEG_COUNT);
  upperInst.castShadow = lowerInst.castShadow = true;
  scene.add(upperInst, kneeInst, lowerInst, clawInst);

  // Sculpted Locomotive Armored Head Plow + Twin Scissor Mandibles + Forward Headlights
  const headGroup = new THREE.Group();
  const headHull = new THREE.Mesh(new THREE.ConeGeometry(3.2, 6.4, 6), hullMat);
  headHull.rotation.x = Math.PI / 2;
  headHull.scale.set(1.25, 0.75, 1.0);
  headHull.castShadow = true;
  headGroup.add(headHull);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.65, 0.9), furnaceMat);
  visor.position.set(0, 0.65, 2.4);
  headGroup.add(visor);
  const leftMandible = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.8, 5), copperMat);
  leftMandible.rotation.x = Math.PI / 2;
  leftMandible.position.set(-1.7, -0.35, 3.8);
  const rightMandible = leftMandible.clone();
  rightMandible.position.x = 1.7;
  headGroup.add(leftMandible, rightMandible);

  const headLamp = new THREE.SpotLight(0xffcf8b, 7.0, 110, Math.PI / 5, 0.45, 1.2);
  headLamp.position.set(0, 0.8, 2.4);
  headLamp.target.position.set(0, -1.5, 28);
  headGroup.add(headLamp, headLamp.target);
  scene.add(headGroup);

  // Visual Pinning Clamp Beam (highlights leg-clamp slow onto target car!)
  const clampBeamMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.85 });
  const clampBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.0, 6), clampBeamMat);
  clampBeam.visible = false;
  scene.add(clampBeam);

  // Spine & IK legs state
  const segPos = Array.from({ length: SEG_COUNT }, (_, i) => new THREE.Vector3(0, 4.4, -i * SEG_SPACING));
  const segFwd = Array.from({ length: SEG_COUNT }, () => new THREE.Vector3(0, 0, 1));
  const legs = [];
  for (let s = 0; s < SEG_COUNT; s++) {
    for (let side of [-1, 1]) {
      const fx = side * 5.6;
      const fz = -s * SEG_SPACING;
      legs.push({
        segIdx: s,
        side,
        footPos: new THREE.Vector3(fx, heightAt(fx, fz), fz),
        startPos: new THREE.Vector3(fx, heightAt(fx, fz), fz),
        targetPos: new THREE.Vector3(fx, heightAt(fx, fz), fz),
        stepping: false,
        stepT: 0,
        phaseBias: (s + (side > 0 ? 1 : 0)) % 2
      });
    }
  }

  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 74,
    trackRadiusZ: 56,
    wobbleAmp: 12,
    wobbleFreq: 2,
    heightFn: baseTerrainY,
    baseSpeed: 28,
    accentColor: 0xff6b22
  });

  const SLAG_MAX = 26;
  const slagPools = Array.from({ length: SLAG_MAX }, () => ({ pos: new THREE.Vector3(0, -100, 0), life: 0 }));
  const slagInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(4.6, 5.2, 0.32, 12),
    new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.78 }),
    SLAG_MAX
  );
  scene.add(slagInst);
  let slagCursor = 0;
  let slagDropTimer = 0;

  let simTime = 0;
  let headAngle = 0.25;
  let surgeTimer = 0;
  let stepsCompleted = 0;
  const dummy = new THREE.Object3D();
  const _hip = new THREE.Vector3();
  const _ideal = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _pole = new THREE.Vector3();
  const _joint = new THREE.Vector3();
  const _end = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _tmpDir = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speed = (params.speed ?? 1.0) * (surgeTimer > 0 ? 1.55 : 1.0);
    const strideLift = params.strideLift ?? 2.6;
    const strideRate = params.strideRate ?? 1.0;
    if (surgeTimer > 0) surgeTimer = Math.max(0, surgeTimer - dt);
    simTime += dt;

    convoy.update(dt, driveInput);

    const head = segPos[0];
    const quarry = convoy.pickClosestCar(head);
    let goalX = Math.cos(simTime * 0.26) * 58;
    let goalZ = Math.sin(simTime * 0.34) * 58;
    if (targetOverride) {
      goalX = targetOverride.x;
      goalZ = targetOverride.z;
    } else if (quarry) {
      const lead = Math.min(1.1, head.distanceTo(quarry.pos) / 28);
      goalX = quarry.pos.x + quarry.vel.x * lead;
      goalZ = quarry.pos.z + quarry.vel.z * lead;
    }

    const desiredYaw = Math.atan2(goalX - head.x, goalZ - head.z);
    let diff = desiredYaw - headAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    headAngle += THREE.MathUtils.clamp(diff, -1.55 * dt, 1.55 * dt);

    const moveStep = (24.5 * speed) * dt;
    head.x += Math.sin(headAngle) * moveStep;
    head.z += Math.cos(headAngle) * moveStep;
    const gHead = heightAt(head.x, head.z);
    head.y += (gHead + 4.1 + Math.sin(simTime * 4.2) * 0.25 - head.y) * Math.min(1, dt * 8.0);
    segFwd[0].set(Math.sin(headAngle), 0, Math.cos(headAngle)).normalize();

    // Molten Slag Pools behind tail slow cars crossing the trail
    slagDropTimer -= dt;
    if (slagDropTimer <= 0) {
      const sp = slagPools[slagCursor];
      slagCursor = (slagCursor + 1) % SLAG_MAX;
      const tailSeg = segPos[Math.floor(SEG_COUNT * 0.5)];
      sp.pos.set(tailSeg.x, baseTerrainY(tailSeg.x, tailSeg.z) + 0.18, tailSeg.z);
      sp.life = 7.5;
      slagDropTimer = 0.5;
    }
    for (let si = 0; si < SLAG_MAX; si++) {
      const sp = slagPools[si];
      if (sp.life > 0) {
        sp.life -= dt;
        dummy.position.copy(sp.pos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(Math.min(1, sp.life));
        for (const c of convoy.cars) {
          if (c.phase === "racing" && c.pos.distanceTo(sp.pos) < 5.8) {
            convoy.applySlow(c, 0.30, 1.8, 12 * dt, null, "SLAG SLICK");
          }
        }
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0.01);
      }
      dummy.updateMatrix();
      slagInst.setMatrixAt(si, dummy.matrix);
    }
    slagInst.instanceMatrix.needsUpdate = true;

    // Hydraulic Leg-Cage Pinning & Mandible Crush!
    let pinnedCar = null;
    for (const c of convoy.cars) {
      if (c.phase !== "racing") continue;
      const dHead = head.distanceTo(c.pos);
      if (dHead < 7.5) {
        convoy.wreckCar(c, segFwd[0].clone().multiplyScalar(24));
        surgeTimer = 1.2;
      } else if (dHead < 20.0) {
        convoy.applySlow(c, 0.22, 1.2, 24 * dt, null, "LEG PINNED");
        pinnedCar = c;
      } else {
        for (let s = 2; s < SEG_COUNT; s += 3) {
          if (segPos[s].distanceTo(c.pos) < 8.5) {
            convoy.applySlow(c, 0.28, 1.0, 14 * dt, null, "BODY PINNED");
            if (!pinnedCar) pinnedCar = c;
            break;
          }
        }
      }
    }

    if (pinnedCar) {
      clampBeam.visible = true;
      clampBeam.position.lerpVectors(head, pinnedCar.pos, 0.5);
      clampBeam.quaternion.setFromUnitVectors(_up, _tmpDir.subVectors(pinnedCar.pos, head).normalize());
      clampBeam.scale.set(1, head.distanceTo(pinnedCar.pos), 1);
    } else {
      clampBeam.visible = false;
    }

    for (let i = 1; i < SEG_COUNT; i++) {
      const prev = segPos[i - 1];
      const cur = segPos[i];
      _tmpDir.subVectors(cur, prev);
      if (_tmpDir.lengthSq() < 1e-4) _tmpDir.set(0, 0, -1);
      _tmpDir.normalize();
      cur.copy(prev).addScaledVector(_tmpDir, SEG_SPACING);
      const gy = heightAt(cur.x, cur.z);
      cur.y = Math.max(gy + 3.2, cur.y + (gy + 3.8 - cur.y) * Math.min(1, dt * 6.5));
      segFwd[i].subVectors(prev, cur).normalize();
    }

    headGroup.position.copy(head);
    headGroup.lookAt(head.x + segFwd[0].x * 10, head.y + segFwd[0].y * 10, head.z + segFwd[0].z * 10);
    const bite = (surgeTimer > 0 || pinnedCar) ? Math.abs(Math.sin(simTime * 18)) * 0.52 : 0.14 + 0.08 * Math.sin(simTime * 3.5);
    leftMandible.rotation.z = -bite;
    rightMandible.rotation.z = bite;

    for (let i = 0; i < SEG_COUNT; i++) {
      const taper = 1.0 - (i / SEG_COUNT) * 0.34;
      dummy.position.copy(segPos[i]);
      dummy.lookAt(segPos[i].x + segFwd[i].x, segPos[i].y + segFwd[i].y, segPos[i].z + segFwd[i].z);
      dummy.scale.set(taper, taper, 1.0);
      dummy.updateMatrix();
      cowlInst.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(taper * 0.96, taper * 0.96, 1.0);
      dummy.updateMatrix();
      coreInst.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(segPos[i]).add(new THREE.Vector3(0, 2.0 * taper, 0));
      dummy.scale.set(taper, taper * (0.95 + 0.15 * Math.sin(simTime * 6 - i * 0.4)), 1.0);
      dummy.updateMatrix();
      finInst.setMatrixAt(i, dummy.matrix);
    }
    cowlInst.instanceMatrix.needsUpdate = true;
    coreInst.instanceMatrix.needsUpdate = true;
    finInst.instanceMatrix.needsUpdate = true;

    let activeSteps = 0;
    const strideThreshold = 3.4;
    for (let li = 0; li < legs.length; li++) {
      const leg = legs[li];
      const partner = legs[li ^ 1];
      const sp = segPos[leg.segIdx];
      const fw = segFwd[leg.segIdx];
      _right.crossVectors(_up, fw).normalize();

      const taper = 1.0 - (leg.segIdx / SEG_COUNT) * 0.25;
      _hip.copy(sp).addScaledVector(_right, leg.side * 1.9 * taper);
      _hip.y -= 0.4;

      // If pinning a car near front segments, reach front claws directly onto the car's hull!
      if (pinnedCar && leg.segIdx < 5 && sp.distanceTo(pinnedCar.pos) < 16.0) {
        _ideal.copy(pinnedCar.pos).addScaledVector(_right, leg.side * 1.3);
        _ideal.y += 1.2;
        leg.footPos.lerp(_ideal, Math.min(1, dt * 14.0));
        leg.stepping = false;
      } else {
        _ideal.copy(sp).addScaledVector(_right, leg.side * 5.6 * taper).addScaledVector(fw, 2.0);
        _ideal.y = heightAt(_ideal.x, _ideal.z);

        if (!leg.stepping) {
          const d = Math.hypot(leg.footPos.x - _ideal.x, leg.footPos.z - _ideal.z);
          const phaseGate = ((Math.floor(simTime * 4.8 * strideRate) + leg.phaseBias) % 2) === 0;
          if (d > strideThreshold && (!partner.stepping || d > strideThreshold * 1.5) && (phaseGate || d > strideThreshold * 1.3)) {
            leg.stepping = true;
            leg.stepT = 0;
            leg.startPos.copy(leg.footPos);
            leg.targetPos.copy(_ideal);
            stepsCompleted++;
          }
        }
        if (leg.stepping) {
          activeSteps++;
          leg.stepT += dt * 5.2 * strideRate * Math.max(0.6, speed);
          if (leg.stepT >= 1.0) {
            leg.stepping = false;
            leg.footPos.copy(leg.targetPos);
          } else {
            const p = leg.stepT;
            leg.footPos.lerpVectors(leg.startPos, leg.targetPos, p);
            leg.footPos.y = THREE.MathUtils.lerp(leg.startPos.y, leg.targetPos.y, p) + Math.sin(p * Math.PI) * strideLift;
          }
        }
      }

      _pole.copy(_right).multiplyScalar(leg.side * 0.72).addScaledVector(_up, 0.94).normalize();
      solve2BoneIK(_hip, leg.footPos, L1 * taper, L2 * taper, _pole, _joint, _end);

      setBoneInstanceMatrix(upperInst, li, _hip, _joint, 0.42 * taper);
      setBoneInstanceMatrix(lowerInst, li, _joint, _end, 0.24 * taper);

      dummy.position.copy(_joint);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(taper);
      dummy.updateMatrix();
      kneeInst.setMatrixAt(li, dummy.matrix);

      dummy.position.copy(_end);
      dummy.quaternion.setFromUnitVectors(_up, _tmpDir.subVectors(_joint, _end).normalize());
      dummy.scale.setScalar(taper);
      dummy.updateMatrix();
      clawInst.setMatrixAt(li, dummy.matrix);
    }
    upperInst.instanceMatrix.needsUpdate = true;
    kneeInst.instanceMatrix.needsUpdate = true;
    lowerInst.instanceMatrix.needsUpdate = true;
    clawInst.instanceMatrix.needsUpdate = true;

    const eAttr = emberGeo.attributes.position;
    for (let i = 0; i < EMBER_COUNT; i++) {
      let y = eAttr.getY(i) + dt * (4.0 + (i % 5));
      if (y > 42) y = 0.5;
      eAttr.setY(i, y);
    }
    eAttr.needsUpdate = true;
    magmaLight.position.set(head.x * 0.4, 5, head.z * 0.4);
    magmaLight.intensity = 2.8 + Math.sin(simTime * 7.5) * 0.6;
    sky.material.uniforms.uTime.value = simTime;

    const stats = convoy.getStats();
    return {
      status: surgeTimer > 0 ? "Mandible Jaw Crush!" : pinnedCar ? `Leg-Clamping Car #${pinnedCar.id + 1} (22% SPD)!` : "Hunting Canyon Convoy",
      metrics: [
        ["Active IK Legs", `${LEG_COUNT} Articulated`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Steps Planted", `${stepsCompleted}`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: head.clone(),
      leadCar: convoy.cars[0],
      anchor: head.clone().add(new THREE.Vector3(-segFwd[0].z * 32, 16, segFwd[0].x * 32))
    };
  }

  return {
    meta: {
      id: "centipede",
      name: "1 · Mechanical Rail-Centipede",
      subtitle: "24 Forged Armor Rings + 48 2-Bone IK Hydraulic Legs",
      environmentName: "Volcanic Basalt Trench & Scrapyard",
      howItWorks: "Chases buggies, lays molten slag slicks (30% speed), reaches its front IK legs onto nearby cars to pin them (22% speed), then crushes with twin mandibles.",
      actionLabel: "Mandible Charge Surge",
      controls: [
        { key: "speed", label: "Locomotion Speed", min: 0.2, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "strideLift", label: "IK Step Lift Height", min: 0.8, max: 4.5, step: 0.1, default: 2.6, unit: "m" },
        { key: "strideRate", label: "Gait Cadence", min: 0.5, max: 2.0, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(38, 22, 38), lookOffset: new THREE.Vector3(0, 2, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => { surgeTimer = 2.8; },
    getSamplePoints: () => segPos,
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
