// Procedural canvas textures — asphalt, runoff stripes, concrete, cliff, foam, checker…
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function finish(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(ctx, w, h, n, colors, aMin, aMax, rMin = 0.5, rMax = 1.6) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = aMin + Math.random() * (aMax - aMin);
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const r = rMin + Math.random() * (rMax - rMin);
    ctx.beginPath();
    ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Asphalt with white edge lines baked across the width (v axis = canvas Y). */
export function asphaltTexture() {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#31343a';
  ctx.fillRect(0, 0, W, H);
  // coarse aggregate
  speckle(ctx, W, H, 9000, ['#26282d', '#3a3d44', '#2b2e34', '#43464d'], 0.25, 0.6, 0.4, 1.5);
  // faint longitudinal wear streaks (along u = X)
  for (let i = 0; i < 26; i++) {
    ctx.globalAlpha = 0.04 + Math.random() * 0.05;
    ctx.fillStyle = Math.random() > 0.5 ? '#45484f' : '#222429';
    const y = Math.random() * H;
    ctx.fillRect(0, y, W, 2 + Math.random() * 7);
  }
  ctx.globalAlpha = 1;
  // subtle darker rubber bands
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#17181c';
  ctx.fillRect(0, H * 0.30, W, H * 0.10);
  ctx.fillRect(0, H * 0.60, W, H * 0.10);
  ctx.globalAlpha = 1;
  // white painted edge lines (symmetric — flipY safe)
  ctx.fillStyle = '#e9e9e6';
  const lw = Math.max(5, H * 0.028);
  ctx.fillRect(0, H * 0.035, W, lw);
  ctx.fillRect(0, H * 0.965 - lw, W, lw);
  // slight paint wear
  speckle(ctx, W, H, 700, ['#31343a'], 0.2, 0.55, 0.6, 1.8);
  return finish(c);
}

/**
 * Runoff texture: asphalt core (hidden under track), white edge line,
 * red/blue kerb-stripes filling the visible band, tan runoff pavement.
 * trackHalfFrac = trackHalfWidth / runoffHalfWidth
 * bands = number of alternating red/blue stripes (fewer = chunkier, alias-safe)
 */
export function runoffTexture(trackHalfFrac, bands = 4) {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  // tan base
  ctx.fillStyle = '#a89a80';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 5000, ['#9d8f76', '#b3a58b', '#94866e'], 0.2, 0.5, 0.5, 1.6);

  const f = trackHalfFrac;
  const stripeEnd = 0.95;
  const stripeSpan = Math.max(0.1, stripeEnd - (f + 0.025));
  const band = stripeSpan / bands;

  const yTop = d => H * (0.5 - d / 2);      // upper half: d grows toward edge (y=0)
  const yBot = d => H * (0.5 + d / 2);

  function bandRect(d0, d1, color) {
    ctx.fillStyle = color;
    const a = yTop(d1), b = yTop(d0);
    ctx.fillRect(0, a, W, b - a);
    const a2 = yBot(d0), b2 = yBot(d1);
    ctx.fillRect(0, a2, W, b2 - a2);
  }

  // asphalt core under the track (from yTop(f) to yBot(f))
  ctx.fillStyle = '#31343a';
  ctx.fillRect(0, yTop(f), W, H * f);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, yTop(f), W, H * f); ctx.clip();
  speckle(ctx, W, H, 1500, ['#26282d', '#3a3d44', '#43464d'], 0.3, 0.6, 0.4, 1.4);
  ctx.restore();

  // white line at track edge
  bandRect(f, f + 0.025, '#ecece8');
  // red / blue stripes filling out to the tan runoff
  const cols = ['#c1121f', '#003da5', '#c1121f', '#003da5', '#c1121f', '#003da5'];
  for (let i = 0; i < bands; i++) {
    bandRect(f + 0.025 + i * band, f + 0.025 + (i + 1) * band, cols[i % cols.length]);
  }
  return finish(c);
}

/** Warm concrete / pavement for island tops, buildings, filler discs. */
export function concreteTexture() {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#a89a80';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 7000, ['#9c8e75', '#b2a48a', '#91836b', '#ab9d83'], 0.18, 0.45, 0.5, 1.8);
  // expansion joints grid
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#7d7261';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= W; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // stains
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = '#6f6555';
    ctx.beginPath();
    ctx.ellipse(Math.random() * W, Math.random() * H, 10 + Math.random() * 45, 8 + Math.random() * 30, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return finish(c);
}

/** Island cliff walls — horizontal strata of poured concrete / rock. */
export function cliffTexture() {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#6f675a';
  ctx.fillRect(0, 0, W, H);
  // subtle strata bands (kept low-contrast so it reads as poured concrete)
  let y = 0;
  while (y < H) {
    const h = 5 + Math.random() * 22;
    ctx.globalAlpha = 0.05 + Math.random() * 0.07;
    ctx.fillStyle = Math.random() > 0.5 ? '#7a7264' : '#645d53';
    ctx.fillRect(0, y, W, h);
    y += h;
  }
  ctx.globalAlpha = 1;
  speckle(ctx, W, H, 9000, ['#5f594f', '#7d766a', '#6b655b'], 0.22, 0.5, 0.5, 2.0);
  // waterline darkening at bottom
  const g = ctx.createLinearGradient(0, H * 0.7, 0, H);
  g.addColorStop(0, 'rgba(20,26,28,0)');
  g.addColorStop(1, 'rgba(16,22,24,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.7, W, H * 0.3);
  return finish(c);
}

/** Animated white sea-foam ring around the islands. */
export function foamTexture() {
  const W = 512, H = 256;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    const r = 1.5 + Math.random() * 7;
    const a = 0.06 + Math.random() * 0.4;
    // fade toward the middle band edges (soft in/out along v)
    const edge = Math.sin(Math.PI * (y / H));
    ctx.globalAlpha = a * edge;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, y, r * (1 + Math.random()), r * 0.7, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const t = finish(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Start/finish checker. */
export function checkerTexture(cols = 8, rows = 4) {
  const W = 256, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  const cw = W / cols, ch = H / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#101010' : '#f2f2f0';
      ctx.fillRect(i * cw, j * ch, cw, ch);
    }
  }
  const t = finish(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Grass / garden for the arrow-island centres. */
export function gardenTexture() {
  const W = 256, H = 256;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#3f5a2f';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 4000, ['#36502a', '#496a37', '#2e4724', '#52713d'], 0.25, 0.6, 0.5, 1.6);
  return finish(c, 2, 2);
}

/** White grandstand canopy with subtle panel seams. */
export function canopyTexture() {
  const W = 128, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#f1f3f4';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 700, ['#e2e5e7', '#fafbfc'], 0.2, 0.4, 0.5, 1.4);
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = '#c9ced2';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  ctx.globalAlpha = 1;
  return finish(c);
}
