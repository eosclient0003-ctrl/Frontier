/*==========================================================================================================================================
                                          ROCK2WINDEROSIONSIMULATION.JS
==========================================================================================================================================*/
// Realtime wind-erosion simulation for RockFormation 2.0 (3D SDF rock volume).
//
// Uses the SAME wind erosion model as the reference TerrainStudio:
//   https://github.com/eosclient0001-rgb/Frontier/commit/5079e133744eef7bb3a8bd22cab148d1fc4e3325
//
// The wind model is not reinvented here — it is ported directly from the reference:
//   - WindRegime.js        (wind-regime.js)       : time-varying wind direction / weather spells
//   - WindFieldDebug.js    (wind-field-debug.js)   : the SAME flow-field model (gust wander, wrap-around
//                                                    terrain deflection, crest speedup, lee separation /
//                                                    wake reattachment) + compass/debug helpers
//   - Abrasion/deflation formulas mirror the reference terrain-integrator wind block
//     (erosion-shaders.js) — windward abrasion, shelter/lee exposure, threshold shear,
//     saltation-curtain height bias, fluting, sand supply / hardness resistance.
//
// Adaptation for RockFormation 2.0:
//   The reference operates on a 2.5D heightfield terrain. RockFormation 2.0 is a 3D SDF rock.
//   We build a 2D heightfield proxy of the rock surface, run the SAME reference wind flow model
//   over that proxy (sampleWindVector), compute wind erosion depth per XZ cell using the same
//   physics, and apply the accumulated erosion back to the 3D SDF volume as a realtime carve
//   pass. The wind direction regime, flow field, and erosion parameters are identical.

import {
    normalizeWindShiftMode,
    windShiftModeValue,
    windShiftModeLabel,
    windAngleDeltaDeg,
    effectiveWindAzimuthAtStep,
    effectiveWindAzimuthDeg,
    windCyclesAtStep,
    windShiftOffsetDeg,
    describeWindRegime,
    sampleWindDirectionSequenceDeg
} from './WindRegime.js';

import {
    sampleWindVector,
    buildWindVectorField,
    windCompassFromAzimuth,
    windSpeedColor,
    WIND_SPEED_REF_MAX,
    fbm2D
} from './WindFieldDebug.js';

export {
    normalizeWindShiftMode,
    windShiftModeValue,
    windShiftModeLabel,
    windAngleDeltaDeg,
    effectiveWindAzimuthAtStep,
    effectiveWindAzimuthDeg,
    windCyclesAtStep,
    windShiftOffsetDeg,
    describeWindRegime,
    sampleWindDirectionSequenceDeg,
    sampleWindVector,
    buildWindVectorField,
    windCompassFromAzimuth,
    windSpeedColor,
    WIND_SPEED_REF_MAX
};

/*==========================================================================================================================================
                                                1. DEFAULT PARAMS (same as reference wind-erosion layer)
===========================================================================================================================================*/

export const DEFAULT_ROCK2_WIND_PARAMS = Object.freeze({
    // Same wind params/defaults as reference TerrainStudio (erosion-presets.js / terrain-stack-pipeline.js)
    windSpeed: 0.58,
    windAzimuth: 35,
    windShiftMode: 1,        // 0=fixed, 1=variable wind rose, 2=weather-front sectors, 3=full wind rose
    windShiftRange: 55,
    windShiftPeriod: 720,
    dryAeolianMode: 0.0,
    windErosionRate: 0.85,
    windAbrasion: 0.90,
    windDeflation: 0.65,
    windDeposition: 0.55,
    windTurbulence: 0.65,
    windGustiness: 0.45,
    windSandSupply: 0.65,
    windCurtainHeight: 0.42,
    windStreamlining: 0.55,
    windFluting: 0.65,
    // Rock 2.0 realtime sim controls
    simStrength: 1.0,
    simRate: 1.0,
    maxErosionDepth: 0.45,
    seed: 1337
});

