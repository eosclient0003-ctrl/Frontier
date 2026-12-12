import * as THREE from 'three';
import { UNDERWATER_COMMON_GLSL } from '../shaders/underwaterCommon.js';

/** A lit, wet fish skin: tiny staggered scales, species-specific markings,
 * optically dark pupils, pearlescent grazing sheen, translucent-looking fin
 * edges, torch highlights and the SAME Beer–Lambert water as the reef. The
 * articulated tail and fin rays bend on the GPU per individual, even though
 * the schools share only a handful of instanced draw calls. */
export function createReefFishMaterial(sharedUniforms, species) {
  const speciesIndex = { anthias: 0, chromis: 1, butterfly: 2 }[species];
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.39,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  material.customProgramCacheKey = () => `reef-fish-${species}-v1`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uFishSpecies: { value: speciesIndex }
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        attribute float aFlex;
        attribute float aRegion;
        attribute float aPhase;
        attribute float aFlee;
        varying float vRegion;
        varying vec2 vFishUv;
        varying vec3 vFishWorldPos;
        varying vec3 vFishWorldNormal;
        ${UNDERWATER_COMMON_GLSL}
      `)
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        float beat = uTime * (3.3 + 3.3 * aFlee) + aPhase;
        float tailWave = sin(beat - transformed.x * 2.45);
        transformed.z += aFlex * tailWave * (0.14 + 0.115 * aFlee);
        transformed.y += (aRegion > 0.5 && aRegion < 1.5 ? 1.0 : 0.0) *
          aFlex * sin(beat * 1.13 + uv.x * 6.0) * 0.028;
      `)
      .replace('#include <worldpos_vertex>', /* glsl */ `
        #include <worldpos_vertex>
        mat4 fishInstance = mat4(1.0);
        #ifdef USE_INSTANCING
          fishInstance = instanceMatrix;
        #endif
        vFishWorldPos = (modelMatrix * fishInstance * vec4(transformed, 1.0)).xyz;
        vFishWorldNormal = normalize(mat3(modelMatrix * fishInstance) * objectNormal);
        vRegion = aRegion;
        vFishUv = uv;
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        uniform float uFishSpecies;
        varying float vRegion;
        varying vec2 vFishUv;
        varying vec3 vFishWorldPos;
        varying vec3 vFishWorldNormal;
        ${UNDERWATER_COMMON_GLSL}
      `)
      .replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        if (vRegion < 0.5) {
          // Shingled scale edges wrap the actual 3-D volume, not a billboard.
          vec2 cells = vec2(vFishUv.x * 34.0 +
            floor(vFishUv.y * 19.0) * 0.5, vFishUv.y * 19.0);
          vec2 c = fract(cells) - 0.5;
          float arc = abs(length(vec2(c.x, c.y * 1.10)) - 0.46);
          float scaleInk = 1.0 - smoothstep(0.014, 0.080, arc);
          diffuseColor.rgb *= 1.0 - scaleInk * 0.088;
          float flank = pow(abs(sin(vFishUv.y * 6.2831853)), 1.4);
          float x = vFishUv.x;
          if (uFishSpecies < 0.5) {
            // Anthias: soft pink/cream shoulder flash and copper side stripe.
            float shoulder = exp(-pow((x - 0.68) * 15.0, 2.0)) * flank;
            diffuseColor.rgb = mix(diffuseColor.rgb,
              vec3(0.98, 0.67, 0.42), shoulder * 0.52);
            diffuseColor.rgb *= 0.88 +
              0.12 * smoothstep(0.26, 0.60, x);
          } else if (uFishSpecies < 1.5) {
            // Chromis: iridescent cyan midline with dark dorsal/snout rim.
            float line = exp(-pow((abs(vFishUv.y - 0.5) - 0.25) * 35.0, 2.0));
            diffuseColor.rgb += vec3(0.015, 0.072, 0.079) * line;
            diffuseColor.rgb *= 1.0 -
              0.16 * smoothstep(0.87, 1.0, x);
          } else {
            // Butterflyfish: three charcoal bars and a dark eye mask.
            float bars = exp(-pow((x - 0.31) * 25.0, 2.0)) * 0.65 +
              exp(-pow((x - 0.51) * 26.0, 2.0)) * 0.90 +
              exp(-pow((x - 0.85) * 23.0, 2.0)) * 0.94;
            diffuseColor.rgb = mix(diffuseColor.rgb,
              vec3(0.030, 0.045, 0.053),
              clamp(bars * flank * 0.93, 0.0, 0.88));
          }
        }
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = vRegion > 1.5 ? 0.13 :
          vRegion > 0.5 ? 0.47 : 0.36;
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        #include <lights_fragment_end>
        vec3 wN = normalize(vFishWorldNormal * (gl_FrontFacing ? 1.0 : -1.0));
        vec3 viewDirW = normalize(cameraPosition - vFishWorldPos);
        float waterDepth = max(uSurfaceY - vFishWorldPos.y, 0.5);
        vec3 sunFilter = exp(-vec3(0.065, 0.018, 0.011) *
          waterDepth * 0.45 / max(uWaterClarity, 0.35));
        reflectedLight.directDiffuse *= sunFilter;
        reflectedLight.directSpecular *= sunFilter;
        float rim = pow(1.0 - abs(dot(wN, viewDirW)), 3.2);
        vec3 pearl = uFishSpecies < 1.5 ? vec3(0.08, 0.29, 0.32) :
          vec3(0.30, 0.26, 0.12);
        reflectedLight.directSpecular += pearl * rim *
          (vRegion > 1.5 ? 0.22 : 0.11);
        if (vRegion > 0.5 && vRegion < 1.5) {
          float translucence = pow(max(dot(-viewDirW, uSunDir), 0.0), 2.0);
          reflectedLight.directDiffuse += diffuseColor.rgb *
            translucence * 0.28 * sunFilter;
        }
        reflectedLight.directDiffuse += computeTorchLight(vFishWorldPos,
          wN, viewDirW, diffuseColor.rgb, roughnessFactor) * 0.85;
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        gl_FragColor.rgb = applyUnderwaterOptics(gl_FragColor.rgb,
          vFishWorldPos, cameraPosition);
      `);
  };
  return material;
}
