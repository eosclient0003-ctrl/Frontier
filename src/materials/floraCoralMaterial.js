import * as THREE from 'three';
import { UNDERWATER_COMMON_GLSL } from '../shaders/underwaterCommon.js';

/**
 * Shared AAA PBR Shader Material for Marine Vegetation, Kelp Canopies, Seagrass & Sessile Corals.
 * Features:
 * - GPU vertex ocean-swell sway (`aSway` = [heightFrac, stiffness, phase])
 * - Per-instance / per-vertex pigment variation & baked structural AO (`aOcc`)
 * - Thin-leaf golden-emerald subsurface translucency when backlit by the overhead sun (like Giant Kelp in ref #1)
 * - Porous coral polyp micro-relief & pale growth-rim highlights (like Acropora tables in ref #3)
 * - Real-time cast & received sun shadows + masked chromatic caustics + Beer-Lambert water column optics
 */
export function createFloraCoralMaterial(sharedUniforms, options = {}) {
  const {
    roughness = 0.62,
    translucency = 0.55,
    doubleSided = false,
    bumpScale = 0.22,
    bumpFreq = 7.5,
    cacheKey = 'flora-coral-v1'
  } = options;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness,
    metalness: 0.02,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });

  mat.customProgramCacheKey = () => cacheKey;

  const vertexPatch = /* glsl */ `
    attribute vec3 aSway; // x = heightFrac (0..1), y = stiffness (0..1), z = phaseOffset
    attribute float aOcc; // baked structural cavity occlusion (0..1)
  `;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uTranslucency: { value: translucency },
      uBumpScale: { value: bumpScale },
      uBumpFreq: { value: bumpFreq }
    });

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        ${vertexPatch}
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vOcc;
        varying float vTipFrac;
        ${UNDERWATER_COMMON_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          mat4 instMat = mat4(1.0);
          #ifdef USE_INSTANCING
            instMat = instanceMatrix;
          #endif
          vec3 worldOrigin = (modelMatrix * instMat * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float phase = aSway.z + dot(worldOrigin.xz, vec2(0.37, 0.53));
          vec3 worldOffset = computeSeaCurrentOffset(worldOrigin, aSway.x, aSway.y, phase);

          // Convert world-space sway offset back into local instance space
          mat3 invRot = transpose(mat3(modelMatrix * instMat));
          float scaleApprox = length((modelMatrix * instMat)[0].xyz);
          transformed += (invRot * worldOffset) / max(scaleApprox, 0.15);
        }
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        {
          mat4 instMat2 = mat4(1.0);
          #ifdef USE_INSTANCING
            instMat2 = instanceMatrix;
          #endif
          vec4 wp2 = modelMatrix * instMat2 * vec4(transformed, 1.0);
          vWorldPos = wp2.xyz;
          vWorldNormal = normalize(mat3(modelMatrix * instMat2) * objectNormal);
          vOcc = aOcc;
          vTipFrac = aSway.x;
        }
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTranslucency;
        uniform float uBumpScale;
        uniform float uBumpFreq;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vOcc;
        varying float vTipFrac;
        ${UNDERWATER_COMMON_GLSL}
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        if (uBumpScale > 0.001) {
          float eps = 0.02;
          vec3 bp = vWorldPos * uBumpFreq;
          float b0 = vnoise3(bp);
          float bx = vnoise3(bp + vec3(eps * uBumpFreq, 0.0, 0.0));
          float by = vnoise3(bp + vec3(0.0, eps * uBumpFreq, 0.0));
          float bz = vnoise3(bp + vec3(0.0, 0.0, eps * uBumpFreq));
          vec3 grad = vec3(bx - b0, by - b0, bz - b0);
          vec3 wN = normalize(vWorldNormal * (gl_FrontFacing ? 1.0 : -1.0) - grad * uBumpScale * 3.0);
          normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
        }
        `
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        float occ = clamp(vOcc, 0.08, 1.0);
        reflectedLight.indirectDiffuse *= occ;
        reflectedLight.indirectSpecular *= occ;
        `
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        {
          float sunShadow = 1.0;
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            DirectionalLightShadow dirShadow = directionalLightShadows[0];
            sunShadow = getShadow(
              directionalShadowMap[0],
              dirShadow.shadowMapSize,
              dirShadow.shadowIntensity,
              dirShadow.shadowBias,
              dirShadow.shadowRadius,
              vDirectionalShadowCoord[0]
            );
          #endif

          float waterDepth = max(uSurfaceY - vWorldPos.y, 0.5);
          vec3 sunDepthFilter = exp(-vec3(0.068, 0.016, 0.009) * waterDepth * 0.46 / max(uWaterClarity, 0.35));
          reflectedLight.directDiffuse *= sunDepthFilter;
          reflectedLight.directSpecular *= sunDepthFilter;

          vec3 worldN = normalize((inverse(viewMatrix) * vec4(normal, 0.0)).xyz);
          vec3 viewDirW = normalize(cameraPosition - vWorldPos);

          // Backlit Subsurface Translucency (crucial for golden-green Macrocystis kelp blades & coral tips!)
          if (uTranslucency > 0.01) {
            vec3 backLightDir = normalize(uSunDir + worldN * 0.35);
            float backDot = pow(clamp(dot(-viewDirW, backLightDir), 0.0, 1.0), 2.6);
            float wrapLit = clamp(dot(-worldN, uSunDir) * 0.6 + 0.4, 0.0, 1.0);
            float sssMask = (backDot * 1.35 + wrapLit * 0.45) * uTranslucency * (0.35 + 0.65 * sunShadow);
            vec3 sssTint = pow(max(diffuseColor.rgb, vec3(0.02)), vec3(0.75)) * vec3(1.25, 1.18, 0.78);
            reflectedLight.directDiffuse += sssTint * sssMask * sunDepthFilter * uSunColor * 0.85;
          }

          // Chromatic caustics dancing over coral plates, sponges & kelp fronds
          vec3 caustics = sampleChromaticCaustics(vWorldPos, worldN, sunShadow, vOcc);
          reflectedLight.directDiffuse += diffuseColor.rgb * caustics * sunDepthFilter * 0.95;

          // Diver Torch illumination
          reflectedLight.directDiffuse += computeTorchLight(vWorldPos, worldN, viewDirW, diffuseColor.rgb, roughnessFactor);
        }
        `
      )
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
        gl_FragColor.rgb = applyUnderwaterOptics(gl_FragColor.rgb, vWorldPos, cameraPosition);
        `
      );
  };

  // Custom depth material so swaying kelp & corals cast accurate animated shadows!
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
  depthMat.customProgramCacheKey = () => `${cacheKey}-depth`;
  depthMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        ${vertexPatch}
        ${UNDERWATER_COMMON_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          mat4 instMat = mat4(1.0);
          #ifdef USE_INSTANCING
            instMat = instanceMatrix;
          #endif
          mat4 totalMat = modelMatrix * instMat;
          vec3 worldOrigin = totalMat[3].xyz;
          float phase = aSway.z + dot(worldOrigin.xz, vec2(0.37, 0.53));
          vec3 worldOffset = computeSeaCurrentOffset(worldOrigin, aSway.x, aSway.y, phase);
          vec3 bx = totalMat[0].xyz;
          vec3 by = totalMat[1].xyz;
          vec3 bz = totalMat[2].xyz;
          transformed += vec3(
            dot(worldOffset, bx) / max(dot(bx, bx), 1e-4),
            dot(worldOffset, by) / max(dot(by, by), 1e-4),
            dot(worldOffset, bz) / max(dot(bz, bz), 1e-4)
          );
        }
        `
      );
  };

  return { material: mat, depthMaterial: depthMat };
}
