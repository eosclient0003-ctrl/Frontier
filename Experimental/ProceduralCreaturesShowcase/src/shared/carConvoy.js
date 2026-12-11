import * as THREE from "three";

/**
 * High-Detail Armored Rally Convoy + Track Circuit + In-World Speed Bars & Slow/Crush VFX.
 */
export function createCarConvoy(scene, {
  carCount = 6,
  trackRadiusX = 72,
  trackRadiusZ = 58,
  wobbleAmp = 10,
  wobbleFreq = 2,
  heightFn,
  baseSpeed = 30,
  accentColor = 0xff7b29,
  hoverMode = false
}) {
  const cars = [];
  const carGroup = new THREE.Group();
  scene.add(carGroup);

  const trackPts = [];
  const TRACK_SAMPLES = 240;

  function sampleRawXZ(u, out) {
    const a = u * Math.PI * 2;
    const rMod = 1.0 + (wobbleAmp / Math.max(20, trackRadiusX)) * Math.sin(a * wobbleFreq);
    out.x = Math.cos(a) * trackRadiusX * rMod;
    out.z = Math.sin(a) * trackRadiusZ * (1.0 + 0.12 * Math.cos(a * 3));
  }

  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const u = i / TRACK_SAMPLES;
    const p = { x: 0, z: 0 };
    sampleRawXZ(u, p);
    trackPts.push(new THREE.Vector3(p.x, heightFn(p.x, p.z), p.z));
  }

  // Crisp glowing track corridor kerbs so the race line reads clearly from every angle
  const markerGeo = new THREE.BoxGeometry(1.1, 0.35, 3.8);
  const markerMat = new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.55 });
  const markerInst = new THREE.InstancedMesh(markerGeo, markerMat, TRACK_SAMPLES);
  const mDummy = new THREE.Object3D();
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const p = trackPts[i];
    const pNext = trackPts[(i + 1) % TRACK_SAMPLES];
    const sideSign = (i % 2 === 0) ? -1 : 1;
    const dx = pNext.x - p.x;
    const dz = pNext.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    const mx = p.x + rx * sideSign * 9.5;
    const mz = p.z + rz * sideSign * 9.5;
    mDummy.position.set(mx, heightFn(mx, mz) + 0.22, mz);
    mDummy.lookAt(mx + dx, mDummy.position.y, mz + dz);
    mDummy.updateMatrix();
    markerInst.setMatrixAt(i, mDummy.matrix);
  }
  markerInst.instanceMatrix.needsUpdate = true;
  scene.add(markerInst);

  function getTrackStateAtU(u, outPos, outTan, outRight) {
    const wrapped = ((u % 1) + 1) % 1;
    const fIdx = wrapped * TRACK_SAMPLES;
    const i0 = Math.floor(fIdx) % TRACK_SAMPLES;
    const i1 = (i0 + 1) % TRACK_SAMPLES;
    const frac = fIdx - Math.floor(fIdx);
    outPos.lerpVectors(trackPts[i0], trackPts[i1], frac);
    outPos.y = heightFn(outPos.x, outPos.z);
    outTan.subVectors(trackPts[i1], trackPts[i0]);
    outTan.y = 0;
    if (outTan.lengthSq() < 1e-4) outTan.set(1, 0, 0);
    outTan.normalize();
    outRight.set(-outTan.z, 0, outTan.x);
  }

  const bodyColors = [0xff4b2b, 0x2ec4ff, 0xf2b705, 0x4de88c, 0xc768ff, 0xff8a3d];
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.42, metalness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.18, metalness: 0.94 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8ae0ff, roughness: 0.14, metalness: 0.72, emissive: 0x0f2f40 });
  const headGlow = new THREE.MeshBasicMaterial({ color: 0xfff5cc });
  const tailGlow = new THREE.MeshBasicMaterial({ color: 0xff2a18 });
  const tireGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.62, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.66, 8);
  rimGeo.rotateZ(Math.PI / 2);

  // Tapered sculpted wedge hull profile
  const hullGeo = new THREE.CylinderGeometry(1.15, 1.55, 5.4, 6);
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.scale(1.18, 0.56, 1.0);

  for (let i = 0; i < carCount; i++) {
    const g = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({
      color: bodyColors[i % bodyColors.length],
      roughness: 0.30,
      metalness: 0.72
    });

    // Sculpted lower tub + sloped armored body
    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.58, 5.5), darkMetal);
    lowerTub.position.y = 0.72;
    lowerTub.castShadow = true;
    g.add(lowerTub);

    const upperBody = new THREE.Mesh(hullGeo, paintMat);
    upperBody.position.set(0, 1.05, 0.05);
    upperBody.castShadow = true;
    g.add(upperBody);

    // Armored cockpit canopy + roll-bar
    const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.18, 2.5, 6), glassMat);
    cabin.rotation.x = Math.PI / 2;
    cabin.scale.set(1.1, 0.68, 1.0);
    cabin.position.set(0, 1.52, -0.25);
    g.add(cabin);

    // Front bull-bar + split rear wing spoiler + twin exhaust nozzles
    const bullBar = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 6, 10, Math.PI), chromeMat);
    bullBar.rotation.x = Math.PI / 2;
    bullBar.position.set(0, 0.75, 2.75);
    g.add(bullBar);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.14, 0.72), darkMetal);
    spoiler.position.set(0, 1.85, -2.45);
    spoiler.rotation.x = 0.16;
    g.add(spoiler);
    for (const sx of [-0.95, 0.95]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.35), chromeMat);
      strut.position.set(sx, 1.56, -2.4);
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.6, 8), chromeMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(sx * 0.55, 0.85, -2.85);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.2), headGlow);
      hl.position.set(sx, 0.96, 2.75);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.2), tailGlow);
      tl.position.set(sx, 1.05, -2.75);
      g.add(strut, exhaust, hl, tl);
    }

    const wheels = [];
    if (!hoverMode) {
      for (const wx of [-1.45, 1.45]) {
        for (const wz of [1.72, -1.72]) {
          const wg = new THREE.Group();
          wg.position.set(wx, 0.76, wz);
          const tire = new THREE.Mesh(tireGeo, darkMetal);
          const rim = new THREE.Mesh(rimGeo, chromeMat);
          tire.castShadow = true;
          wg.add(tire, rim);
          g.add(wg);
          wheels.push(wg);
        }
      }
    } else {
      for (const sx of [-1.25, 1.25]) {
        const pod = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.16, 6, 14), new THREE.MeshBasicMaterial({ color: 0x3bf0ff }));
        pod.rotation.x = Math.PI / 2;
        pod.position.set(sx, 0.45, 0);
        g.add(pod);
      }
    }

    // Visual Slow/EMP Interference Cage
    const slowMat = new THREE.MeshBasicMaterial({ color: 0x45f2ff, wireframe: true, transparent: true, opacity: 0.75 });
    const slowCage = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), slowMat);
    slowCage.scale.set(0.9, 0.65, 1.45);
    slowCage.position.y = 1.1;
    slowCage.visible = false;
    g.add(slowCage);

    // Floating 3D Speed Indicator Bar above car (green normal -> cyan/orange shrinking bar when slowed!)
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.34),
      new THREE.MeshBasicMaterial({ color: 0x0b0e14, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    barBg.position.set(0, 3.2, 0);
    const barFillMat = new THREE.MeshBasicMaterial({ color: 0x4de88c, side: THREE.DoubleSide });
    const barFill = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.22), barFillMat);
    barFill.position.set(0, 0, 0.02);
    barBg.add(barFill);
    g.add(barBg);

    carGroup.add(g);

    const u0 = i / carCount;
    const p0 = new THREE.Vector3();
    const t0 = new THREE.Vector3();
    const r0 = new THREE.Vector3();
    getTrackStateAtU(u0, p0, t0, r0);

    cars.push({
      id: i,
      group: g,
      wheels,
      slowCage,
      slowMat,
      barBg,
      barFill,
      barFillMat,
      paintMat,
      trackU: u0,
      laneOffset: ((i % 3) - 1) * 4.5,
      pos: p0.clone().addScaledVector(r0, ((i % 3) - 1) * 4.5),
      vel: t0.clone().multiplyScalar(baseSpeed),
      forward: t0.clone(),
      baseSpeed: baseSpeed * (0.94 + (i % 3) * 0.06),
      currentSpeed: baseSpeed,
      slowTimer: 0,
      slowFactor: 1.0,
      slowReason: "",
      stunTimer: 0,
      hp: 100,
      phase: "racing",
      wreckVel: new THREE.Vector3(),
      wreckAngVel: new THREE.Vector3(),
      respawnTimer: 0,
      hitFlash: 0
    });
  }

  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _r = new THREE.Vector3();
  const _aim = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _look = new THREE.Vector3();

  let totalSlowHits = 0;
  let totalWrecks = 0;

  function applySlow(car, factor, duration, damage = 0, pushVec = null, reason = "SLOWED") {
    if (!car || car.phase !== "racing") return;
    if (car.slowTimer <= 0.05) totalSlowHits++;
    car.slowFactor = Math.min(car.slowFactor, factor);
    car.slowTimer = Math.max(car.slowTimer, duration);
    car.slowReason = reason;
    car.hitFlash = 0.35;
    if (damage > 0) {
      car.hp = Math.max(0, car.hp - damage);
      if (car.hp <= 0) {
        wreckCar(car, pushVec);
      }
    }
  }

  function wreckCar(car, impulseVec = null) {
    if (!car || car.phase === "wrecked") return;
    car.phase = "wrecked";
    car.respawnTimer = 4.2;
    car.slowCage.visible = false;
    car.barBg.visible = false;
    car.wreckVel.set(
      (impulseVec ? impulseVec.x : 0) + (Math.random() - 0.5) * 16,
      15 + Math.random() * 9,
      (impulseVec ? impulseVec.z : 0) + (Math.random() - 0.5) * 16
    );
    car.wreckAngVel.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    totalWrecks++;
  }

  function pickClosestCar(fromPos, maxDist = Infinity) {
    let best = null;
    let bestD = maxDist;
    for (const c of cars) {
      if (c.phase !== "racing") continue;
      const d = fromPos.distanceTo(c.pos);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  function update(dt, playerDriveInput = null) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);

      if (c.phase === "wrecked") {
        c.respawnTimer -= dt;
        c.wreckVel.y -= 28 * dt;
        c.pos.addScaledVector(c.wreckVel, dt);
        const gy = heightFn(c.pos.x, c.pos.z);
        if (c.pos.y < gy + 0.7) {
          c.pos.y = gy + 0.7;
          c.wreckVel.multiplyScalar(0.55);
          c.wreckAngVel.multiplyScalar(0.7);
        }
        c.group.position.copy(c.pos);
        c.group.rotation.x += c.wreckAngVel.x * dt;
        c.group.rotation.y += c.wreckAngVel.y * dt;
        c.group.rotation.z += c.wreckAngVel.z * dt;

        if (c.respawnTimer <= 0) {
          c.phase = "racing";
          c.hp = 100;
          c.slowTimer = 0;
          c.slowFactor = 1.0;
          c.slowReason = "";
          c.stunTimer = 0;
          c.barBg.visible = true;
          c.trackU = (c.trackU + 0.25) % 1;
          getTrackStateAtU(c.trackU, _p, _t, _r);
          c.pos.copy(_p).addScaledVector(_r, c.laneOffset);
          c.forward.copy(_t);
          c.group.rotation.set(0, 0, 0);
        }
        continue;
      }

      if (c.phase === "grabbed") {
        c.group.position.copy(c.pos);
        c.barBg.visible = false;
        continue;
      }

      c.barBg.visible = true;
      if (c.slowTimer > 0) {
        c.slowTimer -= dt;
        if (c.slowTimer <= 0) { c.slowFactor = 1.0; c.slowReason = ""; }
      }
      if (c.stunTimer > 0) c.stunTimer -= dt;

      const activeMult = (c.stunTimer > 0) ? 0.05 : c.slowFactor;
      const targetSpd = c.baseSpeed * activeMult;

      if (i === 0 && playerDriveInput && (playerDriveInput.throttle !== 0 || playerDriveInput.steer !== 0)) {
        const yawTurn = -playerDriveInput.steer * 2.1 * dt;
        const cos = Math.cos(yawTurn), sin = Math.sin(yawTurn);
        const fx = c.forward.x * cos - c.forward.z * sin;
        const fz = c.forward.x * sin + c.forward.z * cos;
        c.forward.set(fx, 0, fz).normalize();
        const driveGoal = (playerDriveInput.throttle >= 0 ? targetSpd * (0.4 + 0.85 * playerDriveInput.throttle) : -12);
        c.currentSpeed += (driveGoal - c.currentSpeed) * Math.min(1, dt * 4.5);
        c.pos.addScaledVector(c.forward, c.currentSpeed * dt);
        const rMax = Math.max(trackRadiusX, trackRadiusZ) + 28;
        const rNow = Math.hypot(c.pos.x, c.pos.z);
        if (rNow > rMax) {
          c.pos.x *= rMax / rNow;
          c.pos.z *= rMax / rNow;
        }
      } else {
        c.currentSpeed += (targetSpd - c.currentSpeed) * Math.min(1, dt * 5.0);
        const estCirc = Math.PI * (trackRadiusX + trackRadiusZ);
        c.trackU = (c.trackU + (c.currentSpeed * dt) / estCirc) % 1;
        getTrackStateAtU((c.trackU + 0.03) % 1, _p, _t, _r);
        _aim.copy(_p).addScaledVector(_r, c.laneOffset);
        _dir.subVectors(_aim, c.pos);
        _dir.y = 0;
        if (_dir.lengthSq() > 1e-4) {
          _dir.normalize();
          c.forward.lerp(_dir, Math.min(1, dt * 4.8)).normalize();
        }
        c.pos.addScaledVector(c.forward, c.currentSpeed * dt);
      }

      const gy = heightFn(c.pos.x, c.pos.z);
      c.pos.y = gy + (hoverMode ? 1.4 + Math.sin(performance.now() * 0.006 + i) * 0.25 : 0.12);
      c.vel.copy(c.forward).multiplyScalar(c.currentSpeed);

      c.group.position.copy(c.pos);
      const aheadY = heightFn(c.pos.x + c.forward.x * 2.5, c.pos.z + c.forward.z * 2.5);
      _look.set(c.pos.x + c.forward.x * 4, aheadY + (hoverMode ? 1.4 : 0.12), c.pos.z + c.forward.z * 4);
      c.group.lookAt(_look);

      for (const w of c.wheels) w.rotation.x += c.currentSpeed * dt * 1.4;

      // Update floating 3D Speed Indicator Bar & Slow Aura
      const speedPct = THREE.MathUtils.clamp(c.currentSpeed / c.baseSpeed, 0.04, 1.0);
      c.barFill.scale.x = speedPct;
      c.barFill.position.x = -(1 - speedPct) * 1.6;
      c.barFillMat.color.setHex(speedPct < 0.55 ? 0x38e8ff : speedPct < 0.85 ? 0xffa630 : 0x4de88c);
      c.barBg.rotation.y += dt * 1.2;

      c.slowCage.visible = c.slowTimer > 0 || c.stunTimer > 0;
      if (c.slowCage.visible) {
        c.slowCage.rotation.y += dt * 4.0;
        c.slowCage.rotation.z += dt * 2.2;
      }
      c.paintMat.emissive.setHex(c.hitFlash > 0 ? 0xff4411 : 0x000000);
    }
  }

  function getSlowedCount() {
    let n = 0;
    for (const c of cars) if (c.phase === "racing" && (c.slowTimer > 0 || c.stunTimer > 0)) n++;
    return n;
  }

  return {
    cars,
    getTrackStateAtU,
    applySlow,
    wreckCar,
    pickClosestCar,
    update,
    getSlowedCount,
    getCarSummaries: () => cars.map(c => ({
      id: c.id + 1,
      pct: c.phase === "wrecked" ? 0 : c.phase === "grabbed" ? 0 : Math.round((c.currentSpeed / c.baseSpeed) * 100),
      state: c.phase === "wrecked" ? "WRECKED" : c.phase === "grabbed" ? "GRAPPLED" : (c.slowTimer > 0 || c.stunTimer > 0) ? (c.slowReason || "SLOWED") : "RACING"
    })),
    getStats: () => ({ slowedNow: getSlowedCount(), totalSlowHits, totalWrecks })
  };
}
