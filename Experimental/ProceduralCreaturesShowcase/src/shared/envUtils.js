import * as THREE from "three";

export function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural forged metal armor textures (albedo, bump, roughness) for mecha-creature plating.
 * Safe in headless Node (returns null textures when document is unavailable).
 */
export function buildForgedArmorTextures(tintHex = "#8a929b", seamHex = "#24282e") {
  if (typeof document === "undefined") {
    return { colorTex: null, bumpTex: null, roughTex: null };
  }
  const size = 256;
  const cCan = document.createElement("canvas");
  const bCan = document.createElement("canvas");
  const rCan = document.createElement("canvas");
  cCan.width = bCan.width = rCan.width = size;
  cCan.height = bCan.height = rCan.height = size;
  const cCtx = cCan.getContext("2d");
  const bCtx = bCan.getContext("2d");
  const rCtx = rCan.getContext("2d");

  cCtx.fillStyle = tintHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#6e6e6e";
  rCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(77123);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size, y = rand() * size;
    const len = 10 + rand() * 44;
    const a = (rand() - 0.5) * 0.9;
    cCtx.strokeStyle = `rgba(255,255,255,${0.06 + rand() * 0.14})`;
    cCtx.lineWidth = 0.8 + rand() * 1.2;
    cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); cCtx.stroke();

    bCtx.strokeStyle = `rgba(220,220,220,${0.12 + rand() * 0.18})`;
    bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); bCtx.stroke();

    rCtx.strokeStyle = `rgba(40,40,40,0.28)`;
    rCtx.beginPath(); rCtx.moveTo(x, y); rCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); rCtx.stroke();
  }

  // Panel seams + rivets
  cCtx.strokeStyle = seamHex;
  cCtx.lineWidth = 3;
  bCtx.strokeStyle = "#1a1a1a";
  bCtx.lineWidth = 3;
  for (let p = 32; p < size; p += 64) {
    cCtx.strokeRect(4, p, size - 8, 56);
    bCtx.strokeRect(4, p, size - 8, 56);
    for (let rx = 14; rx < size - 8; rx += 28) {
      cCtx.fillStyle = "#cfd7e0";
      cCtx.beginPath(); cCtx.arc(rx, p + 7, 2.2, 0, Math.PI * 2); cCtx.fill();
      bCtx.fillStyle = "#ffffff";
      bCtx.beginPath(); bCtx.arc(rx, p + 7, 2.4, 0, Math.PI * 2); bCtx.fill();
    }
  }

  const colorTex = new THREE.CanvasTexture(cCan);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
  const bumpTex = new THREE.CanvasTexture(bCan);
  bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
  const roughTex = new THREE.CanvasTexture(rCan);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  return { colorTex, bumpTex, roughTex };
}

/**
 * Connect consecutive 3D chain points with overlapping oriented segments (continuous tentacles/tails!).
 */
const _cMid = new THREE.Vector3();
const _cDir = new THREE.Vector3();
const _cUp = new THREE.Vector3(0, 1, 0);
const _cQuat = new THREE.Quaternion();
const _cScale = new THREE.Vector3();
const _cMat = new THREE.Matrix4();
export function setChainSegmentMatrix(instMesh, idx, pA, pB, radiusXZ, overlapScale = 1.28) {
  _cMid.addVectors(pA, pB).multiplyScalar(0.5);
  _cDir.subVectors(pB, pA);
  const len = Math.max(0.05, _cDir.length());
  _cDir.divideScalar(len);
  _cQuat.setFromUnitVectors(_cUp, _cDir);
  _cScale.set(radiusXZ, len * overlapScale, radiusXZ);
  _cMat.compose(_cMid, _cQuat, _cScale);
  instMesh.setMatrixAt(idx, _cMat);
}

/**
 * Analytic 2-bone IK solver in world space.
 * Computes elbow/knee joint position given root, target, bone lengths L1, L2, and a pole hint vector.
 */
