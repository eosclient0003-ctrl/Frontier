import * as THREE from "three";
import {
  mulberry32,
  setChainSegmentMatrix,
  buildForgedArmorTextures,
  createSkyDome,
  buildTerrainMesh
} from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";

export function createMantaWorld(seed = 1) {
  const rng = mulberry32(seed + 202);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x052432, 0.0038);

  const sunDir = new THREE.Vector3(0.25, 0.90, -0.35).normalize();
  const sky = createSkyDome({
    zenith: 0x06485e,
    mid: 0x062938,
    horizon: 0x03141d,
    sunColor: 0x52f2ff,
    sunDir,
    cloudIntensity: 0.0,
    underwater: 1.0
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0x4be6ff, 0x04121b, 1.45));
  const sun = new THREE.DirectionalLight(0x7ff5ff, 2.4);
  sun.position.copy(sunDir).multiplyScalar(220);
  scene.add(sun);

  function heightAt(x, z) {
    const ridge = Math.sin(x * 0.04) * 3.8 + Math.cos(z * 0.036) * 3.2;
    const trench = -14.0 * Math.exp(-(x * x) / 2800.0);
    const rim = Math.max(0, (Math.hypot(x, z) - 95) * 0.28);
    return -34 + ridge + trench + rim;
  }

  const seabed = buildTerrainMesh({
    size: 460,
    segments: 100,
    heightFn: heightAt,
    roughness: 0.88,
    metalness: 0.08,
    colorFn: (x, y, z, out) => {
      const n = 0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.07);
      out.setRGB(0.03 + n * 0.03, 0.10 + n * 0.06, 0.14 + n * 0.07);
    }
  });
  scene.add(seabed);

  const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x16242b, roughness: 0.9, metalness: 0.15, flatShading: true });
  const ventGlowMat = new THREE.MeshBasicMaterial({ color: 0x26ffd8 });
  const kelpMat = new THREE.MeshStandardMaterial({ color: 0x0d5c63, emissive: 0x0a3845, emissiveIntensity: 0.8, roughness: 0.5 });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const r = 36 + (i % 2) * 38;
    const vx = Math.cos(a) * r, vz = Math.sin(a) * r;
    const vy = heightAt(vx, vz);
    const h = 11 + rng() * 14;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.2, h, 7), chimneyMat);
    cone.position.set(vx, vy + h * 0.45, vz);
    scene.add(cone);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.38, 6, 12), ventGlowMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(vx, vy + h * 0.9, vz);
    scene.add(rim);
  }
  for (let i = 0; i < 32; i++) {
    const a = rng() * Math.PI * 2, r = 22 + rng() * 120;
    const kx = Math.cos(a) * r, kz = Math.sin(a) * r, kh = 10 + rng() * 20;
    const kelp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.75, kh, 6), kelpMat);
    kelp.position.set(kx, heightAt(kx, kz) + kh * 0.5, kz);
    kelp.rotation.z = (rng() - 0.5) * 0.25;
    scene.add(kelp);
  }

  const rayMat = new THREE.MeshBasicMaterial({ color: 0x52e6ff, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(4, 24, 160, 12, 1, true), rayMat);
    ray.position.set((i - 2.5) * 38, 35, (i % 2 === 0 ? -25 : 22));
    ray.rotation.z = -0.18;
    scene.add(ray);
  }

  const SNOW_COUNT = 340;
  const snowPos = new Float32Array(SNOW_COUNT * 3);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = (rng() - 0.5) * 240;
    snowPos[i * 3 + 1] = -32 + rng() * 95;
    snowPos[i * 3 + 2] = (rng() - 0.5) * 240;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  scene.add(new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0x8ef5ff, size: 0.65, transparent: true, opacity: 0.68 })));

  // ============================================================================
  // ABYSSAL BIO-MECHA MANTA SQUADRON (TRAVELING WAVE WINGS + CONTINUOUS TAIL)
  // ============================================================================
  const MANTA_COUNT = 4;
  const NX = 30;
  const NZ = 16;
  const TAIL_SEGS = 14;
  const wingArmorTex = buildForgedArmorTextures("#1b4c61", "#081c26");

  function buildMantaRig(scale, isAlpha) {
    const group = new THREE.Group();

    const geo = new THREE.PlaneGeometry(28 * scale, 15 * scale, NX, NZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const baseXZ = new Float32Array(pos.count * 2);
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      let z = pos.getZ(i);
      const ax = Math.abs(x) / (14 * scale);
      const chordScale = Math.max(0.18, 1.0 - Math.pow(ax, 1.12) * 0.84);
      z = z * chordScale - Math.pow(ax, 1.35) * 8.4 * scale;
      pos.setX(i, x);
      pos.setZ(i, z);
      baseXZ[i * 2] = x;
      baseXZ[i * 2 + 1] = z;

      const edgeGlow = Math.pow(ax, 1.85);
      const ribBand = 0.5 + 0.5 * Math.sin(ax * Math.PI * 8);
      if (isAlpha) col.setRGB(0.08 + edgeGlow * 0.16, 0.22 + edgeGlow * 0.72 + ribBand * 0.06, 0.36 + edgeGlow * 0.64);
      else col.setRGB(0.06 + edgeGlow * 0.22, 0.18 + edgeGlow * 0.56 + ribBand * 0.05, 0.30 + edgeGlow * 0.64);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const wingMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: wingArmorTex.colorTex,
      bumpMap: wingArmorTex.bumpTex,
      bumpScale: 0.08,
      roughness: 0.28,
      metalness: 0.64,
      emissive: isAlpha ? 0x093b4f : 0x062838,
      emissiveIntensity: 0.65,
      side: THREE.DoubleSide
    });
    group.add(new THREE.Mesh(geo, wingMat));

    // Articulated Dorsal Armored Spine Plates + Hydro-Turbines
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0x243b4a,
      map: wingArmorTex.colorTex,
      roughness: 0.30,
      metalness: 0.85
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: isAlpha ? 0x3ef7ff : 0x52c8ff });
    for (let k = 0; k < 5; k++) {
      const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * scale, 1.35 * scale, 2.2 * scale, 6), spineMat);
      cowl.rotation.x = Math.PI / 2;
      cowl.scale.set(1.25, 1.0, 0.65);
      cowl.position.set(0, 0.35 * scale, (3.6 - k * 2.0) * scale);
      group.add(cowl);
    }

    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.55 * scale, 4.2 * scale, 6), spineMat);
      horn.rotation.x = Math.PI / 2;
      horn.position.set(s * 1.65 * scale, 0.0, 6.8 * scale);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * scale, 0.58 * scale, 2.4 * scale, 8), spineMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(s * 2.2 * scale, 0.2 * scale, 1.2 * scale);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.38 * scale, 8, 8), glowMat);
      eye.position.set(s * 1.45 * scale, 0.45 * scale, 5.2 * scale);
      group.add(horn, pod, eye);
    }

    // Continuous Articulated Armored Whip-Tail Segments (zero floating gaps!)
    const tailPts = Array.from({ length: TAIL_SEGS }, (_, k) => new THREE.Vector3(0, 0, -k * 1.5 * scale));
    const tailGeo = new THREE.CylinderGeometry(0.32 * scale, 0.50 * scale, 1.0, 8);
    const tailSegs = new THREE.InstancedMesh(tailGeo, spineMat, TAIL_SEGS - 1);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.48 * scale, 2.2 * scale, 6), glowMat);
    scene.add(tailSegs, tailTip);

    scene.add(group);
    return {
      group,
      geo,
      baseXZ,
      scale,
      isAlpha,
      pos: new THREE.Vector3(0, 10, 0),
      vel: new THREE.Vector3(0, 0, 18),
      phase: rng() * Math.PI * 2,
      bank: 0,
      tailPts,
      tailSegs,
      tailTip
    };
  }

  const mantas = [];
  for (let i = 0; i < MANTA_COUNT; i++) {
    const m = buildMantaRig(i === 0 ? 1.3 : 0.86, i === 0);
    m.pos.set(Math.cos(i * 1.5) * 28, -4 + i * 3, Math.sin(i * 1.5) * 28);
    mantas.push(m);
  }

  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 72,
    trackRadiusZ: 58,
    wobbleAmp: 10,
    wobbleFreq: 2,
    heightFn: heightAt,
    baseSpeed: 29,
    accentColor: 0x3ef7ff
  });

  // Visible Hydro-Vortex Cavitation Beams connecting Manta Wingtips to Slowed Rovers!
  const vortexBeamMat = new THREE.MeshBasicMaterial({ color: 0x4df5ff, transparent: true, opacity: 0.78 });
  const vortexBeamGeo = new THREE.CylinderGeometry(0.18, 0.34, 1.0, 6);
  const vortexBeams = new THREE.InstancedMesh(vortexBeamGeo, vortexBeamMat, 8);
  scene.add(vortexBeams);

  const RING_MAX = 12;
  const shockRings = [];
  const ringGeo = new THREE.RingGeometry(1.5, 2.4, 24);
  ringGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < RING_MAX; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x4df5ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    shockRings.push({ mesh, mat, life: 0 });
  }
  let ringCursor = 0;
  let ringCooldown = 0;

  function spawnShockRing(x, y, z) {
    const r = shockRings[ringCursor];
    ringCursor = (ringCursor + 1) % RING_MAX;
    r.mesh.position.set(x, y + 0.8, z);
    r.mesh.scale.setScalar(1.0);
    r.mesh.visible = true;
    r.life = 0.75;
  }

  let simTime = 0;
  let swoopTimer = 0;
  const dummy = new THREE.Object3D();
  const _goal = new THREE.Vector3();
  const _desired = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const _tailAnchor = new THREE.Vector3();
  const _delta = new THREE.Vector3();
  const _wingTipL = new THREE.Vector3();
  const _wingTipR = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const flapFreq = params.flapFreq ?? 2.3;
    const waveAmp = params.waveAmp ?? 2.8;
    const speedMult = params.speed ?? 1.0;
    if (swoopTimer > 0) swoopTimer = Math.max(0, swoopTimer - dt);
    if (ringCooldown > 0) ringCooldown = Math.max(0, ringCooldown - dt);
    simTime += dt;

    convoy.update(dt, driveInput);
    let beamIdx = 0;

    for (let mi = 0; mi < mantas.length; mi++) {
      const m = mantas[mi];
      const prey = convoy.pickClosestCar(m.pos);
      if (mi === 0) {
        if (targetOverride) _goal.set(targetOverride.x, Math.max(-18, targetOverride.y + 8), targetOverride.z);
        else if (prey) {
          const diveY = swoopTimer > 0 ? 4.2 : (6.5 + Math.sin(simTime * 2.2) * 3.8);
          _goal.set(prey.pos.x + prey.vel.x * 0.65, prey.pos.y + diveY, prey.pos.z + prey.vel.z * 0.65);
        } else {
          _goal.set(Math.cos(simTime * 0.34) * 68, -6, Math.sin(simTime * 0.34) * 68);
        }
      } else {
        const alpha = mantas[0];
        const aFwd = alpha.vel.clone().normalize();
        const aRight = new THREE.Vector3(-aFwd.z, 0, aFwd.x).normalize();
        const wingSide = mi === 1 ? -1 : mi === 2 ? 1 : 0;
        const backDist = mi === 3 ? -30 : -16;
        _goal.copy(alpha.pos).addScaledVector(aFwd, backDist).addScaledVector(aRight, wingSide * 20);
        _goal.y += (mi - 1.5) * 2.5;
      }

      _desired.subVectors(_goal, m.pos);
      const dist = _desired.length();
      if (dist > 0.1) _desired.divideScalar(dist);
      const cruiseSpeed = (mi === 0 ? 31 : 33) * speedMult * (swoopTimer > 0 ? 1.45 : 1.0);
      _desired.multiplyScalar(cruiseSpeed);

      const prevFwd = m.vel.clone().normalize();
      m.vel.lerp(_desired, Math.min(1, dt * 2.8));
      const curFwd = m.vel.clone().normalize();
      const turnCross = prevFwd.x * curFwd.z - prevFwd.z * curFwd.x;
      const targetBank = THREE.MathUtils.clamp(turnCross * 18.0, -0.78, 0.78);
      m.bank += (targetBank - m.bank) * Math.min(1, dt * 5.0);

      m.pos.addScaledVector(m.vel, dt);
      const floorSafe = heightAt(m.pos.x, m.pos.z) + 4.2;
      if (m.pos.y < floorSafe) m.pos.y = floorSafe;

      m.group.position.copy(m.pos);
      _look.copy(m.pos).add(curFwd);
      m.group.lookAt(_look);
      m.group.rotateZ(m.bank);

      m.phase += dt * flapFreq * (swoopTimer > 0 ? 1.5 : 1.0);
      const posAttr = m.geo.attributes.position;
      const maxSpan = 14 * m.scale;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const bx = m.baseXZ[vi * 2];
        const bz = m.baseXZ[vi * 2 + 1];
        const radial = Math.abs(bx) / maxSpan;
        const spineBend = Math.sin(m.phase - bz * 0.14) * 0.35 * (1 - radial);
        const wingWave = Math.sin(m.phase - radial * 2.5 - bz * 0.08) * waveAmp * m.scale * Math.pow(radial, 1.25);
        posAttr.setY(vi, spineBend + wingWave);
      }
      posAttr.needsUpdate = true;
      m.geo.computeVertexNormals();

      // Continuous Articulated Whip-Tail
      _tailAnchor.set(0, 0.2 * m.scale, -5.0 * m.scale).applyMatrix4(m.group.matrixWorld);
      m.tailPts[0].copy(_tailAnchor);
      const segLen = 1.5 * m.scale;
      for (let ti = 1; ti < TAIL_SEGS; ti++) {
        const p = m.tailPts[ti], prev = m.tailPts[ti - 1];
        p.y += Math.sin(simTime * 4.5 + ti * 0.6 + mi) * 0.05;
        _delta.subVectors(p, prev);
        if (_delta.lengthSq() < 1e-4) _delta.set(0, 0, -1);
        _delta.normalize().multiplyScalar(segLen);
        p.copy(prev).add(_delta);
        const taper = 1.0 - (ti / TAIL_SEGS) * 0.65;
        setChainSegmentMatrix(m.tailSegs, ti - 1, prev, p, taper);
      }
      m.tailSegs.instanceMatrix.needsUpdate = true;
      m.tailTip.position.copy(m.tailPts[TAIL_SEGS - 1]);
      m.tailTip.lookAt(m.tailPts[TAIL_SEGS - 2]);
      m.tailTip.rotateX(-Math.PI / 2);

      // Wingtip Cavitation Beams & Tail-Whip Stun/Wreck on Sub-Rovers
      _wingTipL.set(-12.5 * m.scale, 0, -7 * m.scale).applyMatrix4(m.group.matrixWorld);
      _wingTipR.set(12.5 * m.scale, 0, -7 * m.scale).applyMatrix4(m.group.matrixWorld);
      const tailTipPos = m.tailPts[TAIL_SEGS - 1];
      for (const c of convoy.cars) {
        if (c.phase !== "racing") continue;
        const dTail = tailTipPos.distanceTo(c.pos);
        const dWing = m.pos.distanceTo(c.pos);
        if (dTail < 9.5) {
          c.stunTimer = Math.max(c.stunTimer, 0.9);
          convoy.applySlow(c, 0.16, 2.0, 38, m.vel.clone().normalize().multiplyScalar(18), "TAIL STUN");
          if (ringCooldown <= 0) { spawnShockRing(c.pos.x, c.pos.y, c.pos.z); ringCooldown = 0.25; }
        } else if (dWing < 19.5) {
          convoy.applySlow(c, 0.28, 1.5, 14 * dt, null, "VORTEX WAKE");
          if (beamIdx < 8) setChainSegmentMatrix(vortexBeams, beamIdx++, _wingTipL, c.pos, 1.0, 1.0);
          if (beamIdx < 8) setChainSegmentMatrix(vortexBeams, beamIdx++, _wingTipR, c.pos, 1.0, 1.0);
          if (ringCooldown <= 0) { spawnShockRing(c.pos.x, c.pos.y, c.pos.z); ringCooldown = 0.35; }
        }
      }
    }
    while (beamIdx < 8) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      vortexBeams.setMatrixAt(beamIdx++, dummy.matrix);
    }
    vortexBeams.instanceMatrix.needsUpdate = true;

    for (const r of shockRings) {
      if (r.life > 0) {
        r.life -= dt;
        const p = 1 - r.life / 0.75;
        r.mesh.scale.setScalar(1.0 + p * 8.5);
        r.mat.opacity = Math.max(0, (1 - p) * 0.85);
        if (r.life <= 0) r.mesh.visible = false;
      }
    }

    const sAttr = snowGeo.attributes.position;
    for (let i = 0; i < SNOW_COUNT; i++) {
      let y = sAttr.getY(i) + dt * (i % 4 === 0 ? 3.2 : -0.6);
      if (y > 60) y = -30;
      if (y < -32) y = 58;
      sAttr.setY(i, y);
    }
    sAttr.needsUpdate = true;
    sky.material.uniforms.uTime.value = simTime;

    const alpha = mantas[0];
    const stats = convoy.getStats();
    return {
      status: swoopTimer > 0 ? "Vortex Cavitation Swoop!" : "Wingtip Vortex Braking Rovers",
      metrics: [
        ["Squadron", `${MANTA_COUNT} Bio-Mecha Mantas`],
        ["Slowed Rovers", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Rovers Wrecked", `${stats.totalWrecks}`],
        ["Tail Links", `${MANTA_COUNT * (TAIL_SEGS - 1)} Articulated`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: alpha.pos.clone(),
      leadCar: convoy.cars[0],
      anchor: alpha.pos.clone().add(new THREE.Vector3(-alpha.vel.z * 1.4, 14, alpha.vel.x * 1.4))
    };
  }

  return {
    meta: {
      id: "manta",
      name: "2 · Abyssal Void-Manta Squadron",
      subtitle: "Traveling-Wave Armored Wings + Continuous Articulated Tail",
      environmentName: "Bioluminescent Deep-Sea Hydrothermal Trench",
      howItWorks: "Squadron swoops over seabed Sub-Rovers, beaming wingtip cavitation vortex arcs (28% speed) and lashing continuous whip-tails to stun & wreck rovers.",
      actionLabel: "Squadron Thermal Swoop",
      controls: [
        { key: "speed", label: "Swim Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "flapFreq", label: "Flap Frequency", min: 1.0, max: 4.5, step: 0.1, default: 2.3, unit: "Hz" },
        { key: "waveAmp", label: "Wing Wave Amplitude", min: 0.8, max: 5.0, step: 0.1, default: 2.8, unit: "m" }
      ],
      defaultCamera: { offset: new THREE.Vector3(44, 18, 44), lookOffset: new THREE.Vector3(0, 0, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => { swoopTimer = 2.8; },
    getSamplePoints: () => mantas.map(m => m.pos),
    dispose: () => {
      seabed.geometry.dispose();
      seabed.material.dispose();
    }
  };
}
