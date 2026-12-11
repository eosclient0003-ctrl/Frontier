import * as THREE from "three";
import {
  mulberry32,
  setChainSegmentMatrix,
  buildForgedArmorTextures,
  createSkyDome
} from "../shared/envUtils.js";
import { createCarConvoy } from "../shared/carConvoy.js";

export function createKrakenWorld(seed = 1) {
  const rng = mulberry32(seed + 404);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1f0d38, 0.0028);

  const sunDir = new THREE.Vector3(-0.45, 0.55, -0.70).normalize();
  const sky = createSkyDome({
    zenith: 0x0b0518,
    mid: 0x35145a,
    horizon: 0xb83f78,
    sunColor: 0xff8ce6,
    sunDir,
    starIntensity: 0.45,
    cloudIntensity: 0.72
  });
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xd968ff, 0x1e0b36, 1.25));
  const keyLight = new THREE.DirectionalLight(0xffb5f5, 2.4);
  keyLight.position.copy(sunDir).multiplyScalar(220);
  scene.add(keyLight);

  const lightning = new THREE.PointLight(0x9ceeff, 0, 360, 1.0);
  lightning.position.set(0, 60, -40);
  scene.add(lightning);

  // Lower Gas-Giant Stratified Cloud Deck
  const cloudDeckGeo = new THREE.PlaneGeometry(520, 520, 48, 48);
  cloudDeckGeo.rotateX(-Math.PI / 2);
  const cpos = cloudDeckGeo.attributes.position;
  for (let i = 0; i < cpos.count; i++) {
    const x = cpos.getX(i);
    const z = cpos.getZ(i);
    cpos.setY(i, -42 + Math.sin(x * 0.04) * 3.5 + Math.cos(z * 0.038) * 3.5);
  }
  cloudDeckGeo.computeVertexNormals();
  const cloudDeck = new THREE.Mesh(
    cloudDeckGeo,
    new THREE.MeshStandardMaterial({ color: 0x2f124c, emissive: 0x1c0836, emissiveIntensity: 0.75, roughness: 0.92 })
  );
  scene.add(cloudDeck);

  // 14 Levitating Magnetized Crystal Spires
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x452b75,
    emissive: 0x46d2ff,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.75,
    flatShading: true
  });
  const crystals = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rng() * 0.2;
    const rad = 32 + (i % 3) * 28;
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;
    const cy = -8 + rng() * 34;
    const h = 10 + rng() * 16;
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 0), crystalMat);
    mesh.scale.set(1.0, h / 4.2, 1.0);
    mesh.position.set(cx, cy, cz);
    scene.add(mesh);
    crystals.push({ mesh, baseY: cy, bobPhase: rng() * Math.PI * 2 });
  }

  // Orbiting ionized storm particles
  const ION_COUNT = 260;
  const ionPos = new Float32Array(ION_COUNT * 3);
  for (let i = 0; i < ION_COUNT; i++) {
    ionPos[i * 3] = (rng() - 0.5) * 220;
    ionPos[i * 3 + 1] = -32 + rng() * 88;
    ionPos[i * 3 + 2] = (rng() - 0.5) * 220;
  }
  const ionGeo = new THREE.BufferGeometry();
  ionGeo.setAttribute("position", new THREE.BufferAttribute(ionPos, 3));
  scene.add(new THREE.Points(ionGeo, new THREE.PointsMaterial({ color: 0x7ff5ff, size: 0.85, transparent: true, opacity: 0.75 })));

  // ============================================================================
  // FLOATING PLASMA STORM-KRAKEN (PULSING BELL + 8 VERLET TENTACLES EACH)
  // ============================================================================
  const KRAKEN_COUNT = 2;
  const TENTACLES = 8;
  const SEG_PER_TENT = 16;
  const TOTAL_TENT_LINKS = TENTACLES * (SEG_PER_TENT - 1);
  const krakenTex = buildForgedArmorTextures("#3b2668", "#120826");

  function createKrakenEntity(scale, isTitan) {
    const group = new THREE.Group();

    const domeMat = new THREE.MeshStandardMaterial({
      color: isTitan ? 0x452878 : 0x2b316b,
      map: krakenTex.colorTex,
      bumpMap: krakenTex.bumpTex,
      bumpScale: 0.12,
      emissive: isTitan ? 0x6215b5 : 0x1d4799,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.78,
      transparent: true,
      opacity: 0.88
    });
    const bellGeo = new THREE.SphereGeometry(5.8 * scale, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.64);
    const bellMesh = new THREE.Mesh(bellGeo, domeMat);
    group.add(bellMesh);

    // Armored dorsal crown ribs around bell dome
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x927bc4, roughness: 0.28, metalness: 0.88 });
    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.65 * scale, 4.8 * scale, 1.3 * scale), rimMat);
      rib.position.set(Math.cos(a) * 4.6 * scale, 2.2 * scale, Math.sin(a) * 4.6 * scale);
      rib.rotation.y = -a;
      rib.rotation.z = 0.42;
      group.add(rib);
    }

    const coreMat = new THREE.MeshBasicMaterial({ color: isTitan ? 0x52f7ff : 0xff6ee6 });
    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(2.6 * scale, 1), coreMat);
    coreMesh.position.y = 1.4 * scale;
    group.add(coreMesh);

    const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(5.3 * scale, 0.52 * scale, 8, 18), rimMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = -0.35 * scale;
    group.add(rimMesh);

    const kLight = new THREE.PointLight(isTitan ? 0x45f2ff : 0xff62e0, 4.5, 90, 1.4);
    group.add(kLight);
    scene.add(group);

    // 8 Continuous Overlapping Articulated Verlet Tentacles (zero disconnected beads!)
    const tentGeo = new THREE.CylinderGeometry(0.45 * scale, 0.72 * scale, 1.0, 8);
    const tentMat = new THREE.MeshStandardMaterial({
      color: 0x2d1e56,
      map: krakenTex.colorTex,
      emissive: isTitan ? 0x22c8ff : 0xc942ff,
      emissiveIntensity: 0.78,
      roughness: 0.28,
      metalness: 0.80
    });
    const tentInst = new THREE.InstancedMesh(tentGeo, tentMat, TOTAL_TENT_LINKS);
    const tipInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.62 * scale, 1.8 * scale, 6), coreMat, TENTACLES);
    scene.add(tentInst, tipInst);

    const tents = [];
    for (let t = 0; t < TENTACLES; t++) {
      const pts = [];
      const prevPts = [];
      for (let s = 0; s < SEG_PER_TENT; s++) {
        pts.push(new THREE.Vector3(0, -s * 1.8 * scale, 0));
        prevPts.push(new THREE.Vector3(0, -s * 1.8 * scale, 0));
      }
      tents.push({ angle: (t / TENTACLES) * Math.PI * 2, pts, prevPts });
    }

    return {
      group,
      bellMesh,
      coreMesh,
      tentInst,
      tipInst,
      tents,
      scale,
      isTitan,
      pos: new THREE.Vector3(isTitan ? 0 : 28, isTitan ? 10 : 4, isTitan ? 0 : -22),
      vel: new THREE.Vector3(0, 2, 0),
      pulsePhase: isTitan ? 0 : Math.PI * 0.75
    };
  }

  const krakens = [
    createKrakenEntity(1.25, true),
    createKrakenEntity(0.85, false)
  ];

  // Luminous Suspended Sky-Bridge Circuit (hover-racers speed across the storm sky!)
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: 0x2a244e,
    emissive: 0x3b1a7a,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.75
  });
  const bridgeGeo = new THREE.TorusGeometry(62, 7.5, 4, 64);
  bridgeGeo.rotateX(Math.PI / 2);
  bridgeGeo.scale(1.05, 0.08, 0.88);
  const skyBridge = new THREE.Mesh(bridgeGeo, bridgeMat);
  skyBridge.position.y = -8.5;
  scene.add(skyBridge);

  const convoy = createCarConvoy(scene, {
    carCount: 6,
    trackRadiusX: 65,
    trackRadiusZ: 54,
    wobbleAmp: 0,
    wobbleFreq: 1,
    heightFn: () => -8.0,
    baseSpeed: 32,
    accentColor: 0x52f7ff,
    hoverMode: true
  });

  // Expanding EMP Plasma Pulse Ring emitted when Kraken fires Bell Pulse near Sky-Bridge
  const empMat = new THREE.MeshBasicMaterial({ color: 0x52f7ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  const empRing = new THREE.Mesh(new THREE.RingGeometry(2.5, 4.0, 32), empMat);
  empRing.rotation.x = -Math.PI / 2;
  empRing.visible = false;
  scene.add(empRing);
  let empLife = 0;

  let simTime = 0;
  let superPulseTimer = 0;
  let flashTimer = 1.5;
  let grappledCarId = -1;
  let grappleTimer = 0;
  const dummy = new THREE.Object3D();
  const _anchor = new THREE.Vector3();
  const _goal = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _vTmp = new THREE.Vector3();

  function update(dt, params, targetOverride, driveInput = null) {
    const pulseRate = params.pulseRate ?? 1.4;
    const tentDrag = params.tentDrag ?? 1.0;
    const speedMult = params.speed ?? 1.0;
    if (superPulseTimer > 0) superPulseTimer = Math.max(0, superPulseTimer - dt);
    simTime += dt;

    convoy.update(dt, driveInput);

    // Bob crystals
    for (const cr of crystals) {
      cr.mesh.position.y = cr.baseY + Math.sin(simTime * 0.8 + cr.bobPhase) * 2.2;
      cr.mesh.rotation.y += dt * 0.25;
    }

    // Periodic lightning illumination
    flashTimer -= dt;
    if (flashTimer <= 0) {
      lightning.intensity = 9.0;
      lightning.position.set((rng() - 0.5) * 160, 45, (rng() - 0.5) * 160);
      flashTimer = 2.6 + rng() * 4.5;
    } else {
      lightning.intensity *= Math.max(0, 1 - dt * 8.0);
    }

    for (let ki = 0; ki < krakens.length; ki++) {
      const k = krakens[ki];
      k.pulsePhase += dt * pulseRate * (superPulseTimer > 0 ? 1.85 : 1.0);
      const rawSin = Math.sin(k.pulsePhase);
      const jetBurst = Math.max(0, rawSin) ** 2.2;
      const bellXZ = 1.0 - 0.22 * Math.sin(k.pulsePhase) + 0.12 * Math.cos(k.pulsePhase * 2);
      const bellY = 1.0 + 0.26 * Math.sin(k.pulsePhase);
      k.bellMesh.scale.set(bellXZ, bellY, bellXZ);
      k.coreMesh.scale.setScalar(0.85 + jetBurst * 0.55);
      k.coreMesh.rotation.y += dt * (1.2 + jetBurst * 3.0);

      const prey = convoy.pickClosestCar(k.pos);
      if (ki === 0) {
        if (targetOverride) {
          _goal.set(targetOverride.x, Math.max(-2, targetOverride.y + 12), targetOverride.z);
        } else if (grappledCarId >= 0) {
          // Hoist grappled hover-racer high into the storm sky before slamming it!
          _goal.set(k.pos.x * 0.8, 26, k.pos.z * 0.8);
        } else if (prey) {
          _goal.set(prey.pos.x + prey.vel.x * 0.45, prey.pos.y + 12.0, prey.pos.z + prey.vel.z * 0.45);
        } else {
          _goal.set(Math.cos(simTime * 0.28) * 52, 8, Math.sin(simTime * 0.28) * 52);
        }
      } else {
        const altPrey = prey || convoy.cars[2];
        _goal.set(altPrey.pos.x, altPrey.pos.y + 14.0, altPrey.pos.z);
      }

      _dir.subVectors(_goal, k.pos);
      const dLen = _dir.length();
      if (dLen > 0.1) _dir.divideScalar(dLen);

      const thrust = (12.0 + jetBurst * 42.0 * (superPulseTimer > 0 ? 1.5 : 1.0)) * speedMult;
      k.vel.addScaledVector(_dir, thrust * dt);
      k.vel.y += (jetBurst * 8.0 - 2.4) * dt;
      k.vel.multiplyScalar(Math.max(0, 1 - dt * 1.55));
      k.pos.addScaledVector(k.vel, dt);
      k.pos.y = THREE.MathUtils.clamp(k.pos.y, -4, 38);

      k.group.position.copy(k.pos);
      const tiltX = THREE.MathUtils.clamp(k.vel.z * 0.025, -0.45, 0.45);
      const tiltZ = THREE.MathUtils.clamp(-k.vel.x * 0.025, -0.45, 0.45);
      k.group.rotation.set(tiltX, simTime * 0.25 + ki, tiltZ);

      // EMP Bell-Pulse slows hover-racers directly below the Kraken!
      if (jetBurst > 0.72 && ki === 0 && empLife <= 0) {
        empRing.position.set(k.pos.x, -7.2, k.pos.z);
        empRing.scale.setScalar(1.0);
        empRing.visible = true;
        empLife = 0.85;
        for (const c of convoy.cars) {
          if (c.phase === "racing" && Math.hypot(c.pos.x - k.pos.x, c.pos.z - k.pos.z) < 28) {
            convoy.applySlow(c, 0.22, 2.5, 18, null, "EMP PULSE");
          }
        }
      }

      // Tentacle Grapple & Verlet Solver
      const segLen = 1.95 * k.scale;
      let instIdx = 0;
      const activeGrappleCar = (ki === 0 && grappledCarId >= 0) ? convoy.cars[grappledCarId] : null;
      if (ki === 0 && activeGrappleCar && activeGrappleCar.phase === "grabbed") {
        grappleTimer -= dt;
        activeGrappleCar.pos.lerp(new THREE.Vector3(k.pos.x, k.pos.y - 14.0, k.pos.z), Math.min(1, dt * 4.5));
        activeGrappleCar.group.rotation.set(simTime * 2.1, simTime * 1.4, 0.4);
        if (grappleTimer <= 0) {
          convoy.wreckCar(activeGrappleCar, new THREE.Vector3(k.vel.x, -26, k.vel.z));
          grappledCarId = -1;
        }
      } else if (ki === 0) {
        grappledCarId = -1;
      }

      for (let ti = 0; ti < TENTACLES; ti++) {
        const tent = k.tents[ti];
        const a = tent.angle + k.group.rotation.y;
        const rMount = 4.2 * k.scale * bellXZ;
        _anchor.set(
          k.pos.x + Math.cos(a) * rMount,
          k.pos.y - 0.4 * k.scale,
          k.pos.z + Math.sin(a) * rMount
        );
        tent.pts[0].copy(_anchor);
        tent.prevPts[0].copy(_anchor);

        for (let s = 1; s < SEG_PER_TENT; s++) {
          const p = tent.pts[s];
          const pp = tent.prevPts[s];
          _vTmp.subVectors(p, pp).multiplyScalar(Math.max(0.76, 0.96 - 0.08 * tentDrag * dt * 60));
          pp.copy(p);
          p.add(_vTmp);
          p.y -= 9.5 * dt * dt * 60 * 0.045;
          const wave = Math.sin(k.pulsePhase * 1.2 - s * 0.42 + ti * 0.7) * 0.14 * (1 + jetBurst);
          p.x += Math.cos(a) * wave;
          p.z += Math.sin(a) * wave;
        }

        // Pin tentacle tips 0..2 directly onto grappled hover-racer!
        if (activeGrappleCar && ti < 3) {
          tent.pts[SEG_PER_TENT - 1].copy(activeGrappleCar.pos);
        }

        for (let iter = 0; iter < 3; iter++) {
          for (let s = 1; s < SEG_PER_TENT; s++) {
            const p = tent.pts[s];
            const prev = tent.pts[s - 1];
            _vTmp.subVectors(p, prev);
            const len = _vTmp.length() || 0.001;
            _vTmp.multiplyScalar((len - segLen) / len);
            if (s === 1) {
              p.sub(_vTmp);
            } else {
              p.addScaledVector(_vTmp, -0.5);
              prev.addScaledVector(_vTmp, 0.5);
            }
          }
        }

        // Check tentacle tip snare against racing hover-cars!
        const tip = tent.pts[SEG_PER_TENT - 1];
        for (const c of convoy.cars) {
          if (c.phase !== "racing") continue;
          const dTip = tip.distanceTo(c.pos);
          if (ki === 0 && grappledCarId < 0 && dTip < 7.5 && c.slowTimer > 0) {
            c.phase = "grabbed";
            grappledCarId = c.id;
            grappleTimer = 2.6;
          } else if (dTip < 11.0) {
            convoy.applySlow(c, 0.18, 2.2, 22 * dt, null, "TENTACLE SNARE");
          }
        }

        for (let s = 1; s < SEG_PER_TENT; s++) {
          const taper = 1.0 - (s / SEG_PER_TENT) * 0.58;
          setChainSegmentMatrix(k.tentInst, instIdx++, tent.pts[s - 1], tent.pts[s], taper);
        }
        dummy.position.copy(tip);
        dummy.lookAt(tent.pts[SEG_PER_TENT - 2]);
        dummy.rotateX(-Math.PI / 2);
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        k.tipInst.setMatrixAt(ti, dummy.matrix);
      }
      k.tentInst.instanceMatrix.needsUpdate = true;
      k.tipInst.instanceMatrix.needsUpdate = true;
    }

    if (empLife > 0) {
      empLife -= dt;
      const p = 1 - empLife / 0.85;
      empRing.scale.setScalar(1.0 + p * 8.5);
      empMat.opacity = Math.max(0, (1 - p) * 0.82);
      if (empLife <= 0) empRing.visible = false;
    }

    sky.material.uniforms.uTime.value = simTime;
    const titan = krakens[0];
    const stats = convoy.getStats();
    return {
      status: grappledCarId >= 0 ? `Tentacle Hoisting Car #${grappledCarId + 1}!` : empLife > 0.4 ? "EMP Bell Pulse Slow!" : "Stalking Sky-Bridge Racers",
      metrics: [
        ["Verlet Tentacles", `${KRAKEN_COUNT * TENTACLES} Continuous`],
        ["Slowed Racers", `${stats.slowedNow} (${stats.totalSlowHits} hits)`],
        ["Racers Wrecked", `${stats.totalWrecks}`],
        ["Grapple", grappledCarId >= 0 ? `Car #${grappledCarId + 1}` : "Scanning"]
      ],
      carSummaries: convoy.getCarSummaries(),
      focus: titan.pos.clone(),
      leadCar: convoy.cars[0],
      anchor: titan.pos.clone().add(new THREE.Vector3(38, 14, 38))
    };
  }

  return {
    meta: {
      id: "kraken",
      name: "4 · Plasma Storm-Kraken",
      subtitle: "Pulsing Bell Dome + 16 Continuous Verlet Tentacles",
      environmentName: "Gas-Giant Ion Cloudscape & Sky-Bridge",
      howItWorks: "Pulses EMP rings across the sky-bridge (22% speed), then latches 3 Verlet tentacles onto a slowed hover-racer to hoist & slam it.",
      actionLabel: "Super-Plasma Jet Burst",
      controls: [
        { key: "speed", label: "Thrust Power", min: 0.3, max: 2.0, step: 0.05, default: 1.0, unit: "x" },
        { key: "pulseRate", label: "Bell Pulse Cadence", min: 0.6, max: 3.0, step: 0.1, default: 1.4, unit: "Hz" },
        { key: "tentDrag", label: "Tentacle Fluid Drag", min: 0.4, max: 2.0, step: 0.05, default: 1.0, unit: "x" }
      ],
      defaultCamera: { offset: new THREE.Vector3(42, 16, 42), lookOffset: new THREE.Vector3(0, -4, 0) }
    },
    scene,
    heightAt: () => -40,
    update,
    onTriggerAction: () => { superPulseTimer = 2.6; },
    getSamplePoints: () => krakens.map(k => k.pos),
    dispose: () => {
      cloudDeck.geometry.dispose();
      cloudDeck.material.dispose();
    }
  };
}
