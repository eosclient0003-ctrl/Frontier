/*==========================================================================================================================================
                                                     SDFWINDEROSIONENGINE.JS
==========================================================================================================================================*/
// Real-Time 3D Pure-SDF Wind Erosion Simulation Engine for RockFormation 2.0.
//
// Directly ported from Reference-5079e133-TerrainStudio:
//   - `erodeSdfWithWind` & `createSdfProcessTool` (`src/geology/sdf-erosion-suite.js`)
//   - `redistanceSdfNarrowBand`, `solveGodunov3D` & `structuralRockWeakness3D` (`src/geology/rain-erosion.js`)
//   - Quintic C2 `scalarField3D` (`src/core/spatial-noise.js`)
//   - Shifting weather-spell wind regimes (`WindRegime.js` / `src/erosion/wind-regime.js`)
//
// Extended with `Rock2WindSimSession` for smooth, 60 FPS real-time incremental simulation
// (preserving per-voxel `carveTotals` cap, dirty-only narrow-band Eikonal redistancing,
// live saltation particle trail capture for debugs, and direct QEF Dual-Contour mesh extraction).

import { clamp, smoothstep } from './Core/SpatialNoise3D.js';
import { evaluateSparseSdf } from './Core/SparseSdfBrickGrid.js';
import {
    extractDualContourMesh,
    removeFloatingSpeckles,
    taubinSmoothCreasePreserving,
    buildGameReadyAttributes
} from './Core/QefDualContour.js';
import {
    effectiveWindAzimuthDeg,
    normalizeWindAzimuthDeg,
    normalizeWindShiftMode,
    sampleWindDirectionSequenceDeg
} from './WindRegime.js';

const BRUSH_R = 1.64;
let _simLayerSeq = 1;

/*==========================================================================================================================================
                                1. EXACT 5079e133 QUINTIC 3D NOISE & NARROW-BAND EIKONAL REDISTANCING
==========================================================================================================================================*/