export function normalizeRock2WindParams(raw = {}) {
    const p = raw || {};
    const n = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    return {
        windSpeed: clamp(n(p.windSpeed, DEFAULT_ROCK2_WIND_PARAMS.windSpeed), 0, 2),
        windAzimuth: clamp(n(p.windAzimuth, DEFAULT_ROCK2_WIND_PARAMS.windAzimuth), -180, 180),
        windShiftMode: normalizeWindShiftMode(p.windShiftMode ?? DEFAULT_ROCK2_WIND_PARAMS.windShiftMode),
        windShiftRange: clamp(n(p.windShiftRange, DEFAULT_ROCK2_WIND_PARAMS.windShiftRange), 0, 180),
        windShiftPeriod: clamp(n(p.windShiftPeriod, DEFAULT_ROCK2_WIND_PARAMS.windShiftPeriod), 60, 36000),
        dryAeolianMode: clamp(n(p.dryAeolianMode, DEFAULT_ROCK2_WIND_PARAMS.dryAeolianMode), 0, 1),
        windErosionRate: clamp(n(p.windErosionRate, DEFAULT_ROCK2_WIND_PARAMS.windErosionRate), 0, 2),
        windAbrasion: clamp(n(p.windAbrasion, DEFAULT_ROCK2_WIND_PARAMS.windAbrasion), 0, 2),
        windDeflation: clamp(n(p.windDeflation, DEFAULT_ROCK2_WIND_PARAMS.windDeflation), 0, 2),
        windDeposition: clamp(n(p.windDeposition, DEFAULT_ROCK2_WIND_PARAMS.windDeposition), 0, 2),
        windTurbulence: clamp(n(p.windTurbulence, DEFAULT_ROCK2_WIND_PARAMS.windTurbulence), 0, 1),
        windGustiness: clamp(n(p.windGustiness, DEFAULT_ROCK2_WIND_PARAMS.windGustiness), 0, 1),
        windSandSupply: clamp(n(p.windSandSupply, DEFAULT_ROCK2_WIND_PARAMS.windSandSupply), 0, 2),
        windCurtainHeight: clamp(n(p.windCurtainHeight, DEFAULT_ROCK2_WIND_PARAMS.windCurtainHeight), 0.03, 1),
        windStreamlining: clamp(n(p.windStreamlining, DEFAULT_ROCK2_WIND_PARAMS.windStreamlining), 0, 1),
        windFluting: clamp(n(p.windFluting, DEFAULT_ROCK2_WIND_PARAMS.windFluting), 0, 1),
        simStrength: clamp(n(p.simStrength, DEFAULT_ROCK2_WIND_PARAMS.simStrength), 0, 5),
        simRate: clamp(n(p.simRate, DEFAULT_ROCK2_WIND_PARAMS.simRate), 0.01, 10),
        maxErosionDepth: clamp(n(p.maxErosionDepth, DEFAULT_ROCK2_WIND_PARAMS.maxErosionDepth), 0.001, 5),
        seed: Math.round(n(p.seed, DEFAULT_ROCK2_WIND_PARAMS.seed)) | 0
    };
}

/*==========================================================================================================================================
                                                2. SIMULATION STATE
===========================================================================================================================================*/

export function createRock2WindSimState(gridRes = 128) {
    const res = Math.max(32, Math.min(256, gridRes | 0));
    return {
        gridRes: res,
        // 2D grids over rock XZ footprint (row-major, z * res + x)
        heightTop: new Float32Array(res * res),      // highest rock surface Y (world)
        heightBottom: new Float32Array(res * res),   // lowest rock surface Y (world)
        solidMask: new Uint8Array(res * res),        // 1 where rock exists in column
        erosionDepth: new Float32Array(res * res),   // accumulated wind erosion depth (meters)
        exposureCache: new Float32Array(res * res),  // last wind exposure (debug)
        flowSpeedCache: new Float32Array(res * res), // last flow speed (debug)
        // simulation runtime
        playing: false,
        stepCount: 0,
        simTime: 0,
        accumDt: 0,
        lastStepMs: 0,
        totalEroded: 0,
        // bounds of the proxy grid (world space)
        minX: -3, maxX: 3, minZ: -3, maxZ: 3, minY: 0, maxY: 4,
        cellSize: 1,
        dirtyProxy: true,
        dirtyApply: true
    };
}

