/*==========================================================================================================================================
                                                        WINDFIELDDEBUG3D.JS
==========================================================================================================================================*/
/**
 * Wind Erosion Debug Vector Field ported from `Reference-5079e133-TerrainStudio/src/erosion/wind-field-debug.js`
 * and extended for 3D Pure-SDF Rock volumes (`sampleRockWindVector3D` / `buildRockWindVectorField3D`).
 *
 * Compass convention (stated in the UI legend): world -Z is North and +X is East.
 * `windAzimuth` is the mathematical angle of the flow vector in the XZ plane: dir = (cos az, sin az)
 * — the direction the wind blows TOWARD. Helpers below convert to meteorological "wind FROM" bearings.
 */

import { scalarField3D_5079 } from './SdfWindErosionEngine.js';

const f32 = Math.fround;
const fract = (x) => x - Math.floor(x);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) =>
{
    const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
};

// --- GPU noise mirror (hash12 / noise2D / fbm2D from 5079e133) ---
export function hash12(px, py)
{
    let x = f32(fract(f32(px * 0.1031)));
    let y = f32(fract(f32(py * 0.1031)));
    const z = x;
    const d = f32(f32(x * f32(y + 33.33)) + f32(y * f32(z + 33.33)) + f32(z * f32(x + 33.33)));
    x = f32(x + d);
    y = f32(y + d);
    const z2 = f32(z + d);
    return f32(fract(f32(f32(x + y) * z2)));
}

export function noise2D(x, y)
{
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash12(ix, iy);
    const b = hash12(ix + 1, iy);
    const c = hash12(ix, iy + 1);
    const d = hash12(ix + 1, iy + 1);
    const ab = a + (b - a) * ux;
    const cd = c + (d - c) * ux;
    return ab + (cd - ab) * uy;
}

export function fbm2D(px, py, octaves, roughness)
{
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let x = px;
    let y = py;
    const rough = clamp(roughness, 0.35, 0.72);
    for (let i = 0; i < 8 && i < octaves; i++)
    {
        sum += amp * noise2D(x, y);
        norm += amp;
        const nx = (0.80 * x + 0.60 * y) * 2.03 + 17.1;
        const ny = (-0.60 * x + 0.80 * y) * 2.03 + 31.7;
        x = nx;
        y = ny;
        amp *= rough;
    }
    return sum / Math.max(norm, 1e-4);
}

// --- Compass helpers --------------------------------------------------------
export const WIND_COMPASS_POINTS = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'
];

export function compassPoint(bearingDeg)
{
    const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 22.5) % 16;
    return WIND_COMPASS_POINTS[idx];
}

export function windCompassFromAzimuth(azimuthDeg)
{
    const az = (Number(azimuthDeg) || 0) * Math.PI / 180;
    const dirX = Math.cos(az);
    const dirZ = Math.sin(az);
    const towardDeg = ((Math.atan2(dirX, -dirZ) * 180 / Math.PI) + 360) % 360;
    const fromDeg = (towardDeg + 180) % 360;
    return {
        dirX,
        dirZ,
        towardDeg,
        towardPoint: compassPoint(towardDeg),
        fromDeg,
        fromPoint: compassPoint(fromDeg)
    };
}

export function azimuthForWindFromBearing(fromBearingDeg)
{
    const toward = ((Number(fromBearingDeg) || 0) + 180) * Math.PI / 180;
    const dirX = Math.sin(toward);
    const dirZ = -Math.cos(toward);
    let deg = Math.atan2(dirZ, dirX) * 180 / Math.PI;
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    const rounded = Math.round(deg);
    return rounded === 0 ? 0 : rounded;
}

export const WIND_SPEED_REF_MAX = 1.2 * 1.45 * 1.30;

export function windSpeedColor(t)
{
    const stops = [
        [0.00, 61, 123, 253],   // sheltered blue
        [0.45, 101, 230, 178],  // mint
        [0.75, 255, 209, 102],  // warm amber
        [1.00, 255, 122, 107]   // hot coral
    ];
    const x = clamp(t, 0, 1);
    for (let i = 1; i < stops.length; i++)
    {
        if (x <= stops[i][0])
        {
            const [t0, r0, g0, b0] = stops[i - 1];
            const [t1, r1, g1, b1] = stops[i];
            const k = (x - t0) / Math.max(1e-6, t1 - t0);
            return [
                Math.round(r0 + (r1 - r0) * k),
                Math.round(g0 + (g1 - g0) * k),
                Math.round(b0 + (b1 - b0) * k)
            ];
        }
    }
    return [255, 122, 107];
}

