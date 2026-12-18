import * as THREE from 'three'
import { useMemo } from 'react'

/* ------------------------------------------------------------------ *
 *  Canvas-built face textures.
 *  Each returns a THREE.CanvasTexture rendered at high resolution so
 *  text stays crisp on the 3D geometry.
 * ------------------------------------------------------------------ */

const FONT_UI = `'Inter Variable', 'Inter', system-ui, sans-serif`
const FONT_DISPLAY = `'Fraunces Variable', 'Fraunces', Georgia, serif`
const FONT_MONO = `'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace`

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}
function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 16
  t.needsUpdate = true
  return t
}

/* Stable per-pixel noise helper (deterministic so textures do not flicker) */
function seeded(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/* ------------------------------------------------------------------ *
 *  PIXEL COIN — 1024×1024 obverse
 *  Outer rim, pixel-mosaic ring, central P-cube emblem + “PIXEL COIN” legend.
 * ------------------------------------------------------------------ */
export function pixelCoinFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const rnd = seeded(11)

  /* base */
  const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R)
  bg.addColorStop(0, '#8a6420')
  bg.addColorStop(0.55, '#a87d2c')
  bg.addColorStop(0.86, '#c99a3e')
  bg.addColorStop(1, '#e4b355')
  ctx.fillStyle = bg
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()

  /* raised rim */
  ctx.lineWidth = 34; ctx.strokeStyle = '#e9c06a'
  ctx.beginPath(); ctx.arc(cx, cy, R - 34, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(60,38,8,0.65)'
  ctx.beginPath(); ctx.arc(cx, cy, R - 58, 0, Math.PI * 2); ctx.stroke()

  /* pixel mosaic band between rim and inner field */
  const bandR0 = R - 62, bandR1 = R - 168
  const cells = 44
  for (let iy = -cells / 2; iy < cells / 2; iy++) {
    for (let ix = -cells / 2; ix < cells / 2; ix++) {
      const px = ix + 0.5, py = iy + 0.5
      const rr = Math.hypot(px, py) / (cells / 2)
      const rp = rr * R
      if (rp < bandR0 && rp > bandR1) {
        const on = rnd() > 0.42
        const shade = 0.55 + rnd() * 0.35
        ctx.fillStyle = on ? `rgba(52,32,6,${0.45 + rnd() * 0.25})` : `rgba(255,226,150,${shade * 0.35})`
        const cell = (S / cells)
        ctx.fillRect(cx + ix * cell, cy + iy * cell, cell * 0.78, cell * 0.78)
      }
    }
  }

  /* inner field */
  const inner = ctx.createRadialGradient(cx, cy - R * 0.08, R * 0.02, cx, cy, R * 0.52)
  inner.addColorStop(0, '#b88f34')
  inner.addColorStop(0.7, '#9b7428')
  inner.addColorStop(1, '#7c5a1c')
  ctx.fillStyle = inner
  ctx.beginPath(); ctx.arc(cx, cy, R - 148, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(248,225,168,0.55)'
  ctx.beginPath(); ctx.arc(cx, cy, R - 148, 0, Math.PI * 2); ctx.stroke()

  /* emblem — the P-cube: a hexagonal pixel cube with a split face */
  const em = R * 0.30
  const P = (x: number, y: number): [number, number] => [cx + x * em, cy - 20 + y * em]
  const hex: [number, number][] = [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]]
  const drawPoly = (pts: [number, number][], fill: string) => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => { const [sx, sy] = P(x, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) })
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill()
  }
  const drawLine = (pts: [number, number][], col: string, w: number) => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => { const [sx, sy] = P(x, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) })
    ctx.closePath(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.stroke()
  }
  /* shadow */
  ctx.save(); ctx.shadowColor = 'rgba(30,18,2,0.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10
  drawPoly(hex, '#e8bd5f'); ctx.restore()
  /* lit faces */
  drawPoly([[0, -1], [0.87, -0.5], [0, 0], [-0.87, -0.5]], '#f6d886')      // top-left face
  drawPoly([[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1]], '#d7a94a')          // right face
  drawPoly([[-0.87, -0.5], [0, 0], [0, 1], [-0.87, 0.5]], '#c3943c')         // left face
  /* the P-shaped puzzle notch */
  drawPoly([[0.1, -0.62], [0.52, -0.4], [0.52, 0.14], [0.26, 0.0], [0.26, -0.22], [0.1, -0.3]], '#8a6420')
  drawPoly([[0.2, 0.02], [0.46, 0.16], [0.46, 0.3], [0.2, 0.16]], '#f6d886')
  /* crisp edges */
  drawLine(hex, 'rgba(255,236,180,0.85)', 5)
  drawLine([[0, -1], [0, 0]], 'rgba(255,236,180,0.6)', 3)
  drawLine([[-0.87, -0.5], [0, 0], [0.87, -0.5]], 'rgba(255,236,180,0.5)', 3)

  /* rim legend */
  const legend = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy)
    ctx.font = `${weight} ${size}px ${FONT_UI}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(255,232,170,0.92)'
    ctx.shadowColor = 'rgba(40,24,4,0.7)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / (n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2))
      ctx.translate(flip ? -radius : radius, 0)
      ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2)
      ctx.fillText(text[i], 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }
  legend('PIXEL COIN', R * 0.74, Math.PI * 1.12, Math.PI * 1.88, false, 46)
  legend('METAMARK', R * 0.74, Math.PI * 0.12, Math.PI * 0.48, true, 42, 700)
  legend('100 CORN UNITS', R * 0.74, Math.PI * 0.56, Math.PI * 0.94, true, 34, 700)

  /* year at the bottom */
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(0)
  ctx.font = `700 38px ${FONT_MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(255,232,170,0.9)'
  ctx.fillText('· 2026 ·', 0, R * 0.58)
  ctx.restore()

  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  Mint token faces (Gold / Silver / Platinum) — embossed emblem
 * ------------------------------------------------------------------ */
export function mintTokenFaceTexture(kind: 'mintGold' | 'mintSilver' | 'mintPlatinum'): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const metals: Record<string, { a: string; b: string; c: string; ink: string; hi: string }> = {
    mintGold: { a: '#a87c2c', b: '#d4a647', c: '#f0c973', ink: 'rgba(70,45,8,0.85)', hi: 'rgba(255,240,190,0.9)' },
    mintSilver: { a: '#6d7680', b: '#aeb8c2', c: '#e3eaf0', ink: 'rgba(40,48,58,0.85)', hi: 'rgba(255,255,255,0.9)' },
    mintPlatinum: { a: '#59636d', b: '#8e99a4', c: '#c9d2da', ink: 'rgba(24,30,38,0.85)', hi: 'rgba(240,248,255,0.9)' },
  }
  const m = metals[kind]
  const bg = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.25, R * 0.05, cx, cy, R)
  bg.addColorStop(0, m.c); bg.addColorStop(0.55, m.b); bg.addColorStop(1, m.a)
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()

  /* rim */
  ctx.lineWidth = 30; ctx.strokeStyle = m.c
  ctx.beginPath(); ctx.arc(cx, cy, R - 30, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 4; ctx.strokeStyle = m.ink
  ctx.beginPath(); ctx.arc(cx, cy, R - 56, 0, Math.PI * 2); ctx.stroke()

  /* guilloche rosette — 36 fine overlapping arcs */
  ctx.save(); ctx.translate(cx, cy)
  ctx.globalAlpha = 0.25
  ctx.strokeStyle = m.ink
  for (let i = 0; i < 36; i++) {
    ctx.save(); ctx.rotate((i / 36) * Math.PI * 2)
    ctx.beginPath(); ctx.ellipse(0, -R * 0.32, R * 0.14, R * 0.42, 0, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
  ctx.globalAlpha = 1

  /* central diamond-mint sigil */
  const sig = R * 0.3
  const drawTri = (s: number, fill: string | null, stroke: string | null, w = 6) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.92, cy + s * 0.72); ctx.lineTo(cx - s * 0.92, cy + s * 0.72); ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.stroke() }
  }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8
  drawTri(sig, m.c, null); ctx.restore()
  drawTri(sig, null, m.ink, 7)
  drawTri(sig * 0.56, null, m.ink, 6)
  ctx.beginPath(); ctx.arc(cx, cy + sig * 0.22, sig * 0.16, 0, Math.PI * 2); ctx.fillStyle = m.ink; ctx.fill()

  /* legends */
  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy)
    ctx.font = `${weight} ${size}px ${FONT_UI}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillStyle = m.ink
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2))
      ctx.translate(flip ? -radius : radius, 0)
      ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2)
      ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  const top = kind === 'mintGold' ? 'GOLD FINE MINT 999.9' : kind === 'mintSilver' ? 'SILVER MINT 999.0' : 'PLATINUM MINT 999.5'
  arc(top, R * 0.78, Math.PI * 1.16, Math.PI * 1.84, false, 44)
  arc('METAMARK · 2026', R * 0.78, Math.PI * 0.16, Math.PI * 0.84, true, 38, 700)
  /* unit line */
  ctx.font = `700 40px ${FONT_MONO}`; ctx.textAlign = 'center'; ctx.fillStyle = m.ink
  ctx.fillText(kind === 'mintGold' ? '1 g Au' : kind === 'mintSilver' ? '1 oz Ag' : '1 g Pt', cx, cy + R * 0.52)

  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  AZERGOLD 20g coin face — used for the 20g bullion coin
 * ------------------------------------------------------------------ */
export function azergoldFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R)
  bg.addColorStop(0, '#b98f33'); bg.addColorStop(0.55, '#a17a28'); bg.addColorStop(0.84, '#d2a344'); bg.addColorStop(1, '#ecc56b')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 36; ctx.strokeStyle = '#f0cb78'; ctx.beginPath(); ctx.arc(cx, cy, R - 36, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(72,46,8,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, R - 62, 0, Math.PI * 2); ctx.stroke()

  /* stylised AG monogram (two interlocking A / G strokes) */
  ctx.save(); ctx.translate(cx, cy - 38); ctx.strokeStyle = '#f7daa0'; ctx.lineWidth = 30; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'
  ctx.beginPath()
  ctx.moveTo(-110, 40); ctx.lineTo(-20, -80); ctx.lineTo(60, 40)
  ctx.moveTo(-76, 0); ctx.lineTo(20, 0)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(110, -60); ctx.lineTo(54, -40); ctx.lineTo(54, 38); ctx.lineTo(118, 38)
  ctx.moveTo(150, -2); ctx.lineTo(100, -2)
  ctx.stroke()
  ctx.restore()

  /* legends */
  ctx.textAlign = 'center'
  ctx.font = `800 54px ${FONT_DISPLAY}`; ctx.fillStyle = '#f8e1ae'
  ctx.fillText('AzerGold', cx, cy + 74)
  ctx.font = `600 30px ${FONT_MONO}`; ctx.fillStyle = 'rgba(248,225,174,0.9)'
  ctx.fillText('№ AG0001', cx, cy + 128)
  ctx.font = `600 38px ${FONT_UI}`; ctx.fillText('20g', cx, cy + 190)

  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 700) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(248,225,174,0.95)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('AZERBAIJAN FINE GOLD 999.9', R * 0.79, Math.PI * 1.08, Math.PI * 1.92, false, 44)
  arc('2025', R * 0.79, Math.PI * 0.44, Math.PI * 0.56, true, 44)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  Krugerrand — Springbok-inspired side (abstract)
 * ------------------------------------------------------------------ */
export function krugerrandFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.2, R * 0.03, cx, cy, R)
  bg.addColorStop(0, '#f1c465'); bg.addColorStop(0.55, '#cf9f3f'); bg.addColorStop(1, '#a67a27')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 38; ctx.strokeStyle = '#eec56f'; ctx.beginPath(); ctx.arc(cx, cy, R - 38, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(70,46,8,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, R - 66, 0, Math.PI * 2); ctx.stroke()

  /* abstract springbok silhouette in profile */
  ctx.save(); ctx.translate(cx, cy + 20); ctx.fillStyle = '#f8dda1'
  ctx.beginPath()
  ctx.moveTo(-210, 70)          // tail
  ctx.quadraticCurveTo(-160, 30, -120, 40)
  ctx.quadraticCurveTo(-20, -6, 60, 20)
  ctx.quadraticCurveTo(130, 40, 170, 6)
  ctx.quadraticCurveTo(210, -18, 236, -66)  // neck up
  ctx.quadraticCurveTo(250, -92, 268, -104) // head
  ctx.quadraticCurveTo(274, -86, 252, -66)
  ctx.quadraticCurveTo(220, -30, 196, 30)   // chest
  ctx.quadraticCurveTo(160, 92, 88, 92)
  ctx.quadraticCurveTo(20, 92, -50, 74)
  ctx.quadraticCurveTo(-140, 92, -210, 100)
  ctx.closePath(); ctx.fill()
  /* legs */
  const leg = (x: number, w: number, h: number) => { ctx.beginPath(); ctx.roundRect(x, 76, w, h, 10); ctx.fill() }
  leg(-124, 26, 118); leg(-190, 24, 108); leg(56, 26, 122); leg(112, 24, 110)
  /* horns — long, lyre-shaped */
  ctx.strokeStyle = '#f8dda1'; ctx.lineWidth = 15; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(258, -98); ctx.quadraticCurveTo(288, -146, 262, -196); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(246, -102); ctx.quadraticCurveTo(236, -150, 272, -188); ctx.stroke()
  ctx.restore()

  /* legends */
  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(62,40,6,0.85)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('SOUTH AFRICA · SUID-AFRIKA', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 42)
  arc('FINE GOLD 1 OZ 24K', R * 0.8, Math.PI * 0.1, Math.PI * 0.9, true, 40, 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  MAPLE LEAF
 * ------------------------------------------------------------------ */
export function mapleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.2, R * 0.03, cx, cy, R)
  bg.addColorStop(0, '#f4c96c'); bg.addColorStop(0.55, '#d4a444'); bg.addColorStop(1, '#ab7e2a')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 38; ctx.strokeStyle = '#f0c973'; ctx.beginPath(); ctx.arc(cx, cy, R - 38, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(70,46,8,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, R - 66, 0, Math.PI * 2); ctx.stroke()

  /* stylised 11-point maple leaf */
  const leaf = (cx0: number, cy0: number, s: number, rot: number, fill: string) => {
    ctx.save(); ctx.translate(cx0, cy0); ctx.rotate(rot); ctx.fillStyle = fill
    const pts: [number, number][] = [
      [0, -1.0], [0.16, -0.55], [0.42, -0.78], [0.36, -0.38], [0.78, -0.5], [0.58, -0.14],
      [0.96, -0.06], [0.52, 0.16], [0.68, 0.5], [0.3, 0.32], [0.22, 0.72], [0.06, 0.6],
      [0.04, 1.0], [-0.04, 1.0], [-0.06, 0.6], [-0.22, 0.72], [-0.3, 0.32], [-0.68, 0.5],
      [-0.52, 0.16], [-0.96, -0.06], [-0.58, -0.14], [-0.78, -0.5], [-0.36, -0.38],
      [-0.42, -0.78], [-0.16, -0.55],
    ]
    ctx.beginPath(); pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x * s, y * s); else ctx.lineTo(x * s, y * s) }); ctx.closePath(); ctx.fill()
    /* veins */
    ctx.strokeStyle = 'rgba(120,86,24,0.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(0, s * 0.95); ctx.lineTo(0, -s * 0.72); ctx.moveTo(0, s * 0.25); ctx.lineTo(-s * 0.42, -s * 0.2); ctx.moveTo(0, s * 0.25); ctx.lineTo(s * 0.42, -s * 0.2); ctx.stroke()
    ctx.restore()
  }
  ctx.save(); ctx.shadowColor = 'rgba(40,24,4,0.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10
  leaf(cx, cy + 10, 260, 0, '#f9e0a6'); ctx.restore()
  leaf(cx, cy + 10, 260, 0, '#f7d68e')

  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(62,40,6,0.85)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('CANADA · FINE GOLD 9999', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 44)
  arc('1 OZ OR PUR', R * 0.8, Math.PI * 0.16, Math.PI * 0.84, true, 40, 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  AMERICAN EAGLE — eagle silhouette
 * ------------------------------------------------------------------ */
export function eagleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.2, R * 0.03, cx, cy, R)
  bg.addColorStop(0, '#f6cd70'); bg.addColorStop(0.55, '#d5a646'); bg.addColorStop(1, '#ab7f2b')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 38; ctx.strokeStyle = '#f1cb76'; ctx.beginPath(); ctx.arc(cx, cy, R - 38, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(70,46,8,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, R - 66, 0, Math.PI * 2); ctx.stroke()

  /* eagle with spread wings */
  ctx.save(); ctx.translate(cx, cy + 26); ctx.fillStyle = '#f9e1a8'
  /* wings */
  for (const dir of [-1, 1]) {
    ctx.save(); ctx.scale(dir, 1)
    ctx.beginPath()
    ctx.moveTo(20, -30); ctx.quadraticCurveTo(150, -190, 330, -200)
    ctx.quadraticCurveTo(300, -140, 280, -100); ctx.quadraticCurveTo(250, -70, 250, -30)
    ctx.quadraticCurveTo(210, -50, 190, -16); ctx.quadraticCurveTo(150, -26, 130, 14)
    ctx.quadraticCurveTo(90, 0, 70, 40); ctx.quadraticCurveTo(50, 10, 26, 30)
    ctx.closePath(); ctx.fill()
    /* feather slashes */
    ctx.strokeStyle = 'rgba(120,84,22,0.45)'; ctx.lineWidth = 7; ctx.lineCap = 'round'
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(70 + k * 46, -10 - k * 26); ctx.lineTo(120 + k * 52, -112 - k * 22); ctx.stroke() }
    ctx.restore()
  }
  /* body + tail + head */
  ctx.beginPath(); ctx.ellipse(0, 36, 62, 116, 0, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(-46, 120); ctx.lineTo(-78, 240); ctx.lineTo(0, 206); ctx.lineTo(78, 240); ctx.lineTo(46, 120); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.arc(0, -92, 54, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(36, -112); ctx.quadraticCurveTo(96, -98, 122, -60); ctx.quadraticCurveTo(80, -56, 40, -70); ctx.closePath(); ctx.fill()
  ctx.restore()

  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(62,40,6,0.85)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('UNITED STATES OF AMERICA', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 40)
  arc('E PLURIBUS UNUM · 1 OZ', R * 0.8, Math.PI * 0.1, Math.PI * 0.9, true, 36, 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  BRITANNIA — helmeted figure, abstract
 * ------------------------------------------------------------------ */
export function britanniaFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.2, R * 0.03, cx, cy, R)
  bg.addColorStop(0, '#f4c96d'); bg.addColorStop(0.55, '#d3a444'); bg.addColorStop(1, '#aa7d29')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 38; ctx.strokeStyle = '#efc973'; ctx.beginPath(); ctx.arc(cx, cy, R - 38, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(70,46,8,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, R - 66, 0, Math.PI * 2); ctx.stroke()

  /* figure holding trident */
  ctx.save(); ctx.translate(cx, cy + 16); ctx.fillStyle = '#f9e0a6'
  /* shield */
  ctx.beginPath(); ctx.moveTo(-150, -60); ctx.lineTo(-38, -60); ctx.lineTo(-38, 150); ctx.quadraticCurveTo(-94, 208, -150, 150); ctx.closePath(); ctx.fill()
  /* union-jack cross on shield */
  ctx.strokeStyle = 'rgba(122,86,24,0.65)'; ctx.lineWidth = 10
  ctx.beginPath(); ctx.moveTo(-94, -60); ctx.lineTo(-94, 190); ctx.moveTo(-150, 40); ctx.lineTo(-38, 40); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-150, -60); ctx.lineTo(-38, 150); ctx.moveTo(-38, -60); ctx.lineTo(-150, 150); ctx.lineWidth = 7; ctx.stroke()
  /* body + head + helmet plume */
  ctx.beginPath(); ctx.ellipse(46, 46, 74, 136, -0.06, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(46, -106, 54, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(-8, -140); ctx.quadraticCurveTo(-14, -212, 66, -196); ctx.quadraticCurveTo(104, -150, 92, -122); ctx.closePath(); ctx.fill()
  /* trident */
  ctx.fillRect(150, -190, 14, 420)
  ctx.beginPath(); ctx.moveTo(112, -196); ctx.lineTo(202, -196); ctx.lineTo(202, -160); ctx.lineTo(166, -160); ctx.lineTo(166, -206); ctx.lineTo(157, -230); ctx.lineTo(148, -206); ctx.lineTo(148, -160); ctx.lineTo(112, -160); ctx.closePath(); ctx.fill()
  ctx.restore()

  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(62,40,6,0.85)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('BRITANNIA · FINE GOLD', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 44)
  arc('999.9 · 1 OZ · 2026', R * 0.8, Math.PI * 0.12, Math.PI * 0.88, true, 36, 700)
  return tex(c)
}

/* Silver-co image faces */
export function silverEagleFaceTexture(): THREE.CanvasTexture {
  const S = 1024, c = canvas(S, S), ctx = c.getContext('2d')!
  const cx = S / 2, cy = S / 2, R = S / 2
  const bg = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.2, R * 0.03, cx, cy, R)
  bg.addColorStop(0, '#eef3f7'); bg.addColorStop(0.55, '#c2ccd6'); bg.addColorStop(1, '#9ca7b3')
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 38; ctx.strokeStyle = '#eef3f7'; ctx.beginPath(); ctx.arc(cx, cy, R - 38, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(40,50,60,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, R - 66, 0, Math.PI * 2); ctx.stroke()
  ctx.save(); ctx.translate(cx, cy) 
  /* abstract star + walking-eagle silhouette */
  ctx.fillStyle = '#5b6672'
  ctx.beginPath()
  ctx.moveTo(-190, 100); ctx.quadraticCurveTo(-20, 20, 130, 40); ctx.quadraticCurveTo(210, 46, 250, -10)
  ctx.quadraticCurveTo(256, 20, 200, 78); ctx.quadraticCurveTo(120, 130, 0, 126); ctx.quadraticCurveTo(-100, 126, -190, 140); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(250, -10); ctx.lineTo(318, 8); ctx.lineTo(258, 28); ctx.closePath(); ctx.fill()
  ctx.restore()
  const arc = (text: string, radius: number, start: number, end: number, flip: boolean, size: number, weight = 800) => {
    ctx.save(); ctx.translate(cx, cy); ctx.font = `${weight} ${size}px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(40,50,60,0.8)'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n - 1))
      ctx.save(); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.translate(flip ? -radius : radius, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  arc('AMERICAN SILVER EAGLE', R * 0.8, Math.PI * 1.12, Math.PI * 1.88, false, 42)
  arc('FINE SILVER · 1 OZ', R * 0.8, Math.PI * 0.12, Math.PI * 0.88, true, 38, 700)
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  Gold bar face (stamped)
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
  /* fine brushing */
  for (let i = 0; i < 700; i++) {
    const y = Math.random() * H
    ctx.strokeStyle = `rgba(${m === 'gold' ? '255,232,170' : '255,255,255'},${0.03 + Math.random() * 0.06})`
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (Math.random() - 0.5) * 8); ctx.stroke()
  }
  /* inset frame */
  ctx.strokeStyle = col.ink; ctx.lineWidth = 6; ctx.globalAlpha = 0.55
  ctx.strokeRect(44, 44, W - 88, H - 88)
  ctx.globalAlpha = 1

  ctx.textAlign = 'center'
  ctx.fillStyle = col.ink
  ctx.font = `700 94px ${FONT_DISPLAY}`; ctx.fillText(opts.brand, W / 2, 212)
  ctx.font = `700 42px ${FONT_UI}`; ctx.fillText(opts.fineness, W / 2, 288)
  ctx.font = `600 32px ${FONT_MONO}`; ctx.fillText(opts.serial, W / 2, 352)
  /* weight plate */
  ctx.font = `800 78px ${FONT_MONO}`; ctx.fillText(opts.weight, W / 2, 474)
  /* mint-mark triangle */
  ctx.save(); ctx.translate(W - 108, 108)
  ctx.strokeStyle = col.ink; ctx.lineWidth = 8; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(42, 30); ctx.lineTo(-42, 30); ctx.closePath(); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 4, 12, 0, Math.PI * 2); ctx.fillStyle = col.ink; ctx.fill()
  ctx.restore()
  return tex(c)
}