export function syncRock2WindDirection(state, params, stepCountOverride = null) {
    if (!state) return null;
    const p = normalizeRock2WindParams(params || {});
    const regimeParams = {
        windAzimuth: p.windAzimuth,
        windShiftMode: p.windShiftMode,
        windShiftRange: p.windShiftRange,
        windShiftPeriod: p.windShiftPeriod,
        seed: p.seed
    };
    const stepCount = Number.isFinite(stepCountOverride) ? stepCountOverride : (state.stepCount || 0);
    const effectiveAzimuth = effectiveWindAzimuthAtStep(regimeParams, stepCount);
    const azRad = (effectiveAzimuth * Math.PI) / 180;
    state._windDirX = Math.cos(azRad);
    state._windDirZ = Math.sin(azRad);
    state._effectiveAzimuthDeg = effectiveAzimuth;
    state._regimeLabel = describeWindRegime(regimeParams);
    return effectiveAzimuth;
}

export function resetRock2WindSimState(state) {
    if (!state) return;
    state.erosionDepth.fill(0);
    state.exposureCache.fill(0);
    state.flowSpeedCache.fill(0);
    state.stepCount = 0;
    state.simTime = 0;
    state.accumDt = 0;
    state.lastStepMs = 0;
    state.totalEroded = 0;
    state.dirtyApply = true;
    // keep direction consistent with params that will be synced by caller
}


/*==========================================================================================================================================
                                            3. HEIGHT PROXY (rock surface for wind flow)
===========================================================================================================================================*/

/**
 * Build a 2D XZ heightfield proxy of the rock from a CPU SDF sampler.
 * The reference wind model operates on a heightfield; this gives it the rock's shape.
 *
 * sdfAt(wx, wy, wz) -> signed distance (negative = inside rock)
 */
export function buildRock2WindHeightProxy(state, sdfAt, bounds, options = {}) {
    if (!state || typeof sdfAt !== 'function' || !bounds) return false;
    const res = state.gridRes;
    const minX = Number(bounds.minX ?? -3);
    const maxX = Number(bounds.maxX ?? 3);
    const minZ = Number(bounds.minZ ?? -3);
    const maxZ = Number(bounds.maxZ ?? 3);
    const minY = Number(bounds.minY ?? 0);
    const maxY = Number(bounds.maxY ?? 4);

    state.minX = minX; state.maxX = maxX;
    state.minZ = minZ; state.maxZ = maxZ;
    state.minY = minY; state.maxY = maxY;
    state.cellSize = Math.max((maxX - minX) / Math.max(1, res - 1), (maxZ - minZ) / Math.max(1, res - 1), 0.01);

    const ySteps = Math.max(24, Math.min(96, options.ySteps || 64));
    const dy = (maxY - minY) / Math.max(1, ySteps - 1);
    // small margin so we don't miss surface at exact bounds
    const yStart = minY - dy * 0.5;
    const yEnd = maxY + dy * 0.5;
    const totalYSteps = Math.max(8, Math.ceil((yEnd - yStart) / dy));

    state.heightTop.fill(minY);
    state.heightBottom.fill(maxY);
    state.solidMask.fill(0);

    for (let iz = 0; iz < res; iz++) {
        const wz = minZ + (iz / Math.max(1, res - 1)) * (maxZ - minZ);
        for (let ix = 0; ix < res; ix++) {
            const wx = minX + (ix / Math.max(1, res - 1)) * (maxX - minX);
            let top = -Infinity;
            let bottom = Infinity;
            let solid = 0;
            let prevD = null;
            let prevY = 0;
            for (let iy = 0; iy <= totalYSteps; iy++) {
                const wy = yStart + iy * dy;
                const d = sdfAt(wx, wy, wz);
                if (d <= 0) {
                    solid = 1;
                    if (wy > top) top = wy;
                    if (wy < bottom) bottom = wy;
                }
                // detect surface crossing for better top estimate
                if (prevD !== null && prevD > 0 && d <= 0) {
                    // entering rock (going up): refine crossing
                    const t = prevD / (prevD - d + 1e-9);
                    const yCross = prevY + (wy - prevY) * t;
                    if (yCross < bottom) bottom = yCross;
                } else if (prevD !== null && prevD <= 0 && d > 0) {
                    // leaving rock (going up): refine top
                    const t = prevD / (prevD - d + 1e-9);
                    const yCross = prevY + (wy - prevY) * t;
                    if (yCross > top) top = yCross;
                }
                prevD = d;
                prevY = wy;
            }
            const idx = iz * res + ix;
            if (solid) {
                state.solidMask[idx] = 1;
                state.heightTop[idx] = top;
                state.heightBottom[idx] = bottom;
            } else {
                state.solidMask[idx] = 0;
                // Use ground level as base for flow field (so wind flows around the rock)
                state.heightTop[idx] = minY;
                state.heightBottom[idx] = minY;
            }
        }
    }

    state.dirtyProxy = false;
    state.dirtyApply = true;
    return true;
}

