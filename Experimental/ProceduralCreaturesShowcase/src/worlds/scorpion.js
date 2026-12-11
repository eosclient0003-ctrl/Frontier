import * as THREE from "three";
import { mulberry32, setChainSegmentMatrix, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";
import { createMechanicalScorpion } from "../scorpion/mechaScorpion.js";
import { TAIL_REST } from "../scorpion/tail-ik.js";
import { applyTailFrame, footCycle, poseLeg, posePalpFrame, solveTailWorld } from "../scorpion/kinematics.js";

export function createScorpionWorld(seed = 1) {
  const rng = mulberry32(seed + 606);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc49c78, 0.0016);

  const sunDir = new THREE.Vector3(0.45, 0.62, 0.64).normalize();
  const sky = createSkyDome({
    zenith: 0x3b5878,
    mid: 0x8ea0ab,
    horizon: 0xe8c39b,
    sunColor: 0xfff0d4,
    sunDir,
    cloudIntensity: 0.42
  });
  scene.add(sky);

  // Crisp daylight + studio three-point fill so titanium/bronze armor & sulci pop with high contrast!
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x6b5642, 1.55));
  const keyLight = new THREE.DirectionalLight(0xfff1d6, 3.2);
  keyLight.position.copy(sunDir).multiplyScalar(220);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 420;
  keyLight.shadow.camera.left = -120;
  keyLight.shadow.camera.right = 120;
  keyLight.shadow.camera.top = 120;
  keyLight.shadow.camera.bottom = -120;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xaad4ff, 1.35);
  rimLight.position.set(-140, 85, -140);
  scene.add(rimLight);

  function heightAt(x, z) {
    const dune = Math.sin(x * 0.042) * 2.2 + Math.cos(z * 0.036) * 1.9;
    const basin = Math.max(0, (Math.hypot(x, z) - 74) * 0.20);
    return dune + basin;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: heightAt,
    roughness: 0.90,
    metalness: 0.04,
    colorFn: (x, y, z, out) => {
      const ripple = 0.5 + 0.5 * Math.sin(x * 0.18 + z * 0.12);
      const rDist = Math.abs(Math.hypot(x, z) - 66);
      const roadMix = Math.max(0, 1.0 - rDist / 16.0);
      out.setRGB(
        0.64 + ripple * 0.05 - roadMix * 0.16,
        0.52 + ripple * 0.04 - roadMix * 0.13,
        0.38 + ripple * 0.03 - roadMix * 0.10
      );
    }
  });
  scene.add(terrain);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b5442, roughness: 0.88, metalness: 0.08, flatShading: true });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff7b22 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2;
    const r = 44 + (i % 3) * 24;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r, ry = heightAt(rx, rz);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(3.0 + (i % 3) * 1.3, 1), rockMat);
    rock.scale.set(1.2, 0.8 + (i % 2) * 0.45, 1.1);
    rock.position.set(rx, ry + 1.6, rz);
    rock.rotation.set(rng(), rng() * Math.PI, rng());
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
    if (i % 2 === 0) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 4.2, 8), rockMat);
      post.position.set(rx * 1.18, heightAt(rx * 1.18, rz * 1.18) + 2.0, rz * 1.18);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), beaconMat);
      lamp.position.y = 2.4;
      post.add(lamp);
      scene.add(post);
    }
  }

  // 6 Armored Rally Interceptors
  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 70,
    trackRadiusZ: 58,
    wobbleAmp: 10,
    wobbleFreq: 2,
    heightFn: heightAt,
    baseSpeed: 30,
    accentColor: 0xff7b22
  });

  // ============================================================================
  // MECHANICAL EMPEROR SCORPION (REAL PANDINUS IMPERATOR SCULPT + HARPOON PODS + EMP MORTAR)
  // ============================================================================
  const SCORP_SCALE = 3.8;
  const rig = createMechanicalScorpion();
  rig.root.scale.setScalar(SCORP_SCALE);
  scene.add(rig.root);

  const scorpLight = new THREE.PointLight(0xff7722, 4.5, 72, 1.4);
  scorpLight.position.set(0, 2.2, 1.8);
  rig.body.add(scorpLight);

  // Visible Steel Harpoon-Winch Cables + Glowing Tension Pulse Rings
  const cableInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.11, 1.0, 6),
    rig.materials.sting,
    2
  );
  const pulseInst = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.45, 0.11, 6, 14),
    rig.materials.furnaceGlow,
    6
  );
  scene.add(cableInst, pulseInst);

  // Magnetic Road-Anchor Mines & Electromagnetic Road-Lock Grids (NOT ice!)
  const ANCHOR_MAX = 8;
  const anchors = [];
  for (let i = 0; i < ANCHOR_MAX; i++) {
    const grp = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 0.50, 12), rig.materials.ridge);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), rig.materials.furnaceGlow);
    core.position.y = 0.58;
    const fieldMat = new THREE.MeshBasicMaterial({ color: 0xff7b22, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
    const fieldRing = new THREE.Mesh(new THREE.RingGeometry(8.8, 10.0, 28), fieldMat);
    fieldRing.rotation.x = -Math.PI * 0.5;
    fieldRing.position.y = 0.16;
    grp.add(disc, core, fieldRing);
    grp.visible = false;
    scene.add(grp);
    anchors.push({ grp, fieldMat, fieldRing, pos: new THREE.Vector3(), vel: new THREE.Vector3(), landed: false, life: 0 });
  }
  let anchorCursor = 0;

  function launchMagAnchor(origin, targetPos) {
    const a = anchors[anchorCursor];
    anchorCursor = (anchorCursor + 1) % ANCHOR_MAX;
    a.pos.copy(origin);
    const toTarget = targetPos.clone().sub(origin);
    const flightT = 0.58;
    a.vel.set(toTarget.x / flightT, (targetPos.y - origin.y) / flightT + 0.5 * 36 * flightT, toTarget.z / flightT);
    a.landed = false;
    a.life = 6.4;
    a.grp.position.copy(a.pos);
    a.fieldRing.visible = false;
    a.grp.visible = true;
  }

  let simTime = 0;
  let walkClock = 0;
  const pos = new THREE.Vector3(0, heightAt(0, 0), 0);
  let yaw = 0.0;
  let slamTimer = 0.0;
  let anchorCooldown = 1.4;
  let anchorsFired = 0;
  const reelSpins = [0, 0];

  const dummy = new THREE.Object3D();
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _cur = new THREE.Vector3();
  const _muzzleWorld = new THREE.Vector3();
  const _stingWorld = new THREE.Vector3();
  const _contact = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const winchReach = params.winchReach ?? 1.0;
    const tailReach = params.tailReach ?? 1.0;
    simTime += dt;
    walkClock += dt * speedMult * 1.15;

    convoy.update(dt, driveInput);

    const quarry = convoy.pickClosestCar(pos) || convoy.cars[0];
    const bestD = quarry ? pos.distanceTo(quarry.pos) : 999;
    const aimX = targetOverride ? targetOverride.x : (quarry.pos.x + quarry.vel.x * 0.45);
    const aimZ = targetOverride ? targetOverride.z : (quarry.pos.z + quarry.vel.z * 0.45);

    const desiredYaw = Math.atan2(aimX - pos.x, aimZ - pos.z);
    let dyaw = desiredYaw - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    yaw += THREE.MathUtils.clamp(dyaw, -1.65 * dt, 1.65 * dt);

    _fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    _right.set(_fwd.z, 0, -_fwd.x);

    const moveSpeed = 20.5 * speedMult;
    pos.x += _fwd.x * moveSpeed * dt;
    pos.z += _fwd.z * moveSpeed * dt;
    const rLimit = 78;
    const rNow = Math.hypot(pos.x, pos.z);
    if (rNow > rLimit) {
      pos.x *= rLimit / rNow;
      pos.z *= rLimit / rNow;
    }
    const gY = heightAt(pos.x, pos.z);
    pos.y += (gY - pos.y) * Math.min(1, dt * 8.0);

    const gFwd = heightAt(pos.x + _fwd.x * 4, pos.z + _fwd.z * 4);
    const gBack = heightAt(pos.x - _fwd.x * 4, pos.z - _fwd.z * 4);
    const pitch = Math.atan2(gBack - gFwd, 8.0);

    rig.root.position.set(pos.x, pos.y, pos.z);
    rig.root.rotation.set(0, yaw, 0);
    rig.body.position.set(0, Math.sin(walkClock * 4.5) * 0.015, 0);
    rig.body.rotation.set(pitch, 0, 0);

    // 1. Exact 8 x 7-Segment Anatomical Legs using Pandinus imperator tetrapod gait + poseLeg!
    for (const leg of rig.legs) {
      const cycle = footCycle(walkClock, leg.index, leg.side);
      const foot = leg.foot.clone();
      foot.z += cycle.z;
      foot.y += cycle.y;
      if (!cycle.stance) {
        foot.x += leg.side * 0.03 * Math.sin(((cycle.phase - 0.68) / 0.32) * Math.PI);
      }
      poseLeg(leg, foot.sub(rig.body.position));
    }
    rig.root.updateMatrixWorld(true);

    // 2. Twin Harpoon-Winch Pods (using posePalpFrame IK) -> Latch Steel Cables & Slow Cars to 16%!
    let activeTethers = 0;
    let pulseIdx = 0;
    const maxWinchDist = 46.0 * winchReach;
    for (let pi = 0; pi < rig.pedipalps.length; pi++) {
      const p = rig.pedipalps[pi];
      const targetCar = convoy.cars.find((c, idx) =>
        c.phase === "racing" && (idx % 2 === pi) && pos.distanceTo(c.pos) < maxWinchDist
      ) || (quarry && quarry.phase === "racing" && pos.distanceTo(quarry.pos) < maxWinchDist ? quarry : null);

      if (targetCar) {
        reelSpins[pi] += dt * 14.0;
        const toCar = targetCar.pos.clone().sub(pos);
        const carWorldYaw = Math.atan2(toCar.x, toCar.z);
        // Clamp aim angle within +-0.85 rad of scorpion's forward facing
        let relYaw = carWorldYaw - yaw;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        const clampedWorldYaw = yaw + THREE.MathUtils.clamp(relYaw, -0.85, 0.85);
        _contact.copy(pos)
          .addScaledVector(_fwd, 2.75 * SCORP_SCALE)
          .addScaledVector(_right, p.side * 1.35 * SCORP_SCALE)
          .add(new THREE.Vector3(0, 0.82 * SCORP_SCALE, 0));
        posePalpFrame(p, rig, {
          contact: _contact,
          yaw: clampedWorldYaw,
          pitch: -0.05,
          roll: 0.0,
          jawAngle: -0.52 + 0.18 * Math.sin(simTime * 10 + pi)
        });
        rig.root.updateMatrixWorld(true);
        p.muzzle.getWorldPosition(_muzzleWorld);

        convoy.applySlow(targetCar, 0.16, 1.4, 24 * dt, null, "HARPOON WINCH");
        setChainSegmentMatrix(cableInst, pi, _muzzleWorld, targetCar.pos, 1.0, 1.0);
        activeTethers++;
        for (let k = 0; k < 3; k++) {
          const u = (simTime * 2.5 + k * 0.33) % 1;
          _cur.lerpVectors(_muzzleWorld, targetCar.pos, u);
          dummy.position.copy(_cur);
          dummy.lookAt(targetCar.pos);
          dummy.scale.setScalar(1.0);
          dummy.updateMatrix();
          pulseInst.setMatrixAt(pulseIdx++, dummy.matrix);
        }
        if (pos.distanceTo(targetCar.pos) < 10.5) {
          convoy.wreckCar(targetCar, _fwd.clone().multiplyScalar(26));
        }
      } else {
        reelSpins[pi] += dt * 2.0;
        const wave = Math.sin(simTime * 2.2 + pi * 0.6);
        _contact.copy(pos)
          .addScaledVector(_fwd, 2.9 * SCORP_SCALE)
          .addScaledVector(_right, p.side * (1.25 + 0.06 * wave) * SCORP_SCALE)
          .add(new THREE.Vector3(0, (0.76 + 0.05 * wave) * SCORP_SCALE, 0));
        posePalpFrame(p, rig, {
          contact: _contact,
          yaw: yaw - 0.22 * p.side + 0.05 * wave,
          pitch: 0.04,
          roll: 0.0,
          jawAngle: -0.24 + 0.06 * wave
        });
        dummy.position.set(0, -300, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        cableInst.setMatrixAt(pi, dummy.matrix);
      }
    }
    while (pulseIdx < 6) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      pulseInst.setMatrixAt(pulseIdx++, dummy.matrix);
    }
    cableInst.instanceMatrix.needsUpdate = true;
    pulseInst.instanceMatrix.needsUpdate = true;

    // 3. 5-Segment Metasoma + Mag-Lock Mortar Head using solveTailWorld IK!
    anchorCooldown -= dt;
    if (slamTimer > 0) slamTimer = Math.max(0, slamTimer - dt * 1.45);
    if (anchorCooldown <= 0 && bestD < 82 && quarry) {
      slamTimer = 1.0;
      anchorCooldown = 1.85;
      anchorsFired++;
    }

    const strikePulse = Math.sin(slamTimer * Math.PI);
    const tailAim = pos.clone()
      .addScaledVector(_fwd, (1.45 + strikePulse * 0.95) * SCORP_SCALE * tailReach)
      .addScaledVector(_right, Math.sin(simTime * 1.8) * 0.35 * SCORP_SCALE)
      .add(new THREE.Vector3(0, (2.15 - strikePulse * 0.55) * SCORP_SCALE, 0));

    const tailFrame = solveTailWorld(rig, tailAim, 0.35 + strikePulse * 0.45, TAIL_REST);
    applyTailFrame(rig, tailFrame);
    rig.root.updateMatrixWorld(true);
    rig.stingTip.getWorldPosition(_stingWorld);

    if (slamTimer > 0.90 && anchorCooldown > 1.65 && quarry) {
      launchMagAnchor(_stingWorld, quarry.pos.clone().addScaledVector(quarry.vel, 0.42));
    }

    // Update arcing Magnetic Road-Anchor Mines & Electromagnetic Road-Lock Grids
    for (const a of anchors) {
      if (a.life <= 0) continue;
      a.life -= dt;
      if (!a.landed) {
        a.vel.y -= 36 * dt;
        a.pos.addScaledVector(a.vel, dt);
        const gy = heightAt(a.pos.x, a.pos.z);
        if (a.pos.y <= gy + 0.28) {
          a.pos.y = gy + 0.28;
          a.landed = true;
          a.fieldRing.visible = true;
        }
        a.grp.position.copy(a.pos);
        a.grp.rotation.y += dt * 6;
      } else {
        a.grp.rotation.y = 0;
        const pulse = 0.92 + 0.12 * Math.sin(simTime * 10);
        a.fieldRing.scale.setScalar(pulse);
        a.fieldMat.opacity = Math.min(0.65, a.life * 0.22);
        for (const c of convoy.cars) {
          if (c.phase === "racing" && Math.hypot(c.pos.x - a.pos.x, c.pos.z - a.pos.z) < 10.2) {
            convoy.applySlow(c, 0.18, 1.6, 10 * dt, null, "MAG-LOCK");
          }
        }
      }
      if (a.life <= 0) a.grp.visible = false;
    }

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();
    return {
      status: activeTethers > 0 ? `Harpoon-Winch Tethering (${activeTethers} cable${activeTethers > 1 ? "s" : ""})!` : slamTimer > 0.25 ? "Mag-Lock Mortar Slam!" : "Hunting Armored Convoy",
      metrics: [
        ["Anatomy", `${rig.stats.parts} Machined Parts`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Mag-Anchors", `${anchors.filter(a => a.life > 0).length} Active`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone().add(new THREE.Vector3(0, 3.2, 0)),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-_fwd.z * 28, 14, _fwd.x * 28))
    };
  }

  return {
    meta: {
      id: "scorpion",
      name: "6 · Mecha Emperor Scorpion",
      subtitle: "Sculpted 300+ Part Titanium Chassis · 8x 7-Link Legs · Harpoon Pods & Mag-Lock Mortar",
      environmentName: "Industrial Basalt Proving Ground",
      howItWorks: "Built on the Emperor Scorpion anatomy: pincers replaced with Harpoon-Winch pods firing steel cables (16% speed) and tail tip replaced with an IK-aimed Mag-Lock Mortar launching road-brake mines (18% speed).",
      actionLabel: "Fire Mag-Anchor Mortar Slam",
      controls: [
        { key: "speed", label: "Walk Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "winchReach", label: "Harpoon Winch Range", min: 0.6, max: 1.5, step: 0.05, default: 1.0, unit: "x" },
        { key: "tailReach", label: "Tail IK Strike Reach", min: 0.7, max: 1.3, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(24, 12, 24), lookOffset: new THREE.Vector3(0, 3, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => {
      slamTimer = 1.0;
      anchorCooldown = 2.0;
      anchorsFired++;
    },
    getSamplePoints: () => [pos, ...rig.tail.map(t => t.getWorldPosition(new THREE.Vector3()))],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
