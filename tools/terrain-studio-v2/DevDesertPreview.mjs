/*==========================================================================================================================================
                              DESERTRACINGWORLD PREVIEW RENDER (dev harness — quick visual iteration)
==========================================================================================================================================*/
import zlib from 'node:zlib';
import fs from 'node:fs';
import { generateDesertRacingWorldTerrain } from './Engine/DesertCanyon/DesertRacingWorldGenerator.js';

/* ---- PNG encoder (same zero-dep pattern as RenderLandformProofs.mjs) ---- */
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
    // Build grid mesh (positions, normals)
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
            // Sand albedo: bright fine sand; darker wet sand near water
            const w = waterBuf ? waterBuf[i] : 0;
            const wet = w > 0.15 ? 1 : 0;
            const base = wet ? [0.36, 0.27, 0.17] : [0.86, 0.66, 0.42];
            const shade = 0.86 + 0.14 * ny;
            Col[P] = base[0] * shade; Col[P + 1] = base[1] * shade; Col[P + 2] = base[2] * shade;
        }
    }
    const Idx = [];
    for (let z = 0; z < R - 1; z++) for (let x = 0; x < R - 1; x++) { const a = z * R + x, b = a + 1, c = a + R, d = c + 1; Idx.push(a, c, b, b, c, d); }

    // Camera basis
    let Fx = Target[0] - CamPos[0], Fy = Target[1] - CamPos[1], Fz = Target[2] - CamPos[2];
    const Fl = Math.hypot(Fx, Fy, Fz) || 1; Fx /= Fl; Fy /= Fl; Fz /= Fl;
    let Rx = -Fz, Ry = 0, Rz = Fx; const Rl = Math.hypot(Rx, Rz) || 1; Rx /= Rl; Rz /= Rl;
    const Ux = Ry * Fz - Rz * Fy, Uy = Rz * Fx - Rx * Fz, Uz = Rx * Fy - Ry * Fx;
    const FovRad = 45 * Math.PI / 180, TanHalf = Math.tan(FovRad * 0.5), Aspect = W / Ht;
    const Sl = Math.hypot(SunDir[0], SunDir[1], SunDir[2]) || 1;
    const Sx = SunDir[0] / Sl, Sy = SunDir[1] / Sl, Sz = SunDir[2] / Sl;
    // Sky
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
    // Water surface pass: quads over cells with depth, at lake level, blue with shoreline blend
    if (waterBuf)
    {
        const WIdx = [];
        for (let z = 0; z < R - 1; z++) for (let x = 0; x < R - 1; x++)
        {
            const d00 = waterBuf[z * R + x], d10 = waterBuf[z * R + x + 1], d01 = waterBuf[(z + 1) * R + x], d11 = waterBuf[(z + 1) * R + x + 1];
            if (d00 > 0.30 && d10 > 0.30 && d01 > 0.30 && d11 > 0.30) WIdx.push(z * R + x);
        }
        for (const I of WIdx)
        {
            const x = I % R, z = (I / R) | 0;
            const gh = H[I], wh = gh + waterBuf[I];
            const q = [[-half + x * step, -half + z * step], [-half + (x + 1) * step, -half + z * step], [-half + (x + 1) * step, -half + (z + 1) * step], [-half + x * step, -half + (z + 1) * step]];
            const P3 = [];
            for (const [qx, qz] of q)
            {
                const Dx = qx - CamPos[0], Dy = wh - CamPos[1], Dz = qz - CamPos[2];
                const CamZ = Dx * Fx + Dy * Fy + Dz * Fz;
                if (CamZ <= 1.0) { P3.length = 0; break; }
                const CamX = Dx * Rx + Dy * Ry + Dz * Rz;
                const CamY = Dx * Ux + Dy * Uy + Dz * Uz;
                P3.push([HalfW + (CamX / CamZ) * ScaleX, HalfH - (CamY / CamZ) * ScaleY, CamZ]);
            }
            if (P3.length < 4) continue;
            const [p0, p1, p2, p3] = P3;
            // shade: shallow → turquoise, deep → blue; slight sky reflection
            const depth = waterBuf[I];
            const dk = Math.min(1.0, depth / 8.0);
            const Wr = 0.10 + 0.16 * (1 - dk), Wg = 0.42 + 0.18 * (1 - dk), Wb = 0.46 + 0.20 * (1 - dk);
            const spec = Math.max(0.0, Sy) * 0.25;
            const ColW = [Wr * (0.7 + 0.6 * spec) + 0.10, Wg * (0.7 + 0.6 * spec) + 0.12, Wb * (0.8 + 0.6 * spec) + 0.22];
            const tris = [[p0, p1, p2], [p0, p2, p3]];
            for (const [a, b, c] of tris)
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
                    const Pcy = Py + 0.5;
                    for (let Px = MinX; Px <= MaxX; ++Px)
                    {
                        const Pcx = Px + 0.5;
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
    // Route ribbon overlay: draw the graded racing line in a light track tint (simple 3D→2D projection of samples)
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
                const CamX = Dx * Rx + Dy * Ry + Dz * Rz;
                const CamY = Dx * Ux + Dy * Uy + Dz * Uz;
                return [Math.round(HalfW + (CamX / CamZ) * ScaleX), Math.round(HalfH - (CamY / CamZ) * ScaleY), CamZ];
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

/* ---- renders ---- */
const OUT = process.argv[2] || '/tmp/desert_preview';
fs.mkdirSync(OUT, { recursive: true });
const SEED = Number(process.argv[3] || 86021);
const R = 256;
const Wd = 2200;
const n = R * R;
const bed = new Float32Array(n), coarse = new Float32Array(n), fine = new Float32Array(n), water = new Float32Array(n);
const guide = new Uint8Array(n * 4);
const t0 = Date.now();
const meta = generateDesertRacingWorldTerrain({ res: R, worldSpan: Wd, seed: SEED, options: { routeMode: 'grand-tour', waterMode: 'full', oasisCount: 2, ridgeCount: 3 }, bed, coarse, fine, water, guideBytes: guide });
const H = new Float32Array(n);
for (let i = 0; i < n; i++) H[i] = bed[i] + coarse[i] + fine[i];
console.log('gen', Date.now() - t0, 'ms · route', meta.routeStats ? Math.round(meta.routeStats.lengthM) + 'm' : 'none', '· lakes', meta.lakes.length, '· rivers', meta.riverCount);

const sun = [0.62, 0.55, 0.36];
const shots = [
    ['aerial',   [0, 980, 1280],   [0, 30, -60]],
    ['oblique',  [-820, 330, 980], [180, 100, -140]],
    ['duneview', [-260, 140, 700], [240, 130, -180]],
    ['water',    [320, 210, 780],  [-120, 26, -180]]
];
const RW = Number(process.env.RW || 960), RH = Number(process.env.RH || 600);
for (const [name, cam, tgt] of shots)
{
    const t1 = Date.now();
    const img = renderField(H, Wd, R, RW, RH, cam, tgt, sun, water, meta.routeSamples);
    fs.writeFileSync(`${OUT}/${name}_s${SEED}.png`, EncodePngRgba(img, RW, RH));
    console.log(name, Date.now() - t1, 'ms');
}
console.log('done ->', OUT);
