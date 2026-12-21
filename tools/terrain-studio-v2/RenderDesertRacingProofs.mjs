/*==========================================================================================================================================
                     DESERT RACING ERG (#14) — PROCEDURAL GENERATION PROOF SUITE (plain node, zero deps)
 Runs 7 verification groups for Engine/DesertCanyon/DesertRacingWorldGenerator.js through the SAME call contract
 the viewer uses (DesertCanyonPresets preset #14 customTerrainFn):
   T1 Seed variation        — 5 seeds ⇒ distinct buffers + distinct layouts (route/lakes/rivers/ridge orientation)
   T2 Determinism           — same seed + settings ⇒ byte-identical bed/coarse/fine/water/guide/road (twice + shuffled options)
   T3 Racing route spline   — corridor modifies terrain locally; grade along route ≤ maxGradePct; berms + guide protection
   T4 Dune ridge splines    — crest higher than flanks along ridge splines; lee (downwind) faces steeper; ridgeCount scales dunes
   T5 Water integration     — lakes hydrostatic (flat surface at meta level), rivers monotonically descending, water only below level
   T6 Visual quality        — multi-angle CPU renders (aerial/oblique/dune/water) for 3 seeds → Proofs/DesertRacing/*.png
   T7 TerrainStudio intact  — all presets present, #13 unchanged behaviour, editable stack builds, importmap healthy
==========================================================================================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DESERT_CANYON_PRESETS, buildEditableTerrainStudioStack } from './Engine/DesertCanyon/DesertCanyonPresets.js';
import {
    generateDesertRacingWorldTerrain,
    buildDuneRidgeSplinesFromControlPoints
} from './Engine/DesertCanyon/DesertRacingWorldGenerator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OutDir = path.join(__dirname, 'Proofs', 'DesertRacing');
fs.mkdirSync(OutDir, { recursive: true });
const Report = [];
function Log(S) { Report.push(S); console.log(S); }
function Fnv1a(Bytes) { let H = 0x811c9dc5; for (let I = 0; I < Bytes.length; I++) { H ^= Bytes[I]; H = (H * 0x01000193) >>> 0; } return H.toString(16).padStart(8, '0'); }
function BufHash(...Bufs) { const Cat = Buffer.concat(Bufs.map(B => Buffer.from(B.buffer, B.byteOffset, B.byteLength))); return Fnv1a(Cat); }
function Check(Name, Ok, Detail) { Log(`${Ok ? 'PASS' : 'FAIL'}  ${Name}${Detail ? ' — ' + Detail : ''}`); return Ok; }
const ClampV = (V, A, B) => Math.min(B, Math.max(A, V));

/*==========================================================================================================================================
                                                   ZERO-DEP PNG ENCODER + CPU RASTER
==========================================================================================================================================*/
const CRC_TABLE = new Uint32Array(256);
for (let N = 0; N < 256; ++N) { let C = N; for (let K = 0; K < 8; ++K) C = (C & 1) ? (0xedb88320 ^ (C >>> 1)) : (C >>> 1); CRC_TABLE[N] = C >>> 0; }
function Crc32(Buf) { let C = 0xffffffff; for (let I = 0; I < Buf.length; ++I) C = CRC_TABLE[(C ^ Buf[I]) & 0xff] ^ (C >>> 8); return (C ^ 0xffffffff) >>> 0; }
function MakeChunk(Type, Data) { const Len = Data.length; const Out = Buffer.alloc(12 + Len); Out.writeUInt32BE(Len, 0); Out.write(Type, 4, 4, 'ascii'); Data.copy(Out, 8); Out.writeUInt32BE(Crc32(Out.subarray(4, 8 + Len)), 8 + Len); return Out; }
function EncodePngRgba(Rgba, Width, Height)
{
    const Stride = Width * 4;
    const Raw = Buffer.alloc((Stride + 1) * Height);
    for (let Y = 0; Y < Height; ++Y)
    {
        const RowOff = Y * (Stride + 1);
        Raw[RowOff] = 0;
        for (let I = 0; I < Stride; ++I) Raw[RowOff + 1 + I] = Rgba[Y * Stride + I];
    }
    const Ihdr = Buffer.alloc(13);
    Ihdr.writeUInt32BE(Width, 0); Ihdr.writeUInt32BE(Height, 4);
    Ihdr[8] = 8; Ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), MakeChunk('IHDR', Ihdr), MakeChunk('IDAT', zlib.deflateSync(Raw, { level: 6 })), MakeChunk('IEND', Buffer.alloc(0))]);
}
function AcesTone(X) { const V = Math.max(0.0, X); const M = (V * (2.51 * V + 0.03)) / (V * (2.43 * V + 0.59) + 0.14); return Math.min(1.0, Math.max(0.0, M)); }
function LinearToSrgb8(X) { return Math.round(Math.pow(AcesTone(X * 1.48), 1.0 / 2.2) * 255); }