/** Height sampler for the reference wind flow model (sampleWindVector). */
export function getRock2WindHeightAt(state, wx, wz) {
    if (!state) return 0;
    const res = state.gridRes;
    const minX = state.minX, maxX = state.maxX, minZ = state.minZ, maxZ = state.maxZ;
    const u = Math.max(0.001, Math.min(0.999, (wx - minX) / Math.max(1e-6, (maxX - minX)))) * (res - 1);
    const v = Math.max(0.001, Math.min(0.999, (wz - minZ) / Math.max(1e-6, (maxZ - minZ)))) * (res - 1);
    const ix = Math.min(res - 2, Math.max(0, Math.floor(u)));
    const iz = Math.min(res - 2, Math.max(0, Math.floor(v)));
    const fx = u - ix;
    const fz = v - iz;
    const i00 = iz * res + ix;
    const i10 = i00 + 1;
    const i01 = i00 + res;
    const i11 = i01 + 1;
    const h = state.heightTop;
    const a = h[i00] * (1 - fx) + h[i10] * fx;
    const b = h[i01] * (1 - fx) + h[i11] * fx;
    return a * (1 - fz) + b * fz;
}

function _sampleGridBilinear(grid, res, minX, maxX, minZ, maxZ, wx, wz) {
    const u = Math.max(0.001, Math.min(0.999, (wx - minX) / Math.max(1e-6, (maxX - minX)))) * (res - 1);
    const v = Math.max(0.001, Math.min(0.999, (wz - minZ) / Math.max(1e-6, (maxZ - minZ)))) * (res - 1);
    const ix = Math.min(res - 2, Math.max(0, Math.floor(u)));
    const iz = Math.min(res - 2, Math.max(0, Math.floor(v)));
    const fx = u - ix;
    const fz = v - iz;
    const i00 = iz * res + ix;
    const a = grid[i00] * (1 - fx) + grid[i00 + 1] * fx;
    const b = grid[i00 + res] * (1 - fx) + grid[i00 + res + 1] * fx;
    return a * (1 - fz) + b * fz;
}

/*==========================================================================================================================================
                                        4. WIND EROSION STEP (same model as reference shader)
===========================================================================================================================================*/

function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
    return t * t * (3 - 2 * t);
}
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function mix(a, b, t) { return a + (b - a) * t; }

function ridgedFbm2D(px, py, octaves, roughness) {
    // Mirrors the ridged FBM used by the reference terrain wind fluting.
    let sum = 0;
    let amp = 0.55;
    let freq = 1.0;
    let norm = 0;
    let prev = 1.0;
    const rough = clamp(roughness, 0.35, 0.75);
    for (let i = 0; i < 8 && i < octaves; i++) {
        const n = Math.sin(px * freq * 1.7 + py * freq * 1.3) * 0.5
            + Math.sin(px * freq * 2.9 - py * freq * 2.1 + 1.7) * 0.25
            + Math.sin((px + py) * freq * 4.3 + 0.3) * 0.25;
        let r = 1.0 - Math.abs(n);
        r = r * r * prev;
        sum += r * amp;
        norm += amp;
        prev = r;
        freq *= 2.03;
        amp *= rough;
    }
    return norm > 1e-5 ? sum / norm : 0;
}

// Local 2D noise helper (cheap, deterministic) for fluting warp. We reuse
// sampleWindVector's flow model for the main field; this is only for fluting.
function _fract(x) { return x - Math.floor(x); }
function _hash2(px, py) {
    // same style as reference hash12
    const x = _fract(px * 0.1031);
    const y = _fract(py * 0.1031);
    const z = x;
    const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
    const xx = x + d;
    const yy = y + d;
    const zz = z + d;
    return _fract((xx + yy) * zz);
}
function _noise2D(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = _hash2(ix, iy);
    const b = _hash2(ix + 1, iy);
    const c = _hash2(ix, iy + 1);
    const d = _hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}
