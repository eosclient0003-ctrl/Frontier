// Environment: gradient sky with sun disc, animated ocean shader, sun + shadows.
import * as THREE from 'three';

const ACES = `
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0);
}`;

/* ------------------------------------------------------------------ SKY */
const skyVert = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // pin to far plane
}`;

const skyFrag = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uExposure;
uniform float uRaw; // 1 = linear output for PMREM capture
${ACES}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 zenith  = vec3(0.055, 0.23, 0.55);
  vec3 horizon = vec3(0.62, 0.76, 0.86);
  vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
  // below horizon: sea haze
  col = mix(vec3(0.30, 0.44, 0.52), col, smoothstep(-0.05, 0.02, h));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunCol * (pow(sd, 1400.0) * 30.0 + pow(sd, 40.0) * 0.55 + pow(sd, 5.0) * 0.10);
  if (uRaw < 0.5) {
    col = aces(col * uExposure);
    col = pow(col, vec3(1.0 / 2.2));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeSky(exposure) {
  const geo = new THREE.SphereGeometry(8000, 48, 24);
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(1.0, 0.93, 0.82) },
      uExposure: { value: exposure },
      uRaw: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  // second copy (raw linear) used only for environment-map baking
  const rawMat = mat.clone();
  rawMat.uniforms.uRaw.value = 1;
  rawMat.uniforms.uSunDir = mat.uniforms.uSunDir;   // share sun
  rawMat.uniforms.uSunCol = mat.uniforms.uSunCol;
  const pmremScene = new THREE.Scene();
  pmremScene.add(new THREE.Mesh(geo, rawMat));

  return { mesh, mat, pmremScene };
}

/* ---------------------------------------------------------------- WATER */
const waterVert = /* glsl */`
uniform float uTime;
varying vec3 vWorld;
varying vec3 vSwellN;
varying float vH;
void main(){
  vec3 p = position;
  vec2 xz = p.xz;
  vec2 d1 = vec2(0.928, 0.371);
  vec2 d2 = vec2(-0.514, 0.857);
  float k1 = 0.0075, k2 = 0.0135;
  float ph1 = dot(xz, d1) * k1 + uTime * 0.55;
  float ph2 = dot(xz, d2) * k2 + uTime * 0.80;
  float a1 = 0.9, a2 = 0.45;
  float h = sin(ph1) * a1 + sin(ph2) * a2;
  p.y += h;
  float dhx = cos(ph1) * a1 * k1 * d1.x + cos(ph2) * a2 * k2 * d2.x;
  float dhz = cos(ph1) * a1 * k1 * d1.y + cos(ph2) * a2 * k2 * d2.y;
  vSwellN = normalize(vec3(-dhx, 1.0, -dhz));
  vH = h;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const waterFrag = /* glsl */`
precision highp float;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uHaze;
uniform float uExposure;
varying vec3 vWorld;
varying vec3 vSwellN;
varying float vH;
${ACES}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
void main(){
  vec2 q = vWorld.xz;
  float t = uTime;
  // per-fragment high-frequency chop -> crisp normals at any distance
  vec2 d3 = vec2(0.8, 0.6), d4 = vec2(-0.44, 0.896), d5 = vec2(0.196, -0.98);
  float k3 = 0.09, k4 = 0.17, k5 = 0.153;
  float p3 = dot(q, d3) * k3 + t * 1.6;
  float p4 = dot(q, d4) * k4 + t * 2.2;
  float p5 = dot(q, d5) * k5 + t * 1.9;
  float a3 = 0.10, a4 = 0.05, a5 = 0.04;
  float dhx = cos(p3)*a3*k3*d3.x + cos(p4)*a4*k4*d4.x + cos(p5)*a5*k5*d5.x;
  float dhz = cos(p3)*a3*k3*d3.y + cos(p4)*a4*k4*d4.y + cos(p5)*a5*k5*d5.y;
  vec3 N = normalize(vSwellN + vec3(-dhx, 0.0, -dhz));
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 L = normalize(uSunDir);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  float crest = vH + (sin(p3) * a3 + sin(p4) * a4) * 3.0;
  vec3 base = mix(uDeep, uShallow, clamp(crest * 0.45 + 0.5, 0.0, 1.0));
  vec3 col = mix(base, uSky, clamp(fres * 0.9, 0.0, 1.0));
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  col += uSunCol * (pow(nh, 480.0) * 2.6 + pow(nh, 60.0) * 0.16);
  float foamN = vnoise(q * 1.3 + vec2(t * 0.35, -t * 0.22));
  float foam = smoothstep(1.05, 1.7, crest + foamN * 0.55);
  foam += smoothstep(0.80, 1.0, vnoise(q * 0.5 + vec2(-t * 0.06, t * 0.05))) * 0.14;
  col = mix(col, vec3(0.90, 0.95, 0.97), clamp(foam, 0.0, 1.0) * 0.55);
  float dist = length(vWorld.xz - cameraPosition.xz);
  col = mix(col, uHaze, smoothstep(700.0, 5200.0, dist));
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeWater(exposure) {
  const geo = new THREE.PlaneGeometry(24000, 24000, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: waterVert,
    fragmentShader: waterFrag,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(1.0, 0.93, 0.82) },
      uDeep: { value: new THREE.Color('#04222e') },
      uShallow: { value: new THREE.Color('#0a5466') },
      uSky: { value: new THREE.Color('#7fb2d8') },
      uHaze: { value: new THREE.Color('#c9dde8') },
      uExposure: { value: exposure },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/* ----------------------------------------------------------------- SUN */
export function makeSun() {
  const light = new THREE.DirectionalLight('#fff2e0', 3.2);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.left = -85;
  light.shadow.camera.right = 85;
  light.shadow.camera.top = 85;
  light.shadow.camera.bottom = -85;
  light.shadow.camera.near = 40;
  light.shadow.camera.far = 620;
  light.shadow.bias = -0.0003;
  light.shadow.normalBias = 0.35;
  const target = new THREE.Object3D();
  return { light, target };
}

/** Sun direction from azimuth (deg) + fixed elevation. */
export function sunVector(azDeg) {
  const az = azDeg * Math.PI / 180;
  const el = 52 * Math.PI / 180;
  return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
}
