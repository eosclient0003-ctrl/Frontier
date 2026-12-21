/*==========================================================================================================================================
                            DESERT RACING WORLD GENERATOR — PRESET #14 (TERRAIN STUDIO v2)
   Fully procedural, seed-deterministic desert racing environment built ON TOP of the existing Terrain Studio v2 systems:

   • Reuses the pinned 5079 simulation buffers ([bedrock, coarse, fine, water] + RGBA erosion guide) consumed by
     `GpuErosionEngine5079.uploadFromRegionRuntime()` exactly like `SandDunesOasisGenerator` (preset #13).
   • Reuses the proven dune profile mathematics of preset #13 (asymmetric stoss/lee crest profiles, smooth-min lee foot
     blending) — but instanced per-seed: every dune is an individual wind-aligned ridge-spline creature with its own
     position, orientation, crest meander, size distribution, crest sharpness, lee steepness and stoss width, blended
     with smooth-max so dunes pile into a genuine erg instead of repeating one fixed analytic shape.
   • Wind-driven morphology: dune families (transverse barchanoid ridges, linear seif mega-ridges, star ghourds,
     barchan crescents with horns, broad whalebacks) are oriented by the wind vector (crests perpendicular to the wind,
     seifs parallel, slip faces on the lee side) with seeded regional wind deflection.
   • Superimposed secondary dune family rides on the flanks/crests of the primary megadunes, exactly like a real erg.
   • Spline-driven terrain shaping (REAL geometry, not decoration):
       A. Racing route spline — the Catmull-Rom polyline is graded into a navigable corridor: grade-clamped longitudinal
          profile (two-pass forward/backward clamp), crowned & cross-falled carriageway, blended shoulders whose width
          adapts to the local cut/fill depth so side slopes stay drivable, cut through megadunes / fill over basins,
          berms, erosion-guide protection (the wind/water simulation may not destroy the racing line) + road ribbon mask.
       B. Dune-ridge splines — polylines sculpt actual dune crests: ridge direction & curvature follow the spline,
          height profile, crest width, lee steepness and end tapers are spline-driven. The SAME evaluator creates the
          internal megadune crest splines, so user splines and generated dunes are literally one system.
   • Simulated hydrology: priority-flood depression filling → D8 flow accumulation → seeded river (wadi) networks carved
     along real drainage paths with accumulation-scaled width/depth (shallow fords where they cross the racing route) →
     depression spillover levels give flat, irregular-shoreline lakes; the largest basins become oasis water basins.
     Water only ever sits in genuine depressions — never on dune crests.
   • Angle-of-repose slope relaxation (34° thermal-style avalanche) keeps every lee face physical.
   • Zero vegetation / zero rocks / zero props: pure sand, water and terrain geometry per the task restrictions.
==========================================================================================================================================*/

import { createRng } from '../Simulation/Prng.js';
import { SampleCatmullRomPolyline, Smoothstep, Clamp, Mix } from '../TerrainLayerStack.js';
import { hash2, vnoise2, fbm2Fast, smin, smax } from './SandDunesOasisGenerator.js';

const DEG2RAD = Math.PI / 180;
const TAN_REPOSE = Math.tan(33.5 * DEG2RAD);

export const RACING_ROUTE_MODES = Object.freeze([
    { id: 'grand-tour', name: 'Grand Tour (long)',   desc: 'Long winding point-to-point stage sweeping across the whole erg' },
    { id: 'sprint',     name: 'Sprint Stage',        desc: 'Shorter, straighter high-speed stage through the central dunes' },
    { id: 'off',        name: 'No Route (wild erg)', desc: 'Unbroken dune sea without a racing corridor' }
]);

export const RACING_WATER_MODES = Object.freeze([
    { id: 'full',       name: 'Rivers + Lakes + Oasis', desc: 'Wadi drainage network feeding flat lakes; largest basins become oases' },
    { id: 'oasis-only', name: 'Oasis Basins Only',      desc: 'Natural water basins in the deepest interdune depressions, no rivers' },
    { id: 'dry',        name: 'Dry Desert',             desc: 'No surface water at all — pure dune sea and dry sabkha pans' }
]);

export const RACING_DUNE_MIXES = Object.freeze([
    { id: 'erg-mixed',            name: 'Mixed Erg (recommended)', desc: 'Natural mixture of transverse ridges, seifs, star ghourds, barchans & whalebacks' },
    { id: 'transverse-dominant',  name: 'Transverse Dominant',     desc: 'Monumental wind-perpendicular barchanoid ridges' },
    { id: 'seif-dominant',        name: 'Seif Dominant',           desc: 'Long parallel linear mega-ridges along the wind' },
    { id: 'star-dominant',        name: 'Star Ghourd Dominant',    desc: 'Giant multi-arm star dune centres' }
]);