// --- 2.5D Terrain Wind Field Sampler (5079e133 parity) ----------------------
const norm2 = (x, z, fbX, fbZ) =>
{
    const l = Math.hypot(x, z);
    return l > 1e-5 ? [x / l, z / l] : [fbX, fbZ];
};

export function sampleWindVector(p, wx, wz, heightAt)
{
    const az = (Number(p.azimuthDeg) || 0) * Math.PI / 180;
    const baseX = Math.cos(az);
    const baseZ = Math.sin(az);
    const perpX = -baseZ;
    const perpZ = baseX;
    const seed = Number(p.seed) || 0;
    const turbulence = clamp(Number(p.turbulence) || 0, 0, 1);
    const streamlining = clamp(Number(p.streamlining) || 0, 0, 1);
    const cellSize = Math.max(0.05, Number(p.cellSize) || 1);

    const phase = Number(p.phase ?? p.step ?? p.timeSteps) || 0;
    const gustNoiseA = fbm2D(
        wx * 0.018 + seed * 0.011 - baseX * phase * 0.006,
        wz * 0.018 - seed * 0.007 - baseZ * phase * 0.006,
        3, 0.55
    );
    const gustNoiseB = fbm2D(
        wx * 0.047 + 23.7 - seed * 0.005 - baseX * phase * 0.009 + perpX * phase * 0.0015,
        wz * 0.047 + seed * 0.009 - baseZ * phase * 0.009 + perpZ * phase * 0.0015,
        2, 0.50
    );
    const wander = ((gustNoiseA - 0.5) * 1.45 + (gustNoiseB - 0.5) * 0.55) * turbulence;
    let [lx, lz] = norm2(baseX + perpX * wander, baseZ + perpZ * wander, baseX, baseZ);
    const gust = 0.60 + 0.85 * smoothstep(0.25, 0.85, gustNoiseA);

    const hC = heightAt(wx, wz);
    const hR = heightAt(wx + cellSize, wz);
    const hL = heightAt(wx - cellSize, wz);
    const hU = heightAt(wx, wz + cellSize);
    const hD = heightAt(wx, wz - cellSize);
    const gradX = (hR - hL) / (2 * cellSize);
    const gradZ = (hU - hD) / (2 * cellSize);
    const avgNeighbourH = 0.25 * (hR + hL + hU + hD);
    const convexity = clamp((hC - avgNeighbourH) / cellSize * 0.18, -0.4, 1.2);

    const ogAt = (cells) => [
        (heightAt(wx + cells * cellSize, wz) - heightAt(wx - cells * cellSize, wz)) / (2 * cells * cellSize),
        (heightAt(wx, wz + cells * cellSize) - heightAt(wx, wz - cells * cellSize)) / (2 * cells * cellSize)
    ];
    const og6 = ogAt(6);
    const og16 = ogAt(16);
    const ogX = og6[0] * 0.60 + og16[0] * 0.40;
    const ogZ = og6[1] * 0.60 + og16[1] * 0.40;
    const ogLen = Math.hypot(ogX, ogZ);
    let wrapDeflect = 0;
    if (ogLen > 1e-4)
    {
        const ogDirX = ogX / ogLen;
        const ogDirZ = ogZ / ogLen;
        const intoHill = lx * ogDirX + lz * ogDirZ;
        const wrapBlock = streamlining * smoothstep(0.06, 0.80, ogLen) * 0.94;
        if (intoHill > 0 && wrapBlock > 0.001)
        {
            const beforeX = lx;
            const beforeZ = lz;
            [lx, lz] = norm2(lx - ogDirX * intoHill * wrapBlock, lz - ogDirZ * intoHill * wrapBlock, lx, lz);
            wrapDeflect = 1 - (beforeX * lx + beforeZ * lz);
        }
    }

    const slopeAlong = gradX * lx + gradZ * lz;
    const broadSlopeAlong = ogX * lx + ogZ * lz;
    const crestSpeedup = clamp(
        1.0 + 0.48 * broadSlopeAlong + 0.38 * Math.max(convexity, 0) + 0.18 * smoothstep(0.10, 0.85, slopeAlong),
        0.68, 1.85
    );

    const shelterAt = (cells) => (heightAt(wx - lx * cells * cellSize, wz - lz * cells * cellSize) - hC) / Math.max(cells * cellSize, 0.001) - 0.22;
    const shelterNearSlope = shelterAt(3);
    const shelterMidSlope = shelterAt(9);
    const shelterFarSlope = shelterAt(20);
    const shelterSlope = Math.max(shelterNearSlope, shelterMidSlope, shelterFarSlope);
    const leeDropAt = (cells) => (hC - heightAt(wx + lx * cells * cellSize, wz + lz * cells * cellSize)) / Math.max(cells * cellSize, 0.001) - 0.20;
    const leeDropSlope = Math.max(leeDropAt(1.35), leeDropAt(9), leeDropAt(20));
    const shadow = smoothstep(0.02, 0.38, shelterSlope) * (0.30 + 0.70 * streamlining);
    const separation = smoothstep(0.02, 0.42, leeDropSlope) * smoothstep(0.08, 0.55, -slopeAlong) * (0.35 + 0.65 * streamlining);
    const separatedWake = clamp(Math.max(shadow, separation), 0, 1);
    const wakeRecovery = 1.0 - smoothstep(0.05, 0.45, leeDropSlope);
    const shelterNear = smoothstep(0.02, 0.38, shelterNearSlope);
    const shelterFar = smoothstep(0.02, 0.38, Math.max(shelterMidSlope, shelterFarSlope));
    const reattachment = clamp(shelterFar - shelterNear, 0, 1) * wakeRecovery * smoothstep(-0.90, -0.05, slopeAlong) * (1.0 - smoothstep(0.05, 0.35, slopeAlong)) * (0.35 + 0.65 * streamlining);
    const exposure = clamp(1.0 - 0.82 * separatedWake + 0.48 * reattachment, 0.12, 1.12);

    const baseSpeed = 0.25 + 0.95 * clamp(Number(p.windSpeed) || 0, 0, 1);
    const speed = baseSpeed * gust * exposure * crestSpeedup * (1 + 0.55 * wrapDeflect);

    return {
        dirX: lx, dirZ: lz, speed, gust, exposure, shadow,
        separation, separatedWake, reattachment, crestSpeedup,
        slopeAlong, broadSlopeAlong, phase,
        baseSpeed, wrapDeflect, height: hC
    };
}