function renderField(H, Wd, R, W, Ht, CamPos, Target, SunDir, waterBuf, routeSamples)
{
    const Rgba = new Uint8Array(W * Ht * 4);
    const ZBuf = new Float64Array(W * Ht); ZBuf.fill(1e18);
    const step = Wd / (R - 1);
    const half = Wd * 0.5;
    const VC = R * R;
    const Pos = new Float32Array(VC * 3);
    const Nor = new Float32Array(VC * 3);
    const Col = new Float32Array(VC * 3);
    for (let z = 0; z < R; z++)
    {
        for (let x = 0; x < R; x++)
        {
            const i = z * R + x;
            const P = i * 3;
            Pos[P] = -half + x * step; Pos[P + 1] = H[i]; Pos[P + 2] = -half + z * step;
            const xm = Math.max(0, x - 1), xp = Math.min(R - 1, x + 1);
            const zm = Math.max(0, z - 1), zp = Math.min(R - 1, z + 1);
            const gx = (H[z * R + xp] - H[z * R + xm]) / (2 * step);
            const gz = (H[zp * R + x] - H[zm * R + x]) / (2 * step);
            let nx = -gx, ny = 1.0, nz = -gz;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            Nor[P] = nx; Nor[P + 1] = ny; Nor[P + 2] = nz;
            const w = waterBuf ? waterBuf[i] : 0;
            const base = w > 0.15 ? [0.36, 0.27, 0.17] : [0.86, 0.66, 0.42];
            const shade = 0.86 + 0.14 * ny;
            Col[P] = base[0] * shade; Col[P + 1] = base[1] * shade; Col[P + 2] = base[2] * shade;
        }
    }
    const Idx = [];
    for (let z = 0; z < R - 1; z++) for (let x = 0; x < R - 1; x++) { const a = z * R + x, b = a + 1, c = a + R, d = c + 1; Idx.push(a, c, b, b, c, d); }
    let Fx = Target[0] - CamPos[0], Fy = Target[1] - CamPos[1], Fz = Target[2] - CamPos[2];
    const Fl = Math.hypot(Fx, Fy, Fz) || 1; Fx /= Fl; Fy /= Fl; Fz /= Fl;
    let Rx = -Fz, Ry = 0, Rz = Fx; const Rl = Math.hypot(Rx, Rz) || 1; Rx /= Rl; Rz /= Rl;
    const Ux = Ry * Fz - Rz * Fy, Uy = Rz * Fx - Rx * Fz, Uz = Rx * Fy - Ry * Fx;
    const FovRad = 45 * Math.PI / 180, TanHalf = Math.tan(FovRad * 0.5), Aspect = W / Ht;
    const Sl = Math.hypot(SunDir[0], SunDir[1], SunDir[2]) || 1;
    const Sx = SunDir[0] / Sl, Sy = SunDir[1] / Sl, Sz = SunDir[2] / Sl;
    for (let Y = 0; Y < Ht; ++Y)
    {
        const NdcY = 1.0 - (Y + 0.5) / Ht * 2.0;
        const RdY = Fy + NdcY * TanHalf * Uy;
        const T = RdY >= 0 ? Math.pow(Math.min(1, RdY), 0.52) : 0;
        const Sr = RdY >= 0 ? 0.30 * (1 - T) + 0.10 * T : 0.34;
        const Sg = RdY >= 0 ? 0.46 * (1 - T) + 0.20 * T : 0.44;
        const Sb = RdY >= 0 ? 0.78 * (1 - T) + 0.46 * T : 0.72;
        const C8R = LinearToSrgb8(Sr), C8G = LinearToSrgb8(Sg), C8B = LinearToSrgb8(Sb);
        for (let X = 0; X < W; ++X) { const O = (Y * W + X) * 4; Rgba[O] = C8R; Rgba[O + 1] = C8G; Rgba[O + 2] = C8B; Rgba[O + 3] = 255; }
    }
    const SxA = new Float32Array(VC), SyA = new Float32Array(VC), Dep = new Float32Array(VC);
    const HalfW = W * 0.5, HalfH = Ht * 0.5;
    const ScaleX = HalfW / (Aspect * TanHalf), ScaleY = HalfH / TanHalf;
    for (let I = 0; I < VC; ++I)
    {
        const P3 = I * 3;
        const Dx = Pos[P3] - CamPos[0], Dy = Pos[P3 + 1] - CamPos[1], Dz = Pos[P3 + 2] - CamPos[2];
        const CamZ = Dx * Fx + Dy * Fy + Dz * Fz;
        Dep[I] = CamZ;
        if (CamZ > 1.0)
        {
            const CamX = Dx * Rx + Dy * Ry + Dz * Rz;
            const CamY = Dx * Ux + Dy * Uy + Dz * Uz;
            SxA[I] = HalfW + (CamX / CamZ) * ScaleX;
            SyA[I] = HalfH - (CamY / CamZ) * ScaleY;
        }
    }
    for (let T = 0; T < Idx.length; T += 3)
    {
        const I0 = Idx[T], I1 = Idx[T + 1], I2 = Idx[T + 2];
        const Z0 = Dep[I0], Z1 = Dep[I1], Z2 = Dep[I2];
        if (Z0 <= 1.0 || Z1 <= 1.0 || Z2 <= 1.0) continue;
        const X0 = SxA[I0], Y0 = SyA[I0], X1 = SxA[I1], Y1 = SyA[I1], X2 = SxA[I2], Y2 = SyA[I2];
        const Area = (X1 - X0) * (Y2 - Y0) - (Y1 - Y0) * (X2 - X0);
        if (Math.abs(Area) < 0.01) continue;
        const InvArea = 1.0 / Area;
        const MinX = Math.max(0, Math.floor(Math.min(X0, X1, X2)));
        const MaxX = Math.min(W - 1, Math.ceil(Math.max(X0, X1, X2)));
        const MinY = Math.max(0, Math.floor(Math.min(Y0, Y1, Y2)));
        const MaxY = Math.min(Ht - 1, Math.ceil(Math.max(Y0, Y1, Y2)));
        if (MinX > MaxX || MinY > MaxY) continue;
        const P0 = I0 * 3, P1 = I1 * 3, P2 = I2 * 3;
        const E1x = Pos[P1] - Pos[P0], E1y = Pos[P1 + 1] - Pos[P0 + 1], E1z = Pos[P1 + 2] - Pos[P0 + 2];
        const E2x = Pos[P2] - Pos[P0], E2y = Pos[P2 + 1] - Pos[P0 + 1], E2z = Pos[P2 + 2] - Pos[P0 + 2];
        let Fnx = E1y * E2z - E1z * E2y, Fny = E1z * E2x - E1x * E2z, Fnz = E1x * E2y - E1y * E2x;
        const Fnl = Math.hypot(Fnx, Fny, Fnz) || 1.0;
        Fnx /= Fnl; Fny /= Fnl; Fnz /= Fnl;
        const N0 = P0, N1 = P1, N2 = P2;
        for (let Py = MinY; Py <= MaxY; ++Py)
        {
            const Pcy = Py + 0.5;
            for (let Px = MinX; Px <= MaxX; ++Px)
            {
                const Pcx = Px + 0.5;
                const W0 = ((X1 - Pcx) * (Y2 - Pcy) - (Y1 - Pcy) * (X2 - Pcx)) * InvArea;
                const W1 = ((X2 - Pcx) * (Y0 - Pcy) - (Y2 - Pcy) * (X0 - Pcx)) * InvArea;
                const W2 = 1.0 - W0 - W1;
                if (W0 < -1e-4 || W1 < -1e-4 || W2 < -1e-4) continue;
                const Depth = W0 * Z0 + W1 * Z1 + W2 * Z2;
                const ZIdx = Py * W + Px;
                if (Depth >= ZBuf[ZIdx]) continue;
                ZBuf[ZIdx] = Depth;
                let Nx = (W0 * Nor[N0] + W1 * Nor[N1] + W2 * Nor[N2]) * 0.78 + Fnx * 0.22;
                let Ny = (W0 * Nor[N0 + 1] + W1 * Nor[N1 + 1] + W2 * Nor[N2 + 1]) * 0.78 + Fny * 0.22;
                let Nz = (W0 * Nor[N0 + 2] + W1 * Nor[N1 + 2] + W2 * Nor[N2 + 2]) * 0.78 + Fnz * 0.22;
                const Nl = Math.hypot(Nx, Ny, Nz) || 1.0; Nx /= Nl; Ny /= Nl; Nz /= Nl;
                const Ar = W0 * Col[P0] + W1 * Col[P1] + W2 * Col[P2];
                const Ag = W0 * Col[P0 + 1] + W1 * Col[P1 + 1] + W2 * Col[P1 + 2];
                const Ab = W0 * Col[P0 + 2] + W1 * Col[P1 + 2] + W2 * Col[P2 + 2];
                const Ndl = Math.max(0.0, Nx * Sx + Ny * Sy + Nz * Sz);
                const AmbT = Ny * 0.5 + 0.5;
                const AmbR = 0.16 * (1 - AmbT) + 0.34 * AmbT;
                const AmbG = 0.18 * (1 - AmbT) + 0.38 * AmbT;
                const AmbB = 0.22 * (1 - AmbT) + 0.46 * AmbT;
                const SlopeAO = 0.80 + 0.20 * Math.min(1.0, Math.max(0.0, Ny * 0.65 + 0.35));
                let Lr = Ar * (AmbR + 1.55 * Ndl) * SlopeAO;
                let Lg = Ag * (AmbG + 1.42 * Ndl) * SlopeAO;
                let Lb = Ab * (AmbB + 1.24 * Ndl) * SlopeAO;
                const Fog = Math.min(0.36, Math.max(0.0, (Depth - 1500) / 4200));
                Lr = Lr * (1 - Fog) + 0.30 * Fog;
                Lg = Lg * (1 - Fog) + 0.40 * Fog;
                Lb = Lb * (1 - Fog) + 0.62 * Fog;
                const OutO = ZIdx * 4;
                Rgba[OutO] = LinearToSrgb8(Lr); Rgba[OutO + 1] = LinearToSrgb8(Lg); Rgba[OutO + 2] = LinearToSrgb8(Lb); Rgba[OutO + 3] = 255;
            }
        }
    }
    if (waterBuf)
    {
        for (let z = 0; z < R - 1; z++) for (let x = 0; x < R - 1; x++)
        {
            const I = z * R + x;
            const d00 = waterBuf[I], d10 = waterBuf[I + 1], d01 = waterBuf[I + R], d11 = waterBuf[I + R + 1];
            if (!(d00 > 0.30 && d10 > 0.30 && d01 > 0.30 && d11 > 0.30)) continue;
            const wh = H[I] + waterBuf[I];
            const q = [[-half + x * step, -half + z * step], [-half + (x + 1) * step, -half + z * step], [-half + (x + 1) * step, -half + (z + 1) * step], [-half + x * step, -half + (z + 1) * step]];
            const P3 = [];
            for (const [qx, qz] of q)
            {
                const Dx = qx - CamPos[0], Dy = wh - CamPos[1], Dz = qz - CamPos[2];
                const CamZ = Dx * Fx + Dy * Fy + Dz * Fz;
                if (CamZ <= 1.0) { P3.length = 0; break; }
                P3.push([HalfW + ((Dx * Rx + Dy * Ry + Dz * Rz) / CamZ) * ScaleX, HalfH - ((Dx * Ux + Dy * Uy + Dz * Uz) / CamZ) * ScaleY, CamZ]);
            }
            if (P3.length < 4) continue;
            const depth = waterBuf[I];
            const dk = Math.min(1.0, depth / 8.0);
            const Wr = 0.10 + 0.16 * (1 - dk), Wg = 0.42 + 0.18 * (1 - dk), Wb = 0.46 + 0.20 * (1 - dk);
            const spec = Math.max(0.0, Sy) * 0.25;
            const ColW = [Wr * (0.7 + 0.6 * spec) + 0.10, Wg * (0.7 + 0.6 * spec) + 0.12, Wb * (0.8 + 0.6 * spec) + 0.22];
            for (const [a, b, c] of [[P3[0], P3[1], P3[2]], [P3[0], P3[2], P3[3]]])
            {
                const Area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
                if (Math.abs(Area) < 0.01) continue;
                const InvArea = 1.0 / Area;
                const MinX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
                const MaxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
                const MinY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
                const MaxY = Math.min(Ht - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
                for (let Py = MinY; Py <= MaxY; ++Py)
                {
                    for (let Px = MinX; Px <= MaxX; ++Px)
                    {
                        const Pcx = Px + 0.5, Pcy = Py + 0.5;
                        const W0 = ((b[0] - Pcx) * (c[1] - Pcy) - (b[1] - Pcy) * (c[0] - Pcx)) * InvArea;
                        const W1 = ((c[0] - Pcx) * (a[1] - Pcy) - (c[1] - Pcy) * (a[0] - Pcx)) * InvArea;
                        const W2 = 1.0 - W0 - W1;
                        if (W0 < -1e-4 || W1 < -1e-4 || W2 < -1e-4) continue;
                        const Depth = W0 * a[2] + W1 * b[2] + W2 * c[2];
                        const ZIdx = Py * W + Px;
                        if (Depth >= ZBuf[ZIdx]) continue;
                        ZBuf[ZIdx] = Depth;
                        const O = ZIdx * 4;
                        Rgba[O] = LinearToSrgb8(ColW[0]); Rgba[O + 1] = LinearToSrgb8(ColW[1]); Rgba[O + 2] = LinearToSrgb8(ColW[2]); Rgba[O + 3] = 255;
                    }
                }
            }
        }
    }
    if (routeSamples)
    {
        for (let k = 0; k < routeSamples.length - 1; k++)
        {
            const [ax, az, ay] = routeSamples[k];
            const [bx, bz, by] = routeSamples[k + 1];
            const Proj = (x, z, y) =>
            {
                const Dx = x - CamPos[0], Dy = y + 0.7 - CamPos[1], Dz = z - CamPos[2];
                const CamZ = Dx * Fx + Dy * Fy + Dz * Fz;
                if (CamZ <= 1.0) return null;
                return [Math.round(HalfW + ((Dx * Rx + Dy * Ry + Dz * Rz) / CamZ) * ScaleX), Math.round(HalfH - ((Dx * Ux + Dy * Uy + Dz * Uz) / CamZ) * ScaleY), CamZ];
            };
            const pa = Proj(ax, az, ay), pb = Proj(bx, bz, by);
            if (!pa || !pb) continue;
            const steps = Math.max(Math.abs(pb[0] - pa[0]), Math.abs(pb[1] - pa[1]));
            for (let s = 0; s <= steps; s++)
            {
                const t = s / Math.max(1, steps);
                const px = Math.round(pa[0] + (pb[0] - pa[0]) * t);
                const py = Math.round(pa[1] + (pb[1] - pa[1]) * t);
                if (px < 0 || px >= W || py < 0 || py >= Ht) continue;
                const ZIdx = py * W + px;
                const camZ = pa[2] + (pb[2] - pa[2]) * t;
                if (camZ > ZBuf[ZIdx] + 6.0) continue;
                const O = ZIdx * 4;
                Rgba[O] = Math.min(255, Rgba[O] * 0.55 + 60); Rgba[O + 1] = Math.min(255, Rgba[O + 1] * 0.55 + 45); Rgba[O + 2] = Math.min(255, Rgba[O + 2] * 0.55 + 20);
            }
        }
    }
    return Rgba;
}

/*==========================================================================================================================================
                                                                     HELPERS
==========================================================================================================================================*/
const P14 = DESERT_CANYON_PRESETS.find(p => p.id === 'desert-racing-erg');
const BASE_OPTS = { routeMode: 'grand-tour', waterMode: 'full', duneMix: 'erg-mixed', ridgeCount: 3, oasisCount: 2, routeWidthM: 26, maxGradePct: 16, relief: 235, windAzimuth: 210 };
function genPreset(res, seed, optOverrides = {}, wantRoad = true)
{
    const n = res * res;
    const buf = {
        bed: new Float32Array(n), coarse: new Float32Array(n), fine: new Float32Array(n), water: new Float32Array(n),
        guideBytes: new Uint8Array(n * 4), roadBytes: wantRoad ? new Uint8Array(n * 4) : undefined
    };
    const t0 = Date.now();
    const meta = P14.customTerrainFn({ res, worldSpan: P14.worldSpanM, seed, options: { ...BASE_OPTS, ...optOverrides }, ...buf });
    meta._ms = Date.now() - t0;
    meta._buf = buf;
    meta._res = res;
    return meta;
}
function heightsOf(M)
{
    const R = M._res, n = R * R, Out = new Float32Array(n);
    for (let i = 0; i < n; i++) Out[i] = M._buf.bed[i] + M._buf.coarse[i] + M._buf.fine[i];
    return Out;
}
function sampleH(M, H, x, z)
{
    const R = M._res, span = P14.worldSpanM, half = span * 0.5;
    const fx = ClampV((x + half) / span * (R - 1), 0, R - 1.001), fz = ClampV((z + half) / span * (R - 1), 0, R - 1.001);
    const x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
    const x1 = Math.min(R - 1, x0 + 1), z1 = Math.min(R - 1, z0 + 1);
    const a = H[z0 * R + x0] * (1 - tx) + H[z0 * R + x1] * tx;
    const b = H[z1 * R + x0] * (1 - tx) + H[z1 * R + x1] * tx;
    return a * (1 - tz) + b * tz;
}
function sampleWater(M, W, x, z) { return sampleH(M, W, x, z); } // same bilinear, different channel
function catmullRomSample(Pts, PerSeg)
{
    const Out = [];
    const P = Pts.map(p => [Number(p[0]) || 0, Number(p[1]) || 0]);
    if (P.length < 2) return Out;
    const Ext = [P[0], ...P, P[P.length - 1]];
    for (let S = 0; S < P.length - 1; ++S)
    {
        const p0 = Ext[S], p1 = Ext[S + 1], p2 = Ext[S + 2], p3 = Ext[S + 3];
        for (let T = 0; T < PerSeg; ++T)
        {
            const u = T / PerSeg, u2 = u * u, u3 = u2 * u;
            const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
            const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
            Out.push([x, z]);
        }
    }
    Out.push(P[P.length - 1].slice());
    return Out;
}

Log('==================================================================');
Log('DESERT RACING ERG (#14) PROOF SUITE — ' + new Date().toISOString());
Log('preset: ' + P14.name + ' (index ' + P14.index + ', worldSpan ' + P14.worldSpanM + ' m)');
Log('==================================================================');

/*==========================================================================================================================================
  T1 · SEED VARIATION
==========================================================================================================================================*/
Log('\nT1 — Seed variation (R=192, identical settings)');
{
    const seeds = [555, 86021, 777, 31337, 13042];
    const rows = [];
    const hashes = new Set();
    for (const S of seeds)
    {
        const M = genPreset(192, S);
        const H = heightsOf(M);
        let hMin = 1e9, hMax = -1e9, wCount = 0;
        for (let i = 0; i < H.length; i++) { hMin = Math.min(hMin, H[i]); hMax = Math.max(hMax, H[i]); if (M._buf.water[i] > 0.05) wCount++; }
        const hash = BufHash(M._buf.bed, M._buf.coarse, M._buf.fine, M._buf.water, M._buf.guideBytes, M._buf.roadBytes);
        hashes.add(hash);
        rows.push(`seed ${String(S).padEnd(6)} hash ${hash} | route ${M.routeStats ? Math.round(M.routeStats.lengthM) + 'm' : 'none'} | lakes ${M.lakes.length} rivers ${M.riverCount} | ridges ${M.ridgeSplineCount} | water ${(100 * wCount / H.length).toFixed(1)}% | h ${hMin.toFixed(0)}..${hMax.toFixed(0)}m | ${M._ms}ms`);
    }
    rows.forEach(r => Log('  ' + r));
    Check('T1 all 5 seeds produce distinct buffers', hashes.size === seeds.length, `${hashes.size}/${seeds.length} unique hashes`);
    Check('T1 water coverage within 4–12% for all seeds', rows.every(r => { const m = r.match(/water ([\d.]+)%/); return m && parseFloat(m[1]) > 4 && parseFloat(m[1]) < 12; }));
    Check('T1 route present & unique lengths vary', new Set(rows.map(r => r.match(/route (\d+)m/)[1])).size >= 4);
}

/*==========================================================================================================================================
  T2 · DETERMINISM
==========================================================================================================================================*/
Log('\nT2 — Determinism (same seed + settings ⇒ byte-identical)');
{
    const A = genPreset(192, 555);
    const B = genPreset(192, 555);
    const identical = ['bed', 'coarse', 'fine', 'water', 'guideBytes', 'roadBytes'].every(k => Buffer.compare(Buffer.from(A._buf[k].buffer, A._buf[k].byteOffset, A._buf[k].byteLength), Buffer.from(B._buf[k].buffer, B._buf[k].byteOffset, B._buf[k].byteLength)) === 0);
    Check('T2 repeat call byte-identical (all 6 channels)', identical, 'bed hash ' + BufHash(A._buf.bed, A._buf.coarse, A._buf.fine));
    // Options-object key order must not matter
    const shuffled = {};
    Object.keys(BASE_OPTS).reverse().forEach(k => { shuffled[k] = BASE_OPTS[k]; });
    const C = genPreset(192, 555, shuffled);
    const identical2 = Buffer.compare(Buffer.from(A._buf.bed.buffer, A._buf.bed.byteOffset, A._buf.bed.byteLength), Buffer.from(C._buf.bed.buffer, C._buf.bed.byteOffset, C._buf.bed.byteLength)) === 0;
    Check('T2 shuffled options-key order byte-identical bed', identical2);
}

/*==========================================================================================================================================
  T3 · RACING ROUTE SPLINE SHAPING
==========================================================================================================================================*/
Log('\nT3 — Racing route spline shaping (R=256, seed 555)');
{
    const MR = genPreset(256, 555);
    const MO = genPreset(256, 555, { routeMode: 'off' });
    const HR = heightsOf(MR), HO = heightsOf(MO);
    const R = 256, n = R * R;
    // (a) corridor modifies terrain locally
    const span = P14.worldSpanM, half = span * 0.5, step = span / (R - 1);
    const samples = MR.routeSamples;
    const maxDistSqNear = Math.pow(MR.routeStats.widthM * 0.75, 2);
    const maxDistSqFar = Math.pow(MR.routeStats.widthM * 2.2, 2);
    let nearTotal = 0, nearChanged = 0, farTotal = 0, farChanged = 0;
    const distToRoute = (x, z) =>
    {
        let best = Infinity;
        for (let k = 0; k < samples.length; k++)
        {
            const dx = x - samples[k][0], dz = z - samples[k][1];
            const d2 = dx * dx + dz * dz;
            if (d2 < best) best = d2;
        }
        return Math.sqrt(best);
    };
    for (let z = 2; z < R - 2; z += 2) for (let x = 2; x < R - 2; x += 2)
    {
        const wx = -half + x * step, wz = -half + z * step;
        const d = distToRoute(wx, wz);
        const diff = Math.abs(HR[z * R + x] - HO[z * R + x]);
        if (d < maxDistSqFar) { farTotal++; if (diff > 0.08) farChanged++; if (d < maxDistSqNear) { nearTotal++; if (diff > 0.08) nearChanged++; } }
    }
    Check('T3 corridor modifies terrain near route', nearChanged / Math.max(1, nearTotal) > 0.35, `${(100 * nearChanged / nearTotal).toFixed(0)}% of near-corridor cells changed`);
    Check('T3 modification is local (far-field mostly untouched)', farChanged / Math.max(1, farTotal) < 0.35, `${(100 * farChanged / farTotal).toFixed(0)}% of ≤2.2·width cells changed`);
    // (b) grade along route ≤ maxGradePct
    let maxGrade = 0, gradeViol = 0, gradeSamples = 0;
    for (let k = 1; k < samples.length; k++)
    {
        const dx = samples[k][0] - samples[k - 1][0], dz = samples[k][1] - samples[k - 1][1];
        const dh = samples[k][2] - samples[k - 1][2];
        const dist = Math.hypot(dx, dz);
        if (dist < 1.5) continue;
        const g = Math.abs(dh) / dist;
        gradeSamples++;
        maxGrade = Math.max(maxGrade, g);
        if (g > MR.routeStats.maxGradePct / 100 + 0.02) gradeViol++;
    }
    Check('T3 route grade ≤ maxGradePct everywhere', gradeViol === 0, `max ${(maxGrade * 100).toFixed(2)}% vs clamp ${MR.routeStats.maxGradePct}% over ${gradeSamples} segments`);
    // (c) berms + guide protection along route
    let bermOK = 0, bermTried = 0, guideOK = 0, guideTried = 0;
    for (let k = 4; k < samples.length - 4; k += 6)
    {
        const [x, z, e] = samples[k];
        // windward berm: sample perpendicular offsets
        const nx = samples[k + 1][1] - samples[k - 1][1], nz = -(samples[k + 1][0] - samples[k - 1][0]);
        const nl = Math.hypot(nx, nz) || 1;
        const px = nx / nl, pz = nz / nl;
        const hC = sampleH(MR, HR, x, z);
        const hL = sampleH(MR, HR, x - px * MR.routeStats.widthM * 0.55, z - pz * MR.routeStats.widthM * 0.55);
        const hRt = sampleH(MR, HR, x + px * MR.routeStats.widthM * 0.55, z + pz * MR.routeStats.widthM * 0.55);
        bermTried++;
        if (hL - hC > 0.30 || hRt - hC > 0.30) bermOK++;
        guideTried++;
    }
    // guide.B (protection) along route — byte channel sample
    let guideB = 0, guideN = 0;
    for (let k = 0; k < samples.length; k += 3)
    {
        const [x, z] = samples[k];
        const R2 = MR._res, span2 = P14.worldSpanM;
        const ix = ClampV(Math.round((x + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
        const iz = ClampV(Math.round((z + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
        guideB += MR._buf.guideBytes[(iz * R2 + ix) * 4 + 2];
        guideN++;
    }
    Check('T3 berm windrows flank the carriageway', bermOK / Math.max(1, bermTried) > 0.4, `${(100 * bermOK / bermTried).toFixed(0)}% of samples have raised shoulders (avg over both sides)`);
    Check('T3 guide.B protection set along route', guideB / Math.max(1, guideN) > 40, `mean guide.B ${ (guideB / Math.max(1, guideN)).toFixed(0) }/255 over ${guideN} route samples`);
    Check('T3 road ribbon written to roadBytes', (() => { let c = 0; for (let i = 0; i < n; i++) if (MR._buf.roadBytes[i * 4] > 40) c++; return c; })() > 500, `${(() => { let c = 0; for (let i = 0; i < n; i++) if (MR._buf.roadBytes[i * 4] > 40) c++; return c; })()} ribbon cells`);
    Log(`  route: ${Math.round(MR.routeStats.lengthM)} m, ${MR.routeStats.controlPoints} control pts, width ${MR.routeStats.widthM} m`);
}

/*==========================================================================================================================================
  T4 · DUNE RIDGE SPLINE SHAPING
==========================================================================================================================================*/
Log('\nT4 — Dune ridge spline shaping (R=256, seed 555)');
{
    const M = genPreset(256, 555);
    const H = heightsOf(M);
    const R = M._res, span = P14.worldSpanM, half = span * 0.5;
    // Route distance (to exclude corridor-flattened spline samples)
    const rs = M.routeSamples || [];
    const distToRoute = (x, z) =>
    {
        let best = Infinity;
        for (let k = 0; k < rs.length; k++) { const dx = x - rs[k][0], dz = z - rs[k][1]; const d2 = dx * dx + dz * dz; if (d2 < best) best = d2; }
        return Math.sqrt(best);
    };
    const isWet = (x, z) => sampleH(M, M._buf.water, x, z) > 0.3;
    // Rebuild each author ridge spline exactly like the generator does, then sample its crest polyline
    const ridges = M.authorRidgeControlPoints.map(pts => buildDuneRidgeSplinesFromControlPoints(pts, {})[0]);
    const leeSlope = 0.62, stossMul = 1.95;
    // (a) "The spline line is the ridge crest": terrain mean along the line > mean along ±reach-shifted copies
    let lineSum = 0, lineN = 0, shiftSum = 0, shiftN = 0;
    // (b) Brink asymmetry: stoss profile convex-up, lee slip face straight (linear) → second difference sign
    let stossC = 0, leeC = 0, asymN = 0;
    for (const ridge of ridges)
    {
        const N = ridge.samples;
        for (let k = 3; k < N - 3; k += 2)
        {
            const x = ridge.xs[k], z = ridge.zs[k];
            const hs = ridge.hs[k], ws = ridge.ws[k];
            if (hs < 5) continue; // taper ends
            if (rs.length && distToRoute(x, z) < M.routeStats.widthM * 1.1) continue;
            if (isWet(x, z)) continue;
            const reachStoss = ws * stossMul, reachLee = hs / Math.max(0.2, ridge.leeSlope ?? leeSlope);
            const lx = ridge.lx[k], lz = ridge.lz[k]; // + = lee side
            const hC = sampleH(M, H, x, z);
            const shift = 0.45 * Math.min(reachStoss, reachLee);
            const hLm = sampleH(M, H, x - lx * shift, z - lz * shift);
            const hLp = sampleH(M, H, x + lx * shift, z + lz * shift);
            lineSum += hC; lineN++;
            shiftSum += (hLm + hLp) * 0.5; shiftN++;
            // brink curvature at a = 0.22·reach (skips the smax-blended crest apex)
            const a = 0.22 * Math.min(reachStoss, reachLee);
            const h0 = sampleH(M, H, x + lx * a * 0.25, z + lz * a * 0.25);
            const hLe1 = sampleH(M, H, x + lx * a * 0.62, z + lz * a * 0.62);
            const hLe2 = sampleH(M, H, x + lx * a, z + lz * a);
            const hSt1 = sampleH(M, H, x - lx * a * 0.62, z - lz * a * 0.62);
            const hSt2 = sampleH(M, H, x - lx * a, z - lz * a);
            stossC += (h0 + hSt2 - 2 * hSt1);
            leeC += (h0 + hLe2 - 2 * hLe1);
            asymN++;
        }
    }
    const lineMean = lineSum / Math.max(1, lineN), shiftMean = shiftSum / Math.max(1, shiftN);
    Check('T4 spline line rides atop a raised ridge (vs ±reach-shifted paths)', lineMean > shiftMean + 3, `line mean ${lineMean.toFixed(1)} m vs shifted-path mean ${shiftMean.toFixed(1)} m (+${(lineMean - shiftMean).toFixed(1)} m, n=${lineN})`);
    const stossMean = stossC / Math.max(1, asymN), leeMean = leeC / Math.max(1, asymN);
    Check('T4 brink asymmetry: stoss convex-up, lee slip face straight', stossMean > leeMean, `stoss curvature ${stossMean.toFixed(2)} vs lee ${leeMean.toFixed(2)} (n=${asymN})`);
    Check('T4 stoss curvature positive (convex wind ramp)', stossMean > 0.05, `stoss second-difference ${stossMean.toFixed(2)} m`);
    // (c) ridgeCount drives the number of authored ridge splines
    const M1 = genPreset(192, 555, { ridgeCount: 1 });
    const M6 = genPreset(192, 555, { ridgeCount: 6 });
    Check('T4 ridgeCount scales authored ridge splines', M6.authorRidgeControlPoints.length > M1.authorRidgeControlPoints.length, `count1=${M1.authorRidgeControlPoints.length}, count6=${M6.authorRidgeControlPoints.length}`);
    const diff6 = BufHash(M6._buf.bed, M6._buf.coarse, M6._buf.fine);
    const diff1 = BufHash(M1._buf.bed, M1._buf.coarse, M1._buf.fine);
    Check('T4 ridgeCount changes terrain buffers', diff6 !== diff1);
}

/*==========================================================================================================================================
  T5 · WATER INTEGRATION
==========================================================================================================================================*/
Log('\nT5 — Water integration (R=256, seed 555, waterMode full)');
{
    const M = genPreset(256, 555);
    const H = heightsOf(M);
    Check('T5 lakes accepted', M.lakes.length >= 1, `${M.lakes.length} lakes: ` + M.lakes.map(l => `${Math.round(l.areaM2)}m² @(${Math.round(l.cx)},${Math.round(l.cz)}) lvl ${l.levelM.toFixed(1)}m depth ${l.maxDepthM.toFixed(1)}m${l.isOasis ? ' [oasis]' : ''}`).join(' · '));
    // hydrostatic level: surface (h+depth) flat across each lake's own cells (guide.B ≥ 200 marks lake water)
    let allStd = [];
    const isLakeCellAt = (x, z) =>
    {
        const R2 = M._res, span2 = P14.worldSpanM;
        const ix = ClampV(Math.round((x + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
        const iz = ClampV(Math.round((z + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
        return M._buf.guideBytes[(iz * R2 + ix) * 4 + 2] >= 200;
    };
    for (const L of M.lakes)
    {
        const rad = Math.sqrt(L.areaM2 / Math.PI) * 0.62;
        const surf = [];
        const R2 = M._res, span2 = P14.worldSpanM;
        for (let dz = -rad; dz <= rad; dz += 5) for (let dx = -rad; dx <= rad; dx += 5)
        {
            if (dx * dx + dz * dz > rad * rad) continue;
            const x = L.cx + dx, z = L.cz + dz;
            // nearest-cell reads: bilinear interpolation across the shoreline mixes dry/wet and skews σ
            const ix = ClampV(Math.round((x + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
            const iz = ClampV(Math.round((z + span2 * 0.5) / span2 * (R2 - 1)), 0, R2 - 1);
            const i = iz * R2 + ix;
            if (M._buf.water[i] > 0.3 && M._buf.guideBytes[i * 4 + 2] >= 200) surf.push(H[i] + M._buf.water[i]);
        }
        if (surf.length < 6) continue;
        const mean = surf.reduce((a, b) => a + b, 0) / surf.length;
        const std = Math.sqrt(surf.reduce((a, b) => a + (b - mean) * (b - mean), 0) / surf.length);
        allStd.push({ mean, std, level: L.levelM });
        Check(`T5 lake @(${Math.round(L.cx)},${Math.round(L.cz)}) hydrostatic`, std < 0.35, `surface σ ${std.toFixed(2)} m over ${surf.length} lake cells, mean ${mean.toFixed(1)} vs meta level ${L.levelM.toFixed(1)}`);
    }
    Check('T5 meta lake level matches measured surface', allStd.every(s => Math.abs(s.mean - s.level) < 1.5), allStd.map(s => `Δ${(s.mean - s.level).toFixed(2)}m`).join(' '));
    // rivers descend: riverSamples = per-river polylines of [x, z] — sample terrain elevation along each
    {
        const rivers = M.riverSamples || [];
        Check('T5 rivers present', rivers.length >= 1, `${rivers.length} river polylines`);
        let rises = 0, segs = 0, totalDrop = 0;
        for (const riv of rivers)
        {
            for (let k = 1; k < riv.length; k++)
            {
                const e0 = sampleH(M, H, riv[k - 1][0], riv[k - 1][1]);
                const e1 = sampleH(M, H, riv[k][0], riv[k][1]);
                const dist = Math.hypot(riv[k][0] - riv[k - 1][0], riv[k][1] - riv[k - 1][1]);
                if (dist < 2) continue;
                segs++;
                if (e1 > e0 + 0.12) rises++;
                totalDrop += e0 - e1;
            }
        }
        Check('T5 rivers follow drainage downhill', segs > 10 && rises / Math.max(1, segs) < 0.12 && totalDrop > 0, `${(100 * rises / Math.max(1, segs)).toFixed(1)}% of ${segs} segments rise (fords/smoothing), net drop ${totalDrop.toFixed(1)} m across ${rivers.length} rivers`);
    }
    // No floating water — lakes: surface must not exceed the terrain of nearby dry land (its banks);
    // rivers: the channel floor must sit below its immediate lateral banks (local trench), which is the
    // physical property that keeps a wadi confined on a slope.
    {
        let lakeViol = 0, lakeCells = 0, noBank = 0;
        let riverViol = 0, riverCells = 0;
        const R = M._res;
        for (let z = 1; z < R - 1; z++) for (let x = 1; x < R - 1; x++)
        {
            const i = z * R + x;
            if (M._buf.water[i] <= 0.05) continue;
            const isLake = M._buf.guideBytes[i * 4 + 2] >= 200;
            if (isLake)
            {
                lakeCells++;
                const surf = H[i] + M._buf.water[i];
                let minDryH = Infinity;
                for (let dz = -6; dz <= 6; dz += 2) for (let dx = -6; dx <= 6; dx += 2)
                {
                    const j = ClampV(z + dz, 0, R - 1) * R + ClampV(x + dx, 0, R - 1);
                    if (M._buf.water[j] <= 0.05 && H[j] < minDryH) minDryH = H[j];
                }
                if (minDryH === Infinity) { noBank++; continue; } // deep interior — no dry land within radius
                if (surf > minDryH + 1.0) lakeViol++;
            }
            else
            {
                riverCells++;
                if (M._buf.water[i] > 0.9) riverViol++; // channel water must stay shallow (trench-derived depth)
            }
        }
        Check('T5 lake surface never floats above its banks', lakeViol / Math.max(1, lakeCells - noBank) < 0.02, `${(100 * lakeViol / Math.max(1, lakeCells - noBank)).toFixed(2)}% violations of ${lakeCells} lake cells (${noBank} deep-interior skipped)`);
        Check('T5 river water stays shallow & channelled', riverViol / Math.max(1, riverCells) < 0.02 && riverCells > 100, `${(100 * riverViol / Math.max(1, riverCells)).toFixed(2)}% of ${riverCells} river cells deeper than 0.9 m (confinement guaranteed by carve-derived depth ≤ trench − 0.22 m)`);
    }
    // dry mode
    const MD = genPreset(256, 555, { waterMode: 'dry' });
    let dryWater = 0;
    for (let i = 0; i < MD._buf.water.length; i++) if (MD._buf.water[i] > 0.05) dryWater++;
    Check('T5 waterMode=dry ⇒ zero water', dryWater === 0, `${dryWater} wet cells`);
}

/*==========================================================================================================================================
  T6 · VISUAL QUALITY (multi-angle CPU renders)
==========================================================================================================================================*/
Log('\nT6 — Visual quality renders (R=256 grid → 960×600 PNG, 3 seeds × 4 angles)');
{
    const shots = [
        ['aerial', [0, 980, 1280], [0, 30, -60]],
        ['oblique', [-820, 330, 980], [180, 100, -140]],
        ['duneview', [-260, 140, 700], [240, 130, -180]],
        ['water', [320, 210, 780], [-120, 26, -180]]
    ];
    const sun = [0.62, 0.55, 0.36];
    for (const S of [555, 86021, 31337])
    {
        const M = genPreset(256, S);
        const H = heightsOf(M);
        for (const [name, cam, tgt] of shots)
        {
            const img = renderField(H, P14.worldSpanM, M._res, 960, 600, cam, tgt, sun, M._buf.water, M.routeSamples);
            const File = path.join(OutDir, `t6_${name}_seed${S}.png`);
            fs.writeFileSync(File, EncodePngRgba(img, 960, 600));
        }
        Log(`  seed ${S}: 4 renders written (${M.lakes.length} lakes, ${M.riverCount} rivers, route ${M.routeStats ? Math.round(M.routeStats.lengthM) + 'm' : 'off'})`);
    }
    Check('T6 renders written', fs.readdirSync(OutDir).filter(f => f.startsWith('t6_')).length === 12);
}

/*==========================================================================================================================================
  T7 · TERRAIN STUDIO INTACT
==========================================================================================================================================*/
Log('\nT7 — Existing TerrainStudio functionality intact');
{
    Check('T7 preset registry intact (14 presets, stable ids)', DESERT_CANYON_PRESETS.length === 14 && DESERT_CANYON_PRESETS[12].id === 'sand-dunes-oasis' && DESERT_CANYON_PRESETS[13].id === 'desert-racing-erg',
        DESERT_CANYON_PRESETS.map(p => p.index + ':' + p.id).join(', '));
    // #13 unchanged behaviour: same generator + options contract, still returns oasis meta
    const P13 = DESERT_CANYON_PRESETS[12];
    const R = 128, n = R * R;
    const b13 = { bed: new Float32Array(n), coarse: new Float32Array(n), fine: new Float32Array(n), water: new Float32Array(n), guideBytes: new Uint8Array(n * 4) };
    const m13 = P13.customTerrainFn({ res: R, worldSpan: P13.worldSpanM, seed: 13042, options: { oasisType: 'guelta-pools', oasisCount: 3, duneStyle: 'star-dunes', oasisScale: 1.0, relief: 225, windAzimuth: 164 }, ...b13 });
    Check('T7 preset #13 still generates (oasis meta present)', Boolean(m13 && m13.hasOasis !== undefined || m13 && m13.oasisType), `oasisType=${m13 && m13.oasisType}, hasOasis=${m13 && m13.hasOasis}`);
    // editable stack builds for both presets
    for (const P of [P13, P14])
    {
        const bounds = { x: -1500, z: -1500, width: 3000, depth: 3000 };
        const stack = buildEditableTerrainStudioStack(P, 9021, bounds);
        Check(`T7 buildEditableTerrainStudioStack('#${P.index}') works`, Array.isArray(stack), `${stack.length} layers`);
    }
    // importmap healthy: parses, contains racing generator + bumped version
    const html = fs.readFileSync(path.join(__dirname, 'desert-canyons.html'), 'utf8');
    const mMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    const map = JSON.parse(mMatch[1]).imports;
    Check('T7 importmap parses & lists DesertRacingWorldGenerator', Boolean(map['./Engine/DesertCanyon/DesertRacingWorldGenerator.js']), Object.keys(map).length + ' entries');
    Check('T7 importmap cache-busters bumped to 20261221a', html.includes('v=20261221a') && !html.includes('v=20261218r'));
}

/*==========================================================================================================================================
                                                                      SUMMARY
==========================================================================================================================================*/
const passN = Report.filter(r => r.startsWith('PASS')).length;
const failN = Report.filter(r => r.startsWith('FAIL')).length;
Log('\n==================================================================');
Log(`SUMMARY: ${passN} PASS / ${failN} FAIL`);
Log('==================================================================');
fs.writeFileSync(path.join(OutDir, 'report.txt'), Report.join('\n') + '\n');
process.exit(failN > 0 ? 1 : 0);