/*------------------------------------------------------------------------------------------------------------------------------------------
  Small deterministic helpers (local distance queries; heavier noise comes from the SandDunesOasisGenerator exports)
------------------------------------------------------------------------------------------------------------------------------------------*/
function distToPolyline2D(px, pz, poly)
{
    let bestD2 = Infinity;
    let bestSeg = 0;
    let bestT = 0;
    for (let i = 0; i < poly.length - 1; i++)
    {
        const ax = poly[i][0], az = poly[i][1];
        const bx = poly[i + 1][0], bz = poly[i + 1][1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
        const cx = ax + dx * t - px, cz = az + dz * t - pz;
        const d2 = cx * cx + cz * cz;
        if (d2 < bestD2) { bestD2 = d2; bestSeg = i; bestT = t; }
    }
    return { dist: Math.sqrt(bestD2), seg: bestSeg, t: bestT, along: (bestSeg + bestT) / Math.max(1, poly.length - 1) };
}

/** Asymmetric dune cross-profile in METERS (same smooth-lee/stoss-quadratic shape family as preset #13's evalAsymDune). */
function duneCrossProfile(dM, hCrest, wStossM, leeSlope, sharpK)
{
    if (hCrest <= 0.05) return 0.0;
    if (dM >= 0.0)
    {
        // Lee (slip) face: avalanche slope from the brink softening into a smooth-min foot wedge (evalAsymDune family)
        const rawLee = hCrest - dM * leeSlope;
        if (rawLee <= -sharpK) return 0.0;
        const h = Clamp(0.5 + 0.5 * rawLee / sharpK, 0, 1);
        return Math.max(0, rawLee * h + sharpK * h * (1 - h));
    }
    // Stoss (wind) face: gentle convex sweep rising into the crest
    const t = Clamp(-dM / Math.max(1.0, wStossM), 0, 1);
    return hCrest * (1 - t) * (1 - t) * (1 + 1.42 * t);
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  RIDGE-SPLINE DUNES — the single evaluator behind generated megadunes AND user-authored dune-ridge splines
------------------------------------------------------------------------------------------------------------------------------------------
  A ridge is a densely sampled crest polyline. Per sample: crest height (end taper + longitudinal variation), crest
  half-width, lee steepness, lee direction and the LOCAL BASE elevation under the crest (sampled from a base snapshot so
  dunes rise out of whatever plain/basin they stand on and merge with neighbours via smooth-max).
------------------------------------------------------------------------------------------------------------------------------------------*/
const RIDGE_BUCKET = 48; // [m]
const RidgeEvalOut = { h: 0, base: 0, i: -1 };

function buildRidgeFromPoints(rawPts, opts, baseSampler)
{
    const poly = SampleCatmullRomPolyline(rawPts, 14);
    const n = poly.length;
    const xs = new Float32Array(n), zs = new Float32Array(n);
    const hs = new Float32Array(n), ws = new Float32Array(n);
    const lx = new Float32Array(n), lz = new Float32Array(n);
    const baseH = new Float32Array(n);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0;

    const sArc = new Float32Array(n);
    for (let i = 1; i < n; i++)
    {
        sArc[i] = sArc[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    }
    const totalLen = Math.max(1e-3, sArc[n - 1]);
    const taperM = opts.taperM ?? Math.max(50, totalLen * 0.16);

    for (let i = 0; i < n; i++)
    {
        const x = poly[i][0], z = poly[i][1];
        const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
        let tx = poly[i1][0] - poly[i0][0], tz = poly[i1][1] - poly[i0][1];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        // Lee direction = crest tangent rotated -90°; the spline is authored so this matches the local wind
        lx[i] = tz;
        lz[i] = -tx;
        xs[i] = x; zs[i] = z;
        baseH[i] = baseSampler ? Math.max(0, baseSampler(x, z)) : 0;
        const endTaper = Smoothstep(0, taperM, sArc[i]) * (1 - Smoothstep(totalLen - taperM, totalLen, sArc[i]));
        const longMod = opts.longWave ? (0.82 + 0.18 * Math.sin(sArc[i] * opts.longWave.k + opts.longWave.ph)) : 1.0;
        hs[i] = Math.max(0, (opts.heightM ?? 0) * endTaper * longMod);
        ws[i] = Math.max(6, (opts.widthM ?? 60) * (0.72 + 0.28 * endTaper));
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        if (hs[i] > maxH) maxH = hs[i];
    }
    const pad = (opts.widthM ?? 60) * 2.4 + (opts.heightM ?? 0) / Math.max(0.2, (opts.leeSlope ?? 0.6)) + 30;
    const ridge = {
        samples: n, xs, zs, hs, ws, lx, lz, baseH,
        minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad,
        maxH, totalLen,
        leeSlope: opts.leeSlope ?? 0.60,
        stossMul: opts.stossMul ?? 1.95,
        sharpK: opts.sharpK ?? 14,
        buckets: null
    };
    const buckets = new Map();
    for (let i = 0; i < n; i++)
    {
        const bx = Math.floor(xs[i] / RIDGE_BUCKET), bz = Math.floor(zs[i] / RIDGE_BUCKET);
        const key = (bx * 73856093) ^ (bz * 19349663);
        let arr = buckets.get(key);
        if (!arr) { arr = []; buckets.set(key, arr); }
        arr.push(i);
    }
    ridge.buckets = buckets;
    return ridge;
}

/** Evaluates a ridge dune at a world point → out.h (crest profile height above the ridge-local base) + out.base. */
function evalRidgeAt(ridge, wx, wz, baseSrc, out)
{
    out.h = 0; out.base = 0; out.i = -1;
    if (wx < ridge.minX || wx > ridge.maxX || wz < ridge.minZ || wz > ridge.maxZ) return out;
    const bx = Math.floor(wx / RIDGE_BUCKET), bz = Math.floor(wz / RIDGE_BUCKET);
    let bestD2 = Infinity, bestI = -1;
    for (let oz = -1; oz <= 1; oz++)
    {
        for (let ox = -1; ox <= 1; ox++)
        {
            const arr = ridge.buckets.get(((bx + ox) * 73856093) ^ ((bz + oz) * 19349663));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++)
            {
                const i = arr[k];
                const dx = wx - ridge.xs[i], dz = wz - ridge.zs[i];
                const d2 = dx * dx + dz * dz;
                if (d2 < bestD2) { bestD2 = d2; bestI = i; }
            }
        }
    }
    if (bestI < 0) return out;
    const i = bestI;
    const dx = wx - ridge.xs[i], dz = wz - ridge.zs[i];
    const cross = dx * ridge.lx[i] + dz * ridge.lz[i]; // signed: + = lee side
    const reach = ridge.ws[i] * ridge.stossMul + ridge.hs[i] / Math.max(0.2, ridge.leeSlope) + 24;
    if (Math.abs(cross) > reach) return out;
    out.i = i;
    out.h = duneCrossProfile(cross, ridge.hs[i], ridge.ws[i] * ridge.stossMul, ridge.leeSlope, ridge.sharpK);
    // Local base under the crest (bilinear from the base snapshot so dunes rise out of the local landscape)
    if (baseSrc)
    {
        const half = 0; // replaced by caller-provided span-aware sampler below when needed
        void half;
        out.base = ridge.baseH[i];
    }
    return out;
}

/**
 * Adds ridge-spline dune geometry into the height field. `baseSrc` is a snapshot of the terrain the dunes rise from
 * (plain for primary megadunes; post-primary field for superimposed secondaries). Also fills `primaryH` (crest heights
 * above base, used by secondary modulation) and `duneMaskOut` (erg mobility mask for the erosion guide).
 */
export function applyDuneRidgeSplinesToHeights(ridges, heights, baseSrc, R, span, primaryH, duneMaskOut, amplitudeFn = null)
{
    const half = span * 0.5;
    const step = span / (R - 1);
    const heightAt = (src, wx, wz) =>
    {
        const fx = Clamp((wx + half) / span, 0, 1) * (R - 1);
        const fz = Clamp((wz + half) / span, 0, 1) * (R - 1);
        const x0 = Math.floor(fx), z0 = Math.floor(fz);
        const x1 = Math.min(R - 1, x0 + 1), z1 = Math.min(R - 1, z0 + 1);
        const tx = fx - x0, tz = fz - z0;
        return Mix(Mix(src[z0 * R + x0], src[z0 * R + x1], tx), Mix(src[z1 * R + x0], src[z1 * R + x1], tx), tz);
    };
    for (const ridge of ridges)
    {
        // Capture the base elevation under each crest sample from the base snapshot (stable during this ridge's apply)
        for (let i = 0; i < ridge.samples; i++)
        {
            ridge.baseH[i] = Math.max(0, heightAt(baseSrc, ridge.xs[i], ridge.zs[i]));
        }
        const x0 = Clamp(Math.floor((ridge.minX + half) / step), 0, R - 1);
        const x1 = Clamp(Math.ceil((ridge.maxX + half) / step), 0, R - 1);
        const z0 = Clamp(Math.floor((ridge.minZ + half) / step), 0, R - 1);
        const z1 = Clamp(Math.ceil((ridge.maxZ + half) / step), 0, R - 1);
        for (let z = z0; z <= z1; z++)
        {
            const wz = -half + z * step;
            for (let x = x0; x <= x1; x++)
            {
                const wx = -half + x * step;
                evalRidgeAt(ridge, wx, wz, baseSrc, RidgeEvalOut);
                if (RidgeEvalOut.i < 0 || RidgeEvalOut.h <= 0.0) continue;
                let h = RidgeEvalOut.h;
                if (amplitudeFn) h *= amplitudeFn(z * R + x, h);
                if (h <= 0.0) continue;
                const target = RidgeEvalOut.base + h;
                const i = z * R + x;
                heights[i] = smax(heights[i], target, Math.max(8, ridge.maxH * 0.16));
                if (primaryH) primaryH[i] = Math.max(primaryH[i], h);
                if (duneMaskOut && h > 0.4) duneMaskOut[i] = Math.min(1, duneMaskOut[i] + 0.5);
            }
        }
    }
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  RACING ROUTE SPLINE — seeded grand-tour / sprint control points, or explicit user control points
------------------------------------------------------------------------------------------------------------------------------------------*/
export function buildRaceRouteSpline({ rng, span, mode = 'grand-tour', customPoints = null })
{
    if (Array.isArray(customPoints) && customPoints.length >= 3)
    {
        return customPoints.map(p => [Clamp(p[0], -span * 0.44, span * 0.44), Clamp(p[1], -span * 0.44, span * 0.44)]);
    }
    if (mode === 'off') return null;
    const half = span * 0.5;
    const pts = [];
    if (mode === 'sprint')
    {
        const ph = rng.float() * Math.PI * 2;
        const lat0 = rng.signed() * 0.34;
        const ang = rng.float() * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        for (let k = 0; k < 6; k++)
        {
            const t = k / 5;
            const along = Mix(-0.66, 0.66, t) * half;
            const lat = (lat0 + Math.sin(t * Math.PI * 1.9 + ph) * 0.30) * half;
            const jx = (rng.signed() * 0.05) * half;
            const jz = (rng.signed() * 0.05) * half;
            pts.push([along * ca - lat * sa + jx, along * sa + lat * ca + jz]);
        }
    }
    else
    {
        // Grand tour: long S-sweeping stage diagonally across the erg
        const ph = rng.float() * Math.PI * 2;
        const bendA = rng.range(1.6, 2.5);
        const bendB = rng.range(2.8, 4.4);
        const latAmp = rng.range(0.42, 0.62);
        const ang = rng.float() * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const K = 11;
        for (let k = 0; k < K; k++)
        {
            const t = k / (K - 1);
            const along = Mix(-0.82, 0.82, t) * half;
            const lat = (Math.sin(t * Math.PI * bendA + ph) * latAmp + Math.sin(t * Math.PI * bendB + ph * 1.7) * 0.14) * half * 0.62;
            const jx = (rng.signed() * 0.045) * half;
            const jz = (rng.signed() * 0.045) * half;
            pts.push([along * ca - lat * sa + jx, along * sa + lat * ca + jz]);
        }
    }
    return pts;
}

/**
 * Shapes the terrain into a navigable racing corridor along a sampled route polyline:
 * grade-clamped longitudinal profile → crowned carriageway → adaptive blended shoulders → berms.
 * Mutates `heights`. Returns route meta (dense samples with elevations + grade statistics).
 */
export function applyRouteCorridorToBuffers({
    routePoly, heights, R, span, widthM = 26, maxGradePct = 16,
    guideBytes = null, roadBytes = null, bermH = 1.1
})
{
    if (!routePoly || routePoly.length < 8) return null;
    const half = span * 0.5;
    const step = span / (R - 1);
    const hw = Math.max(9, widthM * 0.5);

    const atH = (wx, wz) =>
    {
        const fx = Clamp((wx + half) / span, 0, 1) * (R - 1);
        const fz = Clamp((wz + half) / span, 0, 1) * (R - 1);
        const x0 = Math.floor(fx), z0 = Math.floor(fz);
        const x1 = Math.min(R - 1, x0 + 1), z1 = Math.min(R - 1, z0 + 1);
        const tx = fx - x0, tz = fz - z0;
        return Mix(Mix(heights[z0 * R + x0], heights[z0 * R + x1], tx), Mix(heights[z1 * R + x0], heights[z1 * R + x1], tx), tz);
    };

    // 1. Sample the pre-route terrain along the spline, smooth longitudinally (road-style Gaussian window)
    const M = routePoly.length;
    const rawY = new Float32Array(M);
    for (let k = 0; k < M; k++) rawY[k] = atH(routePoly[k][0], routePoly[k][1]);
    const smY = new Float32Array(M);
    for (let k = 0; k < M; k++)
    {
        let sum = 0, wSum = 0;
        for (let d = -14; d <= 14; d++)
        {
            const j = Clamp(k + d, 0, M - 1);
            const wt = Math.exp(-(d * d) / 34);
            sum += rawY[j] * wt; wSum += wt;
        }
        smY[k] = sum / wSum;
    }
    // 2. Grade-clamp the longitudinal profile (forward + backward passes) so the stage stays drivable
    const sArc = new Float32Array(M);
    for (let k = 1; k < M; k++) sArc[k] = sArc[k - 1] + Math.hypot(routePoly[k][0] - routePoly[k - 1][0], routePoly[k][1] - routePoly[k - 1][1]);
    const maxRise = (maxGradePct / 100);
    const E = Float32Array.from(smY);
    for (let pass = 0; pass < 2; pass++)
    {
        for (let k = 1; k < M; k++)
        {
            const dS = Math.max(1e-3, sArc[k] - sArc[k - 1]);
            const lim = maxRise * dS;
            E[k] = Clamp(E[k], E[k - 1] - lim, E[k - 1] + lim);
        }
        for (let k = M - 2; k >= 0; k--)
        {
            const dS = Math.max(1e-3, sArc[k + 1] - sArc[k]);
            const lim = maxRise * dS;
            E[k] = Clamp(E[k], E[k + 1] - lim, E[k + 1] + lim);
        }
    }
    // 3. Per-segment adaptive shoulder: wide enough that cut/fill side slopes stay drivable
    const shoulder = new Float32Array(M);
    let maxDelta = 0;
    for (let k = 0; k < M; k++) maxDelta = Math.max(maxDelta, Math.abs(E[k] - smY[k]));
    const shoulderBase = Math.max(hw * 2.3, 52);
    const shoulderMax = Math.max(shoulderBase * 1.4, maxDelta * 2.55 + hw * 2.0);
    for (let k = 0; k < M; k++)
    {
        const localDelta = Math.abs(E[k] - smY[k]);
        shoulder[k] = Clamp(shoulderBase + localDelta * 2.45, shoulderBase, shoulderMax);
    }
    // 4. Rasterize the corridor (segment-swept AABBs only)
    const reach = hw + shoulderMax + 8;
    const routeProf = new Float32Array(R * R);
    let maxGradeMeasured = 0;
    for (let k = 0; k < M - 1; k++)
    {
        const ax = routePoly[k][0], az = routePoly[k][1];
        const bx = routePoly[k + 1][0], bz = routePoly[k + 1][1];
        const sh = Math.max(shoulder[k], shoulder[k + 1]);
        const eMid = Mix(E[k], E[k + 1], 0.5);
        const x0 = Clamp(Math.floor((Math.min(ax, bx) - reach + half) / step), 0, R - 1);
        const x1 = Clamp(Math.ceil((Math.max(ax, bx) + reach + half) / step), 0, R - 1);
        const z0 = Clamp(Math.floor((Math.min(az, bz) - reach + half) / step), 0, R - 1);
        const z1 = Clamp(Math.ceil((Math.max(az, bz) + reach + half) / step), 0, R - 1);
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        for (let z = z0; z <= z1; z++)
        {
            const wz = -half + z * step;
            for (let x = x0; x <= x1; x++)
            {
                const wx = -half + x * step;
                const t = Clamp(((wx - ax) * dx + (wz - az) * dz) / l2, 0, 1);
                const cx = ax + dx * t - wx, cz = az + dz * t - wz;
                const d = Math.hypot(cx, cz);
                if (d >= hw + sh) continue;
                const i = z * R + x;
                const dn = d / hw;
                const crown = dn <= 1.0
                    ? eMid + bermH * 0.4 * Math.exp(-dn * dn * 2.6) - Math.abs(dn) * bermH * 0.22
                    : eMid;
                const nd = dn <= 1.0 ? 0.0 : (d - hw) / sh;
                const prof = dn <= 1.0 ? 1.0 : (1.0 - Smoothstep(0, 1, nd));
                const cur = heights[i];
                let target = crown;
                if (dn > 1.0)
                {
                    // Shoulder: blend from the carriageway edge into the surrounding terrain, slight berm windrow
                    const edgeH = eMid - bermH * 0.22;
                    const berm = Math.exp(-Math.pow((dn - 1.0) * 2.4, 2)) * bermH * (1 - Smoothstep(0.45, 1.0, nd));
                    target = Mix(edgeH + berm, cur, Smoothstep(0.18, 1.0, nd));
                }
                heights[i] = cur + (target - cur) * prof;
                routeProf[i] = Math.max(routeProf[i], prof);
            }
        }
        if (k > 0) maxGradeMeasured = Math.max(maxGradeMeasured, Math.abs(E[k] - E[k - 1]) / Math.max(1e-3, sArc[k] - sArc[k - 1]));
    }
    // 5. Guides: protect the graded surface from the wind/water sim, open the erg mask along the stage, paint the ribbon
    if (guideBytes)
    {
        for (let i = 0; i < routeProf.length; i++)
        {
            const pr = routeProf[i];
            if (pr <= 0.02) continue;
            const gi = i * 4;
            const prot = Math.round(Clamp(pr * 0.95, 0, 1) * 255);
            if (prot > guideBytes[gi + 2]) guideBytes[gi + 2] = prot;
            if (pr > 0.55 && guideBytes[gi + 3] > 40) guideBytes[gi + 3] = Math.round((1 - pr) * 160);
        }
    }
    if (roadBytes)
    {
        for (let i = 0; i < routeProf.length; i++)
        {
            const pr = routeProf[i];
            if (pr <= 0.25) continue;
            const mb = Math.round(Clamp((pr - 0.25) / 0.75, 0, 1) * 220);
            if (mb > roadBytes[i * 4]) { roadBytes[i * 4] = mb; roadBytes[i * 4 + 1] = 0; }
        }
    }
    return {
        routeSamples: routePoly.map((p, k) => [p[0], p[1], E[k]]),
        routeProf,
        stats: {
            lengthM: sArc[M - 1],
            maxGradePct: maxGradeMeasured * 100,
            widthM,
            controlPoints: routePoly.length
        }
    };
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  SIMULATED HYDROLOGY — priority-flood depression filling, D8 accumulation, wadi rivers, spillover lakes
------------------------------------------------------------------------------------------------------------------------------------------*/
function computeHydrology(heights, R, step, span, { riverThresholdCell = 900, minLakeAreaM2 = 12000, maxLakeAreaM2 = 175000, minLakeDepthM = 2.0, maxLakeCount = 6, waterBudgetM2 = 400000 })
{
    const n = R * R;
    const filled = Float32Array.from(heights);
    const parent = new Int32Array(n).fill(-1);
    const order = new Int32Array(n);
    const heap = new Float64Array(n * 2);
    let hn = 0;
    const push = (elev, idx) =>
    {
        let i = hn++;
        heap[i * 2] = elev; heap[i * 2 + 1] = idx;
        while (i > 0)
        {
            const p = (i - 1) >> 1;
            if (heap[p * 2] <= heap[i * 2]) break;
            const te = heap[p * 2], ti = heap[p * 2 + 1];
            heap[p * 2] = heap[i * 2]; heap[p * 2 + 1] = heap[i * 2 + 1];
            heap[i * 2] = te; heap[i * 2 + 1] = ti;
            i = p;
        }
    };
    const pop = () =>
    {
        const topE = heap[0], topI = heap[1];
        hn--;
        if (hn > 0)
        {
            heap[0] = heap[hn * 2]; heap[1] = heap[hn * 2 + 1];
            let i = 0;
            for (;;)
            {
                const l = i * 2 + 1, r = l + 1;
                let m = i;
                if (l < hn && heap[l * 2] < heap[m * 2]) m = l;
                if (r < hn && heap[r * 2] < heap[m * 2]) m = r;
                if (m === i) break;
                const te = heap[m * 2], ti = heap[m * 2 + 1];
                heap[m * 2] = heap[i * 2]; heap[m * 2 + 1] = heap[i * 2 + 1];
                heap[i * 2] = te; heap[i * 2 + 1] = ti;
                i = m;
            }
        }
        return [topE, topI];
    };
    const inBounds = (x, z) => x >= 0 && x < R && z >= 0 && z < R;
    const pushed = new Uint8Array(n);
    for (let x = 0; x < R; x++)
    {
        for (const z of [0, R - 1])
        {
            const i = z * R + x;
            push(filled[i], i); pushed[i] = 1;
        }
    }
    for (let z = 1; z < R - 1; z++)
    {
        for (const x of [0, R - 1])
        {
            const i = z * R + x;
            push(filled[i], i); pushed[i] = 1;
        }
    }
    let oi = 0;
    const processed = new Uint8Array(n);
    while (hn > 0)
    {
        const [e, i] = pop();
        if (processed[i]) continue;
        processed[i] = 1;
        order[oi++] = i;
        const x = i % R, z = (i / R) | 0;
        for (let dz = -1; dz <= 1; dz++)
        {
            for (let dx = -1; dx <= 1; dx++)
            {
                if (!dx && !dz) continue;
                const nx = x + dx, nz = z + dz;
                if (!inBounds(nx, nz)) continue;
                const ni = nz * R + nx;
                if (processed[ni]) continue;
                if (filled[ni] <= e + 1e-4)
                {
                    filled[ni] = e + 1e-4;
                    parent[ni] = i;
                }
                if (!pushed[ni]) { push(filled[ni], ni); pushed[ni] = 1; }
            }
        }
    }
    // D8 receiver: steepest descent on the filled surface; flat/raised cells follow their flood parent
    const receiver = new Int32Array(n).fill(-1);
    for (let k = 0; k < oi; k++)
    {
        const i = order[k];
        const x = i % R, z = (i / R) | 0;
        const eHere = filled[i];
        let best = -1, bestSlope = 0;
        for (let dz = -1; dz <= 1; dz++)
        {
            for (let dx = -1; dx <= 1; dx++)
            {
                if (!dx && !dz) continue;
                const nx = x + dx, nz = z + dz;
                if (!inBounds(nx, nz)) continue;
                const ni = nz * R + nx;
                const slope = (eHere - filled[ni]) / (Math.hypot(dx, dz) * step);
                if (slope > bestSlope) { bestSlope = slope; best = ni; }
            }
        }
        receiver[i] = best >= 0 ? best : parent[i];
    }
    // Flow accumulation (high → low order)
    const acc = new Float64Array(n);
    for (let i = 0; i < n; i++) acc[i] = 1;
    for (let k = oi - 1; k >= 0; k--)
    {
        const i = order[k];
        const r = receiver[i];
        if (r >= 0 && r !== i) acc[r] += acc[i];
    }
    // River network above the accumulation threshold
    const isRiver = new Uint8Array(n);
    for (let i = 0; i < n; i++)
    {
        if (acc[i] >= riverThresholdCell) isRiver[i] = 1;
    }
    const rivers = [];
    const traced = new Uint8Array(n);
    for (let i = 0; i < n; i++)
    {
        if (!isRiver[i] || traced[i]) continue;
        // Source = river cell with no upstream river cell
        const x = i % R, z = (i / R) | 0;
        let up = false;
        for (let dz = -1; dz <= 1 && !up; dz++)
        {
            for (let dx = -1; dx <= 1; dx++)
            {
                if (!dx && !dz) continue;
                const nx = x + dx, nz = z + dz;
                if (!inBounds(nx, nz)) continue;
                const ni = nz * R + nx;
                if (isRiver[ni] && receiver[ni] === i) { up = true; break; }
            }
        }
        if (up) continue;
        const pts = [];
        let cur = i;
        let guard = 0;
        while (cur >= 0 && guard++ < n)
        {
            traced[cur] = 1;
            pts.push([cur % R, (cur / R) | 0, acc[cur]]);
            const r = receiver[cur];
            if (r < 0 || r === cur) break;
            if (filled[r] - heights[r] > minLakeDepthM * 0.5) { pts.push([r % R, (r / R) | 0, acc[r]]); break; }
            cur = r;
        }
        if (pts.length > 20) rivers.push(pts);
    }
    // Lakes: connected depression components above meaningful size/depth
    const depth = new Float32Array(n);
    for (let i = 0; i < n; i++) depth[i] = Math.max(0, filled[i] - heights[i]);
    const lakeId = new Int32Array(n).fill(-1);
    const lakeLevel = new Float32Array(n); // per-cell water surface level (0 = dry) — the compose stage tops water up to this
    const lakes = [];
    const stack = new Int32Array(n);
    for (let i = 0; i < n; i++)
    {
        if (depth[i] <= 0 || lakeId[i] >= 0) continue;
        const id = lakes.length;
        let sp = 0;
        stack[sp++] = i;
        lakeId[i] = id;
        let areaCells = 0, maxDepth = 0, level = 0, cxs = 0, czs = 0;
        const memberCells = [];
        while (sp > 0)
        {
            const c = stack[--sp];
            areaCells++;
            if (depth[c] > maxDepth) maxDepth = depth[c];
            if (filled[c] > level) level = filled[c]; // highest internal spill of the whole depression system
            cxs += c % R; czs += (c / R) | 0;
            memberCells.push(c);
            const x = c % R, z = (c / R) | 0;
            for (let dz = -1; dz <= 1; dz++)
            {
                for (let dx = -1; dx <= 1; dx++)
                {
                    if (!dx && !dz) continue;
                    const nx = x + dx, nz = z + dz;
                    if (!inBounds(nx, nz)) continue;
                    const ni = nz * R + nx;
                    if (depth[ni] > 0 && lakeId[ni] < 0)
                    {
                        lakeId[ni] = id;
                        stack[sp++] = ni;
                    }
                }
            }
        }
        const areaM2 = areaCells * step * step;
        if (areaM2 >= minLakeAreaM2 && areaM2 <= maxLakeAreaM2 && maxDepth >= minLakeDepthM)
        {
            lakes.push({ id, level: 0, spillRaw: level, areaM2, maxDepth, cx: (cxs / areaCells) * step - span * 0.5, cz: (czs / areaCells) * step - span * 0.5, memberCells });
        }
        else
        {
            for (const c of memberCells) { depth[c] = 0; lakeId[c] = -2; }
        }
    }
    // Classic spillover lake level: the lowest RIM (dry boundary) elevation of the component. A single flat water
    // surface that by construction can never rise above its own banks; upper internal terraces above the spill
    // level stay dry (stepped sabkha shores), which is physically correct for tiered depression systems.
    for (const L of lakes)
    {
        let rimMin = Infinity, minMemberH = Infinity;
        for (const c of L.memberCells)
        {
            if (heights[c] < minMemberH) minMemberH = heights[c];
            const x = c % R, z = (c / R) | 0;
            for (let dz = -1; dz <= 1; dz++)
            {
                for (let dx = -1; dx <= 1; dx++)
                {
                    if (!dx && !dz) continue;
                    const nx = x + dx, nz = z + dz;
                    if (!inBounds(nx, nz)) { rimMin = Math.min(rimMin, heights[c]); continue; } // drains off the map edge
                    const ni = nz * R + nx;
                    if (depth[ni] <= 0 && heights[ni] < rimMin) rimMin = heights[ni];
                }
            }
        }
        const level = Number.isFinite(rimMin) ? Math.max(rimMin, minMemberH + 0.5) : (L.spillRaw || minMemberH + 0.5);
        // Final hydrostatic depth over the wet (below-spill) members only
        let wetCells = 0, maxDepth = 0, cxs = 0, czs = 0;
        const wetMembers = [];
        for (const c of L.memberCells)
        {
            const d = level - heights[c];
            if (d <= 0.25) { depth[c] = 0; continue; } // dry terrace above the spill level
            depth[c] = d;
            lakeLevel[c] = level;
            wetMembers.push(c);
            wetCells++;
            if (d > maxDepth) maxDepth = d;
            cxs += c % R; czs += (c / R) | 0;
        }
        L.level = level;
        L.memberCells = wetMembers;
        L.areaM2 = wetCells * step * step;
        L.maxDepth = maxDepth;
        L.cx = (cxs / Math.max(1, wetCells)) * step - span * 0.5;
        L.cz = (czs / Math.max(1, wetCells)) * step - span * 0.5;
    }
    // Water budget: only the largest basins retain their water table (count + total-area budget); the rest dry into sabkha pans
    lakes.sort((a, b) => b.areaM2 - a.areaM2);
    let keptArea = 0;
    const kept = [];
    for (const lk of lakes)
    {
        if (kept.length >= maxLakeCount || keptArea + lk.areaM2 > waterBudgetM2) break;
        kept.push(lk);
        keptArea += lk.areaM2;
    }
    for (const lk of lakes)
    {
        if (!kept.includes(lk))
        {
            for (const c of lk.memberCells) { depth[c] = 0; lakeLevel[c] = 0; lakeId[c] = -2; }
        }
    }
    lakes.length = 0;
    lakes.push(...kept);
    return { filled, depth, acc, receiver, rivers, lakes, isRiver, lakeLevel };
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  MAIN GENERATOR
------------------------------------------------------------------------------------------------------------------------------------------*/
export function generateDesertRacingWorldTerrain({
    res,
    worldSpan = 2200,
    seed = 86021,
    options = {},
    bed,
    coarse,
    fine,
    water,
    guideBytes,
    roadBytes = null
})
{
    const R = res;
    const n = R * R;
    const half = worldSpan * 0.5;
    const step = worldSpan / (R - 1);
    const spanRatio = worldSpan / 1000.0;

    const routeMode   = options.routeMode ?? 'grand-tour';
    const routeWidthM = Clamp(options.routeWidthM ?? 26, 16, 44);
    const maxGradePct = Clamp(options.maxGradePct ?? 16, 8, 24);
    const ridgeCount  = Clamp(Math.round(options.ridgeCount ?? 3), 0, 8);
    const waterMode   = options.waterMode ?? 'full';
    const oasisCount  = waterMode === 'dry' ? 0 : Clamp(Math.round(options.oasisCount ?? 2), 0, 6);
    const duneMix     = options.duneMix ?? 'erg-mixed';
    const relief      = Clamp(options.relief ?? 235, 90, 420);
    const windAzimuth = options.windAzimuth ?? 210;

    const rng = createRng(seed ^ 0x14ae);
    const rngRoute = createRng(seed ^ 0x721b);

    const wRad = windAzimuth * DEG2RAD;
    const wDirX = Math.cos(wRad), wDirZ = Math.sin(wRad);

    const heights = new Float32Array(n);
    const primaryH = new Float32Array(n);
    const duneMask = new Float32Array(n);
    let routeProf = new Float32Array(n);

    /*------------------------------------------------------------------
      1. Base sand plain with seeded deep sabkha basins (future water bodies)
    ------------------------------------------------------------------*/
    const basinCount = 2 + Math.floor(rng.float() * 3);
    const basins = [];
    for (let b = 0; b < basinCount; b++)
    {
        const rad = rng.range(0.10, 0.22) * half;
        const ang = rng.float() * Math.PI * 2;
        const dist = rng.range(0.15, 0.66) * half;
        basins.push({
            cx: Math.cos(ang) * dist + rng.signed() * 60,
            cz: Math.sin(ang) * dist + rng.signed() * 60,
            rx: rad * rng.range(0.85, 1.25),
            rz: rad * rng.range(0.85, 1.25),
            rot: rng.float() * Math.PI,
            depth: relief * rng.range(0.14, 0.26),
            ph: rng.float() * Math.PI * 2
        });
    }
    for (let z = 0; z < R; z++)
    {
        const wz = -half + z * step;
        for (let x = 0; x < R; x++)
        {
            const wx = -half + x * step;
            const i = z * R + x;
            const nMacro = fbm2Fast(wx * 0.0019 + 3.1, wz * 0.0019 - 2.7, seed + 19);
            const nMid = fbm2Fast(wx * 0.0105 - 7.4, wz * 0.0105 + 5.2, seed + 73);
            let h = 12 + (nMacro - 0.5) * relief * 0.15 + (nMid - 0.5) * relief * 0.05;
            for (let b = 0; b < basins.length; b++)
            {
                const bs = basins[b];
                const dx = wx - bs.cx, dz = wz - bs.cz;
                const ca = Math.cos(bs.rot), sa = Math.sin(bs.rot);
                const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
                const dd = Math.sqrt((lx / bs.rx) * (lx / bs.rx) + (lz / bs.rz) * (lz / bs.rz));
                if (dd < 1.5)
                {
                    const rim = Smoothstep(0.55, 1.35, dd) * 0.34;
                    const bowl = 1 - Smoothstep(0.05, 1.05, dd);
                    const wob = 1 + 0.24 * Math.sin(dd * 9.0 + bs.ph);
                    h -= bs.depth * bowl * (wob - rim);
                }
            }
            heights[i] = h;
        }
    }

    /*------------------------------------------------------------------
      2. Primary megadune family — every dune is a wind-aligned ridge spline
    ------------------------------------------------------------------*/
    const ridgeCountPrimary = Math.round(Clamp(spanRatio * 5.2, 8, 14));
    const mixTable = {
        'erg-mixed':            { transverse: 0.34, seif: 0.24, star: 0.16, barchan: 0.14, whaleback: 0.12 },
        'transverse-dominant':  { transverse: 0.58, seif: 0.10, star: 0.08, barchan: 0.16, whaleback: 0.08 },
        'seif-dominant':        { transverse: 0.14, seif: 0.58, star: 0.08, barchan: 0.10, whaleback: 0.10 },
        'star-dominant':        { transverse: 0.16, seif: 0.12, star: 0.46, barchan: 0.12, whaleback: 0.14 }
    };
    const mix = mixTable[duneMix] || mixTable['erg-mixed'];
    const pickType = () =>
    {
        let r = rng.float();
        for (const k of Object.keys(mix))
        {
            r -= mix[k];
            if (r <= 0) return k;
        }
        return 'transverse';
    };
    const gridN = Math.ceil(Math.sqrt(ridgeCountPrimary));
    const primaries = [];
    for (let gz = 0; gz < gridN; gz++)
    {
        for (let gx = 0; gx < gridN; gx++)
        {
            if (primaries.length >= ridgeCountPrimary) break;
            const cellW = worldSpan / gridN;
            const px = -half + (gx + 0.5) * cellW + rng.signed() * cellW * 0.36;
            const pz = -half + (gz + 0.5) * cellW + rng.signed() * cellW * 0.36;
            let ok = true;
            for (const pr of primaries)
            {
                if (Math.hypot(px - pr.cx, pz - pr.cz) < (pr.spanR + cellW * 0.42)) { ok = false; break; }
            }
            if (!ok) continue;
            const type = pickType();
            const sizeT = Clamp(0.5 + rng.gauss(0, 0.30), 0.16, 1.0);
            const isGiant = rng.chance(0.22);
            const sizeMul = (isGiant ? rng.range(0.92, 1.24) : rng.range(0.38, 0.86)) * (0.55 + sizeT * 0.65);
            const hM = relief * sizeMul * rng.range(0.62, 1.0);
            const lenM = worldSpan * rng.range(0.16, 0.34) * (0.6 + sizeMul * 0.55);
            const widthM = lenM * rng.range(0.16, 0.30);
            primaries.push({ cx: px, cz: pz, type, hM, lenM, widthM, spanR: lenM * 0.62 });
        }
    }
    const windDefl = (wx, wz) => (fbm2Fast(wx * 0.0016 + 31.7, wz * 0.0016 - 17.3, seed + 311) - 0.5) * 0.62;

    const plainSnapshot = Float32Array.from(heights);
    const ridgeSplines = [];
    const authorRidgeControls = [];
    for (const pr of primaries)
    {
        const ang0 = wRad + windDefl(pr.cx, pr.cz);
        if (pr.type === 'star')
        {
            const arms = 3 + Math.floor(rng.float() * 2);
            const armLen = pr.lenM * rng.range(0.42, 0.62);
            for (let a = 0; a < arms; a++)
            {
                const armAng = (a / arms) * Math.PI * 2 + rng.signed() * 0.35 + wRad * 0.12;
                const bend = rng.signed() * 0.5;
                const segs = 4;
                const pts = [];
                for (let s = 0; s <= segs; s++)
                {
                    const t = s / segs;
                    const rad = t * armLen;
                    const angw = armAng + bend * t * t;
                    pts.push([pr.cx + Math.cos(angw) * rad, pr.cz + Math.sin(angw) * rad]);
                }
                ridgeSplines.push(buildRidgeFromPoints(pts, {
                    heightM: pr.hM * rng.range(0.52, 0.72), widthM: pr.widthM * 0.44, leeSlope: 0.66, sharpK: 13,
                    taperM: armLen * 0.22, longWave: { k: rng.range(0.004, 0.010), ph: rng.float() * 6.28 }
                }, null));
            }
            ridgeSplines.push(buildRidgeFromPoints(
                [[pr.cx - pr.widthM * 0.9, pr.cz], [pr.cx, pr.cz - pr.widthM * 0.28], [pr.cx + pr.widthM * 0.9, pr.cz]],
                { heightM: pr.hM * 0.86, widthM: pr.widthM * 0.95, leeSlope: 0.40, sharpK: 18, taperM: pr.widthM * 0.3 }, null
            ));
        }
        else if (pr.type === 'barchan')
        {
            const perp = ang0 + Math.PI / 2;
            const bow = pr.widthM * rng.range(0.34, 0.52);
            const segs = 5;
            const crest = [];
            for (let s = 0; s <= segs; s++)
            {
                const t = (s / segs - 0.5) * 2;
                const along = t * pr.widthM * 1.25;
                const sag = bow * (1 - t * t);
                crest.push([pr.cx + Math.cos(perp) * along + wDirX * 0, pr.cz + Math.sin(perp) * along]);
                // Bow the crest downwind via sag offset
                crest[s][0] += wDirX * sag;
                crest[s][1] += wDirZ * sag;
            }
            ridgeSplines.push(buildRidgeFromPoints(crest, {
                heightM: pr.hM, widthM: pr.widthM * 0.46, leeSlope: 0.62, sharpK: 12,
                taperM: pr.widthM * 0.28, stossMul: 1.7
            }, null));
            for (const side of [-1, 1])
            {
                const hx = pr.cx + Math.cos(perp) * side * pr.widthM * 1.25;
                const hz = pr.cz + Math.sin(perp) * side * pr.widthM * 1.25;
                const hornAng = ang0 + side * rng.range(0.55, 0.95);
                const hornLen = pr.widthM * rng.range(0.5, 0.85);
                const horn = [];
                for (let s = 0; s <= 3; s++)
                {
                    const t = s / 3;
                    const curl = Math.sin(t * 1.2) * hornLen * 0.28 * side;
                    horn.push([
                        hx + (Math.cos(hornAng) * t + Math.cos(wRad) * t * t * 0.6) * hornLen + Math.cos(hornAng + Math.PI / 2) * curl,
                        hz + (Math.sin(hornAng) * t + Math.sin(wRad) * t * t * 0.6) * hornLen + Math.sin(hornAng + Math.PI / 2) * curl
                    ]);
                }
                ridgeSplines.push(buildRidgeFromPoints(horn, {
                    heightM: pr.hM * rng.range(0.34, 0.5), widthM: pr.widthM * 0.26, leeSlope: 0.6, sharpK: 11,
                    taperM: hornLen * 0.3
                }, null));
            }
        }
        else
        {
            const isSeif = pr.type === 'seif';
            const isWhale = pr.type === 'whaleback';
            const crestAng = isSeif ? ang0 : ang0 + Math.PI / 2 + rng.signed() * 0.14;
            const meanderAmp = isSeif ? pr.widthM * rng.range(0.20, 0.40) : pr.widthM * rng.range(0.34, 0.62);
            const segs = Math.max(5, Math.round(pr.lenM / 90));
            const pts = [];
            const ph = rng.float() * Math.PI * 2;
            for (let s = 0; s <= segs; s++)
            {
                const t = (s / segs - 0.5) * 2;
                const along = t * pr.lenM * 0.5;
                const lat = Math.sin(t * Math.PI * (isSeif ? 1.6 : 2.3) + ph) * meanderAmp
                    + Math.sin(t * Math.PI * 4.7 + ph * 2.1) * meanderAmp * 0.22;
                pts.push([
                    pr.cx + Math.cos(crestAng) * along - Math.sin(crestAng) * lat,
                    pr.cz + Math.sin(crestAng) * along + Math.cos(crestAng) * lat
                ]);
            }
            ridgeSplines.push(buildRidgeFromPoints(pts, {
                heightM: pr.hM,
                widthM: isWhale ? pr.widthM * 0.85 : pr.widthM * 0.44,
                leeSlope: isWhale ? 0.34 : (isSeif ? 0.66 : 0.58 + rng.signed() * 0.06),
                sharpK: isWhale ? 22 : 13,
                taperM: pr.lenM * 0.14,
                stossMul: isWhale ? 2.4 : 1.95,
                longWave: { k: rng.range(0.003, 0.008), ph: rng.float() * 6.28 }
            }, null));
        }
    }

    /*------------------------------------------------------------------
      3. User-facing dune-ridge splines (same evaluator as generated dunes)
    ------------------------------------------------------------------*/
    for (let k = 0; k < ridgeCount; k++)
    {
        const px = rng.signed() * half * 0.72;
        const pz = rng.signed() * half * 0.72;
        const ang = wRad + Math.PI / 2 + rng.signed() * 0.5;
        const lenM = worldSpan * rng.range(0.22, 0.44);
        const segs = 6;
        const pts = [];
        const ph = rng.float() * Math.PI * 2;
        for (let s = 0; s <= segs; s++)
        {
            const t = (s / segs - 0.5) * 2;
            const along = t * lenM * 0.5;
            const lat = Math.sin(t * Math.PI * 2.1 + ph) * lenM * 0.16;
            pts.push([px + Math.cos(ang) * along - Math.sin(ang) * lat, pz + Math.sin(ang) * along + Math.cos(ang) * lat]);
        }
        authorRidgeControls.push(pts);
        ridgeSplines.push(buildRidgeFromPoints(pts, {
            heightM: relief * rng.range(0.34, 0.62), widthM: lenM * rng.range(0.10, 0.16), leeSlope: 0.62, sharpK: 13,
            taperM: lenM * 0.16, longWave: { k: rng.range(0.004, 0.009), ph: rng.float() * 6.28 }
        }, null));
    }

    // Evaluate ALL primary + author ridge dunes onto the plain
    applyDuneRidgeSplinesToHeights(ridgeSplines, heights, plainSnapshot, R, worldSpan, primaryH, duneMask, null);

    /*------------------------------------------------------------------
      4. Superimposed secondary dunes riding on the megadune flanks
    ------------------------------------------------------------------*/
    const secondaryCount = Math.round(Clamp(spanRatio * 34, 42, 90));
    const postPrimarySnapshot = Float32Array.from(heights);
    const secondaryRidges = [];
    for (let k = 0; k < secondaryCount; k++)
    {
        const px = rng.signed() * half * 0.92;
        const pz = rng.signed() * half * 0.92;
        const ang = wRad + windDefl(px, pz) + (rng.chance(0.5) ? Math.PI / 2 : 0) + rng.signed() * 0.30;
        const lenM = rng.range(55, 165);
        const segs = 4;
        const pts = [];
        const ph = rng.float() * Math.PI * 2;
        for (let s = 0; s <= segs; s++)
        {
            const t = (s / segs - 0.5) * 2;
            pts.push([px + Math.cos(ang) * t * lenM * 0.5 - Math.sin(ang) * Math.sin(t * 3.1 + ph) * lenM * 0.12,
                      pz + Math.sin(ang) * t * lenM * 0.5 + Math.cos(ang) * Math.sin(t * 3.1 + ph) * lenM * 0.12]);
        }
        secondaryRidges.push(buildRidgeFromPoints(pts, {
            heightM: rng.range(2.6, 8.5), widthM: rng.range(14, 34), leeSlope: 0.6, sharpK: 9,
            taperM: lenM * 0.2, stossMul: 1.7
        }, null));
    }
    applyDuneRidgeSplinesToHeights(secondaryRidges, heights, postPrimarySnapshot, R, worldSpan, null, duneMask,
        (i, h) =>
        {
            // Secondaries ride the megadune flanks: amplitude scales with local primary dune height
            return 0.30 + 0.70 * Smoothstep(1.5, 11.0, primaryH[i]);
        });

    /*------------------------------------------------------------------
      5. Subtle geometric micro-relief on dune bodies & plain (never stripes)
    ------------------------------------------------------------------*/
    for (let z = 0; z < R; z++)
    {
        const wz = -half + z * step;
        for (let x = 0; x < R; x++)
        {
            const wx = -half + x * step;
            const i = z * R + x;
            const mA = vnoise2(wx * 0.11 + 7.7, wz * 0.11 - 3.3, seed + 401);
            const mB = fbm2Fast(wx * 0.031 - 1.1, wz * 0.031 + 9.9, seed + 402);
            heights[i] += (mA - 0.5) * 1.7 * duneMask[i] + (mB - 0.5) * 2.6 * (0.35 + 0.65 * duneMask[i]);
        }
    }

    /*------------------------------------------------------------------
      6. Racing route spline → grade-clamped navigable corridor
    ------------------------------------------------------------------*/
    const routePts = buildRaceRouteSpline({ rng: rngRoute, span: worldSpan, mode: routeMode, customPoints: options.routePoints });
    let routeMeta = null;
    if (routePts && routePts.length >= 3)
    {
        const routePoly = SampleCatmullRomPolyline(routePts, 16);
        routeMeta = applyRouteCorridorToBuffers({
            routePoly, heights, R, span: worldSpan, widthM: routeWidthM, maxGradePct,
            guideBytes, roadBytes
        });
        if (routeMeta) routeProf = routeMeta.routeProf;
    }

    /*------------------------------------------------------------------
      7. Simulated hydrology: fill → accumulate → wadi rivers → lakes → oasis
    ------------------------------------------------------------------*/
    const hydro = { filled: null, depth: null, acc: null, isRiver: null, rivers: [], lakes: [], threshold: 0 };
    let preCarveHeights = null; // terrain snapshot before the river carve (null when waterMode = dry)
    if (waterMode !== 'dry')
    {
        const riverThresholdCell = Math.max(55, Math.round(n * rng.range(0.0032, 0.0052)));
        // Rivers carve along real drainage paths (accumulation-scaled); fords shrink where they cross the route
        const hyd1 = computeHydrology(heights, R, step, worldSpan, { riverThresholdCell, minLakeAreaM2: 12000 * spanRatio, maxLakeAreaM2: 175000 * spanRatio, minLakeDepthM: 2.0, maxLakeCount: 9, waterBudgetM2: worldSpan * worldSpan * 0.075 });
        preCarveHeights = Float32Array.from(heights); // snapshot to derive river water depth from the actual trench
        for (const riv of hyd1.rivers)
        {
            for (const [gx, gz, a] of riv)
            {
                const i = gz * R + gx;
                // Wadis carve only interdune corridors — D8 on smooth crest lines can trace false "rivers" along
                // dune crests, which would cut surreal trenches and float water on the erg's highest crests.
                if (duneMask[i] > 0.55) continue;
                const accN = a / riverThresholdCell;
                const widthM = 6 + 30 * Math.sqrt(Math.min(4, accN));
                const depthM = (1.3 + 2.8 * Math.sqrt(Math.min(4, accN))) * (routeProf[i] > 0.35 ? 0.22 : 1.0);
                const halfW = widthM * (routeProf[i] > 0.35 ? 1.35 : 1.0) * 0.5;
                const wCells = Math.max(1, Math.round(halfW / step));
                for (let dz = -wCells; dz <= wCells; dz++)
                {
                    for (let dx = -wCells; dx <= wCells; dx++)
                    {
                        const nx = gx + dx, nz = gz + dz;
                        if (nx < 0 || nx >= R || nz < 0 || nz >= R) continue;
                        const dm = Math.hypot(dx, dz) * step;
                        if (dm > halfW) continue;
                        const ni = nz * R + nx;
                        const cross = Math.cos((dm / halfW) * Math.PI * 0.5);
                        heights[ni] -= depthM * cross * cross;
                    }
                }
            }
        }
        // Recompute the hydrology on the carved field: rivers re-trace, lakes get their final spillover levels
        const hyd2 = computeHydrology(heights, R, step, worldSpan, { riverThresholdCell, minLakeAreaM2: 12000 * spanRatio, maxLakeAreaM2: 175000 * spanRatio, minLakeDepthM: 2.0, maxLakeCount: waterMode === 'full' ? Math.min(6, 2 + oasisCount) : Math.min(oasisCount, 6), waterBudgetM2: worldSpan * worldSpan * 0.07 });
        hydro.filled = hyd2.filled;
        hydro.depth = hyd2.depth;
        hydro.acc = hyd2.acc;
        hydro.isRiver = hyd2.isRiver;
        hydro.rivers = hyd2.rivers;
        hydro.lakeLevel = hyd2.lakeLevel;
        hydro.threshold = riverThresholdCell;
        hydro.lakes = hyd2.lakes.slice().sort((a, b) => b.areaM2 - a.areaM2);
    }

    /*------------------------------------------------------------------
      8. Angle-of-repose slope relaxation (2 thermal-style passes), protecting
         the graded route & water cells
    ------------------------------------------------------------------*/
    for (let pass = 0; pass < 2; pass++)
    {
        for (let z = 1; z < R - 1; z++)
        {
            for (let x = 1; x < R - 1; x++)
            {
                const i = z * R + x;
                if (routeProf[i] > 0.5) continue;
                if (hydro.depth && hydro.depth[i] > 0.25) continue;
                let lo = -1, loH = heights[i];
                for (let dz = -1; dz <= 1; dz++)
                {
                    for (let dx = -1; dx <= 1; dx++)
                    {
                        if (!dx && !dz) continue;
                        const ni = (z + dz) * R + (x + dx);
                        if (heights[ni] < loH) { loH = heights[ni]; lo = ni; }
                    }
                }
                if (lo < 0) continue;
                const slope = (heights[i] - loH) / step;
                if (slope > TAN_REPOSE)
                {
                    const move = (slope - TAN_REPOSE) * step * 0.5;
                    heights[i] -= move;
                    heights[lo] += move * 0.72;
                }
            }
        }
    }

    /*------------------------------------------------------------------
      9. Compose the 5079 engine buffers: [bedrock, coarse, fine, water] + guide
    ------------------------------------------------------------------*/
    for (let z = 0; z < R; z++)
    {
        const wz = -half + z * step;
        for (let x = 0; x < R; x++)
        {
            const wx = -half + x * step;
            const i = z * R + x;
            const totalH = Math.max(1.2, heights[i]);
            const rp = routeProf[i];
            const dMask = duneMask[i];
            const lakeLvl = hydro.lakeLevel ? hydro.lakeLevel[i] : 0;
            const isLakeCell = lakeLvl > 0 && (lakeLvl - totalH) > 0.25;
            const isRiverCell = !isLakeCell && hydro.isRiver ? hydro.isRiver[i] === 1 : false;

            // Sand thickness: full on dunes, packed on the graded route, thin silt in water bodies
            let sandT = 3.4 + dMask * 6.0 + (vnoise2(wx * 0.05 + 2.2, wz * 0.05 - 6.1, seed + 501) - 0.5) * 1.6;
            if (rp > 0.4) sandT = Mix(sandT, 2.2, Smoothstep(0.4, 0.95, rp));
            if (isLakeCell) sandT = 1.0;
            else if (isRiverCell) sandT = 1.2;

            const bedF = Math.max(1.0, totalH - sandT);
            bed[i] = bedF;
            fine[i] = Math.max(0, totalH - bedF);
            coarse[i] = isLakeCell ? 0.0 : (isRiverCell ? 0.22 : (dMask < 0.25 && rp < 0.3 ? 0.06 : 0.0));

            // Water: flat spillover lakes (surface = basin spill level, so hydrostatic over the COMPOSED terrain)
            // + shallow wadi flow whose depth derives from the actual carved trench (fords stay shallow/damp, never floating)
            if (isLakeCell)
            {
                water[i] = lakeLvl - totalH;
            }
            else if (isRiverCell && rp < 0.85)
            {
                const carveD = preCarveHeights ? preCarveHeights[i] - heights[i] : 2.0;
                const wAvail = carveD - 0.22;
                water[i] = wAvail >= 0.16 ? Math.min(0.42 + 0.3 * Math.min(1, (hydro.acc[i] ?? 0) / (hydro.threshold * 4)), wAvail) : 0;
            }
            else
            {
                water[i] = 0;
            }

            // Guides: R = erosion guide, G = spring, B = protection, A = erg/dune mobility
            const gi = i * 4;
            if (isLakeCell)
            {
                guideBytes[gi + 2] = Math.max(guideBytes[gi + 2], 235); // protect basin shores from sim erosion
                guideBytes[gi + 3] = Math.min(guideBytes[gi + 3], 40);
                if (lakeLvl - totalH > 4.0 && guideBytes[gi + 1] < 60) guideBytes[gi + 1] = 46;
            }
            else if (rp > 0.4)
            {
                guideBytes[gi + 2] = Math.max(guideBytes[gi + 2], Math.round(Clamp(rp, 0, 1) * 240));
            }
            else if (dMask > 0.5)
            {
                guideBytes[gi + 3] = Math.max(guideBytes[gi + 3], Math.round(Clamp(dMask, 0, 1) * 255));
                if (isRiverCell) guideBytes[gi] = Math.max(guideBytes[gi], 120);
            }
        }
    }

    /*------------------------------------------------------------------
      10. Meta for the viewer ribbon, HUD stats & validation
    ------------------------------------------------------------------*/
    return {
        generator: 'desert-racing-world',
        seed,
        worldSpan,
        routeMode,
        routeStats: routeMeta ? routeMeta.stats : null,
        routeSamples: routeMeta ? routeMeta.routeSamples : null,
        routeControlPoints: routePts,
        lakes: hydro.lakes.map((l, idx) => ({
            cx: l.cx, cz: l.cz, levelM: l.level, areaM2: l.areaM2, maxDepthM: l.maxDepth,
            isOasis: idx < oasisCount
        })),
        oasisCount,
        riverCount: hydro.rivers.length,
        riverSamples: hydro.rivers.slice(0, 6).map(r => r.filter((_, k) => k % 6 === 0).map(([x, z]) => [
            -half + x * step, -half + z * step
        ])),
        waterAreaM2: hydro.lakes.reduce((s, l) => s + l.areaM2, 0),
        dunePrimaryCount: primaries.length,
        ridgeSplineCount: ridgeSplines.length,
        authorRidgeControlPoints: authorRidgeControls,
        windAzimuth,
        relief
    };
}

/** Builds an evaluable ridge from explicit control points (the editor/user dune-ridge spline entry point). */
export function buildDuneRidgeSplinesFromControlPoints(controlPoints, { heightM = 60, widthM = 120, leeSlope = 0.62, sharpK = 13 } = {})
{
    return [buildRidgeFromPoints(controlPoints, { heightM, widthM, leeSlope, sharpK, taperM: Math.max(50, widthM * 0.8) }, null)];
}
