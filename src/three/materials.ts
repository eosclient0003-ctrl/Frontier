import * as THREE from 'three'

/* Older Chromium (and some embedded webviews) lack CanvasRenderingContext2D.roundRect —
 * shim it so the procedural textures work everywhere. */
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r?: number | number[]) {
    const rr = Math.min(w, h) / 2
    const rad = typeof r === 'number' ? Math.min(r, rr) : rr
    this.moveTo(x + rad, y)
    this.lineTo(x + w - rad, y)
    this.quadraticCurveTo(x + w, y, x + w, y + rad)
    this.lineTo(x + w, y + h - rad)
    this.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
    this.lineTo(x + rad, y + h)
    this.quadraticCurveTo(x, y + h, x, y + h - rad)
    this.lineTo(x, y + rad)
    this.quadraticCurveTo(x, y, x + rad, y)
    this.closePath()
    return this
  } as typeof CanvasRenderingContext2D.prototype.roundRect
}

/* ------------------------------------------------------------------ *
 *  Procedural textures — everything is generated in code, no photos.
 * ------------------------------------------------------------------ */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 16
  t.needsUpdate = true
  return t
}

/* Stable deterministic noise (textures never flicker between frames) */
function seeded(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const FONT_UI = `'Inter Variable', 'Inter', system-ui, sans-serif`
const FONT_DISPLAY = `'Fraunces Variable', 'Fraunces', Georgia, serif`
const FONT_MONO = `'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace`

/* ------------------------------------------------------------------ *
 *  Generic metal micro-textures
 * ------------------------------------------------------------------ */
export function makeBrushedTexture(size = 512): THREE.CanvasTexture {
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.02, size / 2, size / 2, size * 0.52)
  g.addColorStop(0, '#8a8a8a'); g.addColorStop(0.35, '#7a7a7a'); g.addColorStop(0.7, '#6f6f6f'); g.addColorStop(1, '#9a9a9a')
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size)
  ctx.save(); ctx.translate(size / 2, size / 2)
  for (let i = 0; i < 2200; i++) {
    const a = Math.random() * Math.PI * 2
    const r0 = size * (0.02 + Math.random() * 0.1)
    const r1 = size * (0.3 + Math.random() * 0.22)
    const shade = 90 + Math.floor(Math.random() * 90)
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},${0.05 + Math.random() * 0.09})`
    ctx.lineWidth = 0.6 + Math.random() * 1.1
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke()
  }
  ctx.restore()
  const t = tex(c, false)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

export function makeLinearBrushTexture(w = 512, h = 512): THREE.CanvasTexture {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#787878'; ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 1800; i++) {
    const p = Math.random() * h
    const s = 80 + Math.floor(Math.random() * 110)
    ctx.strokeStyle = `rgba(${s},${s},${s},${0.04 + Math.random() * 0.1})`
    ctx.lineWidth = 0.5 + Math.random() * 1.2
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p + (Math.random() - 0.5) * 3); ctx.stroke()
  }
  const t = tex(c, false)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/* ------------------------------------------------------------------ *
 *  Helpers for drawing arcs of text on coins
 * ------------------------------------------------------------------ */
function arcText(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, radius: number,
  start: number, end: number, flip: boolean, size: number, fill: string, weight = 800, font = FONT_UI,
) {
  ctx.save(); ctx.translate(cx, cy)
  ctx.font = `${weight} ${size}px ${font}`
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = fill
  ctx.shadowColor = 'rgba(40,24,4,0.55)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2
  const n = text.length
  for (let i = 0; i < n; i++) {
    const a = start + (end - start) * (i / Math.max(1, n - 1))
    ctx.save()
    ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2))
    ctx.translate(flip ? -radius : radius, 0)
    ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2)
    ctx.fillText(text[i], 0, 0)
    ctx.restore()
  }
  ctx.restore()
}

function coinBase(ctx: CanvasRenderingContext2D, S: number, stops: [string, string, string, string], rimStop: string, ink: string) {
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.12, cy - R * 0.16, R * 0.03, cx, cy, R)
  bg.addColorStop(0, stops[0]); bg.addColorStop(0.55, stops[1]); bg.addColorStop(0.85, stops[2]); bg.addColorStop(1, stops[3])
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 36; ctx.strokeStyle = rimStop
  ctx.beginPath(); ctx.arc(cx, cy, R - 34, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = ink
  ctx.beginPath(); ctx.arc(cx, cy, R - 60, 0, Math.PI * 2); ctx.stroke()
  return { cx, cy, R }
}

/* ------------------------------------------------------------------ *
 *  PIXEL COIN — the hero coin obverse
 * ------------------------------------------------------------------ */
export function pixelCoinFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#8a6420', '#a87d2c', '#c99a3e', '#e4b355'], '#e9c06a', 'rgba(60,38,8,0.65)')
  const rnd = seeded(11)

  /* pixel-mosaic ring */
  const bandR0 = R - 64, bandR1 = R - 166
  const cells = 46
  const cell = S / cells
  for (let iy = -cells / 2; iy < cells / 2; iy++) {
    for (let ix = -cells / 2; ix < cells / 2; ix++) {
      const rr = Math.hypot(ix + 0.5, iy + 0.5) / (cells / 2) * R
      if (rr < bandR0 && rr > bandR1) {
        const on = rnd() > 0.44
        ctx.fillStyle = on ? `rgba(52,32,6,${0.45 + rnd() * 0.25})` : `rgba(255,226,150,${0.1 + rnd() * 0.2})`
        ctx.fillRect(cx + ix * cell, cy + iy * cell, cell * 0.78, cell * 0.78)
      }
    }
  }

  /* inner field */
  const inner = ctx.createRadialGradient(cx, cy - R * 0.08, R * 0.02, cx, cy, R * 0.52)
  inner.addColorStop(0, '#b88f34'); inner.addColorStop(0.7, '#9b7428'); inner.addColorStop(1, '#7c5a1c')
  ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(cx, cy, R - 148, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(248,225,168,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, R - 148, 0, Math.PI * 2); ctx.stroke()

  /* P-cube emblem */
  const em = R * 0.3
  const P = (x: number, y: number): [number, number] => [cx + x * em, cy - 14 + y * em]
  const poly = (pts: [number, number][], fill: string | null, stroke: string | null = null, w = 5) => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => { const [sx, sy] = P(x, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) })
    ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.stroke() }
  }
  const hex: [number, number][] = [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]]
  ctx.save(); ctx.shadowColor = 'rgba(30,18,2,0.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10
  poly(hex, '#e8bd5f'); ctx.restore()
  poly([[0, -1], [0.87, -0.5], [0, 0], [-0.87, -0.5]], '#f6d886')
  poly([[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1]], '#d7a94a')
  poly([[-0.87, -0.5], [0, 0], [0, 1], [-0.87, 0.5]], '#c3943c')
  /* P notch */
  poly([[0.1, -0.62], [0.52, -0.4], [0.52, 0.14], [0.26, 0.0], [0.26, -0.22], [0.1, -0.3]], '#8a6420')
  poly([[0.2, 0.02], [0.46, 0.16], [0.46, 0.3], [0.2, 0.16]], '#f6d886')
  poly(hex, null, 'rgba(255,236,180,0.85)', 5)
  poly([[0, -1], [0, 0]], null, 'rgba(255,236,180,0.6)', 3)
  poly([[-0.87, -0.5], [0, 0], [0.87, -0.5]], null, 'rgba(255,236,180,0.5)', 3)

  /* legends */
  arcText(ctx, cx, cy, 'PIXEL COIN', R * 0.74, Math.PI * 1.12, Math.PI * 1.88, false, 48, 'rgba(255,232,170,0.95)')
  arcText(ctx, cx, cy, 'METAMARK', R * 0.74, Math.PI * 0.12, Math.PI * 0.46, true, 42, 'rgba(255,232,170,0.95)', 700)
  arcText(ctx, cx, cy, '100 LOCAL UNITS', R * 0.74, Math.PI * 0.56, Math.PI * 0.94, true, 34, 'rgba(255,232,170,0.95)', 700)
  ctx.save(); ctx.translate(cx, cy)
  ctx.font = `700 38px ${FONT_MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,232,170,0.92)'
  ctx.fillText('· 2026 ·', 0, R * 0.58)
  ctx.restore()
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  MINT TOKEN faces — guilloché rosette, sigil, legends
 * ------------------------------------------------------------------ */
