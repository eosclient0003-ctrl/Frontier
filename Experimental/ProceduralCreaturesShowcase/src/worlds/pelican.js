import * as THREE from "three";
import { mulberry32, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";
import { createPelicanRig } from "../creatures/pelicanRig.js";

export function createPelicanWorld(seed = 1) {
  const rng = mulberry32(seed + 404);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9fb8c9, 0.0015);

  const sunDir = new THREE.Vector3(0.45, 0.62, 0.64).normalize();
  const sky = createSkyDome({
    zenith: 0x1e4c78,
    mid: 0x6f98b8,
    horizon: 0xd9e6ec,
    sunColor: 0xfff5de,
    sunDir,
    cloudIntensity: 0.50
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xf0f7ff, 0x4b5862, 1.55));
  const sun = new THREE.DirectionalLight(0xfff4df, 3.25);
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

  const rim = new THREE.DirectionalLight(0x88ccff, 1.35);
  rim.position.set(-140, 80, -130);
  scene.add(rim);

  function heightAt(x, z) {
    const wave = Math.sin(x * 0.032) * 2.2 + Math.cos(z * 0.035) * 1.9;
    const cliff = Math.max(0, (Math.hypot(x, z) - 78) * 0.28);
    return wave + cliff;
  }

  const terrain = buildTerrainMesh({
    size: 460,
    segments: 120,
    heightFn: heightAt,
    roughness: 0.85,
    metalness: 0.06,
    colorFn: (x, y, z, out) => {
      const basalt = 0.5 + 0.5 * Math.sin(x * 0.08 - z * 0.08);
      const rDist = Math.abs(Math.hypot(x, z) - 66);
      const roadMix = Math.max(0, 1.0 - rDist / 16.0);
      out.setRGB(
        0.48 + basalt * 0.06 - roadMix * 0.12,
        0.52 + basalt * 0.06 - roadMix * 0.10,
        0.56 + basalt * 0.06 - roadMix * 0.08
      );
    }
  });
  scene.add(terrain);

  // Coastal basalt rock spires
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b535c, roughness: 0.86, metalness: 0.08, flatShading: true });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.4;
    const r = 46 + (i % 3) * 26;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(3.5 + (i % 3) * 1.5, 1), rockMat);
    m.scale.set(1.15, 1.35 + (i % 2) * 0.65, 1.05);
    m.position.set(rx, heightAt(rx, rz) + 2.0, rz);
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
  // MECHANICAL PELICAN / HERON RIG + CARGO BOULDER AIRDROPS + DOWNWASH RINGS
  // ============================================================================
  const SCALE = 4.2;
  const rig = createPelicanRig();
  rig.root.scale.setScalar(SCALE);
  scene.add(rig.root);

  // Payload Boulder visible inside expandable pouch when loaded!
  const cargoBoulder = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 1),
    new THREE.MeshStandardMaterial({ color: 0x6f5a4a, roughness: 0.85, metalness: 0.12, flatShading: true })
  );
  rig.pouchCenter.add(cargoBoulder);

  // Falling Airdrop Boulders + Crater Impacts
  const DROP_MAX = 4;
  const drops = [];
  const dropGeo = new THREE.DodecahedronGeometry(2.1, 1);
  const dropMat = new THREE.MeshStandardMaterial({ color: 0x5c4c3f, roughness: 0.82, metalness: 0.15, flatShading: true });
  for (let i = 0; i < DROP_MAX; i++) {
    const mesh = new THREE.Mesh(dropGeo, dropMat);
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    drops.push({ mesh, pos: new THREE.Vector3(), vel: new THREE.Vector3(), active: false });
  }
  let dropCursor = 0;

  const CRATER_MAX = 8;
  const craters = [];
  for (let i = 0; i < CRATER_MAX; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff8833, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.8, 8.6, 24), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.visible = false;
    scene.add(ring);
    craters.push({ ring, mat, pos: new THREE.Vector3(), life: 0 });
  }
  let craterCursor = 0;

  function dropBoulder(origin, velVec) {
    const d = drops[dropCursor];
    dropCursor = (dropCursor + 1) % DROP_MAX;
    d.pos.copy(origin);
    d.vel.copy(velVec);
    d.active = true;
    d.mesh.position.copy(origin);
    d.mesh.visible = true;
  }

  function spawnImpact(x, z) {
    const cr = craters[craterCursor];
    craterCursor = (craterCursor + 1) % CRATER_MAX;
    cr.pos.set(x, heightAt(x, z) + 0.3, z);
    cr.ring.position.copy(cr.pos);
    cr.ring.visible = true;
    cr.life = 6.5;
    for (const c of convoy.cars) {
      if (c.phase === "racing" && Math.hypot(c.pos.x - x, c.pos.z - z) < 11.5) {
        convoy.applySlow(c, 0.16, 2.8, 22, new THREE.Vector3(c.pos.x - x, 2, c.pos.z - z).normalize().multiplyScalar(14), "BOULDER CRATER");
      }
    }
  }

  let simTime = 0;
  let flapClock = 0;
  const pos = new THREE.Vector3(0, 26, -58);
  const vel = new THREE.Vector3(24, 0, 0);
  let hasCargo = true;
  let dropCooldown = 1.6;
  let dropsCount = 0;
  let bankAngle = 0;
  const _pouchWorld = new THREE.Vector3();
  const _toTarget = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const speedMult = params.speed ?? 1.0;
    const flapRate = params.flapRate ?? 1.0;
    const cruiseAlt = params.cruiseAlt ?? 20.0;
    simTime += dt;
    flapClock += dt * flapRate;

    convoy.update(dt, driveInput);

    const quarry = convoy.pickClosestCar(pos) || convoy.cars[0];
    const leadPos = targetOverride
      ? new THREE.Vector3(targetOverride.x, targetOverride.y + cruiseAlt, targetOverride.z)
      : quarry.pos.clone().addScaledVector(quarry.vel, 0.65).add(new THREE.Vector3(0, hasCargo ? cruiseAlt * 0.72 : cruiseAlt, 0));

    _toTarget.subVectors(leadPos, pos);
    const horizDist = Math.hypot(_toTarget.x, _toTarget.z);
    const desiredDir = _toTarget.clone().normalize();
    const curDir = vel.clone().normalize();
    const steer = new THREE.Vector3().subVectors(desiredDir, curDir);
    const targetBank = THREE.MathUtils.clamp((curDir.z * steer.x - curDir.x * steer.z) * 2.4, -0.65, 0.65);
    bankAngle = THREE.MathUtils.lerp(bankAngle, targetBank, Math.min(1, dt * 4.5));

    const targetSpd = 34 * speedMult;
    vel.lerp(desiredDir.multiplyScalar(targetSpd), Math.min(1, dt * 2.4));
    pos.addScaledVector(vel, dt);
    const groundY = heightAt(pos.x, pos.z);
    if (pos.y < groundY + 7.5) {
      pos.y = groundY + 7.5;
      vel.y = Math.max(vel.y, 4.0);
    }

    const yaw = Math.atan2(vel.x, vel.z);
    const pitch = THREE.MathUtils.clamp(-vel.y / Math.max(8, vel.length()) * 0.7, -0.45, 0.45);
    rig.root.position.copy(pos);
    rig.root.rotation.order = "YXZ";
    rig.root.rotation.set(pitch, yaw, bankAngle);

    // Wing flapping kinematics (Shoulder + Elbow lag!)
    const flapPhase = flapClock * 5.2;
    const flap = Math.sin(flapPhase);
    for (const w of rig.wings) {
      w.shoulder.rotation.z = w.side * (0.12 + 0.46 * flap);
      w.elbow.rotation.z = w.side * (-0.10 + 0.34 * Math.sin(flapPhase - 0.75));
    }

    // S-curve Crane Neck posture & Pouch expansion when carrying cargo boulder
    const neckPose = [0.42, 0.25, -0.35, -0.32, 0.14];
    for (let i = 0; i < rig.neckSegs.length; i++) {
      rig.neckSegs[i].rotation.x = neckPose[i] + 0.05 * Math.sin(simTime * 2.5 + i * 0.5);
    }
    const jawOpen = hasCargo ? 0.34 : 0.08;
    rig.lowerJaw.rotation.x = THREE.MathUtils.lerp(rig.lowerJaw.rotation.x, jawOpen, Math.min(1, dt * 8));
    rig.pouch.scale.set(1, hasCargo ? 1.55 : 0.75, 1);
    cargoBoulder.visible = hasCargo;

    // Retractable Heron Landing Legs
    for (const leg of rig.legs) {
      leg.hip.rotation.x = THREE.MathUtils.lerp(leg.hip.rotation.x, 1.15, Math.min(1, dt * 5));
      leg.knee.rotation.x = 0.28;
    }

    // Airdrop Boulder when swooping over a car + Wing-Downwash Slow Gust!
    dropCooldown -= dt;
    if (!hasCargo && dropCooldown <= -1.1) {
      hasCargo = true; // Refilled cargo boulder on scoop cycle
    }
    if (hasCargo && dropCooldown <= 0 && quarry && horizDist < 22.0) {
      rig.root.updateMatrixWorld(true);
      rig.pouchCenter.getWorldPosition(_pouchWorld);
      const timeToGround = Math.sqrt(Math.max(0.2, (pos.y - quarry.pos.y) / 16));
      const intercept = quarry.pos.clone().addScaledVector(quarry.vel, timeToGround);
      const dropVel = intercept.sub(_pouchWorld).divideScalar(Math.max(0.35, timeToGround));
      dropVel.y = Math.min(-6, dropVel.y);
      dropBoulder(_pouchWorld, dropVel);
      hasCargo = false;
      dropCooldown = 1.9;
      dropsCount++;
    }

    // Low-pass Wing Downwash Gust slowing nearby cars!
    for (const c of convoy.cars) {
      if (c.phase === "racing" && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 16 && (pos.y - c.pos.y) < 18) {
        convoy.applySlow(c, 0.25, 1.5, 14 * dt, null, "DOWNWASH GUST");
      }
    }

    // Update falling Airdrop Boulders
    for (const d of drops) {
      if (!d.active) continue;
      d.vel.y -= 32 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.mesh.position.copy(d.pos);
      d.mesh.rotation.x += 4 * dt;
      d.mesh.rotation.z += 3 * dt;

      let hit = false;
      for (const c of convoy.cars) {
        if (c.phase === "racing" && d.pos.distanceTo(c.pos) < 8.0) {
          convoy.wreckCar(c, d.vel.clone().setY(10));
          spawnImpact(c.pos.x, c.pos.z);
          hit = true;
          break;
        }
      }
      if (!hit && d.pos.y <= heightAt(d.pos.x, d.pos.z) + 1.2) {
        spawnImpact(d.pos.x, d.pos.z);
        hit = true;
      }
      if (hit) {
        d.active = false;
        d.mesh.visible = false;
      }
    }

    for (const cr of craters) {
      if (cr.life <= 0) continue;
      cr.life -= dt;
      cr.mat.opacity = Math.min(0.62, cr.life * 0.16);
      for (const c of convoy.cars) {
        if (c.phase === "racing" && Math.hypot(c.pos.x - cr.pos.x, c.pos.z - cr.pos.z) < 9.0) {
          convoy.applySlow(c, 0.24, 1.4, 10 * dt, null, "BOULDER CRATER");
        }
      }
      if (cr.life <= 0) cr.ring.visible = false;
    }

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();
    return {
      status: hasCargo ? "Banking Over Viaduct · Pouch Loaded" : "Airdrop Released · Swooping Low!",
      metrics: [
        ["Sculpted Parts", `${rig.stats.parts} Mesh Parts`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Boulders Dropped", `${dropsCount}`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: pos.clone(),
      leadCar: convoy.cars[0],
      anchor: pos.clone().add(new THREE.Vector3(-vel.z * 0.8, 12, vel.x * 0.8))
    };
  }

  return {
    meta: {
      id: "pelican",
      name: "4 · Mecha Pelican / Heron",
      subtitle: "S-Curve Crane Neck · Ribbed Scoop-Beak Pouch · Articulated Airfoil Wings",
      environmentName: "Coastal Basalt Cliff Viaduct",
      howItWorks: "Swoops above the cliffside viaduct with its expandable scoop-beak pouch, slows cars with low-pass wing downwash gusts (25% speed), and airdrops boulders onto lead cars (16% crater slow / wreck).",
      actionLabel: "Airdrop Pouch Boulder Now",
      controls: [
        { key: "speed", label: "Flight Speed", min: 0.4, max: 1.8, step: 0.05, default: 1.0, unit: "x" },
        { key: "flapRate", label: "Wingbeat Cadence", min: 0.5, max: 1.8, step: 0.05, default: 1.0, unit: "x" },
        { key: "cruiseAlt", label: "Flight Altitude", min: 12, max: 34, step: 1, default: 20, unit: "m" }
      ],
      defaultCamera: { offset: new THREE.Vector3(34, 16, 34), lookOffset: new THREE.Vector3(0, 0, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => {
      rig.root.updateMatrixWorld(true);
      rig.pouchCenter.getWorldPosition(_pouchWorld);
      dropBoulder(_pouchWorld, vel.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, -12, 0)));
      hasCargo = false;
      dropCooldown = 1.9;
      dropsCount++;
    },
    getSamplePoints: () => [pos],
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
