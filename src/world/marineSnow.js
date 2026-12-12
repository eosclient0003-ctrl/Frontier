import * as THREE from 'three';
import { mulberry32 } from '../math/noise.js';

/**
 * Suspended Oceanic Marine Snow, Planktonic Organic Detritus & Micro-Silt Motes
 * Wraps seamlessly in a 3D volume around the camera so wherever you swim — open reef,
 * kelp cathedral, or submerged karst cave — fine backlit waterborne particulates give true depth & scale.
 * (Strictly abiotic/organic detritus & water particulates — zero marine animals.)
 */
export function createMarineSnow(sharedUniforms) {
  const count = 2600;
  const rng = mulberry32(884422);

  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3); // size, phase, driftSpeed

  const boxSize = 46.0;
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (rng() - 0.5) * boxSize;
    positions[i * 3 + 1] = (rng() - 0.5) * boxSize;
    positions[i * 3 + 2] = (rng() - 0.5) * boxSize;

    seeds[i * 3 + 0] = 0.55 + Math.pow(rng(), 2.2) * 1.9; // radius scale
    seeds[i * 3 + 1] = rng() * Math.PI * 2;               // phase
    seeds[i * 3 + 2] = 0.4 + rng() * 0.85;                // drift speed
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...sharedUniforms,
      uBoxSize: { value: boxSize },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uCurrentStrength;
      uniform float uBoxSize;
      uniform float uSurfaceY;
      uniform float uPixelRatio;

      varying float vAlpha;
      varying vec3 vWorldPos;

      void main() {
        float halfBox = uBoxSize * 0.5;
        float t = uTime * aSeed.z;

        // Gentle oceanic surge + slow settling drift
        vec3 drift = vec3(
          sin(t * 0.45 + aSeed.y) * 1.4 + uTime * 0.22 * uCurrentStrength,
          -uTime * 0.08 + cos(t * 0.52 + aSeed.y * 1.7) * 0.65,
          cos(t * 0.39 + aSeed.y * 0.9) * 1.4 - uTime * 0.16 * uCurrentStrength
        );

        // Wrap particle coordinates seamlessly around cameraPosition
        vec3 rel = mod(position + drift - cameraPosition + halfBox, uBoxSize) - halfBox;
        vec3 worldPos = cameraPosition + rel;

        // Hide particles above water surface
        float belowSurf = smoothstep(uSurfaceY - 0.3, uSurfaceY - 1.5, worldPos.y);

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        float dist = -mvPos.z;

        // Fade near lens & far edge of wrap box
        float nearFade = smoothstep(0.8, 3.2, dist);
        float farFade = 1.0 - smoothstep(halfBox * 0.65, halfBox * 0.98, length(rel));

        vAlpha = nearFade * farFade * belowSurf * 0.52;
        vWorldPos = worldPos;

        gl_PointSize = clamp((16.0 * aSeed.x * uPixelRatio) / max(dist, 0.6), 1.2, 6.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uSurfaceY;
      uniform float uWaterClarity;
      varying float vAlpha;
      varying vec3 vWorldPos;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        if (r2 > 0.25) discard;

        // Soft out-of-focus bokeh disc
        float soft = exp(-r2 * 13.0);

        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        // Mie forward-scattering glint when looking toward the sun shafts!
        float forwardScatter = 0.35 + 1.45 * pow(max(dot(viewDir, uSunDir), 0.0), 4.0);

        float depth = max(uSurfaceY - vWorldPos.y, 0.5);
        vec3 sunAtten = exp(-vec3(0.075, 0.020, 0.013) * depth * 0.5 / max(uWaterClarity, 0.35));

        vec3 col = vec3(0.45, 0.82, 0.92) * sunAtten * forwardScatter;
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    setPixelRatio(dpr) {
      mat.uniforms.uPixelRatio.value = dpr;
    }
  };
}
