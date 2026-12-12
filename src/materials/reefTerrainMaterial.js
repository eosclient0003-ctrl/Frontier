import * as THREE from 'three';
import { UNDERWATER_COMMON_GLSL } from '../shaders/underwaterCommon.js';

/**
 * AAA Triplanar PBR Limestone Reef, Sand Ripple & Karst Cave Shader Material
 * Uses Three.js MeshStandardMaterial patched via onBeforeCompile so it natively receives
 * 2048x2048 real-time sun directional shadows while running full procedural triplanar detail,
 * chromatic caustics, SDF ambient occlusion, coralline algae encrustation, and Beer-Lambert optics.
 */
export function createReefTerrainMaterial(sharedUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.02,
    side: THREE.FrontSide
  });

  mat.customProgramCacheKey = () => 'reef-karst-triplanar-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aAO;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vAO;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vAO = aAO;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vAO;
        float vSandMask;
        ${UNDERWATER_COMMON_GLSL}

        // Sand wave ripples + shell/coral rubble micro-grain
        float sandRipplePattern(vec2 xz) {
          vec2 p = xz * 1.65;
          float warp = fbm3(vec3(xz * 0.18, 1.7)) * 2.4;
          float r1 = sin(p.x * 2.3 + p.y * 0.7 + warp);
          float r2 = sin(p.x * 1.9 - p.y * 1.1 + warp * 0.8) * 0.35;
          return (r1 + r2) * 0.5 + 0.5;
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 geoN = normalize(vWorldNormal);
        float ao = clamp(vAO, 0.05, 1.0);

        // Slope & cave classification:
        // Upward-facing low-elevation surfaces accumulate fine white-golden coral sand;
        // Steep walls, reef crests, and cave ceilings expose porous karst limestone & coralline algae.
        float upSlope = clamp(geoN.y, 0.0, 1.0);
        float noiseBreak = fbm3(vWorldPos * 0.28);
        float sandHeightMask = 1.0 - smoothstep(-12.5, -3.2, vWorldPos.y + noiseBreak * 2.5);
        // Inside dark caves (low AO), sand still settles on flat cave floors!
        float sandMask = smoothstep(0.66, 0.88, upSlope + (noiseBreak - 0.5) * 0.24)
                       * mix(0.42, 1.0, sandHeightMask);
        vSandMask = sandMask;

        // Procedural sand albedo (pale biogenic carbonate reef sand with tiny shell flecks)
        float ripple = sandRipplePattern(vWorldPos.xz);
        float grain = vnoise3(vWorldPos * 18.0);
        vec3 sandLight = vec3(0.84, 0.81, 0.72);
        vec3 sandTrough = vec3(0.64, 0.62, 0.55);
        vec3 sandColor = mix(sandTrough, sandLight, ripple) * (0.92 + 0.16 * grain);

        // Procedural porous reef limestone & stratified cave rock
        float rockMacro = fbm3(vWorldPos * 0.14);
        float rockPores = fbm3(vWorldPos * 1.65);
        float strata = sin(vWorldPos.y * 1.45 + rockMacro * 4.0) * 0.5 + 0.5;

        vec3 limestoneBase = mix(vec3(0.24, 0.26, 0.25), vec3(0.46, 0.45, 0.41), rockMacro);
        limestoneBase = mix(limestoneBase, vec3(0.18, 0.20, 0.22), (1.0 - strata) * 0.35);
        limestoneBase *= (0.72 + 0.48 * rockPores);

        // Pink / magenta / burgundy crustose coralline algae (Porolithon / Lithothamnion)
        // Thrives on sunlit reef rock & cave mouths, fades in deep dark cave interiors
        float algaePatch = smoothstep(0.47, 0.72, fbm3(vWorldPos * 0.42 + vec3(7.2, 3.1, -4.5)));
        float sunlitRock = smoothstep(0.22, 0.65, ao) * smoothstep(-14.0, 6.0, vWorldPos.y);
        vec3 corallinePink = mix(vec3(0.46, 0.16, 0.26), vec3(0.62, 0.25, 0.34), rockPores);
        vec3 oliveTurf = vec3(0.18, 0.26, 0.14);

        vec3 rockColor = mix(limestoneBase, oliveTurf, smoothstep(0.4, 0.8, upSlope) * sunlitRock * 0.45);
        rockColor = mix(rockColor, corallinePink, algaePatch * sunlitRock * 0.68);

        // Darken deep karst cave crevices with mineral patina
        rockColor = mix(vec3(0.08, 0.10, 0.12), rockColor, smoothstep(0.06, 0.45, ao));

        vec3 finalAlbedo = mix(rockColor, sandColor, sandMask);
        diffuseColor.rgb = finalAlbedo;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        // Wet carbonate sand has slight forward sheen; porous reef limestone is rougher
        roughnessFactor = mix(0.88, 0.68, vSandMask);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        // Perturb surface normal in world space using finite-difference of procedural micro-relief
        {
          float eps = 0.035;
          vec3 p = vWorldPos;
          float h0 = mix(fbm3(p * 2.1) * 0.65, sandRipplePattern(p.xz) * 0.22, vSandMask);
          float hx = mix(fbm3((p + vec3(eps, 0.0, 0.0)) * 2.1) * 0.65, sandRipplePattern(p.xz + vec2(eps, 0.0)) * 0.22, vSandMask);
          float hz = mix(fbm3((p + vec3(0.0, 0.0, eps)) * 2.1) * 0.65, sandRipplePattern(p.xz + vec2(0.0, eps)) * 0.22, vSandMask);
          float hy = fbm3((p + vec3(0.0, eps, 0.0)) * 2.1) * 0.65 * (1.0 - vSandMask);

          vec3 gradW = vec3(hx - h0, hy - h0, hz - h0) / eps;
          vec3 bumpedWorldN = normalize(vWorldNormal - gradW * 0.34);
          normal = normalize((viewMatrix * vec4(bumpedWorldN, 0.0)).xyz);
        }
        `
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        // Apply multi-scale SDF ambient occlusion so caves & overhangs have genuine deep shadows
        float sdfAO = clamp(vAO, 0.05, 1.0);
        reflectedLight.indirectDiffuse *= sdfAO;
        reflectedLight.indirectSpecular *= sdfAO;
        `
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        {
          // Extract real-time directional sun shadow factor to mask caustics accurately!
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

          // Depth-dependent sunlight spectral filtering before hitting seabed
          float waterDepth = max(uSurfaceY - vWorldPos.y, 0.5);
          vec3 sunDepthFilter = exp(-vec3(0.068, 0.016, 0.009) * waterDepth * 0.48 / max(uWaterClarity, 0.35));
          reflectedLight.directDiffuse *= sunDepthFilter;
          reflectedLight.directSpecular *= sunDepthFilter;

          // Add crisp chromatic caustics onto sunlit sand, coral shelves & cave skylight floors
          vec3 worldN = normalize((inverse(viewMatrix) * vec4(normal, 0.0)).xyz);
          vec3 caustics = sampleChromaticCaustics(vWorldPos, worldN, sunShadow, vAO);
          reflectedLight.directDiffuse += diffuseColor.rgb * caustics * sunDepthFilter;

          // Optional Diver Torch illumination for exploring deep karst grottoes
          vec3 viewDirW = normalize(cameraPosition - vWorldPos);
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

  return mat;
}
