// Shared GLSL underwater optical functions:
// - Domain-warped chromatic Voronoi/interference caustics
// - Physical Beer-Lambert wavelength absorption + Mie/Henyey-Greenstein in-scattering
// - Multi-frequency oceanic current sway field
// - 3D Triplanar & procedural noise helpers

export const UNDERWATER_COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSurfaceY;
uniform float uCausticIntensity;
uniform float uWaterClarity;
uniform float uCurrentStrength;
uniform vec3 uTorchPos;
uniform vec3 uTorchDir;
uniform float uTorchOn;

// Fast hash & 3D value noise for micro-relief and shaders
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  return mix(
    mix(
      mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
      mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
      mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  mat3 rot = mat3(
     0.00,  0.80,  0.60,
    -0.80,  0.36, -0.48,
    -0.60, -0.48,  0.64
  );
  for (int i = 0; i < 4; i++) {
    v += a * vnoise3(p);
    p = rot * p * 2.04 + vec3(13.1, 7.7, 3.9);
    a *= 0.5;
  }
  return v;
}

// Sharp realistic underwater caustic net from dual-layer domain-warped wave ridges
float causticLayer(vec2 uv, float t) {
  vec2 p = uv;
  float w1 = sin(p.x * 1.35 + t * 0.85 + sin(p.y * 1.15 - t * 0.62) * 1.35);
  float w2 = sin(p.y * 1.48 - t * 0.74 + sin(p.x * 1.28 + t * 0.53) * 1.25);
  float w3 = sin((p.x * 0.82 - p.y * 0.94) * 1.65 + t * 0.95);
  float ridge1 = 1.0 - abs(w1 + w2 * 0.65) * 0.58;
  float ridge2 = 1.0 - abs(w2 - w3 * 0.70) * 0.58;
  float c = pow(clamp(ridge1 * ridge2, 0.0, 1.0), 4.5);
  return c;
}

float causticNet(vec2 uv, float t) {
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  float c1 = causticLayer(uv * 0.52, t);
  float c2 = causticLayer((m * uv) * 0.96 + vec2(4.7, -2.3), t * 1.22 + 3.1);
  return (c1 * 0.62 + c2 * 0.68) * 1.35;
}

// Project world position along sun ray up to the water surface, with subtle RGB dispersion
vec3 sampleChromaticCaustics(vec3 worldPos, vec3 normal, float shadowFactor, float ao) {
  float upDot = clamp(dot(normal, uSunDir) * 0.75 + 0.25, 0.0, 1.0);
  if (upDot <= 0.001 || shadowFactor <= 0.001) return vec3(0.0);

  float depthFromSurface = max(uSurfaceY - worldPos.y, 0.5);
  vec2 proj = worldPos.xz + uSunDir.xz / max(uSunDir.y, 0.22) * depthFromSurface;

  // Chromatic dispersion increases slightly with water depth
  float disp = 0.065 * clamp(depthFromSurface * 0.05, 0.3, 1.6);
  float t = uTime * 0.92;
  float r = causticNet(proj + vec2(disp, 0.0), t);
  float g = causticNet(proj, t);
  float b = causticNet(proj - vec2(disp, -disp * 0.6), t);

  // Depth attenuation of crispness (deeper = softer)
  float depthFade = exp(-depthFromSurface * 0.032 / max(uWaterClarity, 0.35));
  // Mask out inside dark caverns via AO & real-time sun shadow
  float mask = upDot * shadowFactor * smoothstep(0.18, 0.68, ao) * depthFade;

  return vec3(r, g * 1.04, b * 1.08) * mask * uCausticIntensity * 1.45;
}

// Physical Beer-Lambert spectral water column colour + view-distance scattering
vec3 applyUnderwaterOptics(vec3 surfaceRadiance, vec3 worldPos, vec3 camPos) {
  vec3 toFrag = worldPos - camPos;
  float dist = length(toFrag);
  vec3 viewDir = toFrag / max(dist, 1e-4);

  // Spectral extinction coefficients (m^-1): red absorbs fastest, cyan/blue penetrates deepest
  float clarityScale = 1.0 / max(uWaterClarity, 0.35);
  vec3 sigmaExt = vec3(0.115, 0.034, 0.021) * clarityScale;

  // Transmittance from fragment to camera
  vec3 transmittance = exp(-sigmaExt * dist);

  // Depth of midpoint in water column determines ambient scatter luminance
  float avgDepth = max(uSurfaceY - 0.5 * (worldPos.y + camPos.y), 0.0);
  vec3 sunVerticalTrans = exp(-vec3(0.085, 0.024, 0.015) * clarityScale * avgDepth * 0.55);

  // Forward-scattering phase (Henyey-Greenstein style glow toward sun & upward)
  float mu = clamp(dot(viewDir, uSunDir), -1.0, 1.0);
  float forwardPhase = 0.55 + 0.85 * pow(max(mu, 0.0), 4.0);
  float upGrad = smoothstep(-0.65, 0.75, viewDir.y);

  vec3 deepScatter = vec3(0.008, 0.068, 0.115);
  vec3 shallowScatter = vec3(0.045, 0.34, 0.42);
  vec3 waterBodyColor = mix(deepScatter, shallowScatter, upGrad) * sunVerticalTrans * forwardPhase * 1.35;

  return surfaceRadiance * transmittance + waterBodyColor * (1.0 - transmittance);
}

// Diver torch spotlight for illuminating deep caverns & red/magenta cave corals
// (Because red light absorbs over long sun paths, turning on a dive torch in caves reveals true vivid coral reds!)
vec3 computeTorchLight(vec3 worldPos, vec3 normal, vec3 viewDir, vec3 albedo, float roughness) {
  if (uTorchOn < 0.5) return vec3(0.0);
  vec3 toLight = uTorchPos - worldPos;
  float dist = length(toLight);
  vec3 L = toLight / max(dist, 1e-4);

  float spotCos = dot(-L, normalize(uTorchDir));
  float cone = smoothstep(0.66, 0.93, spotCos);
  if (cone <= 0.001) return vec3(0.0);

  float atten = cone / (1.0 + 0.045 * dist + 0.009 * dist * dist);
  // Short-path Beer-Lambert along torch beam
  vec3 beamAbsorb = exp(-vec3(0.055, 0.018, 0.012) * dist);

  float ndl = max(dot(normal, L), 0.0);
  vec3 H = normalize(L + viewDir);
  float specPow = mix(96.0, 12.0, roughness);
  float spec = pow(max(dot(normal, H), 0.0), specPow) * mix(0.35, 0.04, roughness);

  vec3 torchColor = vec3(1.55, 1.42, 1.25) * 2.8;
  return (albedo * ndl + vec3(spec)) * torchColor * atten * beamAbsorb;
}

// Coherent oceanic swell + travelling current gust vector for sea vegetation
vec3 computeSeaCurrentOffset(vec3 worldBase, float heightFrac, float stiffness, float phase) {
  // Primary slow oceanic surge (incommensurable periods so it never looks looped)
  float t = uTime;
  vec2 mainDir = normalize(vec2(0.78, -0.62));
  vec2 crossDir = vec2(0.62, 0.78);

  float surge = sin(t * 0.72 + dot(worldBase.xz, mainDir) * 0.085 + phase) * 0.65
              + sin(t * 0.43 + dot(worldBase.xz, mainDir) * 0.045) * 0.45;

  // Travelling wave ripple climbing up the frond/stipe
  float flutter = sin(t * 2.15 - heightFrac * 3.8 + phase * 2.3) * 0.22;
  float crossSway = cos(t * 0.59 + dot(worldBase.xz, crossDir) * 0.09 + phase * 1.7) * 0.28;

  float bend = pow(clamp(heightFrac, 0.0, 1.0), 1.55) * (1.0 - stiffness) * uCurrentStrength;

  vec2 horiz = (mainDir * (surge + flutter) + crossDir * crossSway) * bend;
  // Length-preserving vertical droop when bent horizontally
  float droop = -0.22 * dot(horiz, horiz);
  return vec3(horiz.x, droop, horiz.y);
}
`;