// --- 3D Rock SDF Wind Field Sampler (Mirrors `erodeSdfWithWind`) ------------

/**
 * Samples the exact 3D wind flow around/on a Rock SDF at world coordinate `(wx, wy, wz)`,
 * mirroring `erodeSdfWithWind` (`SdfWindErosionEngine.js` / `5079e133`):
 *   - Prevailing/active azimuth + 3D gust wander (`scalarField3D_5079`)
 *   - 3D SDF obstacle wrap (`dotVN < 0` deflection scaled by `0.25 + 0.72 * streamlining`)
 *   - 3-point upwind lee shelter (`back = [2, 5, 9] * h`)
 *   - Flank/crest acceleration & lee deceleration
 */
export function sampleRockWindVector3D(params, wx, wy, wz, sampleGradFn, voxelSize = 0.12, center = [0, 0])
{
    const azRad = (Number(params.azimuthDeg) || 0) * Math.PI / 180;
    const baseWindX = Math.cos(azRad);
    const baseWindZ = Math.sin(azRad);
    const perpX = -baseWindZ;
    const perpZ = baseWindX;
    const seedSalt = (Number(params.seed) || 0x51ab3d) | 0;
    const turbulence = clamp(Number(params.turbulence ?? 0.45), 0, 1);
    const streamlining = clamp(Number(params.streamlining ?? 0.65), 0, 1);
    const baseSpeed = clamp(Number(params.windSpeed ?? 0.72), 0.05, 1.5);
    const h = Math.max(0.02, voxelSize);

    const yawNoise = scalarField3D_5079(wx * 0.16 + 17.3, wy * 0.12 - 4.1, wz * 0.16 + 9.7, seedSalt);
    const pitchNoise = scalarField3D_5079(wx * 0.11 - 8.2, wy * 0.15 + 3.4, wz * 0.11 - 12.8, seedSalt ^ 0x27d4eb2d);
    const yaw = azRad + yawNoise * turbulence * 0.58;
    let vx = Math.cos(yaw);
    let vy = pitchNoise * turbulence * 0.12;
    let vz = Math.sin(yaw);

    const sg = sampleGradFn(wx, wy, wz);
    const phi = sg[0];
    const gx = sg[1], gy = sg[2], gz = sg[3];
    const gl = Math.hypot(gx, gy, gz);
    let nnx = 0, nny = 1, nnz = 0;
    if (gl > 1e-6)
    {
        nnx = gx / gl; nny = gy / gl; nnz = gz / gl;
    }

    const insideRock = phi < -0.35 * h;
    let wrapDeflect = 0;
    if (gl > 1e-6 && phi < 6.0 * h)
    {
        const proximity = 1.0 - smoothstep(1.5 * h, 6.0 * h, phi);
        const dotVN = vx * nnx + vy * nny + vz * nnz;
        if (dotVN < 0)
        {
            const remove = dotVN * (0.25 + 0.72 * streamlining) * proximity;
            vx -= nnx * remove;
            vy -= nny * remove;
            vz -= nnz * remove;
            wrapDeflect = clamp(-dotVN * proximity, 0, 1);
        }
    }

    let vl = Math.hypot(vx, vy, vz);
    if (vl < 0.22)
    {
        const side = ((wx - center[0]) * perpX + (wz - center[1]) * perpZ) >= 0 ? 1 : -1;
        vx = perpX * side;
        vy = pitchNoise * 0.30;
        vz = perpZ * side;
        vl = Math.hypot(vx, vy, vz) || 1;
    }
    vx /= vl; vy /= vl; vz /= vl;

    let shelter = 0;
    for (const backTap of [2, 5, 9])
    {
        const upPhi = sampleGradFn(wx - baseWindX * backTap * h, wy, wz - baseWindZ * backTap * h)[0];
        shelter = Math.max(shelter, 1 - smoothstep(-0.5 * h, 1.6 * h, upPhi));
    }

    const windDotN = nnx * baseWindX + nnz * baseWindZ;
    const headOn = clamp(-windDotN, 0, 1);
    const tangential = Math.sqrt(Math.max(0, 1 - windDotN * windDotN));
    const steepness = Math.sqrt(Math.max(0, 1 - nny * nny));
    const nearSurface = 1.0 - smoothstep(0.0, 5.0 * h, Math.abs(phi));
    const exposure = (Math.pow(headOn, 1.3) + streamlining * 0.55 * tangential * (0.25 + 0.75 * steepness)) * (0.35 + 0.65 * nearSurface);

    const gust = 0.85 + 0.30 * (yawNoise * 0.5 + 0.5);
    const speed = baseSpeed * gust * (1 - shelter * 0.55) * (1 + streamlining * 0.38 * tangential * steepness * nearSurface);
    const speedNorm = clamp(speed / 1.45, 0, 1);

    return {
        dirX: vx, dirY: vy, dirZ: vz,
        speed, speedNorm, gust, shelter, exposure, tangential, wrapDeflect, insideRock, phi
    };
}

