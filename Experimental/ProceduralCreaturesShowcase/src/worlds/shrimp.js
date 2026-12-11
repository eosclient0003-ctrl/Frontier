import * as THREE from "three";
import { mulberry32, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";
import { createPistolShrimpRig } from "../creatures/shrimpRig.js";
import { arthropodFootCycle, poseArthropodLeg } from "../creatures/rigHelpers.js";

export function createShrimpWorld(seed = 1) {
  const rng = mulberry32(seed + 202);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbfd4dc, 0.0016);

  const sunDir = new THREE.Vector3(0.42, 0.65, 0.63).normalize();
  const sky = createSkyDome({
    zenith: 0x206090,
    mid: 0x7cb0c4,
    horizon: 0xdcebf0,
    sunColor: 0xfff8e6,
    sunDir,
    cloudIntensity: 0.45
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xf6fbff, 0x62737a, 1.55));
  const sun = new THREE.DirectionalLight(0xfff5e2, 3.2);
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

  const rim = new THREE.DirectionalLight(0x88d8ff, 1.3);
  rim.position.set(-140, 80, -130);
  scene.add(rim);

  function heightAt(x, z) {
    const ripple = Math.sin(x * 0.045) * 1.4 + Math.cos(z * 0.04) * 1.3;
    const shelf = Math.max(0, (Math.hypot(x, z) - 78) * 0.20);
    return ripple + shelf;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: heightAt,
    roughness: 0.78,
    metalness: 0.08,
    colorFn: (x, y, z, out) => {
      const salt = 0.5 + 0.5 * Math.sin(x * 0.14 + z * 0.14);
      const rDist = Math.abs(Math.hypot(x, z) - 66);
      const roadMix = Math.max(0, 1.0 - rDist / 16.0);
      out.setRGB(
        0.74 + salt * 0.06 - roadMix * 0.18,
        0.76 + salt * 0.06 - roadMix * 0.14,
        0.75 + salt * 0.05 - roadMix * 0.10
      );
    }
  });
  scene.add(terrain);

  // Shallow tidal turquoise lagoon rings + salt-crust limestone stacks
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x767a78, roughness: 0.85, metalness: 0.08, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r = 42 + (i % 3) * 26;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2 + (i % 3) * 1.4, 1), rockMat);
    m.scale.set(1.2, 0.9 + (i % 2) * 0.6, 1.1);
    m.position.set(rx, heightAt(rx, rz) + 1.5, rz);
    m.rotation.set(rng(), rng() * Math.PI, rng());
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }

  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 70,
    trackRadiusZ: 58,
    wobbleAmp: 10,
    wobbleFreq: 2,
    heightFn: heightAt,
    baseSpeed: 30,
    accentColor: 0xff7b28
  });

  // ============================================================================
  // MECHANICAL PISTOL SHRIMP RIG + ACOUSTIC CAVITATION SHOCK-CONES + BLAST CRATERS
  // ============================================================================
  const SCALE = 4.0;
  const rig = createPistolShrimpRig();
  rig.root.scale.setScalar(SCALE);
  scene.add(rig.root);

  // Cavitation Shock-Cones fired from Snapper Hammer
  const CONE_MAX = 4;
  const shockCones = [];
  const coneGeo = new THREE.ConeGeometry(3.2, 7.5, 18, 1, true);
  coneGeo.rotateX(Math.PI * 0.5);
  for (let i = 0; i < CONE_MAX; i++) {
    const grp = new THREE.Group();
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xffa63a, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.6, 24), ringMat);
    grp.add(cone, ring);
    grp.visible = false;
    scene.add(grp);
    shockCones.push({ grp, coneMat, ringMat, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 });
  }
  let coneCursor = 0;

  // Gravel Blast Craters left where shock-cones detonate
  const CRATER_MAX = 8;
  const craters = [];
  for (let i = 0; i < CRATER_MAX; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(4.5, 9.2, 24), mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.visible = false;
    scene.add(mesh);
    craters.push({ mesh, mat, pos: new THREE.Vector3(), life: 0 });
  }
  let craterCursor = 0;

  function fireCavitationBlast(origin, targetPos) {
    const sc = shockCones[coneCursor];
    coneCursor = (coneCursor + 1) % CONE_MAX;
    sc.pos.copy(origin);
    sc.vel.subVectors(targetPos, origin).normalize().multiplyScalar(86);
    sc.life = 1.1;
    sc.grp.position.copy(origin);
    sc.grp.lookAt(targetPos);
    sc.grp.scale.setScalar(1.0);
    sc.grp.visible = true;
  }

  function spawnBlastCrater(x, z) {
    const cr = craters[craterCursor];
    craterCursor = (craterCursor + 1) % CRATER_MAX;
    cr.pos.set(x, heightAt(x, z) + 0.25, z);
    cr.mesh.position.copy(cr.pos);
    cr.mesh.visible = true;
    cr.life = 6.0;
  }

  let simTime = 0;
  let walkClock = 0;
  const pos = new THREE.Vector3(-64, heightAt(-64, 0), 0);
  let yaw = 0;
  let snapPhase = 0; // 0..1.4s cock -> snap cycle
  let snapCooldown = 1.2;
  let firedCount = 0;
  const _fwd = new THREE.Vector3();
  const _muzzleWorld = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const blastCadence = params.blastCadence ?? 1.0;
    const shockPower = params.shockPower ?? 1.0;
    simTime += dt;
    walkClock += dt * speedMult * 1.25;

    convoy.update(dt, driveInput);

    const quarry = convoy.pickClosestCar(pos) || convoy.cars[0];
    const distToQuarry = quarry ? pos.distanceTo(quarry.pos) : 999;
    const aimX = targetOverride ? targetOverride.x : (quarry.pos.x + quarry.vel.x * 0.45);
    const aimZ = targetOverride ? targetOverride.z : (quarry.pos.z + quarry.vel.z * 0.45);

    const desiredYaw = Math.atan2(aimX - pos.x, aimZ - pos.z);
    let dyaw = desiredYaw - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    yaw += THREE.MathUtils.clamp(dyaw, -1.75 * dt, 1.75 * dt);

    _fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const moveSpd = 21.5 * speedMult;
    pos.x += _fwd.x * moveSpd * dt;
    pos.z += _fwd.z * moveSpd * dt;
    const rNow = Math.hypot(pos.x, pos.z);
    if (rNow > 80) { pos.x *= 80 / rNow; pos.z *= 80 / rNow; }
    pos.y += (heightAt(pos.x, pos.z) - pos.y) * Math.min(1, dt * 8);

    rig.root.position.copy(pos);
    rig.root.rotation.set(0, yaw, 0);
    rig.body.position.set(0, 0.85 + Math.sin(walkClock * 4.5) * 0.02, 0);

    // 8-Legged Arthropod Wave Gait
    for (const leg of rig.legs) {
      const cycle = arthropodFootCycle(walkClock, leg.index, leg.side, 4);
      const foot = leg.foot.clone();
      foot.z += cycle.z;
      foot.y += cycle.y;
      poseArthropodLeg(leg, foot);
    }

    // Flexing segmented shrimp tail & 5-blade tail fan
    for (let i = 0; i < rig.abdomenSegs.length; i++) {
      rig.abdomenSegs[i].rotation.x = 0.09 + 0.045 * Math.sin(simTime * 3.8 - i * 0.4);
    }

    // Cocking & Snapping Cavitation Hammer!
    snapCooldown -= dt * blastCadence;
    if (snapCooldown <= 0 && distToQuarry < 78 && quarry) {
      snapPhase = 1.0;
      snapCooldown = 1.85;
    }
    if (snapPhase > 0) {
      const prev = snapPhase;
      snapPhase = Math.max(0, snapPhase - dt * 1.45);
      // Cock back during 1.0..0.38, SNAP VIOLENTLY shut at 0.35!
      if (snapPhase > 0.38) {
        const cockT = 1.0 - (snapPhase - 0.38) / 0.62;
        rig.dactylHammer.rotation.x = -0.85 * cockT;
        rig.palmPivot.rotation.x = -0.14 * cockT;
      } else {
        rig.dactylHammer.rotation.x = 0.04;
        rig.palmPivot.rotation.x = 0.08 * (snapPhase / 0.38);
      }
      if (prev > 0.36 && snapPhase <= 0.36 && quarry) {
        rig.root.updateMatrixWorld(true);
        rig.muzzlePoint.getWorldPosition(_muzzleWorld);
        fireCavitationBlast(_muzzleWorld, quarry.pos.clone().addScaledVector(quarry.vel, 0.32));
        firedCount++;
      }
    } else {
      rig.dactylHammer.rotation.x = -0.16 + 0.08 * Math.sin(simTime * 2.5);
      rig.palmPivot.rotation.x = 0;
    }

    // Update Cavitation Shock-Cones & Blast Craters slowing/stalling cars
    for (const sc of shockCones) {
      if (sc.life <= 0) continue;
      sc.life -= dt;
      sc.pos.addScaledVector(sc.vel, dt);
      sc.grp.position.copy(sc.pos);
      const expand = 1.0 + (1.1 - sc.life) * 2.6 * shockPower;
      sc.grp.scale.setScalar(expand);
      sc.coneMat.opacity = Math.max(0, sc.life * 0.72);
      sc.ringMat.opacity = Math.max(0, sc.life * 0.85);

      for (const c of convoy.cars) {
        if (c.phase === "racing" && sc.pos.distanceTo(c.pos) < 8.0 * shockPower) {
          convoy.applySlow(c, 0.22, 2.5, 24, sc.vel.clone().normalize().multiplyScalar(16), "SHOCK STALL");
          spawnBlastCrater(c.pos.x, c.pos.z);
          sc.life = 0;
          break;
        }
      }
      if (sc.life > 0 && sc.pos.y <= heightAt(sc.pos.x, sc.pos.z) + 0.4) {
        spawnBlastCrater(sc.pos.x, sc.pos.z);
        sc.life = 0;
      }
      if (sc.life <= 0) sc.grp.visible = false;
    }

    for (const cr of craters) {
      if (cr.life <= 0) continue;
      cr.life -= dt;
      cr.mat.opacity = Math.min(0.55, cr.life * 0.16);
      for (const c of convoy.cars) {
        if (c.phase === "racing" && Math.hypot(c.pos.x - cr.pos.x, c.pos.z - cr.pos.z) < 9.5) {
          convoy.applySlow(c, 0.28, 1.5, 10 * dt, null, "BLAST CRATER");
        }
      }
      if (cr.life <= 0) cr.mesh.visible = false;
    }

    // Close-range tail-whip & snapper slam
    for (const c of convoy.cars) {
      if (c.phase === "racing" && pos.distanceTo(c.pos) < 8.5) {
        convoy.wreckCar(c, _fwd.clone().multiplyScalar(24));
      }
    }

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();
    return {
      status: snapPhase > 0.35 ? "Cocking Cavitation Hammer..." : snapPhase > 0 ? "ACOUSTIC SHOCK-CONE BLAST!" : "Tracking Salt-Flat Convoy",
      metrics: [
        ["Sculpted Parts", `${rig.stats.parts} Mesh Parts`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Shock Blasts", `${firedCount}`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone().add(new THREE.Vector3(0, 3.2, 0)),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-_fwd.z * 28, 15, _fwd.x * 28))
    };
  }

  return {
    meta: {
      id: "shrimp",
      name: "2 · Mecha Pistol Shrimp",
      subtitle: "Asymmetric Cavitation Snapper Claw · 6 Somite Tail Fan · Acoustic Shock-Cones",
      environmentName: "Coastal Salt-Flat Causeway",
      howItWorks: "Cocks & snaps its oversized right Cavitation Hammer Claw to fire acoustic shock-cones down straightaways, stalling cars (22% speed) and carving gravel blast craters (28% speed).",
      actionLabel: "Snap Cavitation Shock-Cone",
      controls: [
        { key: "speed", label: "Stalk Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "blastCadence", label: "Snap Fire Rate", min: 0.5, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "shockPower", label: "Shock-Cone Spread", min: 0.7, max: 1.4, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(26, 14, 26), lookOffset: new THREE.Vector3(0, 3, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => {
      snapPhase = 1.0;
      snapCooldown = 1.85;
    },
    getSamplePoints: () => [pos],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