function hash3u_5079(ix, iy, iz, salt = 0)
{
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(iz | 0, 2147483647) + Math.imul(salt | 0, 1597334677)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Exact quintic C2-continuous 3D gradient-free noise from `Reference-5079e133-TerrainStudio/src/core/spatial-noise.js`.
 * Smooth quintic interpolation avoids grid derivative kinks during 3D SDF particle tracing.
 */
export function scalarField3D_5079(x, y, z, salt = 0)
{
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;

    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

    const inv32 = 1 / 4294967296;
    const c000 = hash3u_5079(ix, iy, iz, salt) * inv32 * 2 - 1;
    const c100 = hash3u_5079(ix + 1, iy, iz, salt) * inv32 * 2 - 1;
    const c010 = hash3u_5079(ix, iy + 1, iz, salt) * inv32 * 2 - 1;
    const c110 = hash3u_5079(ix + 1, iy + 1, iz, salt) * inv32 * 2 - 1;
    const c001 = hash3u_5079(ix, iy, iz + 1, salt) * inv32 * 2 - 1;
    const c101 = hash3u_5079(ix + 1, iy, iz + 1, salt) * inv32 * 2 - 1;
    const c011 = hash3u_5079(ix, iy + 1, iz + 1, salt) * inv32 * 2 - 1;
    const c111 = hash3u_5079(ix + 1, iy + 1, iz + 1, salt) * inv32 * 2 - 1;

    const x00 = c000 + (c100 - c000) * ux;
    const x10 = c010 + (c110 - c010) * ux;
    const x01 = c001 + (c101 - c001) * ux;
    const x11 = c011 + (c111 - c011) * ux;

    const y0 = x00 + (x10 - x00) * uy;
    const y1 = x01 + (x11 - x01) * uy;

    return y0 + (y1 - y0) * uz;
}

export function structuralRockWeakness3D(wx, wy, wz, opts = {})
{
    const dipRad = ((Number(opts.dipAngle) || 12) * Math.PI) / 180;
    const strikeRad = ((Number(opts.strikeAngle) || 24) * Math.PI) / 180;
    const jointDensity = clamp(Number(opts.jointDensity ?? 0.55), 0.1, 1.2);
    const cleavage = clamp(Number(opts.cleavageSharpness ?? 0.65), 0.1, 1.0);
    const salt = ((Number(opts.seedSalt ?? opts.seed) || 4029) ^ 0x3c6ef372) | 0;

    const cs = Math.cos(strikeRad), ss = Math.sin(strikeRad);
    const rx = wx * cs - wz * ss;
    const rz = wx * ss + wz * cs;
    const bedCoord = wy * Math.cos(dipRad) + rx * Math.sin(dipRad);

    const w1 = scalarField3D_5079(wx * 0.21, wy * 0.21, wz * 0.21, salt);
    const w2 = scalarField3D_5079(wx * 0.47 + 7.3, wy * 0.43 - 3.1, wz * 0.47 + 5.9, salt ^ 0x27d4eb2d);
    const qx = rx + w1 * 1.65 + w2 * 0.65;
    const qy = bedCoord + w1 * 0.95 + w2 * 0.42;
    const qz = rz - w1 * 1.45 + w2 * 0.68;

    const strataPocket = scalarField3D_5079(qx * 0.24, qy * 0.85, qz * 0.24, salt ^ 0x165667b1);
    const blockPocket = scalarField3D_5079(
        qx * (0.36 + 0.42 * jointDensity),
        qy * (0.36 + 0.35 * jointDensity),
        qz * (0.36 + 0.42 * jointDensity),
        salt ^ 0x9e3779b9
    );
    const pocketWeakness = 0.52 * strataPocket + 0.48 * blockPocket;
    const contrast = 0.28 + 0.52 * cleavage;
    return clamp(1.0 + contrast * pocketWeakness, 0.56, 1.48);
}

function solveGodunov3D(a0, a1, a2, h)
{
    let x = a0, y = a1, z = a2;
    if (x > y) { const t = x; x = y; y = t; }
    if (y > z) { const t = y; y = z; z = t; }
    if (x > y) { const t = x; x = y; y = t; }
    if (!Number.isFinite(x)) return NaN;

    let d = x + h;
    if (d <= y) return d;

    const sum2 = x + y;
    const disc2 = 2 * h * h - (y - x) * (y - x);
    d = 0.5 * (sum2 + Math.sqrt(Math.max(0, disc2)));
    if (d <= z) return d;

    const sum3 = x + y + z;
    const sqSum = x * x + y * y + z * z;
    const disc3 = Math.max(0, sum3 * sum3 - 3 * (sqSum - h * h));
    return (sum3 + Math.sqrt(disc3)) / 3;
}

/**
 * Exact 5079e133 narrow-band Godunov Eikonal redistancing (`rain-erosion.js`).
 * Anchors interface-straddling nodes so carved rills/ledges never drift.
 */
export function redistanceSdfNarrowBand(sdf, beforeValues = null, bandVoxels = 3.0, passes = 2)
{
    if (!sdf || !sdf.values || passes <= 0) return;
    const { nx, ny, nz, strideY, strideZ, voxelSize: h, values } = sdf;
    const gx = sdf.gx ?? nx;
    const gy = sdf.gy ?? ny;
    const gz = sdf.gz ?? nz;
    const bandDist = Math.max(1.5, bandVoxels) * h;

    let nearModified = null;
    if (beforeValues && beforeValues.length === values.length)
    {
        nearModified = new Uint8Array(values.length);
        for (let iz = 1; iz < gz - 1; iz++)
        {
            const zOff = iz * strideZ;
            for (let iy = 1; iy < gy - 1; iy++)
            {
                const yzOff = zOff + iy * strideY;
                for (let ix = 1; ix < gx - 1; ix++)
                {
                    const idx = yzOff + ix;
                    const v = values[idx], b = beforeValues[idx];
                    if (Number.isFinite(v) && Number.isFinite(b) && Math.abs(v - b) > 1e-6)
                    {
                        nearModified[idx] = 1;
                        nearModified[idx - 1] = 1; nearModified[idx + 1] = 1;
                        nearModified[idx - strideY] = 1; nearModified[idx + strideY] = 1;
                        nearModified[idx - strideZ] = 1; nearModified[idx + strideZ] = 1;
                    }
                }
            }
        }
    }

    const activeIdx = [];
    for (let iz = 1; iz < gz - 1; iz++)
    {
        const zOff = iz * strideZ;
        for (let iy = 1; iy < gy - 1; iy++)
        {
            const yzOff = zOff + iy * strideY;
            for (let ix = 1; ix < gx - 1; ix++)
            {
                const idx = yzOff + ix;
                if (nearModified && !nearModified[idx]) continue;
                const c = values[idx];
                if (!Number.isFinite(c) || c === 0 || Math.abs(c) > bandDist) continue;

                const hasCross =
                    (Number.isFinite(values[idx - 1]) && values[idx - 1] * c <= 0) ||
                    (Number.isFinite(values[idx + 1]) && values[idx + 1] * c <= 0) ||
                    (Number.isFinite(values[idx - strideY]) && values[idx - strideY] * c <= 0) ||
                    (Number.isFinite(values[idx + strideY]) && values[idx + strideY] * c <= 0) ||
                    (Number.isFinite(values[idx - strideZ]) && values[idx - strideZ] * c <= 0) ||
                    (Number.isFinite(values[idx + strideZ]) && values[idx + strideZ] * c <= 0);
                if (!hasCross) activeIdx.push(idx);
            }
        }
    }

    if (activeIdx.length === 0) return;

    const nextVals = new Float32Array(activeIdx.length);
    for (let pass = 0; pass < passes; pass++)
    {
        for (let k = 0; k < activeIdx.length; k++)
        {
            const idx = activeIdx[k];
            const old = values[idx];
            const sign = old >= 0 ? 1 : -1;

            const pickUpwind = (idxNeg, idxPos) =>
            {
                let best = Infinity;
                const vNeg = values[idxNeg];
                const vPos = values[idxPos];
                if (Number.isFinite(vNeg) && vNeg * sign >= 0) best = Math.min(best, Math.abs(vNeg));
                if (Number.isFinite(vPos) && vPos * sign >= 0) best = Math.min(best, Math.abs(vPos));
                return best;
            };

            const ax = pickUpwind(idx - 1, idx + 1);
            const ay = pickUpwind(idx - strideY, idx + strideY);
            const az = pickUpwind(idx - strideZ, idx + strideZ);
            const solved = solveGodunov3D(ax, ay, az, h);
            if (Number.isFinite(solved))
            {
                const clampedMag = Math.min(bandDist * 1.25, solved);
                nextVals[k] = sign * (0.78 * clampedMag + 0.22 * Math.abs(old));
            }
            else
            {
                nextVals[k] = old;
            }
        }
        for (let k = 0; k < activeIdx.length; k++)
        {
            values[activeIdx[k]] = nextVals[k];
        }
    }
}

/**
 * Fast O(dirtyCount) narrow-band Godunov redistancing for real-time incremental ticks.
 * Produces identical Godunov results to `redistanceSdfNarrowBand(sdf, beforeValues)` without scanning unmodified bricks.
 */
function redistanceDirtyIndices(sdf, dirtyIndices, bandVoxels = 3.0, passes = 2)
{
    if (!sdf || !dirtyIndices || dirtyIndices.length === 0 || passes <= 0) return;
    const { strideY, strideZ, voxelSize: h, values } = sdf;
    const gx = sdf.gx ?? sdf.nx;
    const gy = sdf.gy ?? sdf.ny;
    const gz = sdf.gz ?? sdf.nz;
    const bandDist = Math.max(1.5, bandVoxels) * h;

    const visited = new Set();
    const activeIdx = [];

    const maybePush = (idx) =>
    {
        if (visited.has(idx)) return;
        visited.add(idx);
        const iz = Math.floor(idx / strideZ);
        if (iz <= 0 || iz >= gz - 1) return;
        const rem = idx - iz * strideZ;
        const iy = Math.floor(rem / strideY);
        if (iy <= 0 || iy >= gy - 1) return;
        const ix = rem - iy * strideY;
        if (ix <= 0 || ix >= gx - 1) return;

        const c = values[idx];
        if (!Number.isFinite(c) || c === 0 || Math.abs(c) > bandDist) return;
        const hasCross =
            (Number.isFinite(values[idx - 1]) && values[idx - 1] * c <= 0) ||
            (Number.isFinite(values[idx + 1]) && values[idx + 1] * c <= 0) ||
            (Number.isFinite(values[idx - strideY]) && values[idx - strideY] * c <= 0) ||
            (Number.isFinite(values[idx + strideY]) && values[idx + strideY] * c <= 0) ||
            (Number.isFinite(values[idx - strideZ]) && values[idx - strideZ] * c <= 0) ||
            (Number.isFinite(values[idx + strideZ]) && values[idx + strideZ] * c <= 0);
        if (!hasCross) activeIdx.push(idx);
    };

    for (let i = 0; i < dirtyIndices.length; i++)
    {
        const idx = dirtyIndices[i];
        maybePush(idx);
        maybePush(idx - 1);
        maybePush(idx + 1);
        maybePush(idx - strideY);
        maybePush(idx + strideY);
        maybePush(idx - strideZ);
        maybePush(idx + strideZ);
    }

    if (activeIdx.length === 0) return;

    const nextVals = new Float32Array(activeIdx.length);
    for (let pass = 0; pass < passes; pass++)
    {
        for (let k = 0; k < activeIdx.length; k++)
        {
            const idx = activeIdx[k];
            const old = values[idx];
            const sign = old >= 0 ? 1 : -1;

            const pickUpwind = (idxNeg, idxPos) =>
            {
                let best = Infinity;
                const vNeg = values[idxNeg];
                const vPos = values[idxPos];
                if (Number.isFinite(vNeg) && vNeg * sign >= 0) best = Math.min(best, Math.abs(vNeg));
                if (Number.isFinite(vPos) && vPos * sign >= 0) best = Math.min(best, Math.abs(vPos));
                return best;
            };

            const ax = pickUpwind(idx - 1, idx + 1);
            const ay = pickUpwind(idx - strideY, idx + strideY);
            const az = pickUpwind(idx - strideZ, idx + strideZ);
            const solved = solveGodunov3D(ax, ay, az, h);
            if (Number.isFinite(solved))
            {
                const clampedMag = Math.min(bandDist * 1.25, solved);
                nextVals[k] = sign * (0.78 * clampedMag + 0.22 * Math.abs(old));
            }
            else
            {
                nextVals[k] = old;
            }
        }
        for (let k = 0; k < activeIdx.length; k++)
        {
            values[activeIdx[k]] = nextVals[k];
        }
    }
}

/*==========================================================================================================================================
                               2. EXACT 5079e133 SDF PROCESS TOOL & WIND SALTATION SOLVER
==========================================================================================================================================*/

export function defaultWindParticleCount(sdf, baseAt192 = 7000)
{
    const maxDim = Math.max(sdf?.nx || 192, sdf?.ny || 192, sdf?.nz || 192);
    const scale = (maxDim / 192) ** 1.25;
    return Math.round(clamp(baseAt192 * scale, 600, 26000));
}

export function createSdfProcessTool(sdf, options = {})
{
    const nx = sdf.nx;
    const ny = sdf.ny;
    const nz = sdf.nz;
    const gx = sdf.gx ?? nx;
    const gy = sdf.gy ?? ny;
    const gz = sdf.gz ?? nz;
    const maxIx = gx - 1;
    const maxIy = gy - 1;
    const maxIz = gz - 1;
    const { strideY, strideZ } = sdf;
    const h = sdf.voxelSize;
    const ox = sdf.originX, oy = sdf.originY, oz = sdf.originZ;
    const values = sdf.values;
    const band = 3.0 * h;
    let maxCarveDepth = options.maxCarveDepth ?? h * 7;
    const carveTotals = options.carveTotals || new Map();

    // Optional dirty tracking for fast incremental GPU slice upload + narrow-band redistance
    const dirtyZFlags = options.trackDirty ? new Uint8Array(gz) : null;
    const dirtyIndices = options.trackDirty ? [] : null;
    const dirtySeen = options.trackDirty ? new Set() : null;

    const ensureNode = (ix, iy, iz) =>
    {
        const cx = ix < 0 ? 0 : ix > maxIx ? maxIx : ix;
        const cy = iy < 0 ? 0 : iy > maxIy ? maxIy : iy;
        const cz = iz < 0 ? 0 : iz > maxIz ? maxIz : iz;
        const idx = cx + cy * strideY + cz * strideZ;
        let v = values[idx];
        if (Number.isNaN(v))
        {
            v = sdf.ensureSample ? sdf.ensureSample(cx, cy, cz) : h * 4;
            values[idx] = v;
        }
        return v;
    };

    // Materialize a 2-pass halo around narrow-band samples so trilinear interpolation never hits NaN
    for (let pass = 0; pass < 2; pass++)
    {
        const toFill = [];
        for (let iz = 1; iz < gz - 1; iz++)
        {
            const zOff = iz * strideZ;
            for (let iy = 1; iy < gy - 1; iy++)
            {
                let idx = zOff + iy * strideY + 1;
                for (let ix = 1; ix < gx - 1; ix++, idx++)
                {
                    if (!Number.isNaN(values[idx])) continue;
                    if (
                        !Number.isNaN(values[idx - 1]) || !Number.isNaN(values[idx + 1]) ||
                        !Number.isNaN(values[idx - strideY]) || !Number.isNaN(values[idx + strideY]) ||
                        !Number.isNaN(values[idx - strideZ]) || !Number.isNaN(values[idx + strideZ])
                    ) toFill.push(ix, iy, iz);
                }
            }
        }
        for (let i = 0; i < toFill.length; i += 3) ensureNode(toFill[i], toFill[i + 1], toFill[i + 2]);
        if (!toFill.length) break;
    }

    const sg = new Float64Array(4); // phi, grad x/y/z
    function sampleGrad(wx, wy, wz)
    {
        const fx = clamp((wx - ox) / h, 0, maxIx - 0.001);
        const fy = clamp((wy - oy) / h, 0, maxIy - 0.001);
        const fz = clamp((wz - oz) / h, 0, maxIz - 0.001);
        const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
        const tx = fx - ix, ty = fy - iy, tz = fz - iz;

        const c000 = ensureNode(ix, iy, iz);
        const c100 = ensureNode(ix + 1, iy, iz);
        const c010 = ensureNode(ix, iy + 1, iz);
        const c110 = ensureNode(ix + 1, iy + 1, iz);
        const c001 = ensureNode(ix, iy, iz + 1);
        const c101 = ensureNode(ix + 1, iy, iz + 1);
        const c011 = ensureNode(ix, iy + 1, iz + 1);
        const c111 = ensureNode(ix + 1, iy + 1, iz + 1);

        const x00 = c000 + (c100 - c000) * tx;
        const x10 = c010 + (c110 - c010) * tx;
        const x01 = c001 + (c101 - c001) * tx;
        const x11 = c011 + (c111 - c011) * tx;
        const y0 = x00 + (x10 - x00) * ty;
        const y1 = x01 + (x11 - x01) * ty;
        sg[0] = y0 + (y1 - y0) * tz;

        const dx00 = c100 - c000, dx10 = c110 - c010, dx01 = c101 - c001, dx11 = c111 - c011;
        sg[1] = ((dx00 + (dx10 - dx00) * ty) * (1 - tz) + (dx01 + (dx11 - dx01) * ty) * tz) / h;
        const dy00 = c010 - c000, dy10 = c110 - c100, dy01 = c011 - c001, dy11 = c111 - c101;
        sg[2] = ((dy00 + (dy10 - dy00) * tx) * (1 - tz) + (dy01 + (dy11 - dy01) * tx) * tz) / h;
        const dz00 = c001 - c000, dz10 = c101 - c100, dz01 = c011 - c010, dz11 = c111 - c110;
        sg[3] = ((dz00 + (dz01 - dz00) * ty) * (1 - tx) + (dz10 + (dz11 - dz10) * ty) * tx) / h;
        return sg;
    }

    function sampleOnly(wx, wy, wz)
    {
        sampleGrad(wx, wy, wz);
        return sg[0];
    }

    function laplacianAt(wx, wy, wz)
    {
        const ix = clamp(Math.round((wx - ox) / h), 1, maxIx - 1);
        const iy = clamp(Math.round((wy - oy) / h), 1, maxIy - 1);
        const iz = clamp(Math.round((wz - oz) / h), 1, maxIz - 1);
        const c = ensureNode(ix, iy, iz);
        const sum =
            ensureNode(ix - 1, iy, iz) + ensureNode(ix + 1, iy, iz) +
            ensureNode(ix, iy - 1, iz) + ensureNode(ix, iy + 1, iz) +
            ensureNode(ix, iy, iz - 1) + ensureNode(ix, iy, iz + 1);
        return (sum - 6 * c) / (h * h);
    }

    const brushNodes = [];
    function applyBrushAt(wx, wy, wz, delta)
    {
        if (!Number.isFinite(delta) || Math.abs(delta) <= 1e-12) return 0;
        brushNodes.length = 0;
        const cx = Math.round((wx - ox) / h);
        const cy = Math.round((wy - oy) / h);
        const cz = Math.round((wz - oz) / h);
        const R = Math.ceil(BRUSH_R);
        let wSum = 0;

        for (let jz = cz - R; jz <= cz + R; jz++)
        {
            if (jz < 1 || jz > maxIz - 1) continue;
            for (let jy = cy - R; jy <= cy + R; jy++)
            {
                if (jy < 1 || jy > maxIy - 1) continue;
                for (let jx = cx - R; jx <= cx + R; jx++)
                {
                    if (jx < 1 || jx > maxIx - 1) continue;
                    const dx = ox + jx * h - wx;
                    const dy = oy + jy * h - wy;
                    const dz = oz + jz * h - wz;
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) / h;
                    if (dist > BRUSH_R) continue;
                    const idx = jx + jy * strideY + jz * strideZ;
                    if (Number.isNaN(values[idx])) ensureNode(jx, jy, jz);
                    const u = dist / BRUSH_R;
                    const om = 1 - u * u;
                    const w = om * om;
                    brushNodes.push(idx, w, jz);
                    wSum += w;
                }
            }
        }
        if (wSum <= 1e-12) return 0;

        let applied = 0;
        for (let i = 0; i < brushNodes.length; i += 3)
        {
            const idx = brushNodes[i];
            const w = brushNodes[i + 1];
            const jz = brushNodes[i + 2];
            const old = values[idx];
            if (Number.isNaN(old) || old < -band || old > band) continue;
            let step = delta * (w / wSum);
            if (step > 0)
            {
                const used = carveTotals.get(idx) || 0;
                const room = maxCarveDepth - used;
                if (room <= 0) continue;
                step = Math.min(step, room);
                carveTotals.set(idx, used + step);
            }
            const next = clamp(old + step, -band * 1.35, band * 1.35);
            if (Math.abs(next - old) > 1e-12)
            {
                values[idx] = next;
                applied += next - old;
                if (dirtyZFlags) dirtyZFlags[jz] = 1;
                if (dirtySeen && !dirtySeen.has(idx))
                {
                    dirtySeen.add(idx);
                    dirtyIndices.push(idx);
                }
            }
        }
        return applied;
    }

    function protectionMultiplier(wx, wy, wz, nnx, nny, nnz, opts = {})
    {
        const edgeProtection = clamp(opts.edgeProtection ?? 0.7, 0, 1);
        let hardness = 0.6;
        if (opts.hardnessAt)
        {
            const hv = opts.hardnessAt(wx, wy, wz);
            if (Number.isFinite(hv)) hardness = clamp(hv, 0, 1);
        }
        let m = 1 / (0.35 + 2.6 * hardness * hardness);

        const lap = laplacianAt(wx, wy, wz) * h;
        if (lap > 0.22)
        {
            const k = clamp((lap - 0.22) * 0.78, 0, 1);
            m *= Math.exp(-edgeProtection * 2.4 * k) * (1 - edgeProtection * 0.68 * k);
        }
        else if (lap < -0.10)
        {
            m *= 1 + 0.16 * clamp((-lap - 0.10) * 0.45, 0, 1);
        }
        if (opts.dipAngle !== undefined || opts.jointDensity !== undefined)
        {
            m *= structuralRockWeakness3D(wx, wy, wz, opts);
        }

        const behind = sampleOnly(wx - nnx * 3 * h, wy - nny * 3 * h, wz - nnz * 3 * h);
        if (behind > -1.6 * h) m *= 0.22;
        return m;
    }

    const projected = new Float64Array(3);
    function projectToSurface(wx, wy, wz)
    {
        let px = wx, py = wy, pz = wz;
        for (let i = 0; i < 2; i++)
        {
            sampleGrad(px, py, pz);
            const gl = Math.hypot(sg[1], sg[2], sg[3]);
            if (gl < 1e-9) break;
            px -= sg[1] / gl * sg[0];
            py -= sg[2] / gl * sg[0];
            pz -= sg[3] / gl * sg[0];
        }
        projected[0] = px; projected[1] = py; projected[2] = pz;
        return projected;
    }

    const minX = ox + 1.5 * h, maxX = ox + (maxIx - 0.5) * h;
    const minY = oy + 1.5 * h, maxY = oy + (maxIy - 0.5) * h;
    const minZ = oz + 1.5 * h, maxZ = oz + (maxIz - 0.5) * h;
    const insideInner = (x, y, z) => x >= minX && x <= maxX && y >= minY && y <= maxY && z >= minZ && z <= maxZ;

    const hit = new Float64Array(3);
    function traceRay(px, py, pz, dx, dy, dz, maxSteps = 360)
    {
        const dl = Math.hypot(dx, dy, dz);
        if (dl < 1e-12) return false;
        dx /= dl; dy /= dl; dz /= dl;
        for (let i = 0; i < maxSteps; i++)
        {
            if (!insideInner(px, py, pz)) return false;
            const phi = sampleOnly(px, py, pz);
            if (phi <= 0.30 * h)
            {
                hit[0] = px; hit[1] = py; hit[2] = pz;
                return true;
            }
            const step = clamp(phi * 0.85, 0.55 * h, 4.0 * h);
            px += dx * step; py += dy * step; pz += dz * step;
        }
        return false;
    }

    function traceDown(x, z)
    {
        return traceRay(x, maxY - h, z, 0, -1, 0, 420);
    }

    function clearDirty()
    {
        if (dirtyZFlags) dirtyZFlags.fill(0);
        if (dirtyIndices) dirtyIndices.length = 0;
        if (dirtySeen) dirtySeen.clear();
    }

    function getDirtyZRange()
    {
        if (!dirtyZFlags) return [0, gz - 1];
        let minZ = gz, maxZ = -1;
        for (let z = 0; z < gz; z++)
        {
            if (dirtyZFlags[z])
            {
                if (z < minZ) minZ = z;
                if (z > maxZ) maxZ = z;
            }
        }
        return [minZ, maxZ];
    }

    return {
        h, ox, oy, oz, nx, ny, nz, gx, gy, gz,
        minX, maxX, minY, maxY, minZ, maxZ,
        sampleGrad, sampleOnly, laplacianAt,
        applyBrushAt, protectionMultiplier, projectToSurface,
        traceRay, traceDown, insideInner, hit, sg,
        carveTotals,
        setMaxCarveDepth: (v) => { maxCarveDepth = v; },
        dirtyIndices,
        clearDirty,
        getDirtyZRange
    };
}

