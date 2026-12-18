// Hand-drawn vector car art (side profiles) for the shop. Pure SVG — no bitmaps.

let uidCounter = 0

const BODIES = {
  // body outline, glass, detail lines — drawn on a 220×96 stage, wheels below
  kart: {
    wheels: [[52, 76, 17], [172, 76, 17]],
    body: 'M30,70 L38,58 L64,56 L74,44 L118,42 L128,54 L166,56 L196,60 L198,70 Z',
    glass: '',
    extra: [
      { d: 'M78,44 L84,28 L92,28 L88,44', fill: 'detail' },
      { d: 'M126,50 L150,50', stroke: 'detail' },
      { d: 'M40,62 L64,62', stroke: 'detail' },
    ],
  },
  buggy: {
    wheels: [[56, 72, 22], [170, 72, 22]],
    body: 'M34,66 L44,50 L70,46 L86,34 L140,34 L162,48 L194,54 L196,66 Z',
    glass: 'M92,38 L134,38 L152,50 L86,50 Z',
    extra: [
      { d: 'M70,46 L86,34 L140,34 L162,48', stroke: 'cage' },
      { d: 'M86,34 L86,50', stroke: 'cage' },
      { d: 'M44,50 L44,66', stroke: 'cage' },
    ],
  },
  sport: {
    wheels: [[58, 74, 19], [168, 74, 19]],
    body: 'M16,72 L22,60 Q34,54 56,52 L84,42 Q112,32 146,38 L176,52 Q202,56 206,66 L207,72 Z',
    glass: 'M92,44 L118,37 Q140,38 158,48 L100,52 Z',
    extra: [{ d: 'M16,68 L56,66 M180,64 L206,64', stroke: 'detail' }],
  },
  muscle: {
    wheels: [[54, 73, 20], [170, 73, 20]],
    body: 'M12,70 L16,56 Q30,48 62,46 L90,34 Q126,28 156,38 L188,50 Q206,54 208,64 L208,70 Z',
    glass: 'M96,38 L124,33 Q148,36 166,46 L104,50 Z',
    extra: [
      { d: 'M16,58 L62,54', stroke: 'detail' },
      { d: 'M12,64 L40,62', stroke: 'detail' },
    ],
  },
  street: {
    wheels: [[56, 74, 19], [170, 74, 19]],
    body: 'M14,72 L20,58 Q36,50 64,48 L90,36 Q122,30 152,40 L180,52 Q204,56 206,66 L206,72 Z',
    glass: 'M96,40 L122,35 Q146,38 164,49 L102,52 Z',
    extra: [
      { d: 'M176,44 L206,44 L206,50 L182,50 Z', fill: 'detail' },
      { d: 'M188,44 L188,56', stroke: 'detail' },
    ],
  },
  super: {
    wheels: [[56, 75, 19], [172, 75, 19]],
    body: 'M8,72 L18,58 Q40,48 74,46 L104,32 Q140,26 168,40 L194,52 Q210,58 210,68 L210,72 Z',
    glass: 'M108,36 L136,31 Q158,36 174,47 L112,50 Z',
    extra: [
      { d: 'M8,66 L44,62', stroke: 'detail' },
      { d: 'M186,56 L210,60', stroke: 'detail' },
    ],
  },
  gt: {
    wheels: [[58, 73, 20], [168, 73, 20]],
    body: 'M14,70 Q16,56 42,50 L82,40 Q120,30 158,40 L194,52 Q206,56 206,66 L206,70 Z',
    glass: 'M92,43 L118,36 Q148,38 170,50 L100,52 Z',
    extra: [{ d: 'M14,64 L46,60 M178,58 L204,60', stroke: 'detail' }],
  },
  hyper: {
    wheels: [[54, 75, 20], [174, 75, 20]],
    body: 'M6,73 L16,58 Q44,46 80,44 L110,30 Q148,26 176,42 L200,54 Q214,60 214,70 L214,73 Z',
    glass: 'M114,34 L142,30 Q164,36 180,48 L118,50 Z',
    extra: [
      { d: 'M184,36 L214,36 L214,43 L190,43 Z', fill: 'detail' },
      { d: 'M198,43 L198,56', stroke: 'detail' },
      { d: 'M6,68 L48,64', stroke: 'detail' },
    ],
  },
  legend: {
    wheels: [[56, 75, 20], [174, 75, 20]],
    body: 'M4,73 Q6,56 34,48 L84,36 Q126,24 166,38 L204,52 Q216,58 216,70 L216,73 Z',
    glass: 'M96,40 L126,32 Q158,34 182,49 L104,52 Z',
    extra: [
      { d: 'M4,66 L40,60', stroke: 'detail' },
      { d: 'M190,44 L216,44', stroke: 'detail' },
      { d: 'M120,26 L150,26', stroke: 'detail' },
    ],
  },
}

function wheelsSvg(wheels, rim = '#2a2e38') {
  return wheels.map(([x, y, r]) => `
    <circle cx="${x}" cy="${y}" r="${r}" fill="#0c0d11"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.58}" fill="${rim}"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.3}" fill="#111318"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.12}" fill="#4a5060"/>
  `).join('')
}

/** Returns an <svg> string for a car of the given type, painted with `body` color. */
export function carSvg(type, body = '#3ecf8e', accent = null) {
  const spec = BODIES[type] || BODIES.sport
  const id = `cg${++uidCounter}`
  const dark = shade(body, -38)
  const light = shade(body, 34)
  const acc = accent || shade(body, 60)

  const extras = (spec.extra || []).map((e) => {
    if (e.fill === 'detail') return `<path d="${e.d}" fill="${acc}" opacity="0.85"/>`
    const col = e.stroke === 'cage' ? '#c9cfdb' : acc
    return `<path d="${e.d}" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round" opacity="${e.stroke === 'cage' ? 0.9 : 0.75}"/>`
  }).join('')

  return `
  <svg viewBox="0 0 224 100" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${light}"/>
        <stop offset="0.45" stop-color="${body}"/>
        <stop offset="1" stop-color="${dark}"/>
      </linearGradient>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#cfe4ff" stop-opacity="0.95"/>
        <stop offset="1" stop-color="#5f7fae" stop-opacity="0.9"/>
      </linearGradient>
    </defs>
    <ellipse cx="112" cy="92" rx="96" ry="6" fill="rgba(0,0,0,0.35)"/>
    <path d="${spec.body}" fill="url(#${id})" stroke="${dark}" stroke-width="2"/>
    ${spec.glass ? `<path d="${spec.glass}" fill="url(#${id}g)"/>` : ''}
    ${extras}
    ${wheelsSvg(spec.wheels)}
    <circle cx="${spec.wheels[0][0]}" cy="${spec.wheels[0][1]}" r="3" fill="${acc}"/>
    <circle cx="${spec.wheels[1][0]}" cy="${spec.wheels[1][1]}" r="3" fill="${acc}"/>
  </svg>`
}

function shade(hex, amt) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16)
  const clamp = (v) => Math.max(0, Math.min(255, v))
  const r = clamp(((n >> 16) & 255) + amt)
  const g = clamp(((n >> 8) & 255) + amt)
  const b = clamp((n & 255) + amt)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}
