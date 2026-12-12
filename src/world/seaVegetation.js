import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, clamp, smoothstep } from '../math/noise.js';
import { raycastSDF, getActiveMaze, WATER_SURFACE_Y } from './sdfWorld.js';
import { createFloraCoralMaterial } from '../materials/floraCoralMaterial.js';

/**
 * Helper to attach custom `color`, `aSway`, and `aOcc` vertex attributes onto any BufferGeometry
 */
function decorateGeometry(geo, evalVertexFn) {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.computeVertexNormals();
  if (nonIndexed.attributes.uv) nonIndexed.deleteAttribute('uv');

  const pos = nonIndexed.attributes.position;
  const norm = nonIndexed.attributes.normal;
  const count = pos.count;

  const colors = new Float32Array(count * 3);
  const sways = new Float32Array(count * 3);
  const occs = new Float32Array(count);

  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    tmpV.fromBufferAttribute(pos, i);
    tmpN.fromBufferAttribute(norm, i);
    const res = evalVertexFn(tmpV, tmpN, i);
    colors[i * 3 + 0] = res.r;
    colors[i * 3 + 1] = res.g;
    colors[i * 3 + 2] = res.b;
    sways[i * 3 + 0] = res.swayH;
    sways[i * 3 + 1] = res.stiff;
    sways[i * 3 + 2] = res.phase;
    occs[i] = res.occ;
  }

  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  nonIndexed.setAttribute('aSway', new THREE.BufferAttribute(sways, 3));
  nonIndexed.setAttribute('aOcc', new THREE.BufferAttribute(occs, 1));
  return nonIndexed;
}

/**
 * Reference-Matched Giant Kelp (Macrocystis pyrifera) Multi-Stipe Bundle!
 *
 * Verified directly against User Reference Image #1 (`155cac27c3d2f8e2610097f6b1883862.jpg`):
 * 1. Multi-stipe cluster: 2-3 slender dark olive-brown stipes rising side-by-side from one holdfast.
 * 2. Pneumatocysts (tear-drop gas bladders) at the base of each blade pulling the fronds UPWARD!
 * 3. LONG, WAVY, BUOYANT UPWARD-POINTING BLADES:
 *    - Instead of drooping downward like palm fronds, each 2.6m–4.4m strap-like blade rises steeply
 *      upward (~55°–78° above horizontal, hugging the vertical column and streaming toward the surface light!),
 *      with pronounced S-wave longitudinal undulation and ruffled corrugated margins!
 * 4. Dense sunlit golden-amber crown canopy streaming near the top of the column.
 */