export function mintTokenFaceTexture(kind: 'mintGold' | 'mintSilver' | 'mintPlatinum'): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const m = kind === 'mintGold'
    ? { a: '#a87c2c', b: '#d4a647', c: '#f0c973', ink: 'rgba(70,45,8,0.85)' }
    : kind === 'mintSilver'
      ? { a: '#6d7680', b: '#aeb8c2', c: '#e3eaf0', ink: 'rgba(40,48,58,0.85)' }
      : { a: '#59636d', b: '#8e99a4', c: '#c9d2da', ink: 'rgba(24,30,38,0.85)' }
  const bg = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.25, R * 0.05, cx, cy, R)
  bg.addColorStop(0, m.c); bg.addColorStop(0.55, m.b); bg.addColorStop(1, m.a)
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 30; ctx.strokeStyle = m.c; ctx.beginPath(); ctx.arc(cx, cy, R - 30, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 4; ctx.strokeStyle = m.ink; ctx.beginPath(); ctx.arc(cx, cy, R - 56, 0, Math.PI * 2); ctx.stroke()

  /* guilloché rosette */
  ctx.save(); ctx.translate(cx, cy); ctx.globalAlpha = 0.24; ctx.strokeStyle = m.ink; ctx.lineWidth = 3
  for (let i = 0; i < 36; i++) {
    ctx.save(); ctx.rotate((i / 36) * Math.PI * 2)
    ctx.beginPath(); ctx.ellipse(0, -R * 0.32, R * 0.14, R * 0.42, 0, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  /* sigil */
  const sig = R * 0.3
  const tri = (s: number, fill: string | null, stroke: string | null, w = 6) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.92, cy + s * 0.72); ctx.lineTo(cx - s * 0.92, cy + s * 0.72); ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.stroke() }
  }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8
  tri(sig, m.c, null); ctx.restore()
  tri(sig, null, m.ink, 7); tri(sig * 0.56, null, m.ink, 6)
  ctx.beginPath(); ctx.arc(cx, cy + sig * 0.22, sig * 0.16, 0, Math.PI * 2); ctx.fillStyle = m.ink; ctx.fill()

  const top = kind === 'mintGold' ? 'GOLD FINE MINT 999.9' : kind === 'mintSilver' ? 'SILVER MINT 999.0' : 'PLATINUM MINT 999.5'
  arcText(ctx, cx, cy, top, R * 0.78, Math.PI * 1.16, Math.PI * 1.84, false, 44, m.ink)
  arcText(ctx, cx, cy, 'METAMARK · 2026', R * 0.78, Math.PI * 0.16, Math.PI * 0.84, true, 38, m.ink, 700)
  ctx.font = `700 40px ${FONT_MONO}`; ctx.textAlign = 'center'; ctx.fillStyle = m.ink
  ctx.fillText(kind === 'mintGold' ? '1 g Au' : kind === 'mintSilver' ? '1 oz Ag' : '1 g Pt', cx, cy + R * 0.52)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  AZERGOLD 20 g coin — the reference gold coin
 * ------------------------------------------------------------------ */