/**
 * Computes surface AABB (`meshBounds`: min/max of `phi <= 0` voxels) for an initialized SDF grid.
 * Used by `erodeSdfWithWind` so ray targets and `curtainHeight` hug the rock rather than domain padding.
 */
export function computeSdfMeshBounds(sdf)
{
    if (!sdf || !sdf.values) return null;
    if (sdf.meshBounds) return sdf.meshBounds;
    const gx = sdf.gx ?? sdf.nx;
    const gy = sdf.gy ?? sdf.ny;
    const gz = sdf.gz ?? sdf.nz;
    const { strideY, strideZ, originX, originY, originZ, voxelSize: h, values } = sdf;
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    let count = 0;

    for (let iz = 0; iz < gz; iz++)
    {
        const wz = originZ + iz * h;
        const zOff = iz * strideZ;
        for (let iy = 0; iy < gy; iy++)
        {
            const wy = originY + iy * h;
            const yzOff = zOff + iy * strideY;
            for (let ix = 0; ix < gx; ix++)
            {
                const v = values[yzOff + ix];
                if (!Number.isFinite(v) || v > 0) continue;
                const wx = originX + ix * h;
                if (wx < minX) minX = wx;
                if (wx > maxX) maxX = wx;
                if (wy < minY) minY = wy;
                if (wy > maxY) maxY = wy;
                if (wz < minZ) minZ = wz;
                if (wz > maxZ) maxZ = wz;
                count++;
            }
        }
    }
    if (count === 0)
    {
        return {
            minX: originX, maxX: originX + (gx - 1) * h,
            minY: originY, maxY: originY + (gy - 1) * h,
            minZ: originZ, maxZ: originZ + (gz - 1) * h
        };
    }
    sdf.meshBounds = {
        minX: minX - h, maxX: maxX + h,
        minY: minY - h * 0.5, maxY: maxY + h,
        minZ: minZ - h, maxZ: maxZ + h
    };
    return sdf.meshBounds;
}