function buildGiantKelpBundleGeometry(seed, totalHeight = 18.0) {
  const rng = mulberry32(seed);
  const parts = [];

  // 2 slender intertwined vertical stipes per holdfast cluster (matching the multi-stem columns in Ref #1!)
  const stipeCount = 2;

  for (let s = 0; s < stipeCount; s++) {
    const stipeH = totalHeight * (s === 0 ? 1.0 : 0.88 + rng() * 0.10);
    const baseOffX = (s === 0 ? -1 : 1) * (0.12 + rng() * 0.08);
    const baseOffZ = (rng() - 0.5) * 0.16;
    const stipeSeed = seed + s * 37.7;

    // 1. Slender dark olive-brown flexible stipe
    const stipeSegs = 24;
    const stipeGeo = new THREE.CylinderGeometry(0.026, 0.052, stipeH, 5, stipeSegs, false);
    stipeGeo.translate(0, stipeH * 0.5, 0);

    const sPos = stipeGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const y = sPos.getY(i);
      const frac = clamp(y / stipeH, 0, 1);
      const ox = baseOffX + Math.sin(y * 0.55 + stipeSeed) * 0.22 * frac;
      const oz = baseOffZ + Math.cos(y * 0.48 + stipeSeed * 1.3) * 0.22 * frac;
      sPos.setX(i, sPos.getX(i) + ox);
      sPos.setZ(i, sPos.getZ(i) + oz);
    }

    parts.push(
      decorateGeometry(stipeGeo, (v) => {
        const h = clamp(v.y / totalHeight, 0, 1);
        return {
          r: 0.14 + 0.18 * h,
          g: 0.22 + 0.24 * h,
          b: 0.04 + 0.04 * h,
          swayH: h * 1.30,
          stiff: 0.20,
          phase: s * 0.7,
          occ: 0.30 + 0.70 * h
        };
      })
    );

    // 2. Buoyant, Long, Wavy Upward-Pointing Kelp Blades + Pneumatocyst Gas Bladders!
    const bladeCount = Math.floor(stipeH * 2.15);
    for (let b = 0; b < bladeCount; b++) {
      const t = (b + 0.5) / bladeCount; // 0 = holdfast base, 1 = sunlit surface canopy
      const attachY = t * stipeH * 0.96 + 0.35;
      const azimuth = b * 2.39996 + s * 1.57 + rng() * 0.42;

      const stipeX = baseOffX + Math.sin(attachY * 0.55 + stipeSeed) * 0.22 * t;
      const stipeZ = baseOffZ + Math.cos(attachY * 0.48 + stipeSeed * 1.3) * 0.22 * t;

      // Small buoyant pneumatocyst gas bulb right where the blade joins the stipe!
      if (b % 2 === 0) {
        const bulb = new THREE.SphereGeometry(0.048, 5, 4);
        bulb.scale(0.85, 1.45, 0.85);
        bulb.translate(
          stipeX + Math.cos(azimuth) * 0.055,
          attachY + 0.05,
          stipeZ + Math.sin(azimuth) * 0.055
        );
        parts.push(
          decorateGeometry(bulb, (v) => {
            const h = clamp(v.y / totalHeight, 0, 1);
            return {
              r: 0.34 + 0.38 * t,
              g: 0.44 + 0.34 * t,
              b: 0.06 + 0.05 * t,
              swayH: h * 1.32,
              stiff: 0.18,
              phase: s * 0.7,
              occ: 0.55 + 0.45 * h
            };
          })
        );
      }

      // Long strap-like wavy blade: 2.5m to 4.3m long!
      const bladeLen = (2.45 + rng() * 1.85) * (0.68 + 0.48 * Math.sin(Math.pow(t, 0.8) * Math.PI * 0.92));
      const bladeWidth = 0.28 + rng() * 0.16;

      // Build blade along +Y (pointing UPWARD!) with 11 vertical segments x 3 width segments for smooth S-waves!
      const bGeo = new THREE.PlaneGeometry(bladeWidth, bladeLen, 3, 11);
      bGeo.translate(0, bladeLen * 0.5, 0);

      // Outward tilt from vertical stipe: only ~14° to 34° from straight UP so blades stream buoyantly UPWARD!
      // Near the top canopy (t > 0.82), blades fan slightly wider as they reach the water surface.
      const tiltFromVertical = (0.24 + rng() * 0.30) + smoothstep(0.80, 1.0, t) * 0.38;
      const waveFreq = 7.5 + rng() * 4.5;
      const wavePhase = rng() * Math.PI * 2;
      const twistRate = (rng() - 0.5) * 1.15;

      const bp = bGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const lx = bp.getX(i); // across blade width [-bladeWidth/2 .. +bladeWidth/2]
        const ly = bp.getY(i); // distance along blade from base [0 .. bladeLen]
        const u = clamp(ly / bladeLen, 0, 1); // 0 = pneumatic base, 1 = pointed tip
        const edge = Math.abs(lx) / (bladeWidth * 0.5);

        // Elongated strap-lanceolate silhouette: narrow petiole base -> full strap middle -> long tapered ribbon tip
        const widthProfile = Math.pow(Math.sin(Math.pow(u, 0.62) * Math.PI), 0.72);
        const wScaled = lx * (0.12 + 0.95 * widthProfile);

        // Natural helical ribbon twist along the upward-streaming blade
        const twist = u * twistRate;
        const cosT = Math.cos(twist);
        const sinT = Math.sin(twist);

        // 1) Large S-curve body wave climbing the length of the frond
        const bodyWave = Math.sin(u * waveFreq + wavePhase) * 0.20 * Math.pow(u, 0.75);
        // 2) Fine corrugated / ruffled bullate edge ripples (classic Macrocystis ruffled margins!)
        const edgeRuffle = Math.sin(u * 21.0 + b * 1.9 + (lx > 0 ? 0.0 : 1.6)) * 0.068 * edge * widthProfile;

        // Buoyant upward trajectory: rises strongly in Y while gently arcing outward in +Z
        const localUpY = ly * Math.cos(tiltFromVertical) + Math.sin(u * 2.4) * 0.14;
        const localOutZ = 0.07 + ly * Math.sin(tiltFromVertical) + bodyWave + edgeRuffle * cosT;
        const localSideX = wScaled * cosT - edgeRuffle * sinT;

        bp.setXYZ(i, localSideX, localUpY, localOutZ);
      }

      bGeo.rotateY(azimuth);
      bGeo.translate(stipeX, attachY, stipeZ);

      // Deep emerald-olive in lower depths -> glowing translucent chartreuse & golden-amber toward sunlit crown!
      const sunGold = smoothstep(0.18, 0.92, t);
      const hueVar = (rng() - 0.5) * 0.08;

      parts.push(
        decorateGeometry(bGeo, (v) => {
          // Clamp vertex top gently below surface if very tall
          const h = clamp(v.y / totalHeight, 0, 1.15);
          const bladeTipGlow = smoothstep(attachY, attachY + bladeLen, v.y) * 0.14;
          return {
            r: clamp(0.18 + 0.54 * sunGold + bladeTipGlow + hueVar, 0.07, 0.96),
            g: clamp(0.36 + 0.42 * sunGold + bladeTipGlow * 0.8 + hueVar * 0.6, 0.14, 0.96),
            b: clamp(0.05 + 0.06 * sunGold, 0.02, 0.22),
            swayH: h * 1.38,
            stiff: 0.10, // Supple buoyant sway in the ocean current!
            phase: b * 0.23 + s * 0.9,
            occ: clamp(0.34 + 0.66 * clamp(h, 0, 1), 0.20, 1.0)
          };
        })
      );
    }
  }

  return mergeGeometries(parts, false);
}

