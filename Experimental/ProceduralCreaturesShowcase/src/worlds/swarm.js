import * as THREE from "three";
import { mulberry32, setChainSegmentMatrix, createSkyDome, buildTerrainMesh } from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";

export function createSwarmWorld(seed = 1) {
  const rng = mulberry32(seed + 505);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x6d7d52, 0.0017);

  const sunDir = new THREE.Vector3(0.55, 0.62, -0.55).normalize();
  const sky = createSkyDome({
    zenith: 0x265e8a,
    mid: 0x76a29c,
    horizon: 0xf4df9c,
    sunColor: 0xfff5c0,
    sunDir,
    cloudIntensity: 0.42
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xfff0b8, 0x2f4826, 1.25));
  const sun = new THREE.DirectionalLight(0xffeeb0, 3.0);
  sun.position.copy(sunDir).multiplyScalar(220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -130;
  sun.shadow.camera.right = 130;
  sun.shadow.camera.top = 130;
  sun.shadow.camera.bottom = -130;
  scene.add(sun);

  function heightAt(x, z) {
    const rolling = Math.sin(x * 0.028) * 3.8 + Math.cos(z * 0.032) * 3.6;
    const valleyRim = Math.max(0, (Math.hypot(x, z) - 96) * 0.38);
    return rolling + valleyRim;
  }

  const terrain = buildTerrainMesh({
    size: 480,
    segments: 110,
    heightFn: heightAt,
    roughness: 0.92,
    metalness: 0.04,
    colorFn: (x, y, z, out) => {
      const grass = 0.5 + 0.5 * Math.sin(x * 0.08 + z * 0.06);
      const slopeTint = THREE.MathUtils.clamp(y / 22, 0, 1);
      out.setRGB(
        0.22 + grass * 0.14 + slopeTint * 0.22,
        0.34 + grass * 0.15 + slopeTint * 0.10,
        0.14 + slopeTint * 0.14
      );
    }
  });
  scene.add(terrain);

  // 7 Towering Ancient Stone Monoliths + Grass Clusters
  const monolithMat = new THREE.MeshStandardMaterial({ color: 0x5c6053, roughness: 0.88, flatShading: true });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x4b772e, roughness: 0.9 });
  const monoliths = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.2;
    const rad = i === 0 ? 0 : 48 + (i % 2) * 20;
    const mx = Math.cos(a) * rad;
    const mz = Math.sin(a) * rad;
    const my = heightAt(mx, mz);
    const h = i === 0 ? 44 : 26 + rng() * 18;
    const w = i === 0 ? 9.5 : 6.0 + rng() * 3.5;

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.82), monolithMat);
    pillar.position.set(mx, my + h * 0.45, mz);
    pillar.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI, (rng() - 0.5) * 0.12);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);
    monoliths.push({ x: mx, y: my, z: mz, h, r: w * 0.72 });
  }

  // Sunlit grass tufts across valley floor
  const grassGeo = new THREE.ConeGeometry(0.65, 2.6, 4);
  const grassInst = new THREE.InstancedMesh(grassGeo, mossMat, 180);
  const gDummy = new THREE.Object3D();
  for (let i = 0; i < 180; i++) {
    const gx = (rng() - 0.5) * 180;
    const gz = (rng() - 0.5) * 180;
    gDummy.position.set(gx, heightAt(gx, gz) + 1.1, gz);
    gDummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI, (rng() - 0.5) * 0.25);
    gDummy.scale.setScalar(0.8 + rng() * 1.1);
    gDummy.updateMatrix();
    grassInst.setMatrixAt(i, gDummy.matrix);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  scene.add(grassInst);

  // 6 Armored Valley Rally Cars racing around the monolith circuit!
  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 74,
    trackRadiusZ: 64,
    wobbleAmp: 12,
    wobbleFreq: 3,
    heightFn: heightAt,
    baseSpeed: 31,
    accentColor: 0xf4c542
  });

  // Sunlit pollen motes
  const POLLEN_COUNT = 260;
  const pollenPos = new Float32Array(POLLEN_COUNT * 3);
  for (let i = 0; i < POLLEN_COUNT; i++) {
    pollenPos[i * 3] = (rng() - 0.5) * 200;
    pollenPos[i * 3 + 1] = 2 + rng() * 44;
    pollenPos[i * 3 + 2] = (rng() - 0.5) * 200;
  }
  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
  scene.add(new THREE.Points(pollenGeo, new THREE.PointsMaterial({ color: 0xfff3a8, size: 0.72, transparent: true, opacity: 0.7 })));

  // ============================================================================
  // CLOCKWORK RAZOR-SWARM (UP TO 420 UNITS IN SINGLE INSTANCED BATCHES + BOIDS)
  // ============================================================================
  const MAX_UNITS = 420;
  const brassBodyMat = new THREE.MeshStandardMaterial({ color: 0xc28a36, roughness: 0.34, metalness: 0.85 });
  const stingerMat = new THREE.MeshBasicMaterial({ color: 0xff7818 });
  const wingDiscMat = new THREE.MeshBasicMaterial({
    color: 0xfff5cc,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  const bodyGeo = new THREE.CylinderGeometry(0.32, 0.56, 2.5, 6);
  bodyGeo.rotateX(Math.PI / 2);
  const bodyInst = new THREE.InstancedMesh(bodyGeo, brassBodyMat, MAX_UNITS);
  bodyInst.castShadow = true;

  const stingerGeo = new THREE.ConeGeometry(0.28, 1.1, 5);
  stingerGeo.rotateX(-Math.PI / 2);
  const stingerInst = new THREE.InstancedMesh(stingerGeo, stingerMat, MAX_UNITS);

  const wingGeo = new THREE.CircleGeometry(1.25, 8);
  wingGeo.rotateX(Math.PI / 2);
  const wingLeftInst = new THREE.InstancedMesh(wingGeo, wingDiscMat, MAX_UNITS);
  const wingRightInst = new THREE.InstancedMesh(wingGeo, wingDiscMat, MAX_UNITS);

  // Visible amber drag-tether arcs from clinging wasps to targeted cars!
  const dragArcInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.14, 1.0, 5),
    new THREE.MeshBasicMaterial({ color: 0xffa828, transparent: true, opacity: 0.78 }),
    16
  );
  scene.add(bodyInst, stingerInst, wingLeftInst, wingRightInst, dragArcInst);

  const boids = [];
  for (let i = 0; i < MAX_UNITS; i++) {
    const a = rng() * Math.PI * 2;
    const r = 12 + rng() * 48;
    boids.push({
      pos: new THREE.Vector3(Math.cos(a) * r, 18 + rng() * 20, Math.sin(a) * r),
      vel: new THREE.Vector3(Math.cos(a + 1.5), 0, Math.sin(a + 1.5)).multiplyScalar(22)
    });
  }

  let simTime = 0;
  let formation = "patrol"; // "patrol" | "tornado" | "dive_bomb"
  let formTimer = 5.5;
  let forceDiveTimer = 0;
  const dummy = new THREE.Object3D();
  const _sep = new THREE.Vector3();
  const _ali = new THREE.Vector3();
  const _coh = new THREE.Vector3();
  const _goal = new THREE.Vector3();
  const _acc = new THREE.Vector3();
  const _hiveCenter = new THREE.Vector3(0, 22, 0);
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _fwd = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const activeCount = Math.min(MAX_UNITS, Math.max(60, Math.round(params.swarmSize ?? 320)));
    const cohesionW = params.cohesion ?? 1.0;
    const speedMult = params.speed ?? 1.0;
    simTime += dt;

    convoy.update(dt, driveInput);

    if (forceDiveTimer > 0) {
      forceDiveTimer -= dt;
      formation = "dive_bomb";
    } else {
      formTimer -= dt;
      if (formTimer <= 0) {
        if (formation === "patrol") { formation = "tornado"; formTimer = 3.2; }
        else if (formation === "tornado") { formation = "dive_bomb"; formTimer = 6.5; }
        else { formation = "patrol"; formTimer = 3.2; }
      }
    }

    // Determine tactical hive attractor (chases & swarms convoy cars during dive_bomb / patrol!)
    const focusMonolith = monoliths[Math.floor((simTime * 0.15) % monoliths.length)];
    const quarry = convoy.pickClosestCar(_hiveCenter) || convoy.cars[0];
    let attractorX = quarry.pos.x + quarry.vel.x * 0.5;
    let attractorY = quarry.pos.y + 8.0;
    let attractorZ = quarry.pos.z + quarry.vel.z * 0.5;

    if (formation === "tornado") {
      attractorX = focusMonolith.x;
      attractorY = focusMonolith.y + focusMonolith.h * 0.65;
      attractorZ = focusMonolith.z;
    } else if (formation === "dive_bomb") {
      attractorX = quarry.pos.x + quarry.vel.x * 0.45;
      attractorY = quarry.pos.y + 2.0;
      attractorZ = quarry.pos.z + quarry.vel.z * 0.45;
    }
    if (targetOverride) {
      attractorX = targetOverride.x;
      attractorY = targetOverride.y + 10.0;
      attractorZ = targetOverride.z;
    }

    // Count how many razor-wasps are clinging/harassing each car -> progressive drag slow & crush!
    const carSwarmHits = new Int32Array(convoy.cars.length);
    let dragArcIdx = 0;

    // Fast sampled Boids step (stride sampling keeps 420 boids O(N*16) ~ 60fps effortless!)
    _hiveCenter.set(0, 0, 0);
    const sampleStep = Math.max(1, Math.floor(activeCount / 18));
    for (let i = 0; i < activeCount; i++) {
      const b = boids[i];
      _sep.set(0, 0, 0);
      _ali.set(0, 0, 0);
      _coh.set(0, 0, 0);
      let sCnt = 0, nCnt = 0;

      for (let j = i % sampleStep; j < activeCount; j += sampleStep) {
        if (i === j) continue;
        const o = boids[j];
        const dx = b.pos.x - o.pos.x;
        const dy = b.pos.y - o.pos.y;
        const dz = b.pos.z - o.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 36.0 && d2 > 0.001) {
          const inv = 1.0 / d2;
          _sep.x += dx * inv;
          _sep.y += dy * inv;
          _sep.z += dz * inv;
          sCnt++;
        }
        if (d2 < 480.0) {
          _ali.add(o.vel);
          _coh.add(o.pos);
          nCnt++;
        }
      }

      _acc.set(0, 0, 0);
      if (sCnt > 0) _acc.addScaledVector(_sep, 24.0);
      if (nCnt > 0) {
        _ali.divideScalar(nCnt).sub(b.vel);
        _coh.divideScalar(nCnt).sub(b.pos);
        _acc.addScaledVector(_ali, 0.9);
        _acc.addScaledVector(_coh, 0.45 * cohesionW);
      }

      // Formation-specific swirl/dive vector
      if (formation === "tornado") {
        const rx = b.pos.x - attractorX;
        const rz = b.pos.z - attractorZ;
        const r = Math.max(1.0, Math.hypot(rx, rz));
        const tangX = -rz / r;
        const tangZ = rx / r;
        const desiredR = focusMonolith.r + 7.5 + (i % 5) * 1.8;
        const radialPull = (desiredR - r) * 1.4;
        const targetY = focusMonolith.y + 8 + ((i % 24) / 24) * (focusMonolith.h + 8);
        _acc.x += tangX * 42 + (rx / r) * radialPull;
        _acc.y += (targetY - b.pos.y) * 2.2;
        _acc.z += tangZ * 42 + (rz / r) * radialPull;
      } else {
        _goal.set(attractorX, attractorY, attractorZ).sub(b.pos);
        const gd = _goal.length() || 1;
        const seekGain = formation === "dive_bomb" ? 64.0 : 32.0;
        _acc.addScaledVector(_goal, seekGain / gd);
      }

      // Monolith & terrain collision avoidance
      for (const m of monoliths) {
        const dx = b.pos.x - m.x;
        const dz = b.pos.z - m.z;
        const d = Math.hypot(dx, dz);
        if (d < m.r + 3.0 && b.pos.y < m.y + m.h + 2) {
          _acc.x += (dx / (d || 1)) * 55;
          _acc.z += (dz / (d || 1)) * 55;
        }
      }

      b.vel.addScaledVector(_acc, dt);
      const maxSpd = (formation === "dive_bomb" ? 58 : 38) * speedMult;
      const spd = b.vel.length();
      if (spd > maxSpd) b.vel.multiplyScalar(maxSpd / spd);
      else if (spd < 16 * speedMult) b.vel.multiplyScalar((16 * speedMult) / (spd || 1));

      b.pos.addScaledVector(b.vel, dt);
      const gMin = heightAt(b.pos.x, b.pos.z) + 1.4;
      if (b.pos.y < gMin) {
        b.pos.y = gMin;
        if (b.vel.y < 0) b.vel.y *= -0.5;
      }

      // Check proximity cling/dive damage onto racing cars!
      for (let ci = 0; ci < convoy.cars.length; ci++) {
        const c = convoy.cars[ci];
        if (c.phase !== "racing") continue;
        if (b.pos.distanceToSquared(c.pos) < 100.0) {
          carSwarmHits[ci]++;
          if (dragArcIdx < 16 && (i % 3 === 0)) {
            setChainSegmentMatrix(dragArcInst, dragArcIdx++, b.pos, c.pos, 1.0, 1.0);
          }
        }
      }

      _hiveCenter.add(b.pos);

      // Update InstancedMesh transforms (body, stinger, twin blurred rotor wings)
      _fwd.copy(b.vel).normalize();
      _right.crossVectors(_up, _fwd).normalize();

      dummy.position.copy(b.pos);
      dummy.lookAt(b.pos.x + _fwd.x, b.pos.y + _fwd.y, b.pos.z + _fwd.z);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(b.pos).addScaledVector(_fwd, -1.2);
      dummy.scale.setScalar(0.85 + 0.25 * Math.sin(simTime * 16 + i));
      dummy.updateMatrix();
      stingerInst.setMatrixAt(i, dummy.matrix);

      const flutter = Math.sin(simTime * 55 + i * 1.7) * 0.35;
      dummy.position.copy(b.pos).addScaledVector(_right, -1.0).add(new THREE.Vector3(0, 0.35 + flutter, 0));
      dummy.scale.set(1.0, 1.0, 1.0);
      dummy.updateMatrix();
      wingLeftInst.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(b.pos).addScaledVector(_right, 1.0).add(new THREE.Vector3(0, 0.35 - flutter, 0));
      dummy.updateMatrix();
      wingRightInst.setMatrixAt(i, dummy.matrix);
    }

    // Hide unused instances when swarmSize slider is lowered
    for (let i = activeCount; i < MAX_UNITS; i++) {
      dummy.position.set(0, -200, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      stingerInst.setMatrixAt(i, dummy.matrix);
      wingLeftInst.setMatrixAt(i, dummy.matrix);
      wingRightInst.setMatrixAt(i, dummy.matrix);
    }

    while (dragArcIdx < 16) {
      dummy.position.set(0, -300, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      dragArcInst.setMatrixAt(dragArcIdx++, dummy.matrix);
    }
    dragArcInst.instanceMatrix.needsUpdate = true;

    bodyInst.instanceMatrix.needsUpdate = true;
    stingerInst.instanceMatrix.needsUpdate = true;
    wingLeftInst.instanceMatrix.needsUpdate = true;
    wingRightInst.instanceMatrix.needsUpdate = true;
    _hiveCenter.divideScalar(activeCount);

    // Apply Swarm Cling-Drag Slow & Coordinated Detonation Crush!
    let maxCling = 0;
    for (let ci = 0; ci < convoy.cars.length; ci++) {
      const cnt = carSwarmHits[ci];
      if (cnt > maxCling) maxCling = cnt;
      if (cnt >= 4) {
        const slowF = Math.max(0.14, 1.0 - cnt * 0.035);
        convoy.applySlow(convoy.cars[ci], slowF, 1.5, cnt * 1.1 * dt, _hiveCenter.clone().sub(convoy.cars[ci].pos), `SWARM x${cnt}`);
      }
    }

    sky.material.uniforms.uTime.value = simTime;
    const stats = convoy.getStats();

    const statusLabel =
      maxCling >= 12 ? `Swarm Cling-Dragging Car (${maxCling} wasps)!` :
      formation === "tornado" ? "Monolith Tornado Funnel!" :
      formation === "dive_bomb" ? "Synchronized Dive-Bomb Run!" :
      "Tracking Convoy Stream";

    return {
      status: statusLabel,
      metrics: [
        ["Active Razor-Wasps", `${activeCount} Units`],
        ["Slowed Cars", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Cars Wrecked", `${stats.totalWrecks}`],
        ["Peak Cling", `${maxCling} wasps/car`]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: _hiveCenter.clone(),
      leadCar: convoy.cars[0],
      anchor: _hiveCenter.clone().add(new THREE.Vector3(46, 22, 46))
    };
  }

  return {
    meta: {
      id: "swarm",
      name: "5 · Clockwork Razor-Swarm",
      subtitle: "320+ Instanced Mechanical Wasps + 3D Boids Tornado & Dive-Bomb",
      environmentName: "Overgrown Sunlit Monolith Valley",
      howItWorks: "Swarm forms a monolith tornado funnel, then pours down onto rally cars—each clinging wasp adds aerodynamic drag (down to 14% speed) until wreck.",
      actionLabel: "Trigger Dive-Bomb Strike",
      controls: [
        { key: "speed", label: "Flight Speed", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "swarmSize", label: "Swarm Unit Count", min: 80, max: 420, step: 10, default: 320, unit: "" },
        { key: "cohesion", label: "Flock Cohesion", min: 0.2, max: 2.2, step: 0.1, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(54, 28, 54), lookOffset: new THREE.Vector3(0, 6, 0) }
    },
    scene,
    heightAt,
    update,
    onTriggerAction: () => { forceDiveTimer = 3.5; },
    getSamplePoints: () => boids.slice(0, 32).map(b => b.pos),
    dispose: () => {
      terrain.geometry.dispose();
      terrain.material.dispose();
    }
  };
}
