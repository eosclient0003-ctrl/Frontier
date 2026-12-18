// Canvas-generated textures for 3D cards, coins, bars and tokens.
// (No AI imagery — everything is drawn procedurally or from the provided photos.)
import * as THREE from 'three'

function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')]
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function spaced(ctx, text, x, y, spacing, align = 'left') {
  const chars = [...text]
  let total = 0
  for (const ch of chars) total += ctx.measureText(ch).width + spacing
  total -= spacing
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  for (const ch of chars) {
    ctx.fillText(ch, cx, y)
    cx += ctx.measureText(ch).width + spacing
  }
  return total
}

function toTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Maps ExtrudeGeometry lid UVs (shape-space x,y) onto 0..1. */
export function clampLidUV(tex, w, h) {
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.repeat.set(1 / w, 1 / h)
  tex.offset.set(0.5, 0.5)
  return tex
}

// ── Card faces ──────────────────────────────────────────────────────────────
export function cardFaceTexture(plan, balanceLabel = '') {
  const W = 1024, H = 646
  const [c, ctx] = makeCanvas(W, H)

  // base gradient
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#151a24')
  g.addColorStop(0.55, '#0d1017')
  g.addColorStop(1, '#0a0c12')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // accent glow
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.1, 20, W * 0.85, H * 0.1, W * 0.75)
  glow.addColorStop(0, hexA(plan.accent, 0.32))
  glow.addColorStop(1, hexA(plan.accent, 0))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  const glow2 = ctx.createRadialGradient(W * 0.08, H * 0.95, 10, W * 0.08, H * 0.95, W * 0.5)
  glow2.addColorStop(0, hexA(plan.accent2, 0.35))
  glow2.addColorStop(1, hexA(plan.accent2, 0))
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, W, H)

  // guilloche arcs
  ctx.save()
  ctx.globalAlpha = 0.1
  ctx.strokeStyle = plan.accent
  ctx.lineWidth = 1.4
  for (let i = 0; i < 9; i++) {
    ctx.beginPath()
    ctx.ellipse(W * 0.7, H * 0.5, 90 + i * 42, 60 + i * 30, i * 0.35, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // subtle diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, W, H)
  sheen.addColorStop(0.25, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.05)')
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, W, H)

  // brand
  ctx.fillStyle = '#f2f3f6'
  ctx.font = '700 44px -apple-system, Segoe UI, Roboto, sans-serif'
  spaced(ctx, 'FRONTIER', 60, 92, 10)

  // tier pill
  ctx.font = '700 26px -apple-system, Segoe UI, Roboto, sans-serif'
  const tw = ctx.measureText(plan.tier).width + 44
  ctx.fillStyle = hexA(plan.accent, 0.22)
  roundRect(ctx, W - 60 - tw, 52, tw, 48, 24)
  ctx.fill()
  ctx.strokeStyle = hexA(plan.accent, 0.6)
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = plan.accent
  spaced(ctx, plan.tier, W - 60 - tw / 2, 84, 2, 'center')

  // chip
  const cx = 64, cy = 190, cw = 96, ch = 74
  const chipG = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch)
  chipG.addColorStop(0, '#f7e3a1')
  chipG.addColorStop(0.5, '#d9b45c')
  chipG.addColorStop(1, '#a67c2a')
  ctx.fillStyle = chipG
  roundRect(ctx, cx, cy, cw, ch, 12)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.strokeStyle = 'rgba(60,40,10,0.55)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(cx + 34, cy + 4); ctx.lineTo(cx + 34, cy + ch - 4)
  ctx.moveTo(cx + 62, cy + 4); ctx.lineTo(cx + 62, cy + ch - 4)
  ctx.moveTo(cx + 4, cy + 26); ctx.lineTo(cx + cw - 4, cy + 26)
  ctx.moveTo(cx + 4, cy + 48); ctx.lineTo(cx + cw - 4, cy + 48)
  ctx.stroke()

  // contactless waves
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.arc(cx + cw + 44, cy + ch / 2, 14 + i * 16, -0.85, 0.85)
    ctx.stroke()
  }

  // number
  ctx.fillStyle = '#e8eaef'
  ctx.font = '600 46px ui-monospace, SFMono-Regular, Menlo, monospace'
  spaced(ctx, '4921 ••••  ••••  3040', 64, 402, 4)

  // holder / expiry
  ctx.font = '500 24px -apple-system, Segoe UI, Roboto, sans-serif'
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  spaced(ctx, 'VALID THRU  12/30', 64, 500, 3)
  spaced(ctx, 'FRONTIER PLAYER', 64, 560, 5)

  // network mark
  const mx = W - 130, my = H - 92
  ctx.globalAlpha = 0.9
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath(); ctx.arc(mx - 26, my, 40, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = hexA(plan.accent, 0.85)
  ctx.beginPath(); ctx.arc(mx + 26, my, 40, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = '#0b0d12'
  ctx.font = '800 26px -apple-system, Segoe UI, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('PX', mx, my + 9)
  ctx.textAlign = 'left'

  if (balanceLabel) {
    ctx.font = '600 24px -apple-system, Segoe UI, Roboto, sans-serif'
    ctx.fillStyle = hexA(plan.accent, 0.95)
    spaced(ctx, balanceLabel, W - 64, 180, 3, 'right')
  }

  return toTexture(c)
}

export function cardBackTexture(plan) {
  const W = 1024, H = 646
  const [c, ctx] = makeCanvas(W, H)
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#101319')
  g.addColorStop(1, '#0a0c11')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // magnetic stripe
  ctx.fillStyle = '#05060a'
  ctx.fillRect(0, 96, W, 116)
  const stripe = ctx.createLinearGradient(0, 96, 0, 212)
  stripe.addColorStop(0, 'rgba(255,255,255,0.06)')
  stripe.addColorStop(0.5, 'rgba(255,255,255,0.02)')
  stripe.addColorStop(1, 'rgba(255,255,255,0.05)')
  ctx.fillStyle = stripe
  ctx.fillRect(0, 96, W, 116)

  // signature panel
  ctx.fillStyle = '#e9e6dc'
  roundRect(ctx, 64, 268, 560, 74, 8)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.07)'
  for (let i = 0; i < 40; i++) ctx.fillRect(70 + i * 14, 272, 6, 66)
  ctx.fillStyle = '#222'
  ctx.font = 'italic 700 34px Georgia, serif'
  ctx.fillText('Frontier Player', 84, 320)
  ctx.fillStyle = '#fff'
  ctx.font = '700 28px -apple-system, sans-serif'
  ctx.fillRect(636, 268, 110, 74)
  ctx.fillStyle = '#111'
  ctx.fillText('CVV', 664, 316)

  // small print
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '400 20px -apple-system, Segoe UI, sans-serif'
  ctx.fillText('This card is issued for game purposes within Frontier.', 64, 420)
  ctx.fillText('Manage cards, limits and top-ups inside the wallet.', 64, 452)

  // watermark diamond
  ctx.save()
  ctx.globalAlpha = 0.08
  ctx.fillStyle = plan.accent
  ctx.translate(W - 190, H - 150)
  ctx.rotate(Math.PI / 4)
  ctx.fillRect(-90, -90, 180, 180)
  ctx.restore()

  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = '700 26px -apple-system, sans-serif'
  spaced(ctx, 'FRONTIER', 64, H - 56, 8)

  return toTexture(c)
}

