import * as THREE from "three";
import { mulberry32, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";
import { createAntlionRig } from "../creatures/antlionRig.js";
import { arthropodFootCycle, poseArthropodLeg } from "../creatures/rigHelpers.js";

export function createAntlionWorld(seed = 1) {
  const rng = mulberry32(seed + 101);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd2ab84, 0.0017);

  const sunDir = new THREE.Vector3(0.46, 0.64, 0.61).normalize();
  const sky = createSkyDome({
    zenith: 0x2f5b88,
    mid: 0x86a3b5,
    horizon: 0xebd0aa,
    sunColor: 0xfff3d8,
    sunDir,
    cloudIntensity: 0.44
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xfff5e4, 0x7a5c42, 1.55));
  const sun = new THREE.DirectionalLight(0xfff2d8, 3.2);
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

  const rim = new THREE.DirectionalLight(0x98ceff, 1.3);
  rim.position.set(-140, 80, -130);
  scene.add(rim);

  function heightAt(x, z) {
    const dune = Math.sin(x * 0.038) * 1.9 + Math.cos(z * 0.042) * 1.7;
    const basinRim = Math.max(0, (Math.hypot(x, z) - 78) * 0.24);
    return dune + basinRim;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: heightAt,
    roughness: 0.91,
    metalness: 0.04,
    colorFn: (x, y, z, out) => {
      const ripple = 0.5 + 0.5 * Math.sin(x * 0.22 + z * 0.14);
      const rDist = Math.abs(Math.hypot(x, z) - 66);
      const roadMix = Math.max(0, 1.0 - rDist / 16.0);
      out.setRGB(
        0.72 + ripple * 0.05 - roadMix * 0.16,
        0.58 + ripple * 0.04 - roadMix * 0.13,
        0.41 + ripple * 0.03 - roadMix * 0.10
      );
    }
  });
  scene.add(terrain);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78563c, roughness: 0.88, metalness: 0.06, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.15;
    const r = 42 + (i % 3) * 28;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4 + (i % 3) * 1.5, 1), rockMat);
    rock.scale.set(1.3, 0.85 + (i % 2) * 0.55, 1.1);
    rock.position.set(rx, heightAt(rx, rz) + 1.6, rz);
    rock.rotation.set(rng(), rng() * Math.PI, rng());
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
  }

  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 70,
    trackRadiusZ: 58,
    wobbleAmp: 10,
    wobbleFreq: 2,
    heightFn: heightAt,
    baseSpeed: 30,
    accentColor: 0xff8a28
  });

  // ============================================================================
  // MECHANICAL ANTLION RIG + ROTATING CENTRIFUGE FUNNEL PIT
  // ============================================================================
  const SCALE = 4.2;
  const rig = createAntlionRig();
  rig.root.scale.setScalar(SCALE);
  scene.add(rig.root);

  // Active Centrifuge Funnel Crater Visual (conical spiraling scree vortex around the Antlion!)
  const FUNNEL_RAD = 26.0;
  const funnelGroup = new THREE.Group();
  const funnelRingMat = new THREE.MeshBasicMaterial({ color: 0xff9438, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const funnelRings = [];
  for (let k = 0; k < 4; k++) {
    const r0 = 7.5 + k * 5.2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 0.95, 36), funnelRingMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.25 + k * 0.28;
    funnelGroup.add(ring);
    funnelRings.push(ring);
  }
  scene.add(funnelGroup);

  // Sprayed Sand & Gravel Debris Chunks thrown out by the Auger Mandibles
  const DEBRIS_COUNT = 80;
  const debrisInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.48, 0),
    rockMat,
    DEBRIS_COUNT
  );
  scene.add(debrisInst);
  const debris = Array.from({ length: DEBRIS_COUNT }, (_, i) => ({
    angle: (i / DEBRIS_COUNT) * Math.PI * 2,
    rad: 4 + (i % 10) * 2.2,
    h: (i % 8) * 1.1,
    spd: 2.8 + (i % 5) * 0.7
  }));

  let simTime = 0;
  let walkClock = 0;
  const pos = new THREE.Vector3(64, heightAt(64, 0), 0);
  let yaw = 0;
  let surgeTimer = 0;
  const dummy = new THREE.Object3D();
  const _fwd = new THREE.Vector3();
  const _toCenter = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const funnelStr = params.funnelStr ?? 1.0;
    const jawSnap = params.jawSnap ?? 1.0;
    if (surgeTimer > 0) surgeTimer = Math.max(0, surgeTimer - dt);
    simTime += dt;
    walkClock += dt * speedMult * 1.3;

    convoy.update(dt, driveInput);

    // Intercept ahead of the nearest racing car along the track!
    const quarry = convoy.pickClosestCar(pos) || convoy.cars[0];
    const aimX = targetOverride ? targetOverride.x : (quarry.pos.x + quarry.vel.x * 0.75);
    const aimZ = targetOverride ? targetOverride.z : (quarry.pos.z + quarry.vel.z * 0.75);

    const desiredYaw = Math.atan2(aimX - pos.x, aimZ - pos.z);
    let dyaw = desiredYaw - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    yaw += THREE.MathUtils.clamp(dyaw, -1.85 * dt, 1.85 * dt);

    _fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const moveSpd = (23.5 * speedMult) * (surgeTimer > 0 ? 1.45 : 1.0);
    pos.x += _fwd.x * moveSpd * dt;
    pos.z += _fwd.z * moveSpd * dt;
    const rNow = Math.hypot(pos.x, pos.z);
    if (rNow > 80) { pos.x *= 80 / rNow; pos.z *= 80 / rNow; }
    pos.y += (heightAt(pos.x, pos.z) - pos.y) * Math.min(1, dt * 8);

    rig.root.position.copy(pos);
    rig.root.rotation.set(0, yaw, 0);
    rig.body.position.set(0, 0.72 + Math.sin(walkClock * 5) * 0.025, 0);

    // Tripod gait on all 6 sculpted spade-burrowing legs
    for (const leg of rig.legs) {
      const cycle = arthropodFootCycle(walkClock, leg.index, leg.side, 3);
      const foot = leg.foot.clone();
      foot.z += cycle.z;
      foot.y += cycle.y;
      poseArthropodLeg(leg, foot);
    }

    // Subtle flexing across the 7 abdominal tergite armor plates
    for (let i = 0; i < rig.abdomenSegs.length; i++) {
      rig.abdomenSegs[i].rotation.x = 0.04 * Math.sin(simTime * 3.5 - i * 0.45);
    }

    // Sickle Auger-Mandibles chomp & dredge rapidly when cars enter the funnel!
    const nearDist = quarry ? pos.distanceTo(quarry.pos) : 99;
    const biteRate = nearDist < 22 ? 12.0 : 4.0;
    const bite = Math.abs(Math.sin(simTime * biteRate * jawSnap)) * (nearDist < 22 ? 0.55 : 0.24);
    rig.jaws[0].pivot.rotation.y = bite;
    rig.jaws[1].pivot.rotation.y = -bite;

    // Centrifuge Funnel Pit slows & pulls racing cars inward toward the jaws!
    funnelGroup.position.set(pos.x, pos.y, pos.z);
    for (let k = 0; k < funnelRings.length; k++) {
      funnelRings[k].rotation.z += dt * (2.6 - k * 0.4) * funnelStr;
      const pulse = 0.94 + 0.08 * Math.sin(simTime * 7 - k * 0.9);
      funnelRings[k].scale.setScalar(pulse * funnelStr);
    }

    let trappedCount = 0;
    const activeRad = FUNNEL_RAD * funnelStr;
    for (const c of convoy.cars) {
      if (c.phase !== "racing") continue;
      const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
      if (d < 8.5) {
        convoy.wreckCar(c, _fwd.clone().multiplyScalar(22).add(new THREE.Vector3(0, 12, 0)));
        surgeTimer = 1.1;
      } else if (d < activeRad) {
        trappedCount++;
        const pull = (1.0 - d / activeRad) * 14.5 * funnelStr * dt;
        _toCenter.set(pos.x - c.pos.x, 0, pos.z - c.pos.z).normalize();
        c.pos.addScaledVector(_toCenter, pull);
        convoy.applySlow(c, 0.20, 1.5, 22 * dt, null, "FUNNEL SLIP");
      }
    }

    // Update spiraling debris fountain around the Antlion
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const db = debris[i];
      db.angle += dt * db.spd * funnelStr;
      db.h += dt * 7.5;
      if (db.h > 9.5) db.h = 0.4;
      const rr = (db.rad + db.h * 0.9) * funnelStr;
      const dx = pos.x + Math.cos(db.angle) * rr;
      const dz = pos.z + Math.sin(db.angle) * rr;
      dummy.position.set(dx, heightAt(dx, dz) + db.h * 0.65, dz);
      dummy.rotation.set(simTime * 4 + i, simTime * 3, i);
      dummy.scale.setScalar(0.65 + (i % 4) * 0.25);
      dummy.updateMatrix();
      debrisInst.setMatrixAt(i, dummy.matrix);
    }
    debrisInst.instanceMatrix.needsUpdate = true;

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();
    return {
      status: surgeTimer > 0 ? "Auger Mandible Crush!" : trappedCount > 0 ? `Funnel Dredging ${trappedCount} Car(s) (20% SPD)!` : "Excavating Centrifuge Funnel",
      metrics: [
        ["Sculpted Parts", `${rig.stats.parts} Mesh Parts`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Funnel Radius", `${Math.round(activeRad)} m`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone().add(new THREE.Vector3(0, 3.0, 0)),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-_fwd.z * 28, 15, _fwd.x * 28))
    };
  }

  return {
    meta: {
      id: "antlion",
      name: "1 · Mecha Antlion Dredger",
      subtitle: "Serrated Auger-Mandibles · 7-Plate Segmented Abdomen · Centrifuge Funnel Pit",
      environmentName: "Sunlit Sandstone Sinkhole Basin",
      howItWorks: "Dredges a spiraling 26m centrifuge scree funnel along the racing line that strips car traction (20% speed), pulling cars inward toward twin serrated auger mandibles.",
      actionLabel: "Auger Funnel Surge",
      controls: [
        { key: "speed", label: "Dredger Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "funnelStr", label: "Funnel Pull Radius", min: 0.6, max: 1.5, step: 0.05, default: 1.0, unit: "x" },
        { key: "jawSnap", label: "Auger Bite Cadence", min: 0.5, max: 2.0, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(28, 16, 28), lookOffset: new THREE.Vector3(0, 3, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => { surgeTimer = 2.4; },
    getSamplePoints: () => [pos],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