const _ikDir = new THREE.Vector3();
const _ikSide = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
export function solve2BoneIK(root, target, L1, L2, poleDir, outJoint, outEnd) {
  _ikDir.subVectors(target, root);
  let dist = _ikDir.length();
  const maxReach = (L1 + L2) * 0.992;
  const minReach = Math.max(0.15, Math.abs(L1 - L2) + 0.08);
  if (dist < 1e-5) {
    _ikDir.set(0, -1, 0);
    dist = minReach;
  } else {
    _ikDir.divideScalar(dist);
  }
  const clampedDist = Math.max(minReach, Math.min(maxReach, dist));
  outEnd.copy(root).addScaledVector(_ikDir, clampedDist);

  // Orthonormalize poleDir relative to _ikDir
  _ikPole.copy(poleDir).addScaledVector(_ikDir, -poleDir.dot(_ikDir));
  if (_ikPole.lengthSq() < 1e-5) {
    _ikSide.set(0, 1, 0);
    if (Math.abs(_ikDir.y) > 0.9) _ikSide.set(1, 0, 0);
    _ikPole.crossVectors(_ikSide, _ikDir);
  }
  _ikPole.normalize();

  const cosA = THREE.MathUtils.clamp(
    (L1 * L1 + clampedDist * clampedDist - L2 * L2) / (2 * L1 * clampedDist),
    -1,
    1
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  outJoint
    .copy(root)
    .addScaledVector(_ikDir, L1 * cosA)
    .addScaledVector(_ikPole, L1 * sinA);
}

/**
 * Position & orient a cylinder/box strut mesh (aligned along +Y in local space, length 1) between pA and pB.
 */
const _segMid = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _segQuat = new THREE.Quaternion();
const _segScale = new THREE.Vector3();
const _segMat = new THREE.Matrix4();
export function setBoneInstanceMatrix(instMesh, idx, pA, pB, radiusX, radiusZ = radiusX) {
  _segMid.addVectors(pA, pB).multiplyScalar(0.5);
  _segDir.subVectors(pB, pA);
  const len = Math.max(0.02, _segDir.length());
  _segDir.divideScalar(len);
  _segQuat.setFromUnitVectors(_upY, _segDir);
  _segScale.set(radiusX, len, radiusZ);
  _segMat.compose(_segMid, _segQuat, _segScale);
  instMesh.setMatrixAt(idx, _segMat);
}

/**
 * Create procedural sky dome shader supporting sun glow, stratified clouds, stars, or underwater caustics.
 */
export function createSkyDome({
  zenith = 0x182538,
  mid = 0x456078,
  horizon = 0xd69f68,
  sunColor = 0xfff0c8,
  sunDir = new THREE.Vector3(0.55, 0.34, -0.76).normalize(),
  starIntensity = 0.0,
  cloudIntensity = 0.45,
  underwater = 0.0,
  radius = 1800
} = {}) {
  const geo = new THREE.SphereGeometry(radius, 36, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(zenith) },
      uMid: { value: new THREE.Color(mid) },
      uHorizon: { value: new THREE.Color(horizon) },
      uSunColor: { value: new THREE.Color(sunColor) },
      uSunDir: { value: sunDir.clone().normalize() },
      uStar: { value: starIntensity },
      uCloud: { value: cloudIntensity },
      uUnderwater: { value: underwater }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uStar;
      uniform float uCloud;
      uniform float uUnderwater;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        float up = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.34, up));
        col = mix(col, uZenith, smoothstep(0.28, 0.92, up));

        // Sun / moon glow
        float sunDot = max(0.0, dot(d, normalize(uSunDir)));
        col += uSunColor * (pow(sunDot, 10.0) * 0.35 + pow(sunDot, 160.0) * 0.95);

        // Stratified clouds
        if (uCloud > 0.01 && d.y > -0.05) {
          vec2 uv = d.xz / (max(0.14, abs(d.y) + 0.16)) * 1.4 + vec2(uTime * 0.012, uTime * 0.006);
          float c = fbm(uv);
          float band = smoothstep(0.42, 0.78, c) * smoothstep(-0.02, 0.25, d.y);
          vec3 cCol = mix(uMid * 0.72, uSunColor * 0.95, pow(sunDot, 3.0) * 0.7 + 0.2);
          col = mix(col, cCol, band * uCloud);
        }

        // Underwater surface shimmer
        if (uUnderwater > 0.01) {
          float rays = fbm(d.xz * 4.5 + vec2(uTime * 0.08, -uTime * 0.05));
          float surfaceGlow = smoothstep(0.32, 0.96, d.y);
          col += uSunColor * surfaceGlow * (0.25 + 0.45 * rays) * uUnderwater;
          col = mix(col, uHorizon * 0.42, smoothstep(0.1, -0.6, d.y));
        }

        // Stars
        if (uStar > 0.01 && d.y > 0.02) {
          vec2 suv = floor(d.xz / max(0.15, d.y + 0.25) * 140.0);
          float st = hash21(suv);
          if (st > 0.992) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 2.5 + st * 90.0);
            col += vec3(0.85, 0.93, 1.0) * twinkle * uStar * smoothstep(0.02, 0.35, d.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Create vertex-colored heightfield terrain mesh.
 */
export function buildTerrainMesh({
  size = 520,
  segments = 110,
  heightFn,
  colorFn,
  roughness = 0.9,
  metalness = 0.06
}) {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightFn(x, z);
    pos.setY(i, y);
    colorFn(x, y, z, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness,
    metalness
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