/* ------------------------------------------------------------------ *
 *  CARD FACE — 1024×645 per card design
 * ------------------------------------------------------------------ */
export type CardFaceOpts = {
  id: string
  brand: string
  name: string
  holder: string
  last4: string
  expiry: string
  /** usage 0..1 for the Flow card's colour depth */
  usage?: number
  accent?: string
}
export function cardFaceTexture(o: CardFaceOpts): THREE.CanvasTexture {
  const W = 1024, H = 645, c = canvas(W, H), ctx = c.getContext('2d')!
  const rnd = seeded(o.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 7))
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
  }

  if (o.id === 'flow') {
    /* response-style gradient card: colour intensity = usage 0..1 */
    const u = Math.max(0, Math.min(1, o.usage ?? 0)) * 0.85 + 0.12
    ctx.fillStyle = '#050807'; ctx.fillRect(0, 0, W, H)
    /* two large soft orbs blended */
    const orb = (x: number, y: number, rad: number, col: string, alpha: number) => {
      const g = ctx.createRadialGradient(x, y, rad * 0.05, x, y, rad)
      g.addColorStop(0, col); g.addColorStop(0.55, col); g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1
    }
    orb(W * 0.28, H * 0.74, 520, `rgba(150,255,60,${u})`, 1)
    orb(W * 0.42, H * 0.84, 420, `rgba(80,235,120,${u * 0.9})`, 1)
    orb(W * 0.88, H * 0.28, 480, `rgba(14,130,80,${0.45 + u * 0.5})`, 1)
    orb(W * 0.74, H * 0.52, 520, `rgba(6,30,26,${0.9})`, 0.85)
    orb(W * 0.06, H * 0.1, 280, `rgba(190,255,120,${u * 0.4})`, 0.8)
    ctx.fillStyle = 'rgba(4,10,8,0.28)'; ctx.fillRect(0, 0, W, H)
    /* noise speckle */
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; ctx.fillRect(rnd() * W, rnd() * H, 2, 2) }
    /* top-left check glyph */
    ctx.strokeStyle = 'rgba(4,20,12,0.88)'; ctx.lineWidth = 9; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(92, 74, 30, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(80, 75); ctx.lineTo(90, 86); ctx.lineTo(106, 63); ctx.stroke()
    /* masked number */
    ctx.font = `700 42px ${FONT_MONO}`; ctx.fillStyle = 'rgba(4,20,12,0.9)'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
    ctx.fillText(`•• ${o.last4}`, 62, H - 62)
    /* two interlocking rings, bottom right */
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(4,20,12,0.88)'
    ctx.beginPath(); ctx.arc(W - 152, H - 76, 40, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.arc(W - 108, H - 76, 40, 0, Math.PI * 2); ctx.stroke()
    return tex(c)
  }

  if (o.id === 'noir') {
    /* matte black metal with diagonal light sweep */
    ctx.fillStyle = '#0a0b0d'; ctx.fillRect(0, 0, W, H)
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, 'rgba(255,255,255,0.17)'); g.addColorStop(0.32, 'rgba(255,255,255,0.02)')
    g.addColorStop(0.46, 'rgba(255,255,255,0.15)'); g.addColorStop(0.6, 'rgba(255,255,255,0.015)')
    g.addColorStop(0.8, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    /* broad curved bands like the reference */
    ctx.save(); ctx.globalAlpha = 0.16; ctx.strokeStyle = '#e8edf5'; ctx.lineWidth = 90
    ctx.beginPath(); ctx.moveTo(-120, H * 0.9); ctx.quadraticCurveTo(W * 0.36, H * 0.1, W * 0.86, H * 0.62); ctx.stroke()
    ctx.restore()
    ctx.save(); ctx.globalAlpha = 0.07; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 40
    ctx.beginPath(); ctx.moveTo(-120, H * 0.5); ctx.quadraticCurveTo(W * 0.42, H * -0.14, W * 0.98, H * 0.34); ctx.stroke()
    ctx.restore()
    for (let i = 0; i < 1200; i++) { ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.03})`; ctx.fillRect(rnd() * W, rnd() * H, 1.5, 1.5) }
    ctx.fillStyle = '#f1f3f6'; ctx.textAlign = 'left'; ctx.font = `600 30px ${FONT_UI}`
    ctx.fillText('M E T A M A R K', 58, 78)
    ctx.font = `700 74px ${FONT_DISPLAY}`; ctx.fillText('Noir', 58, H - 122)
    ctx.font = `600 32px ${FONT_MONO}`; ctx.fillStyle = 'rgba(241,243,246,0.86)'; ctx.fillText(`••••  ••••  ••••  ${o.last4}`, 58, H - 62)
    ctx.textAlign = 'right'; ctx.font = `600 26px ${FONT_UI}`; ctx.fillStyle = 'rgba(241,243,246,0.6)'
    ctx.fillText(o.holder.toUpperCase(), W - 58, H - 118); ctx.fillText(o.expiry, W - 58, H - 64)
    /* NFC arc */
    ctx.strokeStyle = 'rgba(241,243,246,0.82)'; ctx.lineWidth = 10; ctx.lineCap = 'round'
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(W - 118, 96, 18 + k * 20, -0.9, 0.9); ctx.stroke() }
    return tex(c)
  }

  if (o.id === 'wavix') {
    /* bright sunrise header + charcoal sloped body */
    const bg = ctx.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, '#FFB347'); bg.addColorStop(0.35, '#FF7A2F'); bg.addColorStop(0.62, '#C2441B'); bg.addColorStop(1, '#2A1008')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
    /* dark sloped card body */
    ctx.fillStyle = '#141416'
    ctx.beginPath(); ctx.moveTo(-10, 178); ctx.quadraticCurveTo(W * 0.34, 100, W * 0.52, 220); ctx.quadraticCurveTo(W * 0.72, 350, W + 10, 250); ctx.lineTo(W + 10, H + 10); ctx.lineTo(-10, H + 10); ctx.closePath(); ctx.fill()
    const dg = ctx.createLinearGradient(0, 160, W, H)
    dg.addColorStop(0, 'rgba(255,138,48,0.20)'); dg.addColorStop(0.45, 'rgba(255,255,255,0.02)'); dg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = dg; ctx.fillRect(0, 100, W, H)
    /* wavy emblem on the dark body */
    ctx.save(); ctx.translate(W - 176, 236); ctx.rotate(-0.12)
    ctx.fillStyle = 'rgba(255,255,255,0.10)'
    for (let k = 0; k < 4; k++) {
      ctx.beginPath(); ctx.moveTo(-140, -70 + k * 36); ctx.lineTo(-10 + k * 10, -70 + k * 36); ctx.lineTo(-70 - k * 14, 76 + k * 36); ctx.lineTo(-200 - k * 20, 76 + k * 36); ctx.closePath(); ctx.fill()
    }
    ctx.restore()
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `700 34px ${FONT_UI}`; ctx.fillText('Wavix', 58, 84)
    ctx.font = `700 42px ${FONT_MONO}`; ctx.textAlign = 'right'; ctx.fillText(`•••• ${o.last4}`, W - 58, 92)
    ctx.textAlign = 'left'; ctx.font = `700 66px ${FONT_UI}`; ctx.fillStyle = '#F4F4F5'; ctx.fillText('WAVIX', W - 340, 270)
    /* chip */
    drawChip(ctx, 66, H - 210, 1)
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 8; ctx.lineCap = 'round'
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(W - 132, H - 200, 12 + k * 16, -0.9, 0.9); ctx.stroke() }
    ctx.fillStyle = 'rgba(255,255,255,0.62)'; ctx.font = `600 28px ${FONT_UI}`; ctx.fillText(o.holder.toUpperCase(), 58, H - 60)
    return tex(c)
  }

  if (o.id === 'aurum') {
    /* brushed gold with shield chevron, like the gold/black reference pair */
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#F3D488'); g.addColorStop(0.3, '#D8AE54'); g.addColorStop(0.55, '#EBC878'); g.addColorStop(0.8, '#C6973C'); g.addColorStop(1, '#E4BE6C')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    for (let i = 0; i < 1400; i++) { const y = rnd() * H; ctx.strokeStyle = `rgba(255,244,205,${0.03 + rnd() * 0.08})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 6); ctx.stroke() }
    for (let i = 0; i < 1400; i++) { const y = rnd() * H; ctx.strokeStyle = `rgba(90,60,12,${0.02 + rnd() * 0.05})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 6); ctx.stroke() }
    /* chevron mark, bottom-right + top-left */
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

  if (o.id === 'elite') {
    /* deep navy world elite */
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#141B33'); g.addColorStop(0.5, '#0C1224'); g.addColorStop(1, '#080C1A')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    /* concentric arcs motif */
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
    /* lotus-like sigil bottom-right */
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

  /* PORTO — iridescent holographic rose-gold with a C-shaped cube emblem */
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#F6D9A8'); g.addColorStop(0.22, '#F2B07A'); g.addColorStop(0.45, '#E99CC8'); g.addColorStop(0.62, '#B9A8F2'); g.addColorStop(0.8, '#8FD8E8'); g.addColorStop(1, '#F1C98A')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  /* moving rainbow sheen */
  const sg = ctx.createLinearGradient(W, 0, 0, H)
  sg.addColorStop(0, 'rgba(255,255,255,0.42)'); sg.addColorStop(0.3, 'rgba(255,255,255,0)'); sg.addColorStop(0.55, 'rgba(255,220,180,0.34)'); sg.addColorStop(0.8, 'rgba(160,210,255,0.25)'); sg.addColorStop(1, 'rgba(255,255,255,0.4)')
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H)
  /* central C-cube emblem */
  ctx.save(); ctx.translate(W * 0.5, H * 0.5 - 10)
  ctx.lineWidth = 34; ctx.lineJoin = 'miter'; ctx.strokeStyle = 'rgba(255,252,246,0.92)'; ctx.shadowColor = 'rgba(120,70,30,0.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8
  ctx.beginPath(); ctx.moveTo(86, -72); ctx.lineTo(-56, -72); ctx.lineTo(-56, 72); ctx.lineTo(86, 72); ctx.stroke()
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(120,70,30,0.5)'
  ctx.beginPath(); ctx.moveTo(-56, -72); ctx.lineTo(8, -28); ctx.lineTo(8, 28); ctx.lineTo(-56, 72); ctx.stroke()
  ctx.restore()
  ctx.fillStyle = 'rgba(86,46,18,0.86)'; ctx.textAlign = 'left'; ctx.font = `700 74px ${FONT_DISPLAY}`; ctx.fillText('Porto', 58, H - 122)
  ctx.font = `600 30px ${FONT_MONO}`; ctx.fillText(`••••  ${o.last4}`, 58, H - 62)
  ctx.textAlign = 'right'; ctx.font = `600 28px ${FONT_UI}`; ctx.fillStyle = 'rgba(86,46,18,0.72)'; ctx.fillText('HOLO · METAMARK', W - 58, 82)
  ctx.fillText(o.holder.toUpperCase(), W - 58, H - 62)
  return tex(c)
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

/* ------------------------------------------------------------------ *
 *  Card BACK — dark brushed metal with mint mark
 * ------------------------------------------------------------------ */
export function cardBackTexture(accent = '#E8C57A'): THREE.CanvasTexture {
  const W = 1024, H = 645, c = canvas(W, H), ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#17181c'); g.addColorStop(0.5, '#0b0c0f'); g.addColorStop(1, '#14151a')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 900; i++) { const y = Math.random() * H; ctx.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.035})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke() }
  /* magnetic stripe */
  const sg = ctx.createLinearGradient(0, 104, 0, 210)
  sg.addColorStop(0, '#050506'); sg.addColorStop(0.5, '#1b1c20'); sg.addColorStop(1, '#050506')
  ctx.fillStyle = sg; ctx.fillRect(0, 104, W, 106)
  /* signature strip */
  ctx.fillStyle = 'rgba(236,238,242,0.88)'; ctx.beginPath(); ctx.roundRect(64, 360, 560, 74, 10); ctx.fill()
  ctx.fillStyle = 'rgba(20,22,26,0.5)'; ctx.font = `italic 600 30px ${FONT_DISPLAY}`; ctx.fillText('MetaMark', 90, 408)
  /* mint mark */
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
 *  Vault backdrop / reflections are handled by lights + Environment.
 *  Update helper — re-draw a texture and flag it.
 * ------------------------------------------------------------------ */
export function refreshTexture(t: THREE.CanvasTexture, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = t.image as HTMLCanvasElement
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, c.width, c.height)
  draw(ctx, c.width, c.height)
  t.needsUpdate = true
}
