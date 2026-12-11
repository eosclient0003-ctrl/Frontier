import * as THREE from "three";
import {
  mulberry32,
  solve2BoneIK,
  setBoneInstanceMatrix,
  buildForgedArmorTextures,
  createSkyDome,
  buildTerrainMesh
} from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";

export function createArmadilloWorld(seed = 1) {
  const rng = mulberry32(seed + 303);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x8e5638, 0.0018);

  const sunDir = new THREE.Vector3(0.64, 0.45, -0.62).normalize();
  const sky = createSkyDome({
    zenith: 0x2a4569,
    mid: 0x9b6647,
    horizon: 0xf4c48b,
    sunColor: 0xfff0c2,
    sunDir,
    cloudIntensity: 0.48
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xf6cca0, 0x5c301c, 1.1));
  const sun = new THREE.DirectionalLight(0xffe1b0, 3.2);
  sun.position.copy(sunDir).multiplyScalar(240);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -125;
  sun.shadow.camera.right = 125;
  sun.shadow.camera.top = 125;
  sun.shadow.camera.bottom = -125;
  scene.add(sun);

  // 4 curved sandstone stunt ramps on the salt flat
  const ramps = [
    { x: 0, z: -42, yaw: 0, len: 24, width: 16, h: 7.2 },
    { x: 46, z: 4, yaw: -Math.PI / 2, len: 22, width: 15, h: 6.5 },
    { x: -46, z: -4, yaw: Math.PI / 2, len: 22, width: 15, h: 6.5 },
    { x: 0, z: 46, yaw: Math.PI, len: 24, width: 16, h: 7.2 }
  ];

  function baseFlatY(x, z) {
    const r = Math.hypot(x, z);
    const mesa = Math.max(0, (r - 86) * 0.55);
    const mesaStepped = mesa > 0 ? Math.min(28, Math.floor(mesa / 4.5) * 4.5 + (mesa % 4.5) * 0.35) : 0;
    const ripple = Math.sin(x * 0.05) * 0.25 + Math.cos(z * 0.05) * 0.25;
    return ripple + mesaStepped;
  }

  function heightAt(x, z) {
    let h = baseFlatY(x, z);
    for (const rp of ramps) {
      const dx = x - rp.x;
      const dz = z - rp.z;
      const c = Math.cos(-rp.yaw);
      const s = Math.sin(-rp.yaw);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= rp.width * 0.5 && Math.abs(lz) <= rp.len * 0.5) {
        const u = (lz + rp.len * 0.5) / rp.len; // 0 entry -> 1 lip
        h = Math.max(h, baseFlatY(x, z) + Math.pow(u, 1.35) * rp.h);
      }
    }
    return h;
  }

  const terrain = buildTerrainMesh({
    size: 480,
    segments: 120,
    heightFn: baseFlatY,
    roughness: 0.94,
    metalness: 0.04,
    colorFn: (x, y, z, out) => {
      const r = Math.hypot(x, z);
      if (r < 84) {
        // Pale baked salt-flat basin
        out.setRGB(0.76, 0.67, 0.58);
      } else {
        // Terracotta red-rock mesa cliffs
        const band = 0.5 + 0.5 * Math.sin(y * 0.85);
        out.setRGB(0.62 + band * 0.16, 0.28 + band * 0.10, 0.17 + band * 0.06);
      }
    }
  });
  scene.add(terrain);

  // Sandstone ramp meshes
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xb95f36, roughness: 0.86, metalness: 0.08 });
  for (const rp of ramps) {
    const geo = new THREE.BoxGeometry(rp.width, 1, rp.len, 6, 1, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const u = (z + rp.len * 0.5) / rp.len;
      const topH = Math.pow(u, 1.35) * rp.h;
      pos.setY(i, y > 0 ? topH : -0.6);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.position.set(rp.x, baseFlatY(rp.x, rp.z), rp.z);
    mesh.rotation.y = rp.yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Destructible sandstone pillars around the salt-flat arena!
  const pillarGeo = new THREE.CylinderGeometry(1.7, 2.0, 9.0, 7);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xc26e44, roughness: 0.85, flatShading: true });
  const pillars = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2;
    const rad = 32 + (i % 3) * 18;
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    const py = baseFlatY(px, pz);
    const mesh = new THREE.Mesh(pillarGeo, pillarMat);
    mesh.position.set(px, py + 4.5, pz);
    mesh.castShadow = true;
    scene.add(mesh);
    pillars.push({
      mesh,
      home: new THREE.Vector3(px, py + 4.5, pz),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      smashed: false,
      respawn: 0
    });
  }

  // ============================================================================
  // FORGED ARMORED SIEGE ROLL-ARMADILLO (16 CARAPACE PLATES + 6 IK LEGS + BALL-ROLL)
  // ============================================================================
  const PLATES = 16;
  const WHEEL_R = 4.6;
  const armaTex = buildForgedArmorTextures("#5a483d", "#1c1512");
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x625045,
    map: armaTex.colorTex,
    bumpMap: armaTex.bumpTex,
    bumpScale: 0.14,
    roughnessMap: armaTex.roughTex,
    roughness: 0.36,
    metalness: 0.80
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6893a, roughness: 0.28, metalness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.16, metalness: 0.94 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xff7722, emissive: 0xff4500, emissiveIntensity: 2.2 });

  const plateGeo = new THREE.CylinderGeometry(2.75, 2.95, 1.9, 8, 1, false, -Math.PI * 0.62, Math.PI * 1.24);
  plateGeo.rotateZ(Math.PI / 2);
  const plateInst = new THREE.InstancedMesh(plateGeo, armorMat, PLATES);
  plateInst.castShadow = true;
  scene.add(plateInst);

  const ridgeGeo = new THREE.ConeGeometry(0.62, 1.85, 4);
  const ridgeInst = new THREE.InstancedMesh(ridgeGeo, brassMat, PLATES);
  ridgeInst.castShadow = true;
  scene.add(ridgeInst);

  // Inner gyro-turbine hub visible when curled into a rolling juggernaut wheel
  const coreSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(2.5, 1), coreMat);
  scene.add(coreSphere);

  // Armored Battering Prow Head Shield
  const headGroup = new THREE.Group();
  const visor = new THREE.Mesh(new THREE.ConeGeometry(2.5, 4.6, 6), brassMat);
  visor.rotation.x = Math.PI / 2;
  headGroup.add(visor);
  for (const sx of [-1.3, 1.3]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.35, 0.7), coreMat);
    eye.position.set(sx, 0.45, 0.9);
    headGroup.add(eye);
  }
  scene.add(headGroup);

  // 6 Multi-Jointed 2-Bone IK Walker Legs (femur + chrome knee knuckle + tibia)
  const LEG_COUNT = 6;
  const L1 = 2.8;
  const L2 = 3.2;
  const femurGeo = new THREE.BoxGeometry(0.5, 1.0, 0.72);
  const tibiaGeo = new THREE.CylinderGeometry(0.24, 0.16, 1.0, 6);
  const kneeGeo = new THREE.SphereGeometry(0.38, 8, 8);
  const upperLegs = new THREE.InstancedMesh(femurGeo, armorMat, LEG_COUNT);
  const kneeJoints = new THREE.InstancedMesh(kneeGeo, chromeMat, LEG_COUNT);
  const lowerLegs = new THREE.InstancedMesh(tibiaGeo, brassMat, LEG_COUNT);
  upperLegs.castShadow = lowerLegs.castShadow = true;
  scene.add(upperLegs, kneeJoints, lowerLegs);

  const legs = [];
  for (let i = 0; i < LEG_COUNT; i++) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    legs.push({
      row,
      side,
      zOff: (1 - row) * 3.8,
      footPos: new THREE.Vector3(side * 3.8, 0, (1 - row) * 3.8),
      startPos: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      stepping: false,
      stepT: 0,
      phaseBias: (row + (side > 0 ? 1 : 0)) % 2
    });
  }

  // Dust plume particles kicked up during rolling & landing
  const DUST_COUNT = 80;
  const dustParts = [];
  const dustGeo = new THREE.DodecahedronGeometry(1.1, 0);
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xe8c7a3, transparent: true, opacity: 0.48 });
  const dustInst = new THREE.InstancedMesh(dustGeo, dustMat, DUST_COUNT);
  scene.add(dustInst);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustParts.push({ pos: new THREE.Vector3(0, -50, 0), vel: new THREE.Vector3(), life: 0 });
  }
  let dustCursor = 0;

  function spawnDust(x, y, z, vx, vy, vz) {
    const d = dustParts[dustCursor];
    dustCursor = (dustCursor + 1) % DUST_COUNT;
    d.pos.set(x, y, z);
    d.vel.set(vx, vy, vz);
    d.life = 0.8 + rng() * 0.5;
  }

  // 6 Salt-Flat Rally Trucks racing the basin perimeter + Seismic Slam Shockwave Ring
  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 62,
    trackRadiusZ: 58,
    wobbleAmp: 8,
    wobbleFreq: 3,
    heightFn: baseFlatY,
    baseSpeed: 31,
    accentColor: 0xf4a042
  });

  const slamRingMat = new THREE.MeshBasicMaterial({ color: 0xffaa44, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const slamRing = new THREE.Mesh(new THREE.RingGeometry(2.5, 4.2, 32), slamRingMat);
  slamRing.rotation.x = -Math.PI / 2;
  slamRing.visible = false;
  scene.add(slamRing);
  let slamLife = 0;

  function triggerSeismicSlam(x, y, z) {
    slamRing.position.set(x, y + 0.4, z);
    slamRing.scale.setScalar(1.0);
    slamRing.visible = true;
    slamLife = 0.85;
    for (const c of convoy.cars) {
      if (c.phase === "racing" && c.pos.distanceTo(slamRing.position) < 34) {
        convoy.applySlow(c, 0.22, 2.4, 24, null, "SEISMIC SLAM");
      }
    }
  }

  let simTime = 0;
  const pos = new THREE.Vector3(-24, 2.5, 24);
  let velY = 0;
  let yaw = 0.5;
  let curlFactor = 0.0;
  let rollAngle = 0.0;
  let state = "stalk"; // "stalk" | "curl_charge" | "uncurl"
  let stateTimer = 3.2;
  let smashes = 0;
  let forceBall = false;

  const dummy = new THREE.Object3D();
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _hip = new THREE.Vector3();
  const _ideal = new THREE.Vector3();
  const _pole = new THREE.Vector3();
  const _joint = new THREE.Vector3();
  const _end = new THREE.Vector3();
  const _platePos = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const curlRate = params.curlRate ?? 1.0;
    const chargeMult = params.chargeMult ?? 1.0;
    simTime += dt;

    convoy.update(dt, driveInput);

    stateTimer -= dt;
    if (!forceBall && stateTimer <= 0) {
      if (state === "stalk") {
        state = "curl_charge";
        stateTimer = 6.5;
      } else if (state === "curl_charge") {
        state = "uncurl";
        stateTimer = 1.5;
      } else {
        state = "stalk";
        stateTimer = 3.4;
      }
    }
    if (forceBall) {
      state = "curl_charge";
    }

    const targetCurl = state === "curl_charge" ? 1.0 : 0.0;
    curlFactor += (targetCurl - curlFactor) * Math.min(1, dt * 3.5 * curlRate);

    // Steering target: intercept closest rally car with siege ball or seismic slam!
    const quarry = convoy.pickClosestCar(pos);
    let aimX = Math.cos(simTime * 0.45) * 48;
    let aimZ = Math.sin(simTime * 0.45) * 48;
    if (targetOverride) {
      aimX = targetOverride.x;
      aimZ = targetOverride.z;
    } else if (quarry) {
      const lead = state === "curl_charge" ? Math.min(0.85, pos.distanceTo(quarry.pos) / 42) : 0.35;
      aimX = quarry.pos.x + quarry.vel.x * lead;
      aimZ = quarry.pos.z + quarry.vel.z * lead;
    }

    const desiredYaw = Math.atan2(aimX - pos.x, aimZ - pos.z);
    let dyaw = desiredYaw - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const turnRate = THREE.MathUtils.lerp(1.4, 2.2, curlFactor);
    yaw += THREE.MathUtils.clamp(dyaw, -turnRate * dt, turnRate * dt);

    _fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    _right.set(_fwd.z, 0, -_fwd.x);

    const moveSpeed = THREE.MathUtils.lerp(13.5, 44.0 * chargeMult, curlFactor) * speedMult;
    const prevPosX = pos.x, prevPosZ = pos.z;
    const prevGround = heightAt(pos.x, pos.z);
    pos.x += _fwd.x * moveSpeed * dt;
    pos.z += _fwd.z * moveSpeed * dt;
    // Keep inside salt-flat arena smoothly
    const rArena = Math.hypot(pos.x, pos.z);
    if (rArena > 76) {
      const nx = pos.x / rArena, nz = pos.z / rArena;
      pos.x = nx * 76;
      pos.z = nz * 76;
      yaw = Math.atan2(-nx, -nz) + (rng() - 0.5) * 0.6;
    }

    let gY = heightAt(pos.x, pos.z);
    const rideHeight = THREE.MathUtils.lerp(2.7, WHEEL_R, curlFactor);
    // Reject steep sideways step-ups onto tall ramp backs -> bounce smoothly off the ramp wall!
    if (gY - (pos.y - rideHeight) > 0.95) {
      pos.x = prevPosX;
      pos.z = prevPosZ;
      gY = prevGround;
      yaw += Math.PI * 0.45;
    }
    const slopeVelY = (gY - prevGround) / Math.max(1e-4, dt);

    velY -= 26.0 * dt;
    pos.y += velY * dt;
    if (pos.y <= gY + rideHeight) {
      if (velY < -7.5) {
        triggerSeismicSlam(pos.x, gY, pos.z);
        for (let k = 0; k < 10; k++) {
          spawnDust(pos.x + (rng() - 0.5) * 4, gY + 0.5, pos.z + (rng() - 0.5) * 4, (rng() - 0.5) * 14, 3 + rng() * 6, (rng() - 0.5) * 14);
        }
      }
      pos.y = gY + rideHeight;
      velY = Math.max(0, slopeVelY * 0.85);
    }

    // Direct Bowling-Ram & Shockwave Slow against Rally Cars!
    for (const c of convoy.cars) {
      if (c.phase !== "racing") continue;
      const d = pos.distanceTo(c.pos);
      if (curlFactor > 0.55 && d < 7.2) {
        convoy.wreckCar(c, _fwd.clone().multiplyScalar(28));
        triggerSeismicSlam(pos.x, gY, pos.z);
      } else if (d < 13.5) {
        convoy.applySlow(c, curlFactor > 0.5 ? 0.20 : 0.35, 2.0, (curlFactor > 0.5 ? 45 : 22) * dt, null, curlFactor > 0.5 ? "SIEGE RAM" : "SHOCKWAVE");
      }
    }
    if (slamLife > 0) {
      slamLife -= dt;
      const p = 1 - slamLife / 0.85;
      slamRing.scale.setScalar(1.0 + p * 9.5);
      slamRingMat.opacity = Math.max(0, (1 - p) * 0.85);
      if (slamLife <= 0) slamRing.visible = false;
    }

    if (curlFactor > 0.65 && pos.y <= gY + rideHeight + 0.4) {
      rollAngle += (moveSpeed * dt) / WHEEL_R;
      if (rng() < 0.75) {
        spawnDust(pos.x - _fwd.x * 2.5, gY + 0.4, pos.z - _fwd.z * 2.5, -_fwd.x * 6 + (rng() - 0.5) * 4, 2 + rng() * 3, -_fwd.z * 6 + (rng() - 0.5) * 4);
      }
    } else if (curlFactor < 0.25) {
      rollAngle *= Math.max(0, 1 - dt * 6);
    }

    // Smash sandstone pillars when rolling fast!
    for (const pl of pillars) {
      if (!pl.smashed) {
        if (curlFactor > 0.55 && pos.distanceTo(pl.mesh.position) < 6.4) {
          pl.smashed = true;
          pl.respawn = 7.5;
          pl.vel.copy(_fwd).multiplyScalar(22).add(new THREE.Vector3((rng() - 0.5) * 8, 12, (rng() - 0.5) * 8));
          pl.angVel.set((rng() - 0.5) * 5, (rng() - 0.5) * 5, (rng() - 0.5) * 5);
          smashes++;
          for (let k = 0; k < 8; k++) {
            spawnDust(pl.home.x, pl.home.y, pl.home.z, (rng() - 0.5) * 16, 4 + rng() * 9, (rng() - 0.5) * 16);
          }
        }
      } else {
        pl.vel.y -= 24 * dt;
        pl.mesh.position.addScaledVector(pl.vel, dt);
        pl.mesh.rotation.x += pl.angVel.x * dt;
        pl.mesh.rotation.z += pl.angVel.z * dt;
        if (pl.mesh.position.y < baseFlatY(pl.mesh.position.x, pl.mesh.position.z) + 1.2) {
          pl.mesh.position.y = baseFlatY(pl.mesh.position.x, pl.mesh.position.z) + 1.2;
          pl.vel.multiplyScalar(0.5);
        }
        pl.respawn -= dt;
        if (pl.respawn <= 0) {
          pl.smashed = false;
          pl.mesh.position.copy(pl.home);
          pl.mesh.rotation.set(0, 0, 0);
        }
      }
    }

    // Morph 14 Armored Plates smoothly between Flat Spine (curl=0) and Rolling Wheel (curl=1)!
    coreSphere.position.copy(pos);
    coreSphere.rotation.set(rollAngle, yaw, 0);
    coreSphere.scale.setScalar(0.35 + 0.85 * curlFactor);

    for (let i = 0; i < PLATES; i++) {
      const u = i / (PLATES - 1); // 0 head -> 1 tail
      const flatZ = (0.5 - u) * 11.2;
      const arcAngle = rollAngle + u * Math.PI * 1.92;
      const flatPos = new THREE.Vector3(
        pos.x + _fwd.x * flatZ,
        pos.y + Math.sin(u * Math.PI) * 0.9,
        pos.z + _fwd.z * flatZ
      );
      const ballLocalY = Math.cos(arcAngle) * WHEEL_R;
      const ballLocalZ = Math.sin(arcAngle) * WHEEL_R;
      const ballPos = new THREE.Vector3(
        pos.x + _fwd.x * ballLocalZ,
        pos.y + ballLocalY,
        pos.z + _fwd.z * ballLocalZ
      );

      _platePos.lerpVectors(flatPos, ballPos, curlFactor);
      const pitch = THREE.MathUtils.lerp(Math.cos(u * Math.PI) * 0.25, arcAngle, curlFactor);
      const taper = 0.72 + Math.sin(u * Math.PI) * 0.42;

      dummy.position.copy(_platePos);
      dummy.rotation.set(0, yaw, 0);
      dummy.rotateX(pitch);
      dummy.scale.set(taper, taper, 1.0);
      dummy.updateMatrix();
      plateInst.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(_platePos).add(new THREE.Vector3(0, Math.cos(pitch) * 1.8 * taper, Math.sin(pitch) * 1.8 * taper));
      dummy.scale.set(taper, taper, 1.0);
      dummy.updateMatrix();
      ridgeInst.setMatrixAt(i, dummy.matrix);
    }
    plateInst.instanceMatrix.needsUpdate = true;
    ridgeInst.instanceMatrix.needsUpdate = true;

    // Position Head Shield
    const headBallAngle = rollAngle;
    const headFlat = new THREE.Vector3(pos.x + _fwd.x * 6.5, pos.y - 0.3, pos.z + _fwd.z * 6.5);
    const headBall = new THREE.Vector3(pos.x + _fwd.x * Math.sin(headBallAngle) * WHEEL_R, pos.y + Math.cos(headBallAngle) * WHEEL_R, pos.z + _fwd.z * Math.sin(headBallAngle) * WHEEL_R);
    headGroup.position.lerpVectors(headFlat, headBall, curlFactor);
    headGroup.rotation.set(0, yaw, 0);
    headGroup.rotateX(curlFactor * headBallAngle);
    headGroup.scale.setScalar(1.0 - curlFactor * 0.35);

    // 6 2-Bone IK Walker Legs (tuck cleanly inside wheel when curlFactor -> 1)
    for (let li = 0; li < legs.length; li++) {
      const leg = legs[li];
      const partner = legs[li ^ 1];
      _hip.copy(pos).addScaledVector(_fwd, leg.zOff * (1 - curlFactor)).addScaledVector(_right, leg.side * 2.1 * (1 - curlFactor * 0.55));
      _hip.y -= 0.4;

      if (curlFactor > 0.35) {
        // Tuck legs smoothly under chassis
        leg.footPos.copy(pos).addScaledVector(_right, leg.side * 1.2 * (1 - curlFactor)).add(new THREE.Vector3(0, -1.0, 0));
        leg.stepping = false;
      } else {
        _ideal.copy(pos).addScaledVector(_fwd, leg.zOff + 1.4).addScaledVector(_right, leg.side * 4.4);
        _ideal.y = heightAt(_ideal.x, _ideal.z);
        if (!leg.stepping) {
          const d = Math.hypot(leg.footPos.x - _ideal.x, leg.footPos.z - _ideal.z);
          const gate = ((Math.floor(simTime * 4.2) + leg.phaseBias) % 2) === 0;
          if (d > 2.4 && (!partner.stepping || d > 3.6) && gate) {
            leg.stepping = true;
            leg.stepT = 0;
            leg.startPos.copy(leg.footPos);
            leg.targetPos.copy(_ideal);
          }
        }
        if (leg.stepping) {
          leg.stepT += dt * 5.2 * speedMult;
          if (leg.stepT >= 1) {
            leg.stepping = false;
            leg.footPos.copy(leg.targetPos);
          } else {
            leg.footPos.lerpVectors(leg.startPos, leg.targetPos, leg.stepT);
            leg.footPos.y += Math.sin(leg.stepT * Math.PI) * 1.9;
          }
        }
      }

      _pole.copy(_right).multiplyScalar(leg.side * 0.85).addScaledVector(_up, 0.85).normalize();
      const legScale = 1.0 - curlFactor * 0.72;
      solve2BoneIK(_hip, leg.footPos, L1 * legScale, L2 * legScale, _pole, _joint, _end);
      setBoneInstanceMatrix(upperLegs, li, _hip, _joint, 0.34 * legScale);
      setBoneInstanceMatrix(lowerLegs, li, _joint, _end, 0.22 * legScale);
      dummy.position.copy(_joint);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(legScale);
      dummy.updateMatrix();
      kneeJoints.setMatrixAt(li, dummy.matrix);
    }
    upperLegs.instanceMatrix.needsUpdate = true;
    kneeJoints.instanceMatrix.needsUpdate = true;
    lowerLegs.instanceMatrix.needsUpdate = true;

    // Update dust plumes
    for (let i = 0; i < DUST_COUNT; i++) {
      const d = dustParts[i];
      if (d.life > 0) {
        d.life -= dt;
        d.pos.addScaledVector(d.vel, dt);
        d.vel.multiplyScalar(0.95);
        dummy.position.copy(d.pos);
        dummy.scale.setScalar((1.1 - d.life * 0.5) * 1.6);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0.01);
      }
      dummy.updateMatrix();
      dustInst.setMatrixAt(i, dummy.matrix);
    }
    dustInst.instanceMatrix.needsUpdate = true;
    sky.material.uniforms.uTime.value = simTime;

    const airborne = pos.y - gY - rideHeight > 1.2;
    const stats = convoy.getStats();
    return {
      status: airborne ? "Ramp Seismic Slam Incoming!" : curlFactor > 0.6 ? "Siege Ball Bowling Ram!" : "Stalking Salt-Flat Convoy",
      metrics: [
        ["Ball Curl", `${Math.round(curlFactor * 100)}%`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Pillars Smashed", `${smashes}`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone(),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-_fwd.z * 32, 16, _fwd.x * 32))
    };
  }

  return {
    meta: {
      id: "armadillo",
      name: "3 · Siege Roll-Armadillo",
      subtitle: "16 Carapace Plates Morphing Between 6-Legged Walker & Juggernaut Sphere",
      environmentName: "Red-Rock Mesa & Salt-Flat Ramp Arena",
      howItWorks: "Walks on 6 IK legs, curls 16 armor plates into a 45 m/s spiked wheel to bowl-ram rally trucks, and triggers seismic shockwaves (20% speed) on landing.",
      actionLabel: "Toggle Ball Siege Mode",
      controls: [
        { key: "speed", label: "Simulation Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "curlRate", label: "Curl Morph Speed", min: 0.4, max: 2.5, step: 0.1, default: 1.0, unit: "x" },
        { key: "chargeMult", label: "Ball Charge Speed", min: 0.6, max: 1.8, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(38, 20, 38), lookOffset: new THREE.Vector3(0, 2, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => {
      forceBall = !forceBall;
      if (forceBall) { state = "curl_charge"; stateTimer = 6.0; }
      else { state = "uncurl"; stateTimer = 1.6; }
    },
    getSamplePoints: () => [pos],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
