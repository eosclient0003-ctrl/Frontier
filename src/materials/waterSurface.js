import * as THREE from 'three';
import { UNDERWATER_COMMON_GLSL } from '../shaders/underwaterCommon.js';
import { WATER_SURFACE_Y } from '../world/sdfWorld.js';

/**
 * Create the Ocean Surface Underside (Snell's Window + TIR + Gerstner swells)
 * and the Surrounding Deep-Ocean Water Column Dome.
 */
export function createWaterSurfaceAndDome(sharedUniforms) {
  const group = new THREE.Group();

  // 1. Surrounding Deep-Ocean Water Column Sky/Abyss Dome
  const domeGeo = new THREE.SphereGeometry(1200, 48, 32);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      ...sharedUniforms
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz - cameraPosition);
        // Keep dome centered around camera XZ
        vec3 centered = position + vec3(cameraPosition.x, 0.0, cameraPosition.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(centered, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldDir;
      ${UNDERWATER_COMMON_GLSL}

      void main() {
        vec3 dir = normalize(vWorldDir);
        float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

        // Depth-aware ambient water gradient: abyssal indigo-navy below -> luminous turquoise-cyan above
        float camDepth = max(uSurfaceY - cameraPosition.y, 0.0);
        vec3 depthAtten = exp(-vec3(0.08, 0.022, 0.014) * camDepth * 0.45 / max(uWaterClarity, 0.35));

        vec3 abyssColor = vec3(0.003, 0.022, 0.048);
        vec3 midWater   = vec3(0.012, 0.135, 0.225);
        vec3 upperCyan  = vec3(0.065, 0.440, 0.530);

        vec3 col = mix(abyssColor, midWater, smoothstep(0.18, 0.54, up));
        col = mix(col, upperCyan, smoothstep(0.52, 0.94, up));
        col *= mix(vec3(0.45, 0.75, 0.88), vec3(1.0), depthAtten);

        // Forward Mie scattering halo toward the refracted sun
        float mu = max(dot(dir, uSunDir), 0.0);
        col += vec3(0.10, 0.36, 0.42) * pow(mu, 5.0) * depthAtten * 0.85;

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  domeMesh.frustumCulled = false;
  domeMesh.renderOrder = -10;
  group.add(domeMesh);

  // 2. Ocean Surface Underside Mesh at y = WATER_SURFACE_Y (+22m)
  // Viewed from below: crisp Snell's Window (~48.6° critical angle) + Total Internal Reflection mirror
  const surfGeo = new THREE.PlaneGeometry(1500, 1500, 200, 200);
  surfGeo.rotateX(Math.PI / 2); // Normals point DOWN (-Y) toward the underwater viewer!

  const surfMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: false,
    uniforms: {
      ...sharedUniforms
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vSurfaceNormal;
      ${UNDERWATER_COMMON_GLSL}

      // Multi-directional Gerstner-like swell height & analytical slope
      vec3 evalWave(vec2 xz, float t) {
        float h = 0.0;
        vec2 grad = vec2(0.0);

        vec2 d1 = normalize(vec2(0.82, -0.57));
        float p1 = dot(xz, d1) * 0.19 + t * 1.15;
        h += sin(p1) * 0.48;
        grad += d1 * cos(p1) * 0.48 * 0.19;

        vec2 d2 = normalize(vec2(-0.45, -0.89));
        float p2 = dot(xz, d2) * 0.34 + t * 1.52;
        h += sin(p2) * 0.24;
        grad += d2 * cos(p2) * 0.24 * 0.34;

        vec2 d3 = normalize(vec2(0.31, 0.95));
        float p3 = dot(xz, d3) * 0.68 - t * 2.05;
        h += sin(p3) * 0.11;
        grad += d3 * cos(p3) * 0.11 * 0.68;

        return vec3(h, grad.x, grad.y);
      }

      void main() {
        vec3 pos = position;
        pos.x += cameraPosition.x;
        pos.z += cameraPosition.z;

        vec3 w = evalWave(pos.xz, uTime * max(uCurrentStrength, 0.35));
        pos.y = uSurfaceY + w.x;

        vec4 wp = vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        // Downward-pointing normal perturbed by wave slope
        vSurfaceNormal = normalize(vec3(w.y, -1.0, w.z));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vSurfaceNormal;
      ${UNDERWATER_COMMON_GLSL}

      void main() {
        // High-frequency capillary ripples on water underside
        vec2 uv = vWorldPos.xz;
        float t = uTime;
        float r1 = vnoise3(vec3(uv * 1.35, t * 0.85));
        float r2 = vnoise3(vec3(uv * 3.10 + 11.4, -t * 1.25));
        vec2 rippleSlope = vec2(
          vnoise3(vec3(uv * 2.4 + vec2(0.08, 0.0), t * 1.1)) - vnoise3(vec3(uv * 2.4 - vec2(0.08, 0.0), t * 1.1)),
          vnoise3(vec3(uv * 2.4 + vec2(0.0, 0.08), t * 1.1)) - vnoise3(vec3(uv * 2.4 - vec2(0.0, 0.08), t * 1.1))
        ) * 1.65;

        // N points DOWN into the water column
        vec3 N = normalize(vSurfaceNormal + vec3(rippleSlope.x, 0.0, rippleSlope.y) * 0.28);
        vec3 I = normalize(vWorldPos - cameraPosition); // Ray from underwater camera UP to surface

        // Snell's Law from water (n1 = 1.333) into air (n2 = 1.0): eta = 1.333
        // Critical angle sin(theta_c) = 1/1.333 => cos(theta_c) = 0.6614
        vec3 refracted = refract(I, N, 1.333);
        float cosTheta = clamp(dot(-I, N), 0.0, 1.0);

        // Fresnel reflectance for internal water->air interface (climbs to 1.0 at TIR!)
        float tirFactor = length(refracted) < 0.001 ? 1.0 : 0.0;
        float fresnel = mix(pow(1.0 - smoothstep(0.64, 0.98, cosTheta), 2.8), 1.0, tirFactor);

        // Above-water sky & sun radiance seen through Snell's Window
        vec3 skyRay = length(refracted) > 0.001 ? normalize(refracted) : vec3(0.0, 1.0, 0.0);
        vec3 skyZenith = vec3(0.22, 0.68, 0.92);
        vec3 skyHorizon = vec3(0.68, 0.92, 0.98);
        vec3 skyColor = mix(skyHorizon, skyZenith, clamp(skyRay.y, 0.0, 1.0)) * 1.45;

        // Bright wobbling sun disc + corona refracted through surface ripples
        float sunDot = max(dot(skyRay, uSunDir), 0.0);
        float sunDisc = smoothstep(0.9965, 0.9996, sunDot) * 14.0;
        float sunGlitter = pow(sunDot, 48.0) * 3.4 + pow(sunDot, 8.0) * 0.85;
        vec3 transmittedSky = skyColor + uSunColor * (sunDisc + sunGlitter);

        // Total Internal Reflection (liquid mercury-cyan mirror of the seabed & kelp forest below!)
        vec3 reflDir = reflect(I, N);
        float reflCaustic = causticNet(uv * 0.62 + reflDir.xz * 4.5, t * 0.92);
        vec3 seabedBounce = mix(vec3(0.012, 0.11, 0.20), vec3(0.11, 0.48, 0.58), clamp(-reflDir.y, 0.0, 1.0));
        vec3 tirMirror = seabedBounce + vec3(0.22, 0.58, 0.68) * reflCaustic * 0.62;

        // Shimmering white-cyan capillary wave-facet glints
        float specFacet = pow(max(dot(reflect(I, N), normalize(vec3(uSunDir.x, -0.35, uSunDir.z))), 0.0), 24.0) * 0.85;
        float crestFoam = smoothstep(0.66, 0.92, r1 * 0.6 + r2 * 0.4) * 0.28;

        vec3 surfaceColor = mix(transmittedSky, tirMirror, fresnel)
                          + vec3(0.65, 0.94, 1.0) * (crestFoam + specFacet * fresnel);

        // Attenuate through water column from surface to camera
        surfaceColor = applyUnderwaterOptics(surfaceColor, vWorldPos, cameraPosition);

        gl_FragColor = vec4(surfaceColor, 1.0);
      }
    `
  });

  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  surfMesh.frustumCulled = false;
  group.add(surfMesh);

  return { group, surfMesh, domeMesh, WATER_SURFACE_Y };
}