// ── Coin face ───────────────────────────────────────────────────────────────
export function coinFaceTexture({ label = 'PXC', ring = 'FRONTIER MINT · PIXEL COIN', hue = '#e9b949' } = {}) {
  const S = 1024
  const [c, ctx] = makeCanvas(S, S)
  const cx = S / 2, cy = S / 2

  const g = ctx.createRadialGradient(cx - 140, cy - 170, 60, cx, cy, S * 0.55)
  g.addColorStop(0, '#fff3cf')
  g.addColorStop(0.35, hue)
  g.addColorStop(0.8, '#8a6420')
  g.addColorStop(1, '#6b4c16')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  // rim rings
  ctx.strokeStyle = 'rgba(80,55,10,0.7)'
  ctx.lineWidth = 14
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.46, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 5
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.415, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,240,200,0.5)'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.44, 0, Math.PI * 2); ctx.stroke()

  // ring text
  ctx.fillStyle = 'rgba(70,48,8,0.9)'
  ctx.font = '700 44px -apple-system, Segoe UI, sans-serif'
  const chars = [...ring]
  const step = (Math.PI * 1.35) / chars.length
  const start = -Math.PI * 0.92
  chars.forEach((ch, i) => {
    const a = start + i * step
    ctx.save()
    ctx.translate(cx + Math.cos(a) * S * 0.37, cy + Math.sin(a) * S * 0.37)
    ctx.rotate(a + Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  })

  // pixel diamond emblem
  ctx.save()
  ctx.translate(cx, cy - 30)
  const px = 30
  const diamond = [
    [0, -2], [1, -1], [2, 0], [1, 1], [0, 2], [-1, 1], [-2, 0], [-1, -1],
    [0, -1], [1, 0], [0, 1], [-1, 0],
  ]
  ctx.fillStyle = 'rgba(66,45,8,0.92)'
  for (const [ix, iy] of diamond) ctx.fillRect(ix * px - px / 2 + 4, iy * px - px / 2 + 4, px - 4, px - 4)
  ctx.fillStyle = 'rgba(255,244,214,0.95)'
  for (const [ix, iy] of diamond) ctx.fillRect(ix * px - px / 2, iy * px - px / 2, px - 5, px - 5)
  ctx.restore()

  // label
  ctx.fillStyle = 'rgba(66,45,8,0.95)'
  ctx.font = '800 110px -apple-system, Segoe UI, sans-serif'
  ctx.textAlign = 'center'
  spaced(ctx, label, cx + 4, cy + 190, 6, 'center')
  ctx.textAlign = 'left'

  // milled edge dots
  ctx.fillStyle = 'rgba(70,48,8,0.55)'
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * S * 0.487, cy + Math.sin(a) * S * 0.487, 5, 0, Math.PI * 2)
    ctx.fill()
  }

  return toTexture(c)
}

