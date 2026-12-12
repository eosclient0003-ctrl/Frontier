import * as THREE from 'three';

/**
 * AAA Procedural PBR Concrete, Weathered Armour Steel, RustStreak & Muddy Coastal Trench Shaders
 * for the Impenetrable D-Day / Atlantic Wall Fortress Sector.
 *
 * Zero external textures required:
 * - Formwork board seams, tie-rod bolt holes, rain-streak grime & rust drips (Ref #2, #5!)
 * - Chipped concrete aggregate micro-normal relief
 * - Painted military olive-drab & ochre hazard stripes on turrets (Ref #1, #6!)
 * - Dark wet Normandy foreshore sand, churned mud, shell craters & wet puddles
 * - Atmospheric coastal overcast fog & directional sun shadows
 */

const DDAY_NOISE_GLSL = /* glsl */ `
float dHash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float dNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(dHash13(i + vec3(0,0,0)), dHash13(i + vec3(1,0,0)), f.x),
      mix(dHash13(i + vec3(0,1,0)), dHash13(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(dHash13(i + vec3(0,0,1)), dHash13(i + vec3(1,0,1)), f.x),
      mix(dHash13(i + vec3(0,1,1)), dHash13(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float dFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * dNoise3(p);
    p = p * 2.07 + vec3(11.3, 5.7, 8.9);
    a *= 0.5;
  }
  return v;
}

vec3 applyCoastalAtmosphere(vec3 col, vec3 worldPos, vec3 camPos, vec3 fogColor, float fogDensity) {
  float dist = length(worldPos - camPos);
  float f = 1.0 - exp(-pow(dist * fogDensity, 1.35));
  return mix(col, fogColor, clamp(f, 0.0, 0.92));
}
`;

/**
 * 1. Cast Reinforced Bunker & Fortress Wall Concrete + Armour Steel Material
 * Supports vertex colors so one merged mesh can seamlessly combine:
 * - Weathered cast concrete (grey, formwork seams, tie-rod holes, vertical rain/rust streaks)
 * - Rusted structural I-beam / rivet steel
 * - Military olive-drab & ochre turret armor plates
 * - Dark gunmetal barrels & razor wire
 */