function _fbm2D(px, py, octaves, roughness) {
    let sum = 0, amp = 0.5, norm = 0, x = px, y = py;
    const rough = clamp(roughness, 0.35, 0.72);
    for (let i = 0; i < 8 && i < octaves; i++) {
        sum += amp * _noise2D(x, y);
        norm += amp;
        const nx = (0.80 * x + 0.60 * y) * 2.03 + 17.1;
        const ny = (-0.60 * x + 0.80 * y) * 2.03 + 31.7;
        x = nx; y = ny; amp *= rough;
    }
    return sum / Math.max(norm, 1e-4);
}

/**
 * Advance wind erosion by one simulation tick.
 *
 * Uses the SAME reference wind flow model (sampleWindVector from WindFieldDebug.js)
 * and the SAME erosion physics structure as the reference terrain-integrator wind block.
 *
 * @param {object} state  - Rock2 wind sim state (createRock2WindSimState)
 * @param {object} params - wind layer params (reference wind-erosion param names)
 * @param {number} dt     - simulation dt (seconds-like step unit; scaled internally)
 * @returns {object} step stats
 */
export function stepRock2WindErosion(state, params, dt = 0.35) {
    if (!state) return null;
    const p = normalizeRock2WindParams(params);
    const res = state.gridRes;
    const minX = state.minX, maxX = state.maxX, minZ = state.minZ, maxZ = state.maxZ;
    const cellSize = state.cellSize;

    // Wind regime (same as reference): direction shifts over time via weather spells.
    const regimeParams = {
        windAzimuth: p.windAzimuth,
        windShiftMode: p.windShiftMode,
        windShiftRange: p.windShiftRange,
        windShiftPeriod: p.windShiftPeriod,
        seed: p.seed
    };
    const stepCount = state.stepCount || 0;
    const effectiveAzimuth = effectiveWindAzimuthAtStep(regimeParams, stepCount);
    const phase = stepCount; // gust advection phase (same as reference uWindPhase / domain.w usage)

    // Build a height sampler closure over the rock proxy (same shape expected by sampleWindVector).
    const heightAt = (wx, wz) => getRock2WindHeightAt(state, wx, wz);

    const flowParams = {
        azimuthDeg: effectiveAzimuth,
        windSpeed: p.windSpeed,
        turbulence: p.windTurbulence,
        streamlining: p.windStreamlining,
        seed: p.seed,
        cellSize,
        phase,
        step: stepCount
    };

    const simRate = p.simRate;
    const strength = p.simStrength;
    const erosionRate = p.windErosionRate;
    const abrasionRate = p.windAbrasion;
    const deflationRate = p.windDeflation;
    const depositionRate = p.windDeposition;
    const sandSupplyParam = p.windSandSupply;
    const curtainHeight = p.windCurtainHeight;
    const fluting = p.windFluting;
    const streamlining = p.windStreamlining;
    const gustiness = p.windGustiness;
    const maxDepth = p.maxErosionDepth;

    // Relief scale for saltation curtain / local relief normalization.
    const reliefScale = Math.max(0.25, (state.maxY - state.minY));

    let erodedCells = 0;
    let totalDelta = 0;
    let maxExposure = 0;
    let avgSpeed = 0;
    let speedSamples = 0;

    // March over the grid. We use the reference flow model per cell.
    // (This is 128x128 max per tick = cheap.)
    for (let iz = 1; iz < res - 1; iz++) {
        const wz = minZ + (iz / Math.max(1, res - 1)) * (maxZ - minZ);
        for (let ix = 1; ix < res - 1; ix++) {
            const wx = minX + (ix / Math.max(1, res - 1)) * (maxX - minX);
            const idx = iz * res + ix;
            if (!state.solidMask[idx]) {
                state.exposureCache[idx] = 0;
                state.flowSpeedCache[idx] = 0;
                continue;
            }

            // 1) SAME wind flow model as reference (gust-advected, wrap-deflected, sheltered).
            const flow = sampleWindVector(flowParams, wx, wz, heightAt);
            state.exposureCache[idx] = flow.exposure;
            state.flowSpeedCache[idx] = flow.speed;
            avgSpeed += flow.speed;
            speedSamples++;
            if (flow.exposure > maxExposure) maxExposure = flow.exposure;

            // 2) Local slope/gradient from rock height proxy (same as reference uses hGrad).
            const hC = state.heightTop[idx];
            const hR = state.heightTop[idx + 1];
            const hL = state.heightTop[idx - 1];
            const hU = state.heightTop[idx + res];
            const hD = state.heightTop[idx - res];
            const gradX = (hR - hL) / (2 * cellSize);
            const gradZ = (hU - hD) / (2 * cellSize);
            const slopeAlongW = gradX * flow.dirX + gradZ * flow.dirZ;
            const tangentialSlope = clamp(Math.hypot(gradX, gradZ) - Math.abs(slopeAlongW), 0.0, 1.2);
            const convexityW = clamp((hC - 0.25 * (hR + hL + hU + hD)) / Math.max(cellSize, 0.001) * 0.18, -0.4, 1.2);

            // 3) Exposure / shelter (same structure as reference terrain integrator).
            // sampleWindVector already gives us exposure (includes separation, reattachment, shadow).
            // We also use slopeAlongW for windward/lee gating like the reference.
            const windExposure = clamp(flow.exposure, 0.12, 1.12);
            const separatedWake = clamp(flow.separatedWake ?? flow.shadow ?? 0, 0.0, 1.0);
            const leeReattachment = clamp(flow.reattachment ?? 0, 0.0, 1.0);

            // 4) Threshold shear (Bagnold/Kok excess-shear form) — same as reference.
            const wPow = p.windSpeed * (0.55 + 0.45 * 1.0) * flow.gust
                       * (flow.crestSpeedup || 1.0) * (1.0 + 0.55 * (flow.wrapDeflect || 0.0));
            const localShear = wPow * windExposure;
            const thresholdShear = (0.20 + 0.16 * (1.0 - clamp(sandSupplyParam, 0.0, 1.2)))
                                 * clamp(1.0 + 0.45 * slopeAlongW, 0.55, 1.75);
            const excessShear = clamp(
                (localShear * localShear - thresholdShear * thresholdShear) / Math.max(1.0 - thresholdShear * thresholdShear, 0.25),
                0.0, 1.75
            );
            if (excessShear <= 0.001) continue;

            // 5) Abrasion gate (same as reference): head-on windward OR reattached flow along flank.
            const abrasionGate = Math.max(
                smoothstep(-0.25, 0.05, slopeAlongW),
                leeReattachment * smoothstep(0.08, 0.65, tangentialSlope)
            );
            if (abrasionGate <= 0.01) continue;

            // 6) Face exposure (same structure as reference).
            const faceExposure = clamp(
                0.18 + 0.95 * smoothstep(0.03, 0.75, slopeAlongW)
                     + 0.85 * smoothstep(0.05, 0.80, tangentialSlope) * (0.35 + 0.65 * streamlining)
                     + 0.55 * leeReattachment * smoothstep(0.08, 0.70, tangentialSlope)
                     + 0.35 * Math.max(convexityW, 0.0),
                0.0, 1.65
            );

            // 7) Saltation curtain (same as reference) — basal undercut bias.
            // For a rock, use local height above ground as relief proxy.
            const localReliefN = clamp(Math.max(hC - state.minY, 0.0) / reliefScale, 0.0, 1.25);
            const curtainCentre = mix(0.035, 0.30, curtainHeight);
            const curtainWidth = mix(0.055, 0.24, curtainHeight);
            const curtainDist = (localReliefN - curtainCentre) / curtainWidth;
            const saltationCurtain = 0.24 + 0.76 * Math.exp(-curtainDist * curtainDist);

            // 8) Fluting (same structure as reference): ridged noise warped along flow.
            const alongWindCoord = wx * flow.dirX + wz * flow.dirZ;
            const crossWindCoord = wx * (-flow.dirZ) + wz * (flow.dirX);
            const fluteWarp = (fbm2D(alongWindCoord * 0.012, hC * 0.018 + p.seed * 0.013, 3, 0.52) - 0.5) * 18.0;
            // ridged flute noise (approximation of reference ridgedFbm2D)
            const fluteNoise = ridgedFbm2D((crossWindCoord + fluteWarp) * 0.105, hC * 0.040 + alongWindCoord * 0.006 + 11.1 + p.seed * 0.017, 3, 0.55);
            const fluteGate = mix(1.0, 0.42 + 1.35 * smoothstep(0.42, 0.90, fluteNoise), fluting);

            // 9) Sand supply / hardness (bare rock: ambient sand supply, fixed hardness baseline).
            const sandSupply = clamp(sandSupplyParam * 0.78 + 0.25, 0.0, 1.60);
            const hardnessResist = 0.22 + 2.70 * 0.45 * 0.45; // medium-hard rock baseline
            const abrasiveShear = Math.sqrt(excessShear);
            const sandShield = 1.0; // bare exposed rock

            // 10) Final abrasion rate (same formula structure as reference).
            const abrade = abrasiveShear * abrasionGate * abrasionRate * faceExposure * windExposure * sandShield
                         * saltationCurtain * fluteGate * sandSupply
                         * 0.020 * dt * simRate * erosionRate;

            // Deflation: removes a little extra from exposed convex faces (reference windDeflation param).
            const deflation = deflationRate * 0.004 * windExposure * abrasionGate * Math.max(0, convexityW)
                            * (0.25 + 0.75 * sandSupplyParam) * dt * simRate * erosionRate;

            // Small lee deposition reduction (negative erosion = deposition) in separated wake.
            // Reference has sand deposition in lee; for rocks-only this is subtle (dust/sand trapped in lee).
            const leeDeposit = depositionRate * 0.003 * separatedWake * (1.0 - abrasionGate)
                             * sandSupplyParam * dt * simRate;

            let delta = (abrade + deflation - leeDeposit) * strength;
            if (delta <= 0 && leeDeposit <= 0) continue;

            // Accumulate, clamped.
            const prev = state.erosionDepth[idx];
            const next = clamp(prev + delta, -maxDepth * 0.15, maxDepth); // allow slight deposition
            const applied = next - prev;
            if (Math.abs(applied) < 1e-8) continue;
            state.erosionDepth[idx] = next;
            totalDelta += Math.max(0, applied);
            erodedCells++;
        }
    }

    // Gentle diffusion pass to avoid voxel stair-steps in the erosion field.
    // (Small, keeps it stable and natural.)
    const src = state.erosionDepth;
    const tmp = state._erosionTmp || (state._erosionTmp = new Float32Array(src.length));
    tmp.set(src);
    for (let iz = 1; iz < res - 1; iz++) {
        for (let ix = 1; ix < res - 1; ix++) {
            const idx = iz * res + ix;
            if (!state.solidMask[idx]) continue;
            const c = src[idx];
            const l = src[idx - 1], r = src[idx + 1], u = src[idx - res], d = src[idx + res];
            tmp[idx] = c * 0.72 + (l + r + u + d) * 0.07;
        }
    }
    state.erosionDepth.set(tmp);

    // Store effective wind direction (same convention as reference: dir = (cos(az), sin(az)) in XZ).
    const azRad = (effectiveAzimuth * Math.PI) / 180;
    state._windDirX = Math.cos(azRad);
    state._windDirZ = Math.sin(azRad);
    state._effectiveAzimuthDeg = effectiveAzimuth;
    state._regimeLabel = describeWindRegime(regimeParams);

    state.stepCount = stepCount + 1;
    state.simTime += dt * simRate;
    state.lastStepMs = performance.now();
    state.totalEroded += totalDelta;
    state.dirtyApply = true;

    return {
        stepCount: state.stepCount,
        simTime: state.simTime,
        effectiveAzimuth,
        windDirX: state._windDirX,
        windDirZ: state._windDirZ,
        erodedCells,
        totalDelta,
        avgFlowSpeed: speedSamples > 0 ? avgSpeed / speedSamples : 0,
        maxExposure
    };
}