export function azergoldFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#b98f33', '#a17a28', '#d2a344', '#ecc56b'], '#f0cb78', 'rgba(72,46,8,0.6)')
  ctx.save(); ctx.translate(cx, cy - 44); ctx.strokeStyle = '#f7daa0'; ctx.lineWidth = 30; ctx.lineJoin = 'miter'
  ctx.beginPath()
  ctx.moveTo(-110, 40); ctx.lineTo(-20, -80); ctx.lineTo(60, 40)
  ctx.moveTo(-76, 0); ctx.lineTo(20, 0)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(110, -60); ctx.lineTo(54, -40); ctx.lineTo(54, 38); ctx.lineTo(118, 38)
  ctx.moveTo(150, -2); ctx.lineTo(100, -2)
  ctx.stroke()
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.font = `800 58px ${FONT_DISPLAY}`; ctx.fillStyle = '#f8e1ae'; ctx.fillText('AzerGold', cx, cy + 76)
  ctx.font = `600 30px ${FONT_MONO}`; ctx.fillStyle = 'rgba(248,225,174,0.9)'; ctx.fillText('№ AG0001', cx, cy + 130)
  ctx.font = `600 40px ${FONT_UI}`; ctx.fillText('20g', cx, cy + 192)
  arcText(ctx, cx, cy, 'AZERBAIJAN FINE GOLD 999.9', R * 0.79, Math.PI * 1.08, Math.PI * 1.92, false, 46, 'rgba(248,225,174,0.95)')
  arcText(ctx, cx, cy, '2025', R * 0.79, Math.PI * 0.44, Math.PI * 0.56, true, 44, 'rgba(248,225,174,0.95)')
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  KRUGERRAND — springbok silhouette
 * ------------------------------------------------------------------ */