// ── Gold bar stamp ──────────────────────────────────────────────────────────
export function barTexture(mintShort, weightLabel) {
  const W = 1024, H = 512
  const [c, ctx] = makeCanvas(W, H)

  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#ffe9a8')
  g.addColorStop(0.3, '#f2c75f')
  g.addColorStop(0.6, '#e0ad3f')
  g.addColorStop(1, '#c08c28')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // brushed streaks
  ctx.globalAlpha = 0.16
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * H
    ctx.fillStyle = Math.random() > 0.5 ? '#fff' : '#7a5410'
    ctx.fillRect(0, y, W, 1 + Math.random() * 2)
  }
  ctx.globalAlpha = 1

  // engraved helper
  const engrave = (text, x, y, size, spacing = 4, align = 'center') => {
    ctx.font = `800 ${size}px -apple-system, Segoe UI, sans-serif`
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.textAlign = align
    spaced(ctx, text, x + 3, y + 3, spacing, align)
    ctx.fillStyle = 'rgba(96,66,12,0.92)'
    spaced(ctx, text, x, y, spacing, align)
    ctx.textAlign = 'left'
  }

  engrave(mintShort.toUpperCase(), W / 2, 110, 52, 8)
  engrave(weightLabel, W / 2, 268, 120, 4)
  engrave('FINE GOLD · 999.9', W / 2, 388, 40, 6)
  engrave('FRONTIER VAULT', 60, 470, 26, 4, 'left')

  // serial
  ctx.font = '600 26px ui-monospace, Menlo, monospace'
  ctx.fillStyle = 'rgba(96,66,12,0.8)'
  ctx.textAlign = 'right'
  ctx.fillText('No. FM' + String(Math.abs(hashStr(mintShort + weightLabel)) % 900000 + 100000), W - 50, 470)
  ctx.textAlign = 'left'

  return toTexture(c)
}

// ── Arcade token ────────────────────────────────────────────────────────────
export function tokenTexture() {
  const S = 512
  const [c, ctx] = makeCanvas(S, S)
  const cx = S / 2, cy = S / 2
  const g = ctx.createRadialGradient(cx - 80, cy - 90, 30, cx, cy, S * 0.55)
  g.addColorStop(0, '#f4f6fb')
  g.addColorStop(0.5, '#aab2c4')
  g.addColorStop(1, '#5d6474')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  ctx.strokeStyle = 'rgba(40,44,54,0.7)'
  ctx.lineWidth = 12
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.43, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 4
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.4, 0, Math.PI * 2); ctx.stroke()

  // hex emblem
  ctx.save()
  ctx.translate(cx, cy - 24)
  ctx.strokeStyle = 'rgba(36,40,50,0.9)'
  ctx.lineWidth = 22
  hexPath(ctx, 0, 0, 120)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 8
  hexPath(ctx, 0, 0, 120)
  ctx.stroke()
  ctx.restore()

  ctx.fillStyle = 'rgba(36,40,50,0.95)'
  ctx.font = '800 88px -apple-system, Segoe UI, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('ARC', cx, cy + 168)
  ctx.font = '700 30px -apple-system, sans-serif'
  ctx.fillStyle = 'rgba(36,40,50,0.7)'
  spaced(ctx, 'ARCADE TOKEN', cx, cy + 218, 6, 'center')
  ctx.textAlign = 'left'

  return toTexture(c)
}

function hexPath(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2
    const px = x + Math.cos(a) * r
    const py = y + Math.sin(a) * r
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)
  }
  ctx.closePath()
}

// ── Soft radial floor texture ───────────────────────────────────────────────
export function floorTexture() {
  const S = 512
  const [c, ctx] = makeCanvas(S, S)
  const g = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S / 2)
  g.addColorStop(0, '#1a1e29')
  g.addColorStop(0.6, '#10131a')
  g.addColorStop(1, '#07080c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return toTexture(c)
}

export function hexA(hex, a) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

function hashStr(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}