/*==========================================================================================================================================
                                            5. DEBUG FIELD (same reference model)
===========================================================================================================================================*/

/**
 * Build wind debug arrows over the rock footprint using the SAME reference
 * wind-field model (sampleWindVector / buildWindVectorField logic).
 */
export function buildRock2WindDebugField(state, params, options = {}) {
    if (!state) return { arrows: [], meta: null };
    const p = normalizeRock2WindParams(params || {});
    const regimeParams = {
        windAzimuth: p.windAzimuth,
        windShiftMode: p.windShiftMode,
        windShiftRange: p.windShiftRange,
        windShiftPeriod: p.windShiftPeriod,
        seed: p.seed
    };
    const stepCount = state.stepCount || 0;
    const effectiveAzimuth = effectiveWindAzimuthAtStep(regimeParams, stepCount);
    const phase = stepCount;

    const minX = state.minX, maxX = state.maxX, minZ = state.minZ, maxZ = state.maxZ;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const centerX = (minX + maxX) * 0.5;
    const centerZ = (minZ + maxZ) * 0.5;
    const extent = Math.max(spanX, spanZ) * 0.5 * 1.02;
    const divisions = Math.max(7, Math.min(25, options.divisions || 15));
    const spacing = (extent * 2) / Math.max(1, divisions - 1);

    const flowParams = {
        azimuthDeg: effectiveAzimuth,
        windSpeed: p.windSpeed,
        turbulence: p.windTurbulence,
        streamlining: p.windStreamlining,
        seed: p.seed,
        cellSize: state.cellSize,
        phase,
        step: stepCount
    };

    const heightAt = (wx, wz) => getRock2WindHeightAt(state, wx, wz);
    const arrows = [];
    for (let j = 0; j < divisions; j++) {
        for (let i = 0; i < divisions; i++) {
            const wx = centerX - extent + i * spacing;
            const wz = centerZ - extent + j * spacing;
            const v = sampleWindVector(flowParams, wx, wz, heightAt);
            // Skip arrows far outside the rock footprint where there's no useful info.
            const inBounds = wx >= minX - state.cellSize * 2 && wx <= maxX + state.cellSize * 2
                          && wz >= minZ - state.cellSize * 2 && wz <= maxZ + state.cellSize * 2;
            if (!inBounds) continue;
            const speedNorm = Math.max(0, Math.min(1, v.speed / WIND_SPEED_REF_MAX));
            const len = spacing * (0.30 + 0.85 * speedNorm);
            const tipX = wx + v.dirX * len;
            const tipZ = wz + v.dirZ * len;
            arrows.push({
                x: wx,
                z: wz,
                y: v.height + 0.25,
                tipX,
                tipZ,
                tipY: heightAt(tipX, tipZ) + 0.25,
                dirX: v.dirX,
                dirZ: v.dirZ,
                speed: v.speed,
                speedNorm,
                exposure: v.exposure,
                shadow: v.shadow,
                separatedWake: v.separatedWake ?? v.shadow ?? 0,
                reattachment: v.reattachment ?? 0,
                crestSpeedup: v.crestSpeedup ?? 1,
                wrapDeflect: v.wrapDeflect ?? 0,
                active: v.height > (state.minY + 0.02) || speedNorm > 0.05
            });
        }
    }

    const compass = windCompassFromAzimuth(effectiveAzimuth);
    const prevailingCompass = windCompassFromAzimuth(p.windAzimuth);
    return {
        arrows,
        meta: {
            effectiveAzimuthDeg: effectiveAzimuth,
            prevailingAzimuthDeg: p.windAzimuth,
            windSpeed: p.windSpeed,
            shiftMode: normalizeWindShiftMode(p.windShiftMode),
            regimeLabel: describeWindRegime(regimeParams),
            compass,
            prevailingCompass,
            stepCount,
            cellSize: state.cellSize,
            gridRes: state.gridRes
        }
    };
}

export function getRock2WindDebugSummary(state, params) {
    if (!state) return null;
    const p = normalizeRock2WindParams(params || {});
    const regimeParams = {
        windAzimuth: p.windAzimuth,
        windShiftMode: p.windShiftMode,
        windShiftRange: p.windShiftRange,
        windShiftPeriod: p.windShiftPeriod,
        seed: p.seed
    };
    const stepCount = state.stepCount || 0;
    const effectiveAzimuth = effectiveWindAzimuthAtStep(regimeParams, stepCount);
    const compass = windCompassFromAzimuth(effectiveAzimuth);
    const prevailing = windCompassFromAzimuth(p.windAzimuth);
    return {
        effectiveAzimuthDeg: effectiveAzimuth,
        prevailingAzimuthDeg: p.windAzimuth,
        compass,
        prevailing,
        regimeLabel: describeWindRegime(regimeParams),
        shiftMode: normalizeWindShiftMode(p.windShiftMode),
        stepCount,
        simTime: state.simTime || 0,
        totalEroded: state.totalEroded || 0,
        playing: !!state.playing
    };
}