/**
 * Populate Towering Buoyant Giant Kelp Forests across the 2X-LONG Multi-Entrance Racing Labyrinth!
 */
export function populateKelpForest(scene, sharedUniforms, seed = 20261209) {
  const rng = mulberry32((seed ^ 0x517cc1b7) >>> 0);
  const maze = getActiveMaze();
  const kelpGroup = new THREE.Group();

  const kelpBotanical = createFloraCoralMaterial(sharedUniforms, {
    roughness: 0.44,
    translucency: 0.88,
    doubleSided: true,
    bumpScale: 0.10,
    bumpFreq: 9.5,
    cacheKey: 'botanical-kelp-upward-v2'
  });

  const kelpGeos = [
    buildGiantKelpBundleGeometry(101 + (seed & 255), 18.5),
    buildGiantKelpBundleGeometry(202 + (seed & 255), 15.0)
  ];

  const buckets = [[], []];
  const upVec = new THREE.Vector3(0, 1, 0);

  function tryPlaceKelpColumn(x, z, maxYCheck = 18.5, minClearanceFromCenter = 0.0, centerRef = null) {
    if (centerRef && minClearanceFromCenter > 0) {
      if (Math.hypot(x - centerRef.x, z - centerRef.z) < minClearanceFromCenter) return false;
    }

    const hit = raycastSDF(x, maxYCheck, z, 0, -1, 0, 40.0);
    if (!hit.hit) return false;
    if (hit.ny < 0.40 || hit.skyOpen < 0.52) return false;
    if (hit.y > 11.5 || hit.y < -15.5) return false;

    const availableHeight = WATER_SURFACE_Y - 0.6 - hit.y;
    if (availableHeight < 6.5) return false;

    const variant = rng() < 0.5 ? 0 : 1;
    const baseH = variant === 0 ? 18.5 : 15.0;
    // Scale height so the upward-pointing terminal blades reach right up into the sunlit canopy!
    const sy = clamp((availableHeight * (0.80 + rng() * 0.20)) / (baseH + 2.2), 0.45, 1.55);
    const sxz = 0.92 + rng() * 0.45;

    const quat = new THREE.Quaternion().setFromAxisAngle(upVec, rng() * Math.PI * 2);
    const tint = 0.86 + rng() * 0.28;

    buckets[variant].push({
      x: hit.x,
      y: hit.y - 0.08,
      z: hit.z,
      quat,
      sx: sxz,
      sy,
      sz: sxz,
      cr: tint * (0.95 + rng() * 0.14),
      cg: tint * (0.96 + rng() * 0.12),
      cb: tint * 0.90
    });
    return true;
  }

  if (maze) {
    // 1. Giant Kelp Groves framing ALL 3 South Exterior Entrance Portals!
    for (const ep of maze.entrancePortals) {
      for (let i = 0; i < 42; i++) {
        const ang = rng() * Math.PI * 2;
        const r = 7.5 + Math.sqrt(rng()) * 28.0;
        const x = ep.x + Math.cos(ang) * r;
        const z = ep.z + 6.0 + Math.sin(ang) * r * 0.78;
        tryPlaceKelpColumn(x, z, 19.0, 6.8, ep);
      }
    }

    // 2. Towering Kelp Cathedral at the SINGLE North Exit Finish Drop-Off!
    for (let i = 0; i < 80; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 7.5 + Math.sqrt(rng()) * 36.0;
      const x = maze.exitExterior.x + Math.cos(ang) * r;
      const z = maze.exitExterior.z - 6.0 + Math.sin(ang) * r * 0.78;
      tryPlaceKelpColumn(x, z, 19.0, 6.8, maze.exitExterior);
    }

    // 3. Subterranean Cenote Skylight & Dead-End Spawn Cove Kelp Columns!
    // Shoots straight up from cavern floors & dead-end spawn coves through skylights toward Snell's Window!
    for (const sk of maze.skylights) {
      const countInSkylight = Math.min(8, Math.floor(sk.radius * 0.95));
      for (let i = 0; i < countInSkylight; i++) {
        const r = Math.sqrt(rng()) * (sk.radius * 0.80);
        const a = rng() * Math.PI * 2;
        const x = sk.x + Math.cos(a) * r;
        const z = sk.z + Math.sin(a) * r;
        tryPlaceKelpColumn(x, z, 18.5, 0.0, null);
      }
    }

    // 4. Upper Karst Plateau Canopy Kelp across the dynamic-length reef roof!
    const roofKelpCount = Math.min(260, Math.round(60 * (maze.lengthMultiplier || 2.0)));
    const roofSpanZ = (maze.massifHalfZ || 162.0) * 1.94;
    for (let i = 0; i < roofKelpCount; i++) {
      const x = (rng() - 0.5) * 160.0;
      const z = (rng() - 0.5) * roofSpanZ;
      tryPlaceKelpColumn(x, z, 19.5, 0.0, null);
    }
  }

  for (let v = 0; v < 2; v++) {
    const list = buckets[v];
    if (list.length === 0) continue;
    const mesh = new THREE.InstancedMesh(kelpGeos[v], kelpBotanical.material, list.length);
    mesh.customDepthMaterial = kelpBotanical.depthMaterial;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.quaternion.copy(it.quat);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setRGB(it.cr, it.cg, it.cb);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    kelpGroup.add(mesh);
  }

  scene.add(kelpGroup);

  return {
    group: kelpGroup,
    totalStrands: buckets[0].length + buckets[1].length,
    dispose() {
      scene.remove(kelpGroup);
      kelpGeos[0].dispose();
      kelpGeos[1].dispose();
      kelpBotanical.material.dispose();
      kelpBotanical.depthMaterial.dispose();
    }
  };
}
