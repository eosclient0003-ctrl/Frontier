import * as THREE from 'three';

/**
 * AAA Real-Time HDR Underwater Volumetric God-Ray & Optical Post-Processing Pipeline:
 * Pass 1: Scene rendered into HalfFloat HDR RenderTarget + DepthTexture (24-bit depth).
 * Pass 2: Half-resolution 28-step Raymarched Volumetric God-Rays:
 *         - Reconstructs exact 3D world position from the scene DepthTexture
 *         - Samples the directional Sun Shadow Map (`uShadowMap` + `uShadowMatrix`) at EVERY raymarch step!
 *           => Kelp canopies, Acropora reef shelves, AND submerged cave skylights cast genuine 3D light shafts!
 *         - Modulates every step with animated surface caustic swell lenses so shafts shimmer & converge on the sun!
 *         - Uses Interleaved Gradient Noise (IGN) per-pixel jitter + 5-tap tent upsample for zero banding.
 * Pass 3: Full-resolution HDR Composite:
 *         - Soft HDR bloom around bright Snell's Window & Cave Skylight shafts
 *         - Subtle underwater lens chromatic dispersion & ACES Filmic Tone Mapping + sRGB output.
 */
export function createUnderwaterPostPipeline(renderer, scene, camera, sunLight, sharedUniforms) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const width = Math.max(size.x, 2);
  const height = Math.max(size.y, 2);

  // 1. Main HDR Scene RenderTarget with DepthTexture
  const depthTexture = new THREE.DepthTexture(width, height);
  depthTexture.type = THREE.UnsignedIntType;
  depthTexture.format = THREE.DepthFormat;

  const sceneRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    depthTexture,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  });

  // 2. Half-Resolution Volumetric God-Rays RenderTarget
  const volRT = new THREE.WebGLRenderTarget(Math.max(1, width >> 1), Math.max(1, height >> 1), {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  });

  // 3. Quarter-Resolution Soft Bloom RenderTarget
  const bloomRT = new THREE.WebGLRenderTarget(Math.max(1, width >> 2), Math.max(1, height >> 2), {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  });

  const fsQuadGeo = new THREE.PlaneGeometry(2, 2);
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const invProj = new THREE.Matrix4();
  const camWorld = new THREE.Matrix4();
  const shadowMatrix = new THREE.Matrix4();

  // Bias matrix [-1..1] NDC -> [0..1] shadow UV+depth
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );

  // ============================================================================
  // PASS 2 SHADER: Shadow-Mapped + Caustic-Modulated Volumetric God-Ray Raymarch
  // ============================================================================
  const volMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDepth: { value: depthTexture },
      tShadow: { value: null },
      uShadowMatrix: { value: shadowMatrix },
      uHasShadow: { value: 0.0 },
      uInvProj: { value: invProj },
      uCamWorld: { value: camWorld },
      uCamPos: { value: camera.position },
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uSurfaceY: sharedUniforms.uSurfaceY,
      uWaterClarity: sharedUniforms.uWaterClarity,
      uShaftIntensity: { value: 1.15 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>

      uniform sampler2D tDepth;
      uniform sampler2D tShadow;
      uniform mat4 uShadowMatrix;
      uniform float uHasShadow;
      uniform mat4 uInvProj;
      uniform mat4 uCamWorld;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSurfaceY;
      uniform float uWaterClarity;
      uniform float uShaftIntensity;

      varying vec2 vUv;

      // Interleaved Gradient Noise (Jorge Jimenez) for artifact-free raymarch jitter
      float ign(vec2 pix) {
        return fract(52.9829189 * fract(dot(pix, vec2(0.06711056, 0.00583715))));
      }

      // Reconstruct world-space position from hardware depth
      vec3 worldPosFromDepth(vec2 uv, float rawDepth) {
        vec4 clip = vec4(uv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
        vec4 viewPos = uInvProj * clip;
        viewPos /= viewPos.w;
        vec4 worldPos = uCamWorld * viewPos;
        return worldPos.xyz;
      }

      // Fast caustic lens wave projected down the sun direction — produces parallel converging sunbeams!
      float causticBeamPattern(vec2 p, float t) {
        float w1 = sin(p.x * 0.92 + p.y * 0.54 + t * 0.78);
        float w2 = sin(p.x * -0.48 + p.y * 1.05 - t * 0.64);
        float w3 = sin((p.x + p.y) * 1.38 + t * 1.12);
        float swell = clamp((w1 + w2 + w3 * 0.65) * 0.38 + 0.5, 0.0, 1.0);
        float ridge = 1.0 - abs(sin(p.x * 1.85 - t * 0.95 + w2) * 0.6 + cos(p.y * 1.95 + t * 0.82) * 0.4);
        return pow(swell, 2.2) * (0.45 + 1.35 * pow(clamp(ridge, 0.0, 1.0), 3.5));
      }

      // Sample Three.js RGBADepthPacked directional shadow map in world space!
      float sampleWorldSunShadow(vec3 worldPos) {
        if (uHasShadow < 0.5) return 1.0;
        vec4 sc = uShadowMatrix * vec4(worldPos, 1.0);
        sc.xyz /= sc.w;

        // Outside shadow frustum: fade smoothly to unshadowed open ocean
        if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z > 0.995 || sc.z < 0.0) {
          return 1.0;
        }

        float occluderDepth = unpackRGBAToDepth(texture2D(tShadow, sc.xy));
        return (sc.z - 0.0022 <= occluderDepth) ? 1.0 : 0.0;
      }

      void main() {
        if (uShaftIntensity <= 0.001) {
          gl_FragColor = vec4(0.0);
          return;
        }

        float rawDepth = texture2D(tDepth, vUv).x;
        vec3 hitWorld = worldPosFromDepth(vUv, rawDepth);

        vec3 toHit = hitWorld - uCamPos;
        float sceneDist = length(toHit);
        vec3 rayDir = toHit / max(sceneDist, 1e-4);

        // Cap march distance to 52m so step density stays razor-sharp in caves & kelp forests
        float maxMarch = min(sceneDist, 52.0);
        const int STEPS = 28;
        float stepLen = maxMarch / float(STEPS);
        float jitter = ign(gl_FragCoord.xy);

        // Henyey-Greenstein Mie phase function (g = 0.72) for forward-lit shafts + ambient side shafts in caves!
        float mu = dot(rayDir, uSunDir);
        float g = 0.70;
        float hg = (1.0 - g * g) / (4.0 * 3.14159265 * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
        // Keep strong visibility even perpendicular to sun so cave skylight shafts (Photo 5!) glow dramatically!
        float phaseWeight = 0.36 + min(hg * 0.85, 2.6);

        float clarityScale = 1.0 / max(uWaterClarity, 0.35);
        vec3 sigmaExt = vec3(0.105, 0.030, 0.019) * clarityScale;

        vec3 accum = vec3(0.0);

        for (int i = 0; i < STEPS; i++) {
          float t = (float(i) + jitter) * stepLen;
          vec3 samplePos = uCamPos + rayDir * t;

          // Only scatter below the ocean surface
          if (samplePos.y > uSurfaceY) continue;

          // 1. Real-time shadow map occlusion (carves shafts under caves, skylights, kelp & coral shelves!)
          float shadow = sampleWorldSunShadow(samplePos);
          if (shadow <= 0.01) continue;

          // 2. Project sample point along sun ray up to water surface to read the caustic lens wave!
          float depthFromSurf = max(uSurfaceY - samplePos.y, 0.2);
          vec2 surfProj = samplePos.xz + uSunDir.xz / max(uSunDir.y, 0.22) * depthFromSurf;
          float beam = causticBeamPattern(surfProj, uTime);

          // 3. Beer-Lambert attenuation from surface -> samplePos + samplePos -> camera
          vec3 sunTrans = exp(-vec3(0.072, 0.019, 0.012) * clarityScale * depthFromSurf * 0.52);
          vec3 viewTrans = exp(-sigmaExt * t);

          accum += shadow * beam * sunTrans * viewTrans * stepLen;
        }

        // Normalize & tint with cyan-turquoise oceanic scattering spectrum
        vec3 scatterTint = vec3(0.16, 0.52, 0.62) * uSunColor;
        vec3 shafts = accum * scatterTint * phaseWeight * uShaftIntensity * 0.068;

        gl_FragColor = vec4(shafts, 1.0);
      }
    `
  });

  // ============================================================================
  // PASS 2B SHADER: Soft HDR Threshold Bloom Extract + Blur
  // ============================================================================
  const bloomMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneRT.texture },
      tVol: { value: volRT.texture },
      uTexel: { value: new THREE.Vector2(1 / width, 1 / height) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tVol;
      uniform vec2 uTexel;
      varying vec2 vUv;

      vec3 extractBright(vec2 uv) {
        vec3 c = texture2D(tScene, uv).rgb + texture2D(tVol, uv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float knee = smoothstep(0.85, 2.2, lum);
        return c * knee;
      }

      void main() {
        vec2 o = uTexel * 3.5;
        vec3 sum = extractBright(vUv) * 0.28;
        sum += extractBright(vUv + vec2( o.x,  o.y)) * 0.12;
        sum += extractBright(vUv + vec2(-o.x,  o.y)) * 0.12;
        sum += extractBright(vUv + vec2( o.x, -o.y)) * 0.12;
        sum += extractBright(vUv + vec2(-o.x, -o.y)) * 0.12;
        sum += extractBright(vUv + vec2( o.x * 2.0, 0.0)) * 0.06;
        sum += extractBright(vUv + vec2(-o.x * 2.0, 0.0)) * 0.06;
        sum += extractBright(vUv + vec2(0.0,  o.y * 2.0)) * 0.06;
        sum += extractBright(vUv + vec2(0.0, -o.y * 2.0)) * 0.06;
        gl_FragColor = vec4(sum, 1.0);
      }
    `
  });

  // ============================================================================
  // PASS 3 SHADER: Final HDR Composite + ACES Filmic Tone Mapping + Underwater Grade
  // ============================================================================
  const compositeMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneRT.texture },
      tVol: { value: volRT.texture },
      tBloom: { value: bloomRT.texture },
      tDepth: { value: depthTexture },
      uVolTexel: { value: new THREE.Vector2(2 / width, 2 / height) },
      uTime: sharedUniforms.uTime
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tVol;
      uniform sampler2D tBloom;
      uniform sampler2D tDepth;
      uniform vec2 uVolTexel;
      uniform float uTime;
      varying vec2 vUv;

      // Narkowicz ACES Filmic Tone Mapping
      vec3 acesFilm(vec3 x) {
        float a = 2.51;
        float b = 0.03;
        float c = 2.43;
        float d = 0.59;
        float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      void main() {
        // Subtle housing dome-port optical edge dispersion (realistic underwater camera optics)
        vec2 fromCenter = vUv - 0.5;
        float edgeDist = dot(fromCenter, fromCenter);
        vec2 dispOffset = fromCenter * edgeDist * 0.0045;

        float r = texture2D(tScene, vUv + dispOffset).r;
        float g = texture2D(tScene, vUv).g;
        float b = texture2D(tScene, vUv - dispOffset).b;
        vec3 hdr = vec3(r, g, b);

        // 5-tap tent upsample of half-res volumetric god-rays
        vec2 vt = uVolTexel * 0.65;
        vec3 vol = texture2D(tVol, vUv).rgb * 0.36
                 + texture2D(tVol, vUv + vec2( vt.x,  vt.y)).rgb * 0.16
                 + texture2D(tVol, vUv + vec2(-vt.x,  vt.y)).rgb * 0.16
                 + texture2D(tVol, vUv + vec2( vt.x, -vt.y)).rgb * 0.16
                 + texture2D(tVol, vUv + vec2(-vt.x, -vt.y)).rgb * 0.16;

        vec3 bloom = texture2D(tBloom, vUv).rgb * 0.30;
        hdr += vol + bloom;

        // Subtle natural vignette
        float vig = 1.0 - edgeDist * 0.32;
        hdr *= vig;

        // ACES Filmic Tone Mapping + Linear-to-sRGB
        vec3 ldr = acesFilm(hdr * 1.06);
        ldr = pow(ldr, vec3(1.0 / 2.2));

        gl_FragColor = vec4(ldr, 1.0);
      }
    `
  });

  const quadMesh = new THREE.Mesh(fsQuadGeo, volMat);
  const postScene = new THREE.Scene();
  postScene.add(quadMesh);

  function setSize(w, h) {
    const dpr = renderer.getPixelRatio();
    const bw = Math.max(2, Math.floor(w * dpr));
    const bh = Math.max(2, Math.floor(h * dpr));

    sceneRT.setSize(bw, bh);
    volRT.setSize(Math.max(1, bw >> 1), Math.max(1, bh >> 1));
    bloomRT.setSize(Math.max(1, bw >> 2), Math.max(1, bh >> 2));

    bloomMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    compositeMat.uniforms.uVolTexel.value.set(2 / bw, 2 / bh);
  }

  function render() {
    // 1. Render main underwater scene into HDR target (also updates sunLight.shadow.map!)
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    // Update camera & shadow matrices for raymarching
    invProj.copy(camera.projectionMatrixInverse);
    camWorld.copy(camera.matrixWorld);

    if (sunLight.shadow && sunLight.shadow.map) {
      volMat.uniforms.tShadow.value = sunLight.shadow.map.texture;
      volMat.uniforms.uHasShadow.value = 1.0;
      shadowMatrix.copy(biasMatrix);
      shadowMatrix.multiply(sunLight.shadow.camera.projectionMatrix);
      shadowMatrix.multiply(sunLight.shadow.camera.matrixWorldInverse);
    } else {
      volMat.uniforms.uHasShadow.value = 0.0;
    }

    // 2. Render Half-Res Shadow-Mapped Volumetric God-Rays
    quadMesh.material = volMat;
    renderer.setRenderTarget(volRT);
    renderer.render(postScene, fsCam);

    // 3. Render Quarter-Res HDR Bloom
    quadMesh.material = bloomMat;
    renderer.setRenderTarget(bloomRT);
    renderer.render(postScene, fsCam);

    // 4. Final ACES HDR Composite to Screen
    quadMesh.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(postScene, fsCam);
  }

  return {
    render,
    setSize,
    setShaftIntensity(v) {
      volMat.uniforms.uShaftIntensity.value = v;
    }
  };
}