export function krugerrandFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#f1c465', '#cf9f3f', '#c0913a', '#a67a27'], '#eec56f', 'rgba(70,46,8,0.6)')
  ctx.save(); ctx.translate(cx, cy + 30); ctx.fillStyle = '#f9dfa4'
  ctx.beginPath()
  ctx.moveTo(-210, 70)
  ctx.quadraticCurveTo(-160, 30, -120, 40)
  ctx.quadraticCurveTo(-20, -6, 60, 20)
  ctx.quadraticCurveTo(130, 40, 170, 6)
  ctx.quadraticCurveTo(210, -18, 236, -66)
  ctx.quadraticCurveTo(250, -92, 268, -104)
  ctx.quadraticCurveTo(274, -86, 252, -66)
  ctx.quadraticCurveTo(220, -30, 196, 30)
  ctx.quadraticCurveTo(160, 92, 88, 92)
  ctx.quadraticCurveTo(20, 92, -50, 74)
  ctx.quadraticCurveTo(-140, 92, -210, 100)
  ctx.closePath(); ctx.fill()
  for (const [x, w, h] of [[-124, 26, 118], [-190, 24, 108], [56, 26, 122], [112, 24, 110]] as [number, number, number][]) {
    ctx.beginPath(); ctx.roundRect(x, 76, w, h, 10); ctx.fill()
  }
  ctx.strokeStyle = '#f9dfa4'; ctx.lineWidth = 15; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(258, -98); ctx.quadraticCurveTo(288, -146, 262, -196); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(246, -102); ctx.quadraticCurveTo(236, -150, 272, -188); ctx.stroke()
  ctx.restore()
  arcText(ctx, cx, cy, 'SOUTH AFRICA · SUID-AFRIKA', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 42, 'rgba(62,40,6,0.85)')
  arcText(ctx, cx, cy, 'FINE GOLD 1 OZ 24K', R * 0.8, Math.PI * 0.1, Math.PI * 0.9, true, 40, 'rgba(62,40,6,0.85)', 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  MAPLE LEAF — Canada
 * ------------------------------------------------------------------ */
export function mapleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#f4c96c', '#d4a444', '#c0913a', '#ab7e2a'], '#f0c973', 'rgba(70,46,8,0.6)')
  const leaf = (cx0: number, cy0: number, s: number, fill: string) => {
    ctx.save(); ctx.translate(cx0, cy0); ctx.fillStyle = fill
    const pts: [number, number][] = [
      [0, -1.0], [0.16, -0.55], [0.42, -0.78], [0.36, -0.38], [0.78, -0.5], [0.58, -0.14],
      [0.96, -0.06], [0.52, 0.16], [0.68, 0.5], [0.3, 0.32], [0.22, 0.72], [0.06, 0.6],
      [0.04, 1.0], [-0.04, 1.0], [-0.06, 0.6], [-0.22, 0.72], [-0.3, 0.32], [-0.68, 0.5],
      [-0.52, 0.16], [-0.96, -0.06], [-0.58, -0.14], [-0.78, -0.5], [-0.36, -0.38],
      [-0.42, -0.78], [-0.16, -0.55],
    ]
    ctx.beginPath(); pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x * s, y * s); else ctx.lineTo(x * s, y * s) }); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(120,86,24,0.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(0, s * 0.95); ctx.lineTo(0, -s * 0.72)
    ctx.moveTo(0, s * 0.25); ctx.lineTo(-s * 0.42, -s * 0.2)
    ctx.moveTo(0, s * 0.25); ctx.lineTo(s * 0.42, -s * 0.2); ctx.stroke()
    ctx.restore()
  }
  ctx.save(); ctx.shadowColor = 'rgba(40,24,4,0.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10
  leaf(cx, cy + 6, 262, '#f9e0a6'); ctx.restore()
  arcText(ctx, cx, cy, 'CANADA · FINE GOLD 9999', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 44, 'rgba(62,40,6,0.85)')
  arcText(ctx, cx, cy, '1 OZ OR PUR', R * 0.8, Math.PI * 0.16, Math.PI * 0.84, true, 40, 'rgba(62,40,6,0.85)', 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  AMERICAN EAGLE
 * ------------------------------------------------------------------ */
export function eagleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#f6cd70', '#d5a646', '#c1913b', '#ab7f2b'], '#f1cb76', 'rgba(70,46,8,0.6)')
  ctx.save(); ctx.translate(cx, cy + 26); ctx.fillStyle = '#f9e1a8'
  for (const dir of [-1, 1]) {
    ctx.save(); ctx.scale(dir, 1)
    ctx.beginPath()
    ctx.moveTo(20, -30); ctx.quadraticCurveTo(150, -190, 330, -200)
    ctx.quadraticCurveTo(300, -140, 280, -100); ctx.quadraticCurveTo(250, -70, 250, -30)
    ctx.quadraticCurveTo(210, -50, 190, -16); ctx.quadraticCurveTo(150, -26, 130, 14)
    ctx.quadraticCurveTo(90, 0, 70, 40); ctx.quadraticCurveTo(50, 10, 26, 30)
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(120,84,22,0.45)'; ctx.lineWidth = 7; ctx.lineCap = 'round'
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(70 + k * 46, -10 - k * 26); ctx.lineTo(120 + k * 52, -112 - k * 22); ctx.stroke() }
    ctx.restore()
  }
  ctx.beginPath(); ctx.ellipse(0, 36, 62, 116, 0, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(-46, 120); ctx.lineTo(-78, 240); ctx.lineTo(0, 206); ctx.lineTo(78, 240); ctx.lineTo(46, 120); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.arc(0, -92, 54, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(36, -112); ctx.quadraticCurveTo(96, -98, 122, -60); ctx.quadraticCurveTo(80, -56, 40, -70); ctx.closePath(); ctx.fill()
  ctx.restore()
  arcText(ctx, cx, cy, 'UNITED STATES OF AMERICA', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 40, 'rgba(62,40,6,0.85)')
  arcText(ctx, cx, cy, 'E PLURIBUS UNUM · 1 OZ', R * 0.8, Math.PI * 0.1, Math.PI * 0.9, true, 36, 'rgba(62,40,6,0.85)', 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  BRITANNIA
 * ------------------------------------------------------------------ */
export function britanniaFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#f4c96d', '#d3a444', '#bf903a', '#aa7d29'], '#efc973', 'rgba(70,46,8,0.6)')
  ctx.save(); ctx.translate(cx, cy + 16); ctx.fillStyle = '#f9e0a6'
  ctx.beginPath(); ctx.moveTo(-150, -60); ctx.lineTo(-38, -60); ctx.lineTo(-38, 150); ctx.quadraticCurveTo(-94, 208, -150, 150); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(122,86,24,0.65)'; ctx.lineWidth = 10
  ctx.beginPath(); ctx.moveTo(-94, -60); ctx.lineTo(-94, 190); ctx.moveTo(-150, 40); ctx.lineTo(-38, 40); ctx.stroke()
  ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-150, -60); ctx.lineTo(-38, 150); ctx.moveTo(-38, -60); ctx.lineTo(-150, 150); ctx.stroke()
  ctx.beginPath(); ctx.ellipse(46, 46, 74, 136, -0.06, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(46, -106, 54, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(-8, -140); ctx.quadraticCurveTo(-14, -212, 66, -196); ctx.quadraticCurveTo(104, -150, 92, -122); ctx.closePath(); ctx.fill()
  ctx.fillRect(150, -190, 14, 420)
  ctx.beginPath(); ctx.moveTo(112, -196); ctx.lineTo(202, -196); ctx.lineTo(202, -160); ctx.lineTo(166, -160); ctx.lineTo(166, -206); ctx.lineTo(157, -230); ctx.lineTo(148, -206); ctx.lineTo(148, -160); ctx.lineTo(112, -160); ctx.closePath(); ctx.fill()
  ctx.restore()
  arcText(ctx, cx, cy, 'BRITANNIA · FINE GOLD', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 44, 'rgba(62,40,6,0.85)')
  arcText(ctx, cx, cy, '999.9 · 1 OZ · 2026', R * 0.8, Math.PI * 0.12, Math.PI * 0.88, true, 36, 'rgba(62,40,6,0.85)', 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  SILVER EAGLE (silver-plated face)
 * ------------------------------------------------------------------ */
export function silverEagleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const { cx, cy, R } = coinBase(ctx, S, ['#eef3f7', '#c2ccd6', '#aab5c0', '#9ca7b3'], '#eef3f7', 'rgba(40,50,60,0.55)')
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = '#5b6672'
  ctx.beginPath()
  ctx.moveTo(-190, 100); ctx.quadraticCurveTo(-20, 20, 130, 40); ctx.quadraticCurveTo(210, 46, 250, -10)
  ctx.quadraticCurveTo(256, 20, 200, 78); ctx.quadraticCurveTo(120, 130, 0, 126); ctx.quadraticCurveTo(-100, 126, -190, 140); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(250, -10); ctx.lineTo(318, 8); ctx.lineTo(258, 28); ctx.closePath(); ctx.fill()
  ctx.restore()
  arcText(ctx, cx, cy, 'AMERICAN SILVER EAGLE', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 42, 'rgba(40,50,60,0.8)')
  arcText(ctx, cx, cy, 'FINE SILVER · 1 OZ', R * 0.8, Math.PI * 0.12, Math.PI * 0.88, true, 38, 'rgba(40,50,60,0.8)', 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  BULLION BAR face
 * ------------------------------------------------------------------ */
export function barFaceTexture(opts: { brand: string; weight: string; fineness: string; serial: string; metal?: 'gold' | 'silver' | 'platinum' }): THREE.CanvasTexture {
  const W = 1024, H = 576, c = canvas(W, H), ctx = c.getContext('2d')!
  const m = opts.metal ?? 'gold'
  const col = m === 'gold'
    ? { base: '#c99c3e', hi: '#f2cf7c', ink: 'rgba(74,48,8,0.9)' }
    : m === 'silver'
      ? { base: '#b9c3ce', hi: '#f1f5f9', ink: 'rgba(42,52,62,0.9)' }
      : { base: '#9aa6b2', hi: '#dfe7ee', ink: 'rgba(28,36,44,0.9)' }
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, col.hi); g.addColorStop(0.45, col.base); g.addColorStop(1, col.hi)
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 700; i++) {
    const y = Math.random() * H
    ctx.strokeStyle = `rgba(${m === 'gold' ? '255,232,170' : '255,255,255'},${0.03 + Math.random() * 0.06})`
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (Math.random() - 0.5) * 8); ctx.stroke()
  }
  ctx.strokeStyle = col.ink; ctx.lineWidth = 6; ctx.globalAlpha = 0.55; ctx.strokeRect(44, 44, W - 88, H - 88); ctx.globalAlpha = 1
  ctx.textAlign = 'center'; ctx.fillStyle = col.ink
  ctx.font = `700 94px ${FONT_DISPLAY}`; ctx.fillText(opts.brand, W / 2, 214)
  ctx.font = `700 42px ${FONT_UI}`; ctx.fillText(opts.fineness, W / 2, 290)
  ctx.font = `600 32px ${FONT_MONO}`; ctx.fillText(opts.serial, W / 2, 354)
  ctx.font = `800 78px ${FONT_MONO}`; ctx.fillText(opts.weight, W / 2, 476)
  ctx.save(); ctx.translate(W - 108, 108)
  ctx.strokeStyle = col.ink; ctx.lineWidth = 8; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(42, 30); ctx.lineTo(-42, 30); ctx.closePath(); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 4, 12, 0, Math.PI * 2); ctx.fillStyle = col.ink; ctx.fill()
  ctx.restore()
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  CARD FACES (1024 × 645)
 * ------------------------------------------------------------------ */
export type CardFaceOpts = {
  id: string
  brand: string
  name: string
  holder: string
  last4: string
  expiry: string
  /** 0..1 for the Flow card's colour intensity */
  usage?: number
  accent?: string
  /** optional skin body colour */
  body?: string
}

function hexToRgb(h: string): [number, number, number] {
  let s = (h || '#14171C').replace('#', '')
  if (s.length === 3) s = s.split('').map((c) => c + c).join('')
  const n = parseInt(s, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b)
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

function drawChip(ctx: CanvasRenderingContext2D, x: number, y: number, s = 1, col = '#d6d2c4') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  const w = 92, h = 68
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, col); g.addColorStop(0.5, '#b9b5a6'); g.addColorStop(1, '#efeade')
  ctx.fillStyle = g
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, 12); ctx.fill()
  ctx.strokeStyle = 'rgba(70,66,54,0.55)'; ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(0, h * 0.34); ctx.lineTo(w * 0.34, h * 0.34); ctx.lineTo(w * 0.34, 0)
  ctx.moveTo(w, h * 0.34); ctx.lineTo(w * 0.66, h * 0.34); ctx.lineTo(w * 0.66, 0)
  ctx.moveTo(0, h * 0.66); ctx.lineTo(w * 0.34, h * 0.66); ctx.lineTo(w * 0.34, h)
  ctx.moveTo(w, h * 0.66); ctx.lineTo(w * 0.66, h * 0.66); ctx.lineTo(w * 0.66, h)
  ctx.moveTo(w * 0.34, h * 0.34); ctx.lineTo(w * 0.66, h * 0.34); ctx.lineTo(w * 0.66, h * 0.66); ctx.lineTo(w * 0.34, h * 0.66); ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

export function cardFaceTexture(o: CardFaceOpts): THREE.CanvasTexture {
  const W = 1024, H = 645, c = canvas(W, H), ctx = c.getContext('2d')!
  const rnd = seeded(o.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 7))

  /* ---------- FLOW — colour response card (colour = usage) ---------- */
  if (o.id === 'flow') {
    const u = Math.max(0, Math.min(1, o.usage ?? 0)) * 0.7 + 0.32
    ctx.fillStyle = '#050807'; ctx.fillRect(0, 0, W, H)
    const orb = (x: number, y: number, rad: number, col: string, alpha: number) => {
      const g = ctx.createRadialGradient(x, y, rad * 0.05, x, y, rad)
      g.addColorStop(0, col); g.addColorStop(0.55, col); g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1
    }
    orb(W * 0.3, H * 0.72, 560, `rgba(168,255,74,${u})`, 1)
    orb(W * 0.42, H * 0.84, 420, `rgba(80,235,120,${u * 0.9})`, 1)
    orb(W * 0.88, H * 0.28, 480, `rgba(14,130,80,${0.45 + u * 0.5})`, 1)
    orb(W * 0.74, H * 0.52, 520, 'rgba(6,30,26,0.9)', 0.85)
    orb(W * 0.06, H * 0.1, 280, `rgba(190,255,120,${u * 0.4})`, 0.8)
    ctx.fillStyle = 'rgba(4,10,8,0.14)'; ctx.fillRect(0, 0, W, H)
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; ctx.fillRect(rnd() * W, rnd() * H, 2, 2) }
    ctx.strokeStyle = 'rgba(4,20,12,0.88)'; ctx.lineWidth = 9; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(92, 74, 30, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(80, 75); ctx.lineTo(90, 86); ctx.lineTo(106, 63); ctx.stroke()
    ctx.font = `700 42px ${FONT_MONO}`; ctx.fillStyle = 'rgba(4,20,12,0.9)'; ctx.textAlign = 'left'
    ctx.fillText(`•• ${o.last4}`, 62, H - 62)
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(4,20,12,0.88)'
    ctx.beginPath(); ctx.arc(W - 152, H - 76, 40, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.arc(W - 108, H - 76, 40, 0, Math.PI * 2); ctx.stroke()
    return tex(c)
  }

  /* ---------- NOIR — matte black metal ---------- */
  if (o.id === 'noir') {
    ctx.fillStyle = '#0a0b0d'; ctx.fillRect(0, 0, W, H)
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, 'rgba(255,255,255,0.17)'); g.addColorStop(0.32, 'rgba(255,255,255,0.02)')
    g.addColorStop(0.46, 'rgba(255,255,255,0.15)'); g.addColorStop(0.6, 'rgba(255,255,255,0.015)')
    g.addColorStop(0.8, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    ctx.save(); ctx.globalAlpha = 0.16; ctx.strokeStyle = '#e8edf5'; ctx.lineWidth = 90
    ctx.beginPath(); ctx.moveTo(-120, H * 0.9); ctx.quadraticCurveTo(W * 0.36, H * 0.1, W * 0.86, H * 0.62); ctx.stroke(); ctx.restore()
    ctx.save(); ctx.globalAlpha = 0.07; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 40
    ctx.beginPath(); ctx.moveTo(-120, H * 0.5); ctx.quadraticCurveTo(W * 0.42, H * -0.14, W * 0.98, H * 0.34); ctx.stroke(); ctx.restore()
    for (let i = 0; i < 1200; i++) { ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.03})`; ctx.fillRect(rnd() * W, rnd() * H, 1.5, 1.5) }
    ctx.fillStyle = '#f1f3f6'; ctx.textAlign = 'left'; ctx.font = `600 30px ${FONT_UI}`; ctx.fillText('M E T A M A R K', 58, 78)
    ctx.font = `700 74px ${FONT_DISPLAY}`; ctx.fillText('Noir', 58, H - 122)
    ctx.font = `600 32px ${FONT_MONO}`; ctx.fillStyle = 'rgba(241,243,246,0.86)'; ctx.fillText(`••••  ••••  ••••  ${o.last4}`, 58, H - 62)
    ctx.textAlign = 'right'; ctx.font = `600 26px ${FONT_UI}`; ctx.fillStyle = 'rgba(241,243,246,0.6)'
    ctx.fillText(o.holder.toUpperCase(), W - 58, H - 118); ctx.fillText(o.expiry, W - 58, H - 64)
    ctx.strokeStyle = 'rgba(241,243,246,0.82)'; ctx.lineWidth = 10; ctx.lineCap = 'round'
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(W - 118, 96, 18 + k * 20, -0.9, 0.9); ctx.stroke() }
    return tex(c)
  }

  /* ---------- WAVIX — ember gradient header, dark glass body ---------- */
  if (o.id === 'wavix') {
    const bg = ctx.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, '#FFB347'); bg.addColorStop(0.35, '#FF7A2F'); bg.addColorStop(0.62, '#C2441B'); bg.addColorStop(1, '#2A1008')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#141416'
    ctx.beginPath(); ctx.moveTo(-10, 178); ctx.quadraticCurveTo(W * 0.34, 100, W * 0.52, 220); ctx.quadraticCurveTo(W * 0.72, 350, W + 10, 250); ctx.lineTo(W + 10, H + 10); ctx.lineTo(-10, H + 10); ctx.closePath(); ctx.fill()
    const dg = ctx.createLinearGradient(0, 160, W, H)
    dg.addColorStop(0, 'rgba(255,138,48,0.20)'); dg.addColorStop(0.45, 'rgba(255,255,255,0.02)'); dg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = dg; ctx.fillRect(0, 100, W, H)
    ctx.save(); ctx.translate(W - 176, 236); ctx.rotate(-0.12); ctx.fillStyle = 'rgba(255,255,255,0.10)'
    for (let k = 0; k < 4; k++) {
      ctx.beginPath(); ctx.moveTo(-140, -70 + k * 36); ctx.lineTo(-10 + k * 10, -70 + k * 36); ctx.lineTo(-70 - k * 14, 76 + k * 36); ctx.lineTo(-200 - k * 20, 76 + k * 36); ctx.closePath(); ctx.fill()
    }
    ctx.restore()
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `700 34px ${FONT_UI}`; ctx.fillText('Wavix', 58, 84)
    ctx.font = `700 42px ${FONT_MONO}`; ctx.textAlign = 'right'; ctx.fillText(`•••• ${o.last4}`, W - 58, 92)
    ctx.textAlign = 'left'; ctx.font = `700 66px ${FONT_UI}`; ctx.fillStyle = '#F4F4F5'; ctx.fillText('WAVIX', W - 340, 270)
    drawChip(ctx, 66, H - 210, 1)
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 8; ctx.lineCap = 'round'
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(W - 132, H - 200, 12 + k * 16, -0.9, 0.9); ctx.stroke() }
    ctx.fillStyle = 'rgba(255,255,255,0.62)'; ctx.font = `600 28px ${FONT_UI}`; ctx.fillText(o.holder.toUpperCase(), 58, H - 60)
    return tex(c)
  }

  /* ---------- AURUM — brushed gold, chevron shield mark ---------- */
  if (o.id === 'aurum') {
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#F3D488'); g.addColorStop(0.3, '#D8AE54'); g.addColorStop(0.55, '#EBC878'); g.addColorStop(0.8, '#C6973C'); g.addColorStop(1, '#E4BE6C')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    for (let i = 0; i < 1400; i++) { const y = rnd() * H; ctx.strokeStyle = `rgba(255,244,205,${0.03 + rnd() * 0.08})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 6); ctx.stroke() }
    for (let i = 0; i < 1400; i++) { const y = rnd() * H; ctx.strokeStyle = `rgba(90,60,12,${0.02 + rnd() * 0.05})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 6); ctx.stroke() }
    const chev = (x: number, y: number, s: number, rot: number) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s)
      ctx.fillStyle = 'rgba(30,20,4,0.85)'
      ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(40, 26); ctx.lineTo(14, 26); ctx.lineTo(0, 2); ctx.lineTo(-14, 26); ctx.lineTo(-40, 26); ctx.closePath(); ctx.fill()
      ctx.restore()
    }
    chev(82, 78, 1.15, 0.5); chev(W - 92, H - 84, 1.5, 0.5)
    ctx.fillStyle = 'rgba(34,22,4,0.86)'; ctx.textAlign = 'left'; ctx.font = `700 62px ${FONT_DISPLAY}`; ctx.fillText('Aurum', 56, H - 128)
    ctx.font = `600 30px ${FONT_MONO}`; ctx.fillText(`••••  ${o.last4}`, 58, H - 66)
    ctx.textAlign = 'right'; ctx.font = `600 26px ${FONT_UI}`; ctx.fillStyle = 'rgba(34,22,4,0.66)'; ctx.fillText(o.holder.toUpperCase(), W - 56, 78)
    return tex(c)
  }

  /* ---------- ELITE — deep navy world elite ---------- */
  if (o.id === 'elite') {
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#141B33'); g.addColorStop(0.5, '#0C1224'); g.addColorStop(1, '#080C1A')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    ctx.save(); ctx.lineCap = 'round'
    for (let k = 0; k < 16; k++) {
      ctx.strokeStyle = `rgba(150,170,230,${0.05 + (k % 4) * 0.012})`; ctx.lineWidth = 26 - (k % 3) * 6
      ctx.beginPath(); ctx.arc(W + 120, H * 0.5, 190 + k * 52, Math.PI * 0.86, Math.PI * 1.08); ctx.stroke()
    }
    ctx.restore()
    ctx.fillStyle = '#E4EBFF'; ctx.textAlign = 'left'; ctx.font = `700 32px ${FONT_UI}`; ctx.fillText('MetaMark', 58, 78)
    ctx.font = `600 26px ${FONT_UI}`; ctx.fillStyle = 'rgba(228,235,255,0.66)'; ctx.fillText('world elite', 58, 116)
    ctx.fillStyle = '#F2F5FF'; ctx.font = `700 64px ${FONT_DISPLAY}`; ctx.fillText('Elite', 58, H - 122)
    ctx.fillStyle = 'rgba(228,235,255,0.88)'; ctx.font = `600 30px ${FONT_MONO}`; ctx.fillText(`••••  ${o.last4}`, 58, H - 62)
    ctx.save(); ctx.translate(W - 122, H - 108); ctx.fillStyle = '#DCE6FF'
    for (let k = 0; k < 5; k++) {
      ctx.save(); ctx.rotate((k - 2) * 0.5)
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(28, -36, 0, -78); ctx.quadraticCurveTo(-28, -36, 0, 0); ctx.fill(); ctx.restore()
    }
    ctx.restore()
    drawChip(ctx, W - 214, 78, 0.85, '#c9d3ee')
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(228,235,255,0.6)'; ctx.font = `600 26px ${FONT_UI}`; ctx.fillText(o.holder.toUpperCase(), W - 58, H - 58)
    return tex(c)
  }

  /* ---------- PORTO — iridescent holo with C-cube emblem ---------- */
  if (o.id === 'porto') {
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#F6D9A8'); g.addColorStop(0.22, '#F2B07A'); g.addColorStop(0.45, '#E99CC8'); g.addColorStop(0.62, '#B9A8F2'); g.addColorStop(0.8, '#8FD8E8'); g.addColorStop(1, '#F1C98A')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    const sg = ctx.createLinearGradient(W, 0, 0, H)
    sg.addColorStop(0, 'rgba(255,255,255,0.42)'); sg.addColorStop(0.3, 'rgba(255,255,255,0)'); sg.addColorStop(0.55, 'rgba(255,220,180,0.34)'); sg.addColorStop(0.8, 'rgba(160,210,255,0.25)'); sg.addColorStop(1, 'rgba(255,255,255,0.4)')
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H)
    ctx.save(); ctx.translate(W * 0.5, H * 0.5 - 10)
    ctx.lineWidth = 34; ctx.lineJoin = 'miter'; ctx.strokeStyle = 'rgba(255,252,246,0.92)'; ctx.shadowColor = 'rgba(120,70,30,0.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8
    ctx.beginPath(); ctx.moveTo(86, -72); ctx.lineTo(-56, -72); ctx.lineTo(-56, 72); ctx.lineTo(86, 72); ctx.stroke()
    ctx.shadowColor = 'transparent'; ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(120,70,30,0.5)'
    ctx.beginPath(); ctx.moveTo(-56, -72); ctx.lineTo(8, -28); ctx.lineTo(8, 28); ctx.lineTo(-56, 72); ctx.stroke()
    ctx.restore()
    ctx.fillStyle = 'rgba(86,46,18,0.86)'; ctx.textAlign = 'left'; ctx.font = `700 74px ${FONT_DISPLAY}`; ctx.fillText('Porto', 58, H - 122)
    ctx.font = `600 30px ${FONT_MONO}`; ctx.fillText(`••••  ${o.last4}`, 58, H - 62)
    ctx.textAlign = 'right'; ctx.font = `600 28px ${FONT_UI}`; ctx.fillStyle = 'rgba(86,46,18,0.72)'; ctx.fillText('HOLO · METAMARK', W - 58, 82); ctx.fillText(o.holder.toUpperCase(), W - 58, H - 62)
    return tex(c)
  }

  /* ---------- SKIN artwork (id starts with 'skin-') ---------- */
  const acc = o.accent ?? '#E8C57A'
  const bd = o.body ?? '#14171C'
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, bd); g.addColorStop(0.5, mix(bd, acc, 0.35)); g.addColorStop(1, mix(acc, '#000000', 0.55))
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  const orb = (x: number, y: number, rad: number, col: string, alpha: number) => {
    const rg = ctx.createRadialGradient(x, y, rad * 0.04, x, y, rad)
    rg.addColorStop(0, col); rg.addColorStop(0.6, col); rg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = alpha; ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1
  }
  orb(W * 0.8, H * 0.2, 460, acc, 0.7); orb(W * 0.18, H * 0.85, 420, acc, 0.4); orb(W * 0.42, H * 0.55, 300, '#ffffff', 0.12)
  const sh = ctx.createLinearGradient(0, H * 0.4, W, H * 0.62)
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.18)'); sh.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`; ctx.fillRect(rnd() * W, rnd() * H, 2, 2) }
  ctx.save(); ctx.translate(W * 0.5, H * 0.46)
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, 82, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 108, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(52, 0); ctx.lineTo(0, 52); ctx.lineTo(-52, 0); ctx.closePath(); ctx.fill()
  ctx.fillStyle = acc; ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(26, 0); ctx.lineTo(0, 26); ctx.lineTo(-26, 0); ctx.closePath(); ctx.fill()
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'left'; ctx.font = `700 30px ${FONT_UI}`; ctx.fillText('M E T A M A R K', 58, 78)
  ctx.font = `700 58px ${FONT_DISPLAY}`; ctx.fillText(o.name, 58, H - 118)
  ctx.font = `600 28px ${FONT_MONO}`; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(`SKIN · •••• ${o.last4}`, 58, H - 64)
  ctx.textAlign = 'right'; ctx.font = `600 26px ${FONT_UI}`; ctx.fillStyle = 'rgba(255,255,255,0.66)'; ctx.fillText('LIMITED DROP', W - 58, 80)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  CARD BACK
 * ------------------------------------------------------------------ */
export function cardBackTexture(accent = '#E8C57A'): THREE.CanvasTexture {
  const W = 1024, H = 645, c = canvas(W, H), ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#17181c'); g.addColorStop(0.5, '#0b0c0f'); g.addColorStop(1, '#14151a')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 900; i++) { const y = Math.random() * H; ctx.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.035})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke() }
  const sg = ctx.createLinearGradient(0, 104, 0, 210)
  sg.addColorStop(0, '#050506'); sg.addColorStop(0.5, '#1b1c20'); sg.addColorStop(1, '#050506')
  ctx.fillStyle = sg; ctx.fillRect(0, 104, W, 106)
  ctx.fillStyle = 'rgba(236,238,242,0.88)'; ctx.beginPath(); ctx.roundRect(64, 360, 560, 74, 10); ctx.fill()
  ctx.fillStyle = 'rgba(20,22,26,0.5)'; ctx.font = `italic 600 30px ${FONT_DISPLAY}`; ctx.fillText('MetaMark', 90, 408)
  ctx.save(); ctx.translate(W - 124, H - 118)
  ctx.strokeStyle = accent; ctx.lineWidth = 8; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(42, 30); ctx.lineTo(-42, 30); ctx.closePath(); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 4, 12, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill()
  ctx.restore()
  ctx.fillStyle = 'rgba(236,238,242,0.55)'; ctx.font = `600 24px ${FONT_MONO}`; ctx.textAlign = 'right'
  ctx.fillText('METAMARK · ISSUED IN VAULT', W - 64, H - 48)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  GEM COLOUR PRESETS
 * ------------------------------------------------------------------ */
export const GEM_COLORS: Record<string, { color: string; emissive: string; transmission: number; roughness: number }> = {
  jade: { color: '#20B978', emissive: '#0B3D28', transmission: 0.55, roughness: 0.12 },
  amber: { color: '#F5A623', emissive: '#5A2D00', transmission: 0.72, roughness: 0.08 },
  emerald: { color: '#0FA86C', emissive: '#063B26', transmission: 0.6, roughness: 0.08 },
  ruby: { color: '#E0244F', emissive: '#4A0615', transmission: 0.6, roughness: 0.08 },
  sapphire: { color: '#2F63E8', emissive: '#071844', transmission: 0.6, roughness: 0.08 },
  amethyst: { color: '#8C5BF2', emissive: '#25104D', transmission: 0.68, roughness: 0.08 },
  diamond: { color: '#EAF4FF', emissive: '#2A3A48', transmission: 0.92, roughness: 0.02 },
}