export function createFortressStructureMaterial(ddayUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.12
  });

  mat.customProgramCacheKey = () => 'dday-fortress-concrete-steel-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ddayUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aMatType; // 0 = concrete, 1 = dark structural steel/hedgehog, 2 = painted olive armor
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vMatType;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        {
          mat4 instM = mat4(1.0);
          #ifdef USE_INSTANCING
            instM = instanceMatrix;
          #endif
          vec4 wp = modelMatrix * instM * vec4(transformed, 1.0);
          vWorldPos = wp.xyz;
          // objectNormal is already transformed by instanceMatrix in Three.js.
          // Start from the raw vertex normal or angled/riveted instanced parts get
          // rotated twice and the concrete/steel highlights become incorrect.
          vWorldNormal = normalize(mat3(modelMatrix * instM) * normal);
          vMatType = aMatType;
        }
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uCoastalFogColor;
        uniform float uCoastalFogDensity;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vMatType;
        ${DDAY_NOISE_GLSL}
        float vLocalRough;
        float vLocalMetal;
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 baseCol = diffuseColor.rgb;
        vec3 wN = normalize(vWorldNormal);

        float macro = dFbm3(vWorldPos * 0.22);
        float finePitting = dFbm3(vWorldPos * 2.8);

        if (vMatType < 0.5) {
          // === REINFORCED BUNKER & GIANT WALL CONCRETE (Ref #2, #3, #4, #5, #8!) ===
          // Horizontal formwork shuttering seams every 1.25m + vertical panel joints every 3.5m
          float horizSeam = smoothstep(0.95, 0.995, abs(sin(vWorldPos.y * 3.14159 / 1.25)));
          float vertJoint = smoothstep(0.975, 0.998, abs(sin((vWorldPos.x + vWorldPos.z) * 3.14159 / 3.6)));

          // Tie-rod form pin holes (like Ref #2 concrete barrier!)
          vec2 cellXZ = fract(vec2((vWorldPos.x + vWorldPos.z * 0.5) * 0.55, vWorldPos.y * 0.80)) - 0.5;
          float tieHole = (1.0 - smoothstep(0.035, 0.062, length(cellXZ))) * (1.0 - abs(wN.y));

          // Vertical rain grime & rust streaks dripping down huge concrete walls (Ref #5!)
          float streakNoise = dFbm3(vec3(vWorldPos.x * 0.85 + vWorldPos.z * 0.85, vWorldPos.y * 0.14, 2.3));
          float rustStreak = smoothstep(0.58, 0.82, streakNoise) * (1.0 - abs(wN.y));

          // Muddy splash darkening near ground base
          float groundSplash = 1.0 - smoothstep(0.0, 2.2, vWorldPos.y - (-1.5));

          vec3 concCol = baseCol * (0.78 + 0.38 * macro) * (0.86 + 0.26 * finePitting);
          concCol *= (1.0 - horizSeam * 0.22 - vertJoint * 0.26 - tieHole * 0.68);
          concCol = mix(concCol, vec3(0.24, 0.15, 0.10), rustStreak * 0.42);
          concCol = mix(concCol, vec3(0.14, 0.13, 0.11), groundSplash * 0.35 * dNoise3(vWorldPos * 1.4));

          diffuseColor.rgb = concCol;
          vLocalRough = clamp(0.86 - rustStreak * 0.12 + finePitting * 0.08, 0.45, 0.96);
          vLocalMetal = 0.04;
        } else if (vMatType < 1.5) {
          // === STRUCTURAL ARMOUR STEEL, CZECH HEDGEHOG I-BEAMS & RAZOR WIRE ===
          float rustPatch = smoothstep(0.46, 0.74, dFbm3(vWorldPos * 1.6 + 4.2));
          vec3 steelCol = baseCol * (0.80 + 0.40 * finePitting);
          vec3 rustCol = vec3(0.34, 0.16, 0.09) * (0.8 + 0.4 * macro);
          diffuseColor.rgb = mix(steelCol, rustCol, rustPatch * 0.65);
          vLocalRough = mix(0.42, 0.82, rustPatch);
          vLocalMetal = mix(0.82, 0.25, rustPatch);
        } else {
          // === MILITARY TURRET ARMOR PLATE (Ref #1 & Ref #6 Olive-Drab + Rust Chipping) ===
          float chip = smoothstep(0.64, 0.82, dFbm3(vWorldPos * 2.4 + 9.1));
          vec3 paintCol = baseCol * (0.85 + 0.30 * macro);
          vec3 chippedMetal = vec3(0.26, 0.18, 0.13);
          diffuseColor.rgb = mix(paintCol, chippedMetal, chip * 0.58);
          vLocalRough = mix(0.58, 0.40, chip);
          vLocalMetal = mix(0.28, 0.72, chip);
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = vLocalRough;
        `
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `
        #include <metalnessmap_fragment>
        metalnessFactor = vLocalMetal;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        {
          float eps = 0.025;
          vec3 bp = vWorldPos * 3.2;
          float b0 = dFbm3(bp);
          float bx = dFbm3(bp + vec3(eps * 3.2, 0.0, 0.0));
          float by = dFbm3(bp + vec3(0.0, eps * 3.2, 0.0));
          float bz = dFbm3(bp + vec3(0.0, 0.0, eps * 3.2));
          vec3 grad = vec3(bx - b0, by - b0, bz - b0);
          vec3 bumpedN = normalize(vWorldNormal - grad * 0.85);
          normal = normalize((viewMatrix * vec4(bumpedN, 0.0)).xyz);
        }
        `
      )
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
        gl_FragColor.rgb = applyCoastalCoastalFog_placeholder(gl_FragColor.rgb);
        `
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      'applyCoastalCoastalFog_placeholder(gl_FragColor.rgb)',
      'applyCoastalAtmosphere(gl_FragColor.rgb, vWorldPos, cameraPosition, uCoastalFogColor, uCoastalFogDensity)'
    );
  };

  return mat;
}

/**
 * 2. D-Day Coastal Foreshore, Shell-Cratered Mud, Shingle Gravel & Concrete Trench Ground Material
 */