/**
 * Deterministic fast PRNG (Mulberry32) so both batch and real-time wind simulations are reproducible.
 */
function createMulberry32(seed = 1)
{
    let a = (seed | 0) || 1;
    return () =>
    {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Exact 5079e133 Wind Saltation / Abrasion solver (`erodeSdfWithWind` from `src/geology/sdf-erosion-suite.js`).
 * Modifies `sdf.values` in place and returns full diagnostic telemetry.
 */
export function erodeSdfWithWind(sdf, options = {})
{
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const amount = clamp(options.amount ?? 0, 0, 1);
    const stats = {
        particlesRequested: 0, particles: 0, steps: 0,
        erodedVolume: 0, depositedVolume: 0, abrasionEvents: 0, depositionEvents: 0,
        activeAzimuthDeg: normalizeWindAzimuthDeg(options.azimuthDeg ?? options.windAzimuth ?? 35),
        elapsedMs: 0
    };
    if (!sdf || amount <= 0)
    {
        stats.elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
        return stats;
    }

    const particleCount = Math.max(0, Math.round(options.particleCount ?? defaultWindParticleCount(sdf, 7000)));
    stats.particlesRequested = particleCount;
    const prevailingAzimuthDeg = options.azimuthDeg ?? options.windAzimuth ?? 35;
    const windRegime = {
        windAzimuth: prevailingAzimuthDeg,
        windShiftMode: options.shiftMode ?? options.windShiftMode ?? options.windDirectionMode ?? 'fixed',
        windShiftRange: options.shiftRangeDeg ?? options.windShiftRange ?? options.windShiftRangeDeg ?? 55,
        windShiftSectors: options.shiftSectors ?? options.windShiftSectors ?? 5,
        windShiftEpisodes: options.shiftEpisodes ?? options.windShiftEpisodes,
        seed: options.seedSalt ?? options.seed ?? 0
    };
    const shiftMode = normalizeWindShiftMode(windRegime.windShiftMode);
    const shiftCycles = clamp(
        Number(options.shiftCycles ?? options.windShiftCycles ?? (shiftMode === 'fixed' ? 0 : 1)),
        0,
        12
    );
    stats.directionMode = shiftMode;
    stats.directionRangeDeg = clamp(Number(windRegime.windShiftRange) || 0, 0, 180);
    stats.directionCycles = shiftCycles;
    stats.directionSamplesDeg = sampleWindDirectionSequenceDeg(windRegime, Math.max(0.01, shiftCycles), 17)
        .map((deg) => Number(deg.toFixed(2)));
    stats.directionSectorOffsetsDeg = [-180, -135, -90, -45, 0, 45, 90, 135];
    stats.directionSectorCounts = new Array(8).fill(0);
    stats.directionSectorShares = new Array(8).fill(0);

    const turbulence = clamp(options.turbulence ?? options.windTurbulence ?? 0.45, 0, 1);
    const streamlining = clamp(options.streamlining ?? options.windStreamlining ?? 0.65, 0, 1);
    const sandSupply = clamp(options.sandSupply ?? options.windSandSupply ?? 0.65, 0, 1);
    const fluting = clamp(options.fluting ?? options.windFluting ?? 0.65, 0, 1);
    const curtainHeight = clamp(options.curtainHeight ?? options.windCurtainHeight ?? 0.42, 0.03, 1);
    const baseSpeed = clamp(options.speed ?? options.windSpeed ?? 0.62, 0.05, 1.5);
    const edgeProtection = clamp(options.edgeProtection ?? 0.7, 0, 1);
    const groundY = options.groundY ?? -Infinity;
    const rng = options.rng;
    const rand = options.rand || (rng ? () => rng.float() : createMulberry32(options.seedSalt ?? options.seed ?? 0x51ab3d));
    const onProgress = options.onProgress || null;
    const seedSalt = (options.seedSalt ?? options.seed ?? 0x51ab3d) | 0;

    const tool = options._tool || createSdfProcessTool(sdf, { maxCarveDepth: sdf.voxelSize * (2.0 + 8.0 * amount) });
    const preWindValues = options._skipFullCopy ? null : new Float32Array(sdf.values);
    const { h } = tool;
    const centerX = tool.ox + tool.nx * h * 0.5;
    const centerZ = tool.oz + tool.nz * h * 0.5;
    const meshBounds = computeSdfMeshBounds(sdf);
    const surfaceMinX = meshBounds?.minX ?? tool.minX;
    const surfaceMaxX = meshBounds?.maxX ?? tool.maxX;
    const surfaceMinY = meshBounds?.minY ?? (Number.isFinite(groundY) ? groundY : tool.minY);
    const surfaceMaxY = meshBounds?.maxY ?? tool.maxY;
    const surfaceMinZ = meshBounds?.minZ ?? tool.minZ;
    const surfaceMaxZ = meshBounds?.maxZ ?? tool.maxZ;
    const surfaceHeight = Math.max(h, surfaceMaxY - surfaceMinY);
    const surfaceAlongSpanFor = (windX, windZ) =>
        Math.abs((surfaceMaxX - surfaceMinX) * windX) + Math.abs((surfaceMaxZ - surfaceMinZ) * windZ);
    const maxSteps = Math.round(clamp(Math.max(tool.nx, tool.ny, tool.nz) * 2.0, 220, 850));
    const reportEvery = Math.max(1, Math.floor(particleCount / 12));

    const captureTrails = !!options.captureTrails;
    const maxTrails = options.maxTrails ?? 48;
    const trailStride = Math.max(1, Math.floor(particleCount / maxTrails));
    const trails = captureTrails ? [] : null;

    const cycleOverrideFn = typeof options.cycleAtParticle === 'function' ? options.cycleAtParticle : null;

    for (let pIdx = 0; pIdx < particleCount; pIdx++)
    {
        if (onProgress && pIdx % reportEvery === 0) onProgress(pIdx / Math.max(1, particleCount));

        const regimeFraction = particleCount > 1 ? pIdx / (particleCount - 1) : 0;
        const cyclePos = cycleOverrideFn ? cycleOverrideFn(pIdx) : (regimeFraction * shiftCycles);
        const particleAzimuthDeg = effectiveWindAzimuthDeg(windRegime, cyclePos);
        stats.activeAzimuthDeg = particleAzimuthDeg;

        let relativeAzimuthDeg = normalizeWindAzimuthDeg(particleAzimuthDeg - prevailingAzimuthDeg);
        if (relativeAzimuthDeg > 180) relativeAzimuthDeg -= 360;
        const sectorIndex = Math.floor((((relativeAzimuthDeg + 202.5) % 360) + 360) % 360 / 45) % 8;
        stats.directionSectorCounts[sectorIndex]++;

        const azimuthRad = particleAzimuthDeg * Math.PI / 180;
        const baseWindX = Math.cos(azimuthRad), baseWindZ = Math.sin(azimuthRad);
        const perpX = -baseWindZ, perpZ = baseWindX;
        const surfaceAlongSpan = surfaceAlongSpanFor(baseWindX, baseWindZ);

        const gust = 0.72 + rand() * 0.72;
        const initialYaw = azimuthRad + (rand() - 0.5) * turbulence * 0.38;
        let vx = Math.cos(initialYaw), vy = (rand() - 0.5) * turbulence * 0.08, vz = Math.sin(initialYaw);
        const vl0 = Math.hypot(vx, vy, vz) || 1;
        vx /= vl0; vy /= vl0; vz /= vl0;

        const targetX = surfaceMinX + rand() * Math.max(0, surfaceMaxX - surfaceMinX);
        const targetZ = surfaceMinZ + rand() * Math.max(0, surfaceMaxZ - surfaceMinZ);
        const sy0 = clamp(surfaceMinY + rand() * surfaceHeight, tool.minY + h, tool.maxY - h);
        let back = Infinity;
        if (Math.abs(baseWindX) > 1e-9)
        {
            back = Math.min(back, baseWindX > 0
                ? (targetX - tool.minX) / baseWindX
                : (tool.maxX - targetX) / -baseWindX);
        }
        if (Math.abs(baseWindZ) > 1e-9)
        {
            back = Math.min(back, baseWindZ > 0
                ? (targetZ - tool.minZ) / baseWindZ
                : (tool.maxZ - targetZ) / -baseWindZ);
        }
        if (!Number.isFinite(back) || back <= 0) continue;
        const startBack = Math.max(0, back - Math.min(2 * h, back * 0.05));
        const sx0 = targetX - baseWindX * startBack;
        const sz0 = targetZ - baseWindZ * startBack;
        if (!tool.traceRay(sx0, sy0, sz0, vx, vy, vz, 480)) continue;

        let px = tool.hit[0], py = tool.hit[1], pz = tool.hit[2];
        const pr = tool.projectToSurface(px, py, pz);
        px = pr[0]; py = pr[1]; pz = pr[2];

        stats.particles++;
        let speed = baseSpeed * gust;
        let sediment = h * (0.04 + 0.20 * sandSupply) * gust;
        let attached = true;
        let maxAlong = px * baseWindX + pz * baseWindZ;

        const recordTrail = captureTrails && (pIdx % trailStride === 0) && trails.length < maxTrails;
        const trailPts = recordTrail ? [[px, py, pz, 1, 0]] : null;

        for (let step = 0; step < maxSteps; step++)
        {
            if (!tool.insideInner(px, py, pz)) break;
            stats.steps++;
            tool.sampleGrad(px, py, pz);
            const phi = tool.sg[0];
            const gx = tool.sg[1], gy = tool.sg[2], gz = tool.sg[3];
            const gl = Math.hypot(gx, gy, gz);
            if (gl < 1e-9) break;
            const nnx = gx / gl, nny = gy / gl, nnz = gz / gl;
            const alongPos = px * baseWindX + pz * baseWindZ;
            maxAlong = Math.max(maxAlong, alongPos);
            if (alongPos < maxAlong - surfaceAlongSpan * 0.38) break;
            let detachAfterExchange = false;

            const yawNoise = scalarField3D_5079(px * 0.16 + 17.3, py * 0.12 - 4.1, pz * 0.16 + 9.7, seedSalt);
            const pitchNoise = scalarField3D_5079(px * 0.11 - 8.2, py * 0.15 + 3.4, pz * 0.11 - 12.8, seedSalt ^ 0x27d4eb2d);
            const yaw = azimuthRad + yawNoise * turbulence * 0.58;
            const tx = Math.cos(yaw), ty = pitchNoise * turbulence * 0.12, tz = Math.sin(yaw);
            vx += (tx - vx) * 0.22; vy += (ty - vy) * 0.22; vz += (tz - vz) * 0.22;

            if (attached && phi < 4.5 * h)
            {
                const dotVN = vx * nnx + vy * nny + vz * nnz;
                if (dotVN < 0)
                {
                    const remove = dotVN * (0.25 + 0.72 * streamlining);
                    vx -= nnx * remove; vy -= nny * remove; vz -= nnz * remove;
                }
            }
            let vl = Math.hypot(vx, vy, vz);
            if (vl < 0.22)
            {
                const side = ((px - centerX) * perpX + (pz - centerZ) * perpZ) >= 0 ? 1 : -1;
                vx = perpX * side; vy = pitchNoise * 0.30; vz = perpZ * side;
                vl = Math.hypot(vx, vy, vz) || 1;
            }
            vx /= vl; vy /= vl; vz /= vl;

            let stepEvent = 0; // 0 = move, 1 = abrasion, 2 = deposition
            if (attached && Math.abs(phi) <= 1.35 * h)
            {
                const windDotN = nnx * baseWindX + nnz * baseWindZ;
                const headOn = clamp(-windDotN, 0, 1);
                const tangential = Math.sqrt(Math.max(0, 1 - windDotN * windDotN));
                const steepness = Math.sqrt(Math.max(0, 1 - nny * nny));
                const exposure = Math.pow(headOn, 1.3) + streamlining * 0.55 * tangential * (0.25 + 0.75 * steepness);

                let shelter = 0;
                for (const backTap of [2, 5, 9])
                {
                    const upPhi = tool.sampleOnly(px - baseWindX * backTap * h, py, pz - baseWindZ * backTap * h);
                    shelter = Math.max(shelter, 1 - smoothstep(-0.5 * h, 1.6 * h, upPhi));
                }

                if (windDotN > 0.20 && shelter > 0.42 && rand() < 0.22) detachAfterExchange = true;

                const speedTarget = baseSpeed * gust * (1 - shelter * 0.55) *
                    (1 + streamlining * 0.38 * tangential * steepness);
                speed += (speedTarget - speed) * 0.20;
                speed = clamp(speed, 0.06, 2.2);

                const capacity = h * (0.08 + 0.50 * amount) * speed * (0.22 + exposure);
                const lee = shelter > 0.30 || windDotN > 0.14;
                const canHold = steepness < 0.80 && nny > -0.35;

                if (lee && canHold && sediment > capacity * 0.45)
                {
                    const dep = Math.min(sediment, sediment * (0.10 + 0.30 * shelter));
                    if (dep > 1e-9)
                    {
                        const applied = tool.applyBrushAt(px, py, pz, -dep);
                        stats.depositedVolume -= applied * h * h;
                        sediment = Math.max(0, sediment + applied);
                        stats.depositionEvents++;
                        stepEvent = 2;
                    }
                }
                else if (exposure > 0.035 && sediment < capacity)
                {
                    const along = px * baseWindX + pz * baseWindZ;
                    const acrossCoord = px * perpX + pz * perpZ;
                    const aeolianWarp = scalarField3D_5079(px * 0.34, py * 0.42, pz * 0.34, seedSalt ^ 0x9e3779b9);
                    const pocket = scalarField3D_5079(
                        acrossCoord * 0.64 + aeolianWarp * 0.95,
                        py * 0.72 - aeolianWarp * 0.62,
                        along * 0.54 + aeolianWarp * 0.80,
                        seedSalt ^ 0x5bd1e995
                    );
                    const fluteFactor = 1 + fluting * 0.42 * pocket;
                    const heightN = clamp((py - surfaceMinY) / surfaceHeight, 0, 1);
                    const curtainBoost = 1 + 0.80 * (1 - smoothstep(0, curtainHeight, heightN));
                    const protection = tool.protectionMultiplier(px, py, pz, nnx, nny, nnz, {
                        edgeProtection, hardnessAt: options.hardnessAt
                    });
                    let erode = h * 0.16 * (0.20 + amount) * exposure * speed * fluteFactor * curtainBoost *
                        (0.30 + 0.70 * sandSupply) * protection;
                    erode = Math.min(erode, Math.max(0, capacity - sediment));
                    if (erode > 1e-9)
                    {
                        const applied = tool.applyBrushAt(px, py, pz, erode);
                        if (applied > 0)
                        {
                            stats.erodedVolume += applied * h * h;
                            sediment += applied;
                            stats.abrasionEvents++;
                            stepEvent = 1;
                        }
                    }
                }
            }

            if (trailPts && (step % 2 === 0 || stepEvent > 0) && trailPts.length < 36)
            {
                trailPts.push([px, py, pz, attached ? 1 : 0, stepEvent]);
            }

            if (py <= groundY + 0.55 * h)
            {
                if (sediment > 1e-9)
                {
                    const applied = tool.applyBrushAt(px, py, pz, -sediment);
                    stats.depositedVolume -= applied * h * h;
                }
                break;
            }

            if (detachAfterExchange)
            {
                attached = false;
                vx = baseWindX + nnx * 0.28;
                vy = vy * 0.35 + nny * 0.10;
                vz = baseWindZ + nnz * 0.28;
                const dl = Math.hypot(vx, vy, vz) || 1;
                vx /= dl; vy /= dl; vz /= dl;
            }

            const stepLen = 0.8 * h * clamp(speed, 0.55, 1.65) * (attached ? 1 : 2.4);
            let qx = px + vx * stepLen;
            let qy = py + vy * stepLen - (phi > 1.5 * h ? 0.025 * h : 0);
            let qz = pz + vz * stepLen;
            if (!tool.insideInner(qx, qy, qz)) break;
            const qPhi = tool.sampleOnly(qx, qy, qz);
            if (attached && Math.abs(qPhi) < 2.6 * h)
            {
                const qp = tool.projectToSurface(qx, qy, qz);
                qx = qp[0]; qy = qp[1]; qz = qp[2];
            }
            else if (!attached && qPhi <= 0.32 * h)
            {
                const qp = tool.projectToSurface(qx, qy, qz);
                qx = qp[0]; qy = qp[1]; qz = qp[2];
                attached = true;
            }
            px = qx; py = qy; pz = qz;
        }

        if (trailPts && trailPts.length >= 2)
        {
            trails.push({ points: trailPts, azimuthDeg: particleAzimuthDeg });
        }
    }

    if (stats.erodedVolume > 0 || stats.depositedVolume > 0)
    {
        if (options._useDirtyRedistance && tool.dirtyIndices)
        {
            redistanceDirtyIndices(sdf, tool.dirtyIndices, 3.0, 2);
        }
        else
        {
            redistanceSdfNarrowBand(sdf, preWindValues, 3.0, 2);
        }
    }
    if (onProgress) onProgress(1);
    stats.erodedVolume = Math.max(0, stats.erodedVolume);
    stats.depositedVolume = Math.max(0, stats.depositedVolume);
    stats.directionSectorShares = stats.directionSectorCounts.map((count) =>
        Number((count / Math.max(1, particleCount)).toFixed(4)));
    if (trails) stats.trails = trails;
    stats.elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    return stats;
}

/*==========================================================================================================================================
                                3. ROCK 2.0 SIMULATION LAYER STACK CATALOG, PRESETS & SERIALIZATION
==========================================================================================================================================*/

export const ROCK2_SIM_LAYER_CATALOG = [
    {
        type: 'wind_erosion',
        name: 'Wind Erosion & Saltation',
        shortBadge: 'WIND SIM',
        accent: '#7ab8ff',
        desc: '5079e133 3D SDF particle saltation: gust wander, obstacle streamlining, 3-point lee shelter, aeolian fluting, basal curtain sandblasting & lee deposition.',
        defaults: {
            amount: 0.52,
            windAzimuth: 35,
            windShiftMode: 'variable',
            windShiftRange: 55,
            windShiftCycles: 2,
            windShiftPeriod: 3000,
            windShiftSectors: 5,
            windSpeed: 0.72,
            windTurbulence: 0.45,
            windStreamlining: 0.65,
            windSandSupply: 0.68,
            windFluting: 0.68,
            windCurtainHeight: 0.42,
            edgeProtection: 0.70,
            targetParticles: 7000,
            particlesPerFrame: 180,
            continuous: false,
            seed: 4211
        }
    }
];

export const ROCK2_SIM_WIND_PRESETS = [
    {
        id: 'none',
        name: 'No Simulation',
        shortBadge: 'NONE',
        subtitle: 'Clear simulation layers and keep static Outliner + Weathering rock SDF',
        layers: []
    },
    {
        id: 'prevailing_saltation',
        name: 'Prevailing Saltation',
        shortBadge: 'FIXED 35°',
        subtitle: 'Steady prevailing SW wind carving asymmetric windward facets, basal undercut & lee sand tail',
        layers: [
            {
                type: 'wind_erosion',
                name: 'Prevailing Wind Saltation',
                params: {
                    amount: 0.50,
                    windAzimuth: 35,
                    windShiftMode: 'fixed',
                    windShiftRange: 0,
                    windShiftCycles: 1,
                    windSpeed: 0.72,
                    windTurbulence: 0.42,
                    windStreamlining: 0.68,
                    windSandSupply: 0.65,
                    windFluting: 0.65,
                    windCurtainHeight: 0.42,
                    edgeProtection: 0.72,
                    targetParticles: 7000
                }
            }
        ]
    },
    {
        id: 'utah_wind_canyon',
        name: 'Utah Wind Canyon',
        shortBadge: 'FRONTS ±70°',
        subtitle: '5079e133 Utah wind-led canyon recipe: shifting weather fronts (±70°), strong sandblasting, high fluting & basal curtain',
        layers: [
            {
                type: 'wind_erosion',
                name: 'Utah Wind Erosion & Sandblasting',
                params: {
                    amount: 0.72,
                    windAzimuth: 32,
                    windShiftMode: 'sectors',
                    windShiftRange: 70,
                    windShiftCycles: 2,
                    windShiftPeriod: 2800,
                    windSpeed: 0.92,
                    windTurbulence: 0.68,
                    windStreamlining: 0.72,
                    windSandSupply: 0.85,
                    windFluting: 0.82,
                    windCurtainHeight: 0.48,
                    edgeProtection: 0.68,
                    targetParticles: 8500
                }
            }
        ]
    },
    {
        id: 'yardang_corridor',
        name: 'Yardang Wind Corridor',
        shortBadge: 'STREAMLINE',
        subtitle: 'High-velocity streamlined corridor wind sculpting aerodynamic yardang flanks & deep basal alcoves',
        layers: [
            {
                type: 'wind_erosion',
                name: 'Yardang Corridor Abrasion',
                params: {
                    amount: 0.68,
                    windAzimuth: 62,
                    windShiftMode: 'variable',
                    windShiftRange: 30,
                    windShiftCycles: 2,
                    windSpeed: 0.96,
                    windTurbulence: 0.36,
                    windStreamlining: 0.84,
                    windSandSupply: 0.78,
                    windFluting: 0.76,
                    windCurtainHeight: 0.38,
                    edgeProtection: 0.74,
                    targetParticles: 8000
                }
            }
        ]
    },
    {
        id: 'full_wind_rose',
        name: 'Full Wind-Rose Desert',
        shortBadge: '360° ROSE',
        subtitle: 'All 8 compass sectors with equal spell quotas joined by smooth frontal transitions',
        layers: [
            {
                type: 'wind_erosion',
                name: 'Full Wind-Rose Aeolian',
                params: {
                    amount: 0.58,
                    windAzimuth: 35,
                    windShiftMode: 'rotate',
                    windShiftRange: 180,
                    windShiftCycles: 2,
                    windShiftPeriod: 3200,
                    windSpeed: 0.76,
                    windTurbulence: 0.52,
                    windStreamlining: 0.66,
                    windSandSupply: 0.72,
                    windFluting: 0.70,
                    windCurtainHeight: 0.45,
                    edgeProtection: 0.70,
                    targetParticles: 8000
                }
            }
        ]
    }
];

export function getRock2SimLayerSpec(type = 'wind_erosion')
{
    return ROCK2_SIM_LAYER_CATALOG.find((c) => c.type === type) || ROCK2_SIM_LAYER_CATALOG[0];
}

export function getRock2SimWindPreset(presetId = 'none')
{
    return ROCK2_SIM_WIND_PRESETS.find((p) => p.id === presetId) || ROCK2_SIM_WIND_PRESETS[0];
}

export function createDefaultRock2SimConfig(overrides = {})
{
    return {
        playing: false,
        simResolution: clamp(Math.round(Number(overrides.simResolution ?? 84)), 48, 112),
        particlesPerFrame: clamp(Math.round(Number(overrides.particlesPerFrame ?? 180)), 40, 800),
        continuous: !!overrides.continuous
    };
}

export function createRock2SimLayer(type = 'wind_erosion', overrides = {})
{
    const spec = getRock2SimLayerSpec(type);
    const seq = _simLayerSeq++;
    const params = { ...spec.defaults, ...(overrides.params || {}) };
    params.windShiftMode = normalizeWindShiftMode(params.windShiftMode, 'variable');
    return {
        id: overrides.id || `r2sim_${type}_${seq}`,
        type: spec.type,
        name: overrides.name || spec.name,
        enabled: overrides.enabled !== false,
        solo: !!overrides.solo,
        params
    };
}

export function cloneRock2SimLayer(layer)
{
    if (!layer) return createRock2SimLayer('wind_erosion');
    return createRock2SimLayer(layer.type, {
        name: `${layer.name} Copy`,
        enabled: layer.enabled,
        solo: false,
        params: JSON.parse(JSON.stringify(layer.params || {}))
    });
}

export function buildRock2SimPresetLayers(presetId = 'none')
{
    const preset = getRock2SimWindPreset(presetId);
    return (preset.layers || []).map((l) => createRock2SimLayer(l.type, {
        name: l.name,
        params: { ...(l.params || {}) }
    }));
}

export function serializeRock2SimStack(simStack = [], simConfig = null, simPresetId = 'none')
{
    return {
        simulationPresetId: simPresetId || 'none',
        simulationStack: (Array.isArray(simStack) ? simStack : []).map((s) => ({
            id: s.id,
            type: s.type,
            name: s.name,
            enabled: !!s.enabled,
            solo: !!s.solo,
            params: JSON.parse(JSON.stringify(s.params || {}))
        })),
        simulationConfig: createDefaultRock2SimConfig(simConfig || {})
    };
}

export function deserializeRock2SimStack(rawStack, rawConfig, rawPresetId)
{
    const known = new Set(ROCK2_SIM_LAYER_CATALOG.map((c) => c.type));
    const stack = Array.isArray(rawStack)
        ? rawStack.filter((s) => s && known.has(s.type)).map((s) => createRock2SimLayer(s.type, {
            id: s.id,
            name: s.name,
            enabled: s.enabled !== false,
            solo: !!s.solo,
            params: s.params || {}
        }))
        : [];
    return {
        simulationPresetId: rawPresetId || (stack.length ? 'custom' : 'none'),
        simulationStack: stack,
        simulationConfig: createDefaultRock2SimConfig(rawConfig && typeof rawConfig === 'object' ? rawConfig : {})
    };
}

/*==========================================================================================================================================
                                4. REAL-TIME INCREMENTAL SIMULATION SESSION (`Rock2WindSimSession`)
==========================================================================================================================================*/

export class Rock2WindSimSession
{
    constructor()
    {
        this.initialized = false;
        this.sdf = null;
        this.baseValues = null;
        this.baseColors = null;
        this.volMin = [0, 0, 0];
        this.volMax = [1, 1, 1];
        this.groundY = -Infinity;
        this.tool = null;
        this.compiledRef = null;
        this.rgbaScratch = null;
        this.deltaScratch = null;

        this.particlesRun = 0;
        this.totalSteps = 0;
        this.erodedVolume = 0;
        this.depositedVolume = 0;
        this.abrasionEvents = 0;
        this.depositionEvents = 0;
        this.activeAzimuthDeg = 35;
        this.directionSectorCounts = new Array(8).fill(0);
        this.directionSectorShares = new Array(8).fill(0);
        this.lastStepMs = 0;
        this.recentTrails = [];
        this.rngSeed = 4211;
        this._rand = createMulberry32(4211);
    }

    /**
     * Fast initialization from WebGL2 GPU-baked `sdfVolTex` RGBA32F readback (`~15 ms` for `88^3`!).
     * Guarantees 100% parity with Outliner, Booleans, Faults, Sculpting & Weathering Stack.
     */
    initFromGpuVolume(volMin, volMax, volRes, rgbaData, compiledStack, simRes = 84)
    {
        const b = {
            minX: volMin[0], minY: volMin[1], minZ: volMin[2],
            maxX: volMax[0], maxY: volMax[1], maxZ: volMax[2]
        };
        const spanX = Math.max(0.5, b.maxX - b.minX);
        const spanY = Math.max(0.5, b.maxY - b.minY);
        const spanZ = Math.max(0.5, b.maxZ - b.minZ);
        const spanMax = Math.max(spanX, spanY, spanZ);
        const res = clamp(Math.round(simRes || 84), 48, 112);
        const h = spanMax / res;

        const pad = h * 2.0;
        const originX = b.minX - pad;
        const originY = b.minY - pad;
        const originZ = b.minZ - pad;
        const nx = Math.max(12, Math.ceil((spanX + pad * 2) / h) + 1);
        const ny = Math.max(12, Math.ceil((spanY + pad * 2) / h) + 1);
        const nz = Math.max(12, Math.ceil((spanZ + pad * 2) / h) + 1);

        const strideY = nx;
        const strideZ = nx * ny;
        const total = nx * ny * nz;
        const values = new Float32Array(total);
        const colors = new Float32Array(total * 3);

        const rM1 = volRes - 1;
        const invX = 1 / spanX;
        const invY = 1 / spanY;
        const invZ = 1 / spanZ;
        const srcStrideY = volRes;
        const srcStrideZ = volRes * volRes;

        for (let iz = 0; iz < nz; iz++)
        {
            const wz = originZ + iz * h;
            const overZ = wz < b.minZ ? b.minZ - wz : (wz > b.maxZ ? wz - b.maxZ : 0);
            const fz = clamp((wz - b.minZ) * invZ, 0.002, 0.998) * rM1;
            const z0 = Math.floor(fz);
            const z1 = Math.min(rM1, z0 + 1);
            const tz = fz - z0;

            for (let iy = 0; iy < ny; iy++)
            {
                const wy = originY + iy * h;
                const overY = wy < b.minY ? b.minY - wy : (wy > b.maxY ? wy - b.maxY : 0);
                const fy = clamp((wy - b.minY) * invY, 0.002, 0.998) * rM1;
                const y0 = Math.floor(fy);
                const y1 = Math.min(rM1, y0 + 1);
                const ty = fy - y0;

                const dstRow = iz * strideZ + iy * strideY;
                for (let ix = 0; ix < nx; ix++)
                {
                    const wx = originX + ix * h;
                    const overX = wx < b.minX ? b.minX - wx : (wx > b.maxX ? wx - b.maxX : 0);
                    const fx = clamp((wx - b.minX) * invX, 0.002, 0.998) * rM1;
                    const x0 = Math.floor(fx);
                    const x1 = Math.min(rM1, x0 + 1);
                    const tx = fx - x0;

                    const i000 = (z0 * srcStrideZ + y0 * srcStrideY + x0) * 4;
                    const i100 = (z0 * srcStrideZ + y0 * srcStrideY + x1) * 4;
                    const i010 = (z0 * srcStrideZ + y1 * srcStrideY + x0) * 4;
                    const i110 = (z0 * srcStrideZ + y1 * srcStrideY + x1) * 4;
                    const i001 = (z1 * srcStrideZ + y0 * srcStrideY + x0) * 4;
                    const i101 = (z1 * srcStrideZ + y0 * srcStrideY + x1) * 4;
                    const i011 = (z1 * srcStrideZ + y1 * srcStrideY + x0) * 4;
                    const i111 = (z1 * srcStrideZ + y1 * srcStrideY + x1) * 4;

                    const idx = dstRow + ix;
                    const cIdx = idx * 3;
                    for (let ch = 0; ch < 4; ch++)
                    {
                        const v00 = rgbaData[i000 + ch] + (rgbaData[i100 + ch] - rgbaData[i000 + ch]) * tx;
                        const v10 = rgbaData[i010 + ch] + (rgbaData[i110 + ch] - rgbaData[i010 + ch]) * tx;
                        const v01 = rgbaData[i001 + ch] + (rgbaData[i101 + ch] - rgbaData[i001 + ch]) * tx;
                        const v11 = rgbaData[i011 + ch] + (rgbaData[i111 + ch] - rgbaData[i011 + ch]) * tx;
                        const v0 = v00 + (v10 - v00) * ty;
                        const v1 = v01 + (v11 - v01) * ty;
                        const val = v0 + (v1 - v0) * tz;
                        if (ch === 0)
                        {
                            const over = Math.hypot(overX, overY, overZ);
                            values[idx] = val + over;
                        }
                        else
                        {
                            colors[cIdx + ch - 1] = clamp(val, 0.02, 1.0);
                        }
                    }
                }
            }
        }

        this._finalizeInit({
            nx, ny, nz,
            gx: nx, gy: ny, gz: nz,
            strideY, strideZ,
            originX, originY, originZ,
            voxelSize: h,
            values,
            ensureSample: (ix, iy, iz) => values[clamp(ix, 0, nx - 1) + clamp(iy, 0, ny - 1) * strideY + clamp(iz, 0, nz - 1) * strideZ]
        }, colors, compiledStack);
    }

    /**
     * CPU fallback / headless Node initialization from `compileRock2Stack` + `evalRock2StackSdf`.
     */
    initFromCompiledStack(compiledStack, evalSdfFn, simRes = 72)
    {
        const b = compiledStack.bounds;
        const spanMax = Math.max(1.0, b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ);
        const h = spanMax / clamp(Math.round(simRes || 72), 40, 112);
        const dispBound = h * 3.0;
        const primitives = compiledStack.primitives || [];
        const wMargin = compiledStack.compiledWeathering?.activeCount > 0
            ? Math.max(compiledStack.compiledWeathering.maxBandIn || 0, compiledStack.compiledWeathering.maxBandOut || 0)
            : 0.0;
        const modMargin = (compiledStack.maxModifierDisplacement ?? 0.0) + wMargin;

        const sdf = evaluateSparseSdf(b, h, {
            positiveDisplacementBound: dispBound,
            negativeDisplacementBound: dispBound,
            fineDisplacementBound: dispBound,
            buildBrickContext(cx, cy, cz, cullRadius)
            {
                const margin = cullRadius + 0.45 + modMargin;
                for (let i = 0; i < primitives.length; i++)
                {
                    const p = primitives[i];
                    if (p.primOp <= -2.0) continue;
                    if (Math.hypot(cx - p.cx, cy - p.cy, cz - p.cz) - p.radius <= margin) return true;
                }
                return null;
            },
            evalMacro(wx, wy, wz, active)
            {
                return active ? evalSdfFn(compiledStack, wx, wy, wz, null) : 1e6;
            },
            evalFine(wx, wy, wz, _dMacro, active)
            {
                return active ? evalSdfFn(compiledStack, wx, wy, wz, null) : 1e6;
            }
        });
        sdf.gx = sdf.nx;
        sdf.gy = sdf.ny;
        sdf.gz = sdf.nz;

        const colors = new Float32Array(sdf.nx * sdf.ny * sdf.nz * 3);
        const tmpCol = { r: 0.58, g: 0.57, b: 0.55 };
        const band = h * 3.5;
        for (let iz = 0; iz < sdf.nz; iz++)
        {
            const wz = sdf.originZ + iz * h;
            for (let iy = 0; iy < sdf.ny; iy++)
            {
                const wy = sdf.originY + iy * h;
                for (let ix = 0; ix < sdf.nx; ix++)
                {
                    const idx = ix + iy * sdf.strideY + iz * sdf.strideZ;
                    const v = sdf.values[idx];
                    const cIdx = idx * 3;
                    if (Number.isFinite(v) && Math.abs(v) <= band)
                    {
                        evalSdfFn(compiledStack, sdf.originX + ix * h, wy, wz, tmpCol);
                        colors[cIdx] = tmpCol.r;
                        colors[cIdx + 1] = tmpCol.g;
                        colors[cIdx + 2] = tmpCol.b;
                    }
                    else
                    {
                        colors[cIdx] = 0.58;
                        colors[cIdx + 1] = 0.57;
                        colors[cIdx + 2] = 0.55;
                    }
                }
            }
        }

        this._finalizeInit(sdf, colors, compiledStack);
    }

    _finalizeInit(sdf, colors, compiledStack)
    {
        this.sdf = sdf;
        this.baseValues = new Float32Array(sdf.values);
        this.baseColors = colors;
        this.compiledRef = compiledStack;
        this.volMin = [sdf.originX, sdf.originY, sdf.originZ];
        this.volMax = [
            sdf.originX + (sdf.nx - 1) * sdf.voxelSize,
            sdf.originY + (sdf.ny - 1) * sdf.voxelSize,
            sdf.originZ + (sdf.nz - 1) * sdf.voxelSize
        ];
        computeSdfMeshBounds(sdf);
        // Grounded formations deposit basal sand at y = 0; floating sky rocks let wind wrap underneath
        const minSurfaceY = sdf.meshBounds?.minY ?? sdf.originY;
        this.groundY = minSurfaceY <= 0.25 ? Math.max(0.0, minSurfaceY + sdf.voxelSize * 0.25) : -Infinity;

        const total = sdf.nx * sdf.ny * sdf.nz;
        this.rgbaScratch = new Float32Array(total * 4);
        this.deltaScratch = new Float32Array(total);

        this.tool = createSdfProcessTool(this.sdf, {
            maxCarveDepth: sdf.voxelSize * 7.0,
            trackDirty: true
        });

        this.initialized = true;
        this._resetCountersOnly();
    }

    _resetCountersOnly()
    {
        this.particlesRun = 0;
        this.totalSteps = 0;
        this.erodedVolume = 0;
        this.depositedVolume = 0;
        this.abrasionEvents = 0;
        this.depositionEvents = 0;
        this.directionSectorCounts.fill(0);
        this.directionSectorShares.fill(0);
        this.lastStepMs = 0;
        this.recentTrails = [];
    }

    reset()
    {
        if (!this.initialized || !this.sdf || !this.baseValues) return;
        this.sdf.values.set(this.baseValues);
        this.sdf.meshBounds = null;
        computeSdfMeshBounds(this.sdf);
        this.tool.carveTotals.clear();
        this.tool.clearDirty();
        this._resetCountersOnly();
    }

    /**
     * Advances the live wind simulation by `batchParticles` saltation grains using `erodeSdfWithWind`.
     * Preserves `carveTotals` across frames so continuous real-time playback matches a single full bake.
     */
    stepBatch(windParams, batchParticles = 180, simConfig = {})
    {
        if (!this.initialized || !this.sdf) return null;
        const amount = clamp(windParams?.amount ?? 0.52, 0, 1);
        if (amount <= 0 || batchParticles <= 0) return null;

        const seed = (windParams?.seed ?? 4211) | 0;
        if (seed !== this.rngSeed && this.particlesRun === 0)
        {
            this.rngSeed = seed;
            this._rand = createMulberry32(seed);
        }

        this.tool.setMaxCarveDepth(this.sdf.voxelSize * (2.0 + 8.0 * amount));
        this.tool.clearDirty();

        const targetParticles = Math.max(200, Math.round(windParams?.targetParticles ?? 7000));
        const shiftCycles = clamp(Number(windParams?.windShiftCycles ?? 2), 0, 12);
        const shiftPeriod = clamp(Number(windParams?.windShiftPeriod ?? 3000), 240, 36000);
        const continuous = !!simConfig?.continuous || !!windParams?.continuous;
        const startCursor = this.particlesRun;

        const batchStats = erodeSdfWithWind(this.sdf, {
            amount,
            particleCount: batchParticles,
            azimuthDeg: windParams?.windAzimuth ?? 35,
            shiftMode: windParams?.windShiftMode ?? 'variable',
            shiftRangeDeg: windParams?.windShiftRange ?? 55,
            shiftCycles,
            shiftSectors: windParams?.windShiftSectors ?? 5,
            speed: windParams?.windSpeed ?? 0.72,
            turbulence: windParams?.windTurbulence ?? 0.45,
            streamlining: windParams?.windStreamlining ?? 0.65,
            sandSupply: windParams?.windSandSupply ?? 0.68,
            fluting: windParams?.windFluting ?? 0.68,
            curtainHeight: windParams?.windCurtainHeight ?? 0.42,
            edgeProtection: windParams?.edgeProtection ?? 0.70,
            groundY: this.groundY,
            seedSalt: seed,
            rand: this._rand,
            _tool: this.tool,
            _skipFullCopy: true,
            _useDirtyRedistance: true,
            captureTrails: true,
            maxTrails: 24,
            hardnessAt: (wx, wy, wz) => this._evalRockHardness(wx, wy, wz),
            cycleAtParticle: (localIdx) =>
            {
                const gIdx = startCursor + localIdx;
                if (continuous)
                {
                    return gIdx / shiftPeriod;
                }
                return (gIdx / Math.max(1, targetParticles - 1)) * shiftCycles;
            }
        });

        this.particlesRun += batchParticles;
        this.totalSteps += batchStats.steps;
        this.erodedVolume += batchStats.erodedVolume;
        this.depositedVolume += batchStats.depositedVolume;
        this.abrasionEvents += batchStats.abrasionEvents;
        this.depositionEvents += batchStats.depositionEvents;
        this.activeAzimuthDeg = batchStats.activeAzimuthDeg;
        this.lastStepMs = batchStats.elapsedMs;

        for (let i = 0; i < 8; i++)
        {
            this.directionSectorCounts[i] += batchStats.directionSectorCounts?.[i] || 0;
        }
        const totalS = this.directionSectorCounts.reduce((a, b) => a + b, 0) || 1;
        for (let i = 0; i < 8; i++)
        {
            this.directionSectorShares[i] = Number((this.directionSectorCounts[i] / totalS).toFixed(4));
        }

        if (batchStats.trails?.length)
        {
            this.recentTrails = batchStats.trails;
        }

        const [zMin, zMax] = this.tool.getDirtyZRange();
        return {
            batchStats,
            dirtyZMin: zMin,
            dirtyZMax: zMax,
            particlesRun: this.particlesRun,
            activeAzimuthDeg: this.activeAzimuthDeg
        };
    }

    _evalRockHardness(wx, wy, wz)
    {
        // Subtle 3D sedimentary bedding hardness modulation around competent stone (0.58) so wind picks out strata flutes
        const s = scalarField3D_5079(wx * 0.28, wy * 1.15, wz * 0.28, (this.rngSeed ^ 0x1b873593) | 0);
        return clamp(0.58 + 0.18 * s, 0.30, 0.88);
    }

    /**
     * Packs `(phi, colR, colG, colB)` and `delta = phi - basePhi` for GPU 3D texture upload.
     * Wind-abraded zones (`delta > 0`) expose fresh warm polished rock; leeward sand deposition (`delta < 0`) tints toward ochre sand.
     */
    packSliceRangeBuffers(zStart = 0, zEnd = -1)
    {
        const { nx, ny, nz, strideY, strideZ, values, voxelSize: h } = this.sdf;
        const z0 = clamp(zStart, 0, nz - 1);
        const z1 = zEnd < 0 ? (nz - 1) : clamp(zEnd, z0, nz - 1);
        const sliceCount = z1 - z0 + 1;
        const sliceVoxels = nx * ny;
        const totalSliceFloats = sliceCount * sliceVoxels;

        const rgba = this.rgbaScratch;
        const delta = this.deltaScratch;
        const base = this.baseValues;
        const bCol = this.baseColors;
        const invScale = 1 / Math.max(1e-5, h * 1.4);

        let ptr = 0;
        let dPtr = 0;
        for (let iz = z0; iz <= z1; iz++)
        {
            const zOff = iz * strideZ;
            for (let iy = 0; iy < ny; iy++)
            {
                const yzOff = zOff + iy * strideY;
                for (let ix = 0; ix < nx; ix++)
                {
                    const idx = yzOff + ix;
                    const phi = values[idx];
                    const bPhi = base[idx];
                    const d = (Number.isFinite(phi) && Number.isFinite(bPhi)) ? (phi - bPhi) : 0;

                    const cIdx = idx * 3;
                    let r = bCol[cIdx];
                    let g = bCol[cIdx + 1];
                    let b = bCol[cIdx + 2];

                    if (d > 1e-4)
                    {
                        // Abraded bedrock: fresh wind-polished mineral warmth
                        const w = clamp(d * invScale * 0.45, 0, 0.42);
                        r = r + (0.76 - r) * w;
                        g = g + (0.68 - g) * w;
                        b = b + (0.58 - b) * w;
                    }
                    else if (d < -1e-4)
                    {
                        // Leeward sand deposition: warm aeolian silt/sand
                        const w = clamp((-d) * invScale * 0.85, 0, 0.82);
                        r = r + (0.78 - r) * w;
                        g = g + (0.66 - g) * w;
                        b = b + (0.48 - b) * w;
                    }

                    rgba[ptr]     = Number.isFinite(phi) ? phi : 10.0;
                    rgba[ptr + 1] = r;
                    rgba[ptr + 2] = g;
                    rgba[ptr + 3] = b;
                    ptr += 4;

                    delta[dPtr++] = d;
                }
            }
        }

        return {
            nx, ny, nz,
            z0, z1, sliceCount,
            rgbaView: rgba.subarray(0, totalSliceFloats * 4),
            deltaView: delta.subarray(0, totalSliceFloats)
        };
    }

    /**
     * Direct Pure-SDF QEF Dual-Contour mesh extraction from the live simulated SDF (`0 Mesh -> SDF`).
     */
    bakeQefMesh(options = {})
    {
        if (!this.initialized || !this.sdf) return null;
        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const sdf = this.sdf;
        const { nx, ny, nz, strideY, strideZ, originX, originY, originZ, voxelSize: h, values } = sdf;
        const rawDc = extractDualContourMesh(sdf, { qefRegularization: 0.042 });
        const cleaned = removeFloatingSpeckles(rawDc.positions, rawDc.indices, rawDc.crease, 10);
        const smoothedPos = taubinSmoothCreasePreserving(cleaned.positions, cleaned.indices, cleaned.crease, options.taubinPasses ?? 1);

        const base = this.baseValues;
        const bCol = this.baseColors;
        const invScale = 1 / Math.max(1e-5, h * 1.4);

        const sampleColorAndDelta = (wx, wy, wz) =>
        {
            const fx = clamp((wx - originX) / h, 0, nx - 1.001);
            const fy = clamp((wy - originY) / h, 0, ny - 1.001);
            const fz = clamp((wz - originZ) / h, 0, nz - 1.001);
            const ix = Math.round(fx);
            const iy = Math.round(fy);
            const iz = Math.round(fz);
            const idx = ix + iy * strideY + iz * strideZ;
            const phi = values[idx];
            const bPhi = base[idx];
            const d = (Number.isFinite(phi) && Number.isFinite(bPhi)) ? (phi - bPhi) : 0;
            const cIdx = idx * 3;
            let r = bCol[cIdx] ?? 0.58;
            let g = bCol[cIdx + 1] ?? 0.57;
            let b = bCol[cIdx + 2] ?? 0.55;
            if (d > 1e-4)
            {
                const w = clamp(d * invScale * 0.45, 0, 0.42);
                r += (0.76 - r) * w; g += (0.68 - g) * w; b += (0.58 - b) * w;
            }
            else if (d < -1e-4)
            {
                const w = clamp((-d) * invScale * 0.85, 0, 0.82);
                r += (0.78 - r) * w; g += (0.66 - g) * w; b += (0.48 - b) * w;
            }
            return { r, g, b, d };
        };

        const mesh = buildGameReadyAttributes(smoothedPos, cleaned.indices, sdf, {
            creaseAngleDeg: 42,
            uvScale: 0.35,
            evalMaterial: (px, py, pz, _nx, _ny, _nz, ao, cav, edg, outMat) =>
            {
                const c = sampleColorAndDelta(px, py, pz);
                const shade = (0.86 + 0.14 * ao) * (1.0 - 0.12 * cav) + 0.05 * edg;
                outMat.r = clamp(c.r * shade, 0.04, 1.0);
                outMat.g = clamp(c.g * shade, 0.04, 1.0);
                outMat.b = clamp(c.b * shade, 0.04, 1.0);
                outMat.roughness = 0.78;
                // Store normalized signed ΔSDF in alpha of colors for QEF heatmap lens!
                outMat.stain = clamp(c.d / Math.max(1e-4, h * 3.0) * 0.5 + 0.5, 0.0, 1.0);
            }
        });

        // Copy signed delta encoding into mesh.colors[3] (aMasks.w) so ROCK2_MESH_FS lens 4 works cleanly
        if (mesh.colors && mesh.positions)
        {
            const vCount = mesh.positions.length / 3;
            for (let i = 0; i < vCount; i++)
            {
                const c = sampleColorAndDelta(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]);
                mesh.colors[i * 4 + 3] = clamp(c.d / Math.max(1e-4, h * 3.0) * 0.5 + 0.5, 0.0, 1.0);
            }
        }

        const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        return {
            mesh,
            sdfStats: {
                voxelSize: Number(h.toFixed(4)),
                gridDims: [nx, ny, nz],
                vertices: mesh.positions.length / 3,
                triangles: mesh.indices.length / 3,
                particlesSimulated: this.particlesRun,
                erodedVolume: Number(this.erodedVolume.toFixed(4)),
                depositedVolume: Number(this.depositedVolume.toFixed(4)),
                meshToSdfCount: 0,
                bakeMs: Math.round(t1 - t0)
            }
        };
    }
}
