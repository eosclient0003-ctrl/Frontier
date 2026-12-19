import { useMemo, useRef, useState } from 'react'

export function PixelMark({ size = 34 }) {
  // Pixelated coin mark
  const px = ['00111100','01111110','11100111','11011011','11011011','11100111','01111110','00111100']
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" style={{ borderRadius: 7, display: 'block' }} aria-label="Pixel Coin">
      {px.flatMap((row, y) => [...row].map((c, x) => c === '1'
        ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#a3e635" />
        : <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#1b2410" />))}
    </svg>
  )
}

export function Sparkline({ data, w = 92, h = 34, color = '#34d399' }) {
  const pts = useMemo(() => {
    const min = Math.min(...data), max = Math.max(...data), r = max - min || 1
    return data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 4 - ((v - min) / r) * (h - 8)}`).join(' ')
  }, [data, w, h])
  return <svg width={w} height={h} className="spark"><polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
}

export function MainChart({ data }) {
  const ref = useRef(null)
  const [hover, setHover] = useState(null)
  const W = 920, H = 290, PAD = { l: 44, r: 12, t: 14, b: 34 }
  const { path, area, min, max } = useMemo(() => {
    const vals = data.map(d => d.value)
    const min = Math.floor(Math.min(...vals) / 5000) * 5000, max = Math.ceil(Math.max(...vals) / 5000) * 5000
    const X = i => PAD.l + (i / (data.length - 1)) * (W - PAD.l - PAD.r)
    const Y = v => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b)
    const path = data.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(d.value).toFixed(1)}`).join(' ')
    return { path, area: `${path} L${X(data.length - 1)},${H - PAD.b} L${PAD.l},${H - PAD.b} Z`, min, max, X, Y }
  }, [data])
  const X = i => PAD.l + (i / (data.length - 1)) * (W - PAD.l - PAD.r)
  const Y = v => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b)
  const grid = [0, .25, .5, .75, 1].map(f => min + (max - min) * f)
  const ticks = [0, .18, .38, .58, .78, 1].map(f => Math.round(f * (data.length - 1)))
  const onMove = e => {
    const r = ref.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((x - PAD.l) / (W - PAD.l - PAD.r)) * (data.length - 1))))
    setHover({ i, x: X(i), y: Y(data[i].value) })
  }
  return (
    <div className="chart-wrap">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block', cursor: 'crosshair' }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id="pfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fff" stopOpacity=".22" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
        {grid.map((g, i) => <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={Y(g)} y2={Y(g)} stroke="rgba(255,255,255,.055)" strokeDasharray={i ? '3 5' : ''} /><text x={PAD.l - 10} y={Y(g) + 4} textAnchor="end" fontSize="11" fill="#71717a">{g >= 1000 ? `${g / 1000}k` : g}</text></g>)}
        {ticks.map(i => <text key={i} x={X(i)} y={H - 10} textAnchor="middle" fontSize="11" fill={hover?.i === i ? '#fff' : '#71717a'} fontWeight={hover?.i === i ? 700 : 400}>{data[i].label}</text>)}
        <path d={area} fill="url(#pfill)" /><path d={path} fill="none" stroke="#e9e9ec" strokeWidth="1.7" />
        {hover && <g>
          <line x1={hover.x} x2={hover.x} y1={PAD.t} y2={H - PAD.b} stroke="rgba(255,255,255,.35)" />
          <circle cx={hover.x} cy={hover.y} r="9" fill="rgba(163,230,53,.25)" /><circle cx={hover.x} cy={hover.y} r="4.5" fill="#0b0b0c" stroke="#fff" strokeWidth="2.5" />
          <rect x={Math.min(Math.max(hover.x - 42, PAD.l), W - 92)} y={H - PAD.b + 2} width="84" height="24" rx="12" fill="#fff" /><text x={Math.min(Math.max(hover.x, PAD.l + 42), W - 54)} y={H - PAD.b + 18} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#111">{data[hover.i].label}</text>
        </g>}
      </svg>
      {hover && <div className="tooltip" style={{ position: 'absolute', left: `calc(${hover.x / W * 100}% + 14px)`, top: 24 }}>
        <div style={{ color: '#a1a1aa', marginBottom: 3 }}>{`Tue, ${data[hover.i].label}`}</div>
        <span style={{ color: '#a3e635', marginRight: 7 }}>●</span>Balance&nbsp; <b>PX {data[hover.i].value.toLocaleString()}</b>
      </div>}
    </div>
  )
}

export function RouteSpark({ seedOffset = 0, w = 250, h = 76 }) {
  // Mini "map route" like the fleet cards in screenshot 2
  const pts = useMemo(() => {
    const p = [[8, 10], [30, 34], [58, 62], [92, 62], [112, 38], [146, 38], [168, 58], [205, 20], [242, 20]]
    return p.map(([x, y], i) => [x, y + ((i * 7 + seedOffset * 13) % 9) - 4])
  }, [seedOffset])
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 76, display: 'block', marginTop: 12 }}>
      {Array.from({ length: 7 }, (_, i) => <line key={'v' + i} x1={i * 42} x2={i * 42 + 20} y1="0" y2={h} stroke="rgba(255,255,255,.045)" />)}
      {Array.from({ length: 4 }, (_, i) => <line key={'h' + i} y1={i * 26} y2={i * 26} x1="0" x2={w} stroke="rgba(255,255,255,.045)" />)}
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke="rgba(255,255,255,.65)" strokeWidth="1.4" />
      <circle cx={pts[0][0]} cy={pts[0][1]} r="8" fill="rgba(255,255,255,.18)" /><circle cx={pts[0][0]} cy={pts[0][1]} r="3.5" fill="#fff" />
    </svg>
  )
}