export function createDDayGroundMaterial(ddayUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.04
  });

  mat.customProgramCacheKey = () => 'dday-coastal-ground-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ddayUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aTrenchMask; // 0 = beach/mud ground, 1 = concrete-lined trench wall/duckboard
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vTrenchMask;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vTrenchMask = aTrenchMask;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uCoastalFogColor;
        uniform float uCoastalFogDensity;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vTrenchMask;
        ${DDAY_NOISE_GLSL}
        float vGroundRough;
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        float nMacro = dFbm3(vWorldPos * 0.09);
        float nPebble = dFbm3(vWorldPos * 3.8);
        float nFine = dNoise3(vWorldPos * 16.0);

        // Wet Normandy low-tide sand (south) -> churned dark mud & shingle gravel -> concrete apron near Giant Wall
        vec3 wetSand = vec3(0.30, 0.28, 0.23) * (0.85 + 0.30 * nPebble);
        vec3 churnedMud = vec3(0.17, 0.15, 0.12) * (0.75 + 0.45 * nPebble);
        vec3 shingleRock = vec3(0.26, 0.26, 0.25) * (0.70 + 0.55 * nFine);
        vec3 trenchConcrete = vec3(0.34, 0.35, 0.34) * (0.80 + 0.35 * nPebble);

        float mudBlend = smoothstep(0.35, 0.72, nMacro);
        vec3 soil = mix(wetSand, churnedMud, mudBlend);
        soil = mix(soil, shingleRock, smoothstep(0.62, 0.85, nPebble) * 0.55);

        // Seeded terrain hills expose higher, drier chalk/shale strata and
        // sparse wind-scoured coastal turf, making the REAL mesh relief legible.
        float upland = smoothstep(2.0, 10.0, vWorldPos.y);
        float incline = 1.0 - smoothstep(0.72, 0.96, normalize(vWorldNormal).y);
        vec3 dryTurf = vec3(0.29, 0.31, 0.23) * (0.77 + 0.42 * nMacro);
        vec3 chalkRidge = vec3(0.40, 0.40, 0.35) * (0.72 + 0.45 * nPebble);
        float rockOutcrop = clamp(incline * 0.72 + smoothstep(0.56, 0.73, nMacro) * 0.48, 0.0, 1.0);
        soil = mix(soil, mix(dryTurf, chalkRidge, rockOutcrop),
          upland * (1.0 - smoothstep(0.25, 0.90, vTrenchMask)) * 0.86);

        // Concrete-revetted trench walls & fortress aprons (NO SANDBAGS!)
        vec3 col = mix(soil, trenchConcrete, smoothstep(0.35, 0.85, vTrenchMask));
        col *= diffuseColor.rgb;

        // Wet rainwater puddles in low shell craters & trench bottoms!
        float puddleNoise = dFbm3(vec3(vWorldPos.xz * 0.24, 3.1));
        float isFlat = smoothstep(0.86, 0.98, normalize(vWorldNormal).y);
        float puddle = smoothstep(0.60, 0.74, puddleNoise) * isFlat * (1.0 - vTrenchMask * 0.5);

        diffuseColor.rgb = mix(col, col * 0.58, puddle);
        vGroundRough = mix(mix(0.86, 0.78, vTrenchMask), 0.14, puddle);
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = vGroundRough;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        {
          float eps = 0.04;
          vec3 p = vWorldPos * 2.6;
          float h0 = dFbm3(p);
          float hx = dFbm3(p + vec3(eps * 2.6, 0.0, 0.0));
          float hz = dFbm3(p + vec3(0.0, 0.0, eps * 2.6));
          vec3 grad = vec3(hx - h0, 0.0, hz - h0);
          vec3 bumpedN = normalize(vWorldNormal - grad * 1.15);
          normal = normalize((viewMatrix * vec4(bumpedN, 0.0)).xyz);
        }
        `
      )
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
        gl_FragColor.rgb = applyCoastalAtmosphere(gl_FragColor.rgb, vWorldPos, cameraPosition, uCoastalFogColor, uCoastalFogDensity);
        `
      );
  };

  return mat;
}

/**
 * 3. Moody Stormy Normandy Overcast Sky Dome + Distant Surf Horizon
 */
export function createStormySkyDome(ddayUniforms) {
  const geo = new THREE.SphereGeometry(2800, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      ...ddayUniforms
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec3 centered = position + vec3(cameraPosition.x, 0.0, cameraPosition.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(centered, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uCoastalFogColor;
      varying vec3 vDir;
      ${DDAY_NOISE_GLSL}

      void main() {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, 0.0, 1.0);

        // Cold steel-slate Normandy storm clouds (matching Ref #5 atmospheric mood!)
        vec2 cloudUV = d.xz / (d.y + 0.22) * 1.35 + vec2(uTime * 0.008, -uTime * 0.005);
        float c1 = dFbm3(vec3(cloudUV, 1.2));
        float c2 = dFbm3(vec3(cloudUV * 2.6 + 4.1, 2.7));
        float clouds = c1 * 0.68 + c2 * 0.32;

        vec3 skyDark = vec3(0.11, 0.15, 0.19);
        vec3 skyMid  = vec3(0.28, 0.34, 0.39);
        vec3 skyBreak = vec3(0.56, 0.63, 0.68);

        vec3 col = mix(skyMid, skyDark, smoothstep(0.32, 0.78, clouds));
        // Pale silver break in storm clouds near directional sun
        float sunGlow = pow(max(dot(d, uSunDir), 0.0), 9.0);
        col += skyBreak * sunGlow * (1.0 - clouds * 0.55) * 0.85;

        // Blend seamlessly into coastal mist at the horizon
        col = mix(uCoastalFogColor, col, smoothstep(0.0, 0.26, up));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
