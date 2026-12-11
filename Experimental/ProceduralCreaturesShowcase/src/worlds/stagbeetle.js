import * as THREE from "three";
import { mulberry32, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";
import { createStagBeetleRig } from "../creatures/stagBeetleRig.js";
import { arthropodFootCycle, poseArthropodLeg } from "../creatures/rigHelpers.js";

export function createStagBeetleWorld(seed = 1) {
  const rng = mulberry32(seed + 303);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd6a47c, 0.0017);

  const sunDir = new THREE.Vector3(0.48, 0.60, 0.64).normalize();
  const sky = createSkyDome({
    zenith: 0x2d4e78,
    mid: 0x899ca8,
    horizon: 0xedc298,
    sunColor: 0xfff0d0,
    sunDir,
    cloudIntensity: 0.46
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xfff2dc, 0x73523b, 1.55));
  const sun = new THREE.DirectionalLight(0xffefd2, 3.2);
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

  const rim = new THREE.DirectionalLight(0xa2d4ff, 1.3);
  rim.position.set(-140, 80, -130);
  scene.add(rim);

  function heightAt(x, z) {
    const swell = Math.sin(x * 0.036) * 1.8 + Math.cos(z * 0.04) * 1.6;
    const mesa = Math.max(0, (Math.hypot(x, z) - 78) * 0.25);
    return swell + mesa;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: heightAt,
    roughness: 0.89,
    metalness: 0.05,
    colorFn: (x, y, z, out) => {
      const band = 0.5 + 0.5 * Math.sin(y * 1.4);
      const rDist = Math.abs(Math.hypot(x, z) - 66);
      const roadMix = Math.max(0, 1.0 - rDist / 16.0);
      out.setRGB(
        0.68 + band * 0.06 - roadMix * 0.16,
        0.46 + band * 0.05 - roadMix * 0.12,
        0.34 + band * 0.04 - roadMix * 0.09
      );
    }
  });
  scene.add(terrain);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6e442c, roughness: 0.88, metalness: 0.06, flatShading: true });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.25;
    const r = 44 + (i % 3) * 26;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4 + (i % 3) * 1.4, 1), rockMat);
    m.scale.set(1.25, 0.95 + (i % 2) * 0.6, 1.1);
    m.position.set(rx, heightAt(rx, rz) + 1.6, rz);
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
  // MECHANICAL STAG BEETLE RIG + FORKLIFT HOIST & SEISMIC STOMP SHOCKWAVE
  // ============================================================================
  const SCALE = 4.0;
  const rig = createStagBeetleRig();
  rig.root.scale.setScalar(SCALE);
  scene.add(rig.root);

  const tremorMat = new THREE.MeshBasicMaterial({ color: 0xff8c30, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const tremorRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 3.6, 28), tremorMat);
  tremorRing.rotation.x = -Math.PI * 0.5;
  tremorRing.visible = false;
  scene.add(tremorRing);
  let tremorLife = 0;

  function triggerTremor(x, z) {
    tremorRing.position.set(x, heightAt(x, z) + 0.35, z);
    tremorRing.scale.setScalar(1.0);
    tremorRing.visible = true;
    tremorLife = 0.85;
    for (const c of convoy.cars) {
      if (c.phase === "racing" && Math.hypot(c.pos.x - x, c.pos.z - z) < 28) {
        convoy.applySlow(c, 0.24, 2.2, 18, null, "STOMP TREMOR");
      }
    }
  }

  let simTime = 0;
  let walkClock = 0;
  const pos = new THREE.Vector3(0, heightAt(0, 0), 58);
  let yaw = 0;
  let hoistedCarId = -1;
  let hoistTimer = 0;
  let hoistsCompleted = 0;
  let surgeTimer = 0;
  const _fwd = new THREE.Vector3();
  const _hoistWorld = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const elytraSpread = params.elytraSpread ?? 1.0;
    const hornPower = params.hornPower ?? 1.0;
    if (surgeTimer > 0) surgeTimer = Math.max(0, surgeTimer - dt);
    simTime += dt;
    walkClock += dt * speedMult * 1.35;

    convoy.update(dt, driveInput);

    const quarry = convoy.pickClosestCar(pos) || convoy.cars[0];
    let goalX = quarry.pos.x + quarry.vel.x * 0.55;
    let goalZ = quarry.pos.z + quarry.vel.z * 0.55;
    if (hoistedCarId >= 0) {
      // Carry hoisted car sideways off the track before tossing it!
      goalX = 0;
      goalZ = 0;
    } else if (targetOverride) {
      goalX = targetOverride.x;
      goalZ = targetOverride.z;
    }

    const desiredYaw = Math.atan2(goalX - pos.x, goalZ - pos.z);
    let dyaw = desiredYaw - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    yaw += THREE.MathUtils.clamp(dyaw, -1.9 * dt, 1.9 * dt);

    _fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const moveSpd = 24.5 * speedMult * (surgeTimer > 0 ? 1.45 : 1.0);
    pos.x += _fwd.x * moveSpd * dt;
    pos.z += _fwd.z * moveSpd * dt;
    const rNow = Math.hypot(pos.x, pos.z);
    if (rNow > 80) { pos.x *= 80 / rNow; pos.z *= 80 / rNow; }
    pos.y += (heightAt(pos.x, pos.z) - pos.y) * Math.min(1, dt * 8);

    rig.root.position.copy(pos);
    rig.root.rotation.set(0, yaw, 0);
    rig.body.position.set(0, 0.78 + Math.sin(walkClock * 5) * 0.025, 0);

    // 6-Legged Heavy Tank Tripod Gait
    for (const leg of rig.legs) {
      const cycle = arthropodFootCycle(walkClock, leg.index, leg.side, 3);
      const foot = leg.foot.clone();
      foot.z += cycle.z;
      foot.y += cycle.y;
      poseArthropodLeg(leg, foot);
    }

    // Split Elytra Shells & Inner Rotor Wings flare open during charges & hoists!
    const charging = (quarry && pos.distanceTo(quarry.pos) < 30) || hoistedCarId >= 0 || surgeTimer > 0;
    const flare = (charging ? 0.65 : 0.14) * elytraSpread;
    for (const e of rig.elytra) {
      e.pivot.rotation.x = THREE.MathUtils.lerp(e.pivot.rotation.x, flare * 0.85, Math.min(1, dt * 6));
      e.pivot.rotation.z = THREE.MathUtils.lerp(e.pivot.rotation.z, -e.side * flare * 0.95, Math.min(1, dt * 6));
    }
    for (const w of rig.innerWings) {
      w.pivot.rotation.y = w.side * (charging ? 0.85 : 0.08);
      w.pivot.rotation.x = charging ? 0.35 + 0.12 * Math.sin(simTime * 28) : 0.05;
    }

    // Forklift Hoist Mechanic: scoop under chassis, hoist overhead, carry & throw!
    if (hoistedCarId >= 0) {
      hoistTimer -= dt;
      const liftProg = Math.min(1, (1.8 - hoistTimer) / 0.65);
      rig.head.rotation.x = -0.58 * liftProg * hornPower;
      rig.root.updateMatrixWorld(true);
      rig.hoistPoint.getWorldPosition(_hoistWorld);

      const hc = convoy.cars[hoistedCarId];
      hc.pos.copy(_hoistWorld).add(new THREE.Vector3(0, 1.0, 0));
      hc.group.position.copy(hc.pos);
      hc.group.rotation.z = Math.sin(simTime * 8) * 0.35;

      if (hoistTimer <= 0) {
        hc.phase = "racing";
        convoy.wreckCar(hc, _fwd.clone().multiplyScalar(28 * hornPower).add(new THREE.Vector3(0, 14, 0)));
        triggerTremor(pos.x, pos.z);
        hoistedCarId = -1;
        hoistsCompleted++;
      }
    } else {
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0.08, Math.min(1, dt * 6));
      for (const c of convoy.cars) {
        if (c.phase !== "racing") continue;
        const d = pos.distanceTo(c.pos);
        if (d < 10.5) {
          c.phase = "grabbed";
          hoistedCarId = c.id;
          hoistTimer = 1.8;
          break;
        } else if (d < 22.0) {
          convoy.applySlow(c, 0.22, 1.4, 20 * dt, null, "HORN SNARE");
        }
      }
    }

    if (tremorLife > 0) {
      tremorLife -= dt;
      const p = 1 - tremorLife / 0.85;
      tremorRing.scale.setScalar(1.0 + p * 8.5);
      tremorMat.opacity = Math.max(0, (1 - p) * 0.72);
      if (tremorLife <= 0) tremorRing.visible = false;
    }

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();
    return {
      status: hoistedCarId >= 0 ? `FORKLIFT HOISTING Car #${hoistedCarId + 1}!` : charging ? "Elytra Flared · Ramming Convoy!" : "Patrolling Red-Mesa Highway",
      metrics: [
        ["Sculpted Parts", `${rig.stats.parts} Mesh Parts`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Forklift Hoists", `${hoistsCompleted}`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone().add(new THREE.Vector3(0, 3.5, 0)),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-_fwd.z * 28, 16, _fwd.x * 28))
    };
  }

  return {
    meta: {
      id: "stagbeetle",
      name: "3 · Mecha Stag Beetle",
      subtitle: "Branched Antler Forklift Horns · Hinged Split Elytra · 6 Tank-Walker Legs",
      environmentName: "Red-Mesa Canyon Highway",
      howItWorks: "Flares split armored elytra wing-shells to charge, slows cars with horn-snare tremors (22% speed), then slides antler tines under cars to hoist & hurl them off-track.",
      actionLabel: "Elytra Charge & Stomp Slam",
      controls: [
        { key: "speed", label: "Charge Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "elytraSpread", label: "Elytra Wing Flare", min: 0.4, max: 1.4, step: 0.05, default: 1.0, unit: "x" },
        { key: "hornPower", label: "Forklift Hoist Throw", min: 0.6, max: 1.4, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(28, 15, 28), lookOffset: new THREE.Vector3(0, 3, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => {
      surgeTimer = 2.4;
      triggerTremor(pos.x, pos.z);
    },
    getSamplePoints: () => [pos],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