/**
 * Builds a 3D debug vector field over a Rock2 SDF volume (`bounds` + `sampleGradFn`)
 * across multiple elevation tiers (basal curtain, mid cliff, upper crest) so 3D flow wrapping,
 * flank acceleration, and leeward shelter read immediately from any orbit angle.
 */
export function buildRockWindVectorField3D(opts = {})
{
    const {
        bounds,
        sampleGradFn,
        voxelSize = 0.12,
        azimuthDeg = 35,
        windSpeed = 0.72,
        turbulence = 0.45,
        streamlining = 0.65,
        seed = 4211,
        nx = 7,
        nz = 7,
        yFractions = [0.16, 0.46, 0.78]
    } = opts;

    const arrows = [];
    if (!bounds || typeof sampleGradFn !== 'function') return { arrows, spacing: 0 };

    const spanX = Math.max(1.0, bounds.maxX - bounds.minX);
    const spanY = Math.max(0.8, bounds.maxY - bounds.minY);
    const spanZ = Math.max(1.0, bounds.maxZ - bounds.minZ);
    const cx = 0.5 * (bounds.minX + bounds.maxX);
    const cz = 0.5 * (bounds.minZ + bounds.maxZ);
    const spacing = Math.max(spanX, spanZ) / Math.max(2, Math.max(nx, nz) - 1);
    const params = { azimuthDeg, windSpeed, turbulence, streamlining, seed };

    for (let yi = 0; yi < yFractions.length; yi++)
    {
        const wy = bounds.minY + spanY * clamp(yFractions[yi], 0.05, 0.95);
        for (let zi = 0; zi < nz; zi++)
        {
            const wz = bounds.minZ + spanZ * (0.06 + 0.88 * (zi / Math.max(1, nz - 1)));
            for (let xi = 0; xi < nx; xi++)
            {
                const wx = bounds.minX + spanX * (0.06 + 0.88 * (xi / Math.max(1, nx - 1)));
                const v = sampleRockWindVector3D(params, wx, wy, wz, sampleGradFn, voxelSize, [cx, cz]);
                if (v.insideRock) continue;

                const len = spacing * (0.28 + 0.62 * v.speedNorm);
                arrows.push({
                    x: wx, y: wy, z: wz,
                    tipX: wx + v.dirX * len,
                    tipY: wy + v.dirY * len,
                    tipZ: wz + v.dirZ * len,
                    dirX: v.dirX, dirY: v.dirY, dirZ: v.dirZ,
                    speed: v.speed,
                    speedNorm: v.speedNorm,
                    shelter: v.shelter,
                    exposure: v.exposure,
                    active: v.shelter < 0.55
                });
            }
        }
    }

    return { arrows, spacing };
}
