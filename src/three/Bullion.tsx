import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import {
  pixelCoinFaceTexture, mintTokenFaceTexture, azergoldFaceTexture, krugerrandFaceTexture,
  mapleFaceTexture, eagleFaceTexture, britanniaFaceTexture, silverEagleFaceTexture,
  barFaceTexture,
} from './materials'

/* ------------------------------------------------------------------ *
 *  Milled-edge gear shape: alternating radius around the rim.
 * ------------------------------------------------------------------ */
function makeReededEdgeGeometry(radius: number, thickness: number, teeth = 120): THREE.BufferGeometry {
  /* Open-ended cylinder wall — the coin's faces are separate discs, so the
   * wall never has coplanar caps to z-fight with. Flat shading turns the
   * facets into a milled/reeded edge. */
  const segs = Math.max(48, Math.min(240, teeth))
  const geo = new THREE.CylinderGeometry(radius, radius, thickness, segs, 1, true)
  geo.rotateX(Math.PI / 2)
  return geo
}

/* ------------------------------------------------------------------ *
 *  COIN — double-sided, canvas-textured, reeded edge, proud rims.
 * ------------------------------------------------------------------ */
export function Coin({
  radius = 1,
  thickness = 0.16,
  face,
  back,
  color = '#E9BA5C',
  edgeColor,
  roughness = 0.26,
  reeded = true,
  envMapIntensity = 1.3,
}: {
  radius?: number
  thickness?: number
  face: THREE.Texture
  back?: THREE.Texture
  color?: string
  edgeColor?: string
  roughness?: number
  reeded?: boolean
  envMapIntensity?: number
}) {
  const edgeGeo = useMemo(() => (reeded ? makeReededEdgeGeometry(radius - 0.004, thickness, 118) : new THREE.CylinderGeometry(radius - 0.004, radius - 0.004, thickness, 96, 1, true)), [radius, thickness, reeded])
  const rimGeo = useMemo(() => new THREE.TorusGeometry(radius - 0.014, 0.021, 10, 96), [radius])
  const rimMat = useMemo(() => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: Math.max(0.1, roughness * 0.55), envMapIntensity: envMapIntensity * 1.2 }), [color, roughness, envMapIntensity])
  const faceMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: face, metalness: 0.35, roughness: Math.max(0.34, roughness), envMapIntensity: envMapIntensity * 0.9,
    emissive: new THREE.Color('#ffffff'), emissiveMap: face, emissiveIntensity: 0.5,
  }), [face, roughness, envMapIntensity])
  const backMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: back ?? face, metalness: 0.35, roughness: Math.max(0.34, roughness), envMapIntensity: envMapIntensity * 0.9,
    emissive: new THREE.Color('#ffffff'), emissiveMap: back ?? face, emissiveIntensity: 0.5,
  }), [back, face, roughness, envMapIntensity])

  return (
    <group>
      {/* milled edge ring */}
      <mesh geometry={edgeGeo}>
        <meshStandardMaterial color={edgeColor ?? color} metalness={1} roughness={Math.max(0.12, roughness * 0.7)} envMapIntensity={envMapIntensity} flatShading side={THREE.DoubleSide} />
      </mesh>
      {/* obverse */}
      <mesh position={[0, 0, thickness / 2]} material={faceMat}>
        <circleGeometry args={[radius - 0.018, 96]} />
      </mesh>
      {/* reverse */}
      <mesh position={[0, 0, -thickness / 2]} rotation={[0, Math.PI, 0]} material={backMat}>
        <circleGeometry args={[radius - 0.018, 96]} />
      </mesh>
      {/* proud rims */}
      <mesh geometry={rimGeo} position={[0, 0, thickness / 2 - 0.008]} material={rimMat} />
      <mesh geometry={rimGeo} position={[0, 0, -thickness / 2 + 0.008]} material={rimMat} />
    </group>
  )
}

/* ------------------------------------------------------------------ *
 *  BAR — rounded bullion bar with stamped plates on both large faces.
 * ------------------------------------------------------------------ */
export function Bar({
  w = 1.35,
  h = 0.78,
  d = 0.26,
  face,
  color = '#E7B655',
  roughness = 0.24,
  envMapIntensity = 1.25,
}: {
  w?: number
  h?: number
  d?: number
  face: THREE.Texture
  color?: string
  roughness?: number
  envMapIntensity?: number
}) {
  const bodyMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, envMapIntensity, clearcoat: 0.2, clearcoatRoughness: 0.35 }), [color, roughness, envMapIntensity])
  const plateMat = useMemo(() => new THREE.MeshStandardMaterial({ map: face, metalness: 0.35, roughness: Math.max(0.34, roughness), envMapIntensity: envMapIntensity * 0.9, emissive: new THREE.Color('#ffffff'), emissiveMap: face, emissiveIntensity: 0.5 }), [face, roughness, envMapIntensity])
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={Math.min(w, h, d) * 0.12} smoothness={4} material={bodyMat} />
      <mesh position={[0, 0, d / 2 + 0.0008]} material={plateMat}>
        <planeGeometry args={[w * 0.9, h * 0.86]} />
      </mesh>
      <mesh position={[0, 0, -d / 2 - 0.0008]} rotation={[0, Math.PI, 0]} material={plateMat}>
        <planeGeometry args={[w * 0.9, h * 0.86]} />
      </mesh>
    </group>
  )
}

/* ------------------------------------------------------------------ *
 *  Textures are created once and cached.
 * ------------------------------------------------------------------ */
const _cache: Record<string, THREE.Texture> = {}
function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  if (!_cache[key]) _cache[key] = make()
  return _cache[key] as T
}

export function useCoinFace(kind: string): { face: THREE.Texture; back?: THREE.Texture } {
  return useMemo(() => {
    switch (kind) {
      case 'pc': return { face: cached('pc-face', pixelCoinFaceTexture), back: cached('pc-face', pixelCoinFaceTexture) }
      case 'mintGold': return { face: cached('mintGold-face', () => mintTokenFaceTexture('mintGold')), back: cached('mintGold-face', () => mintTokenFaceTexture('mintGold')) }
      case 'mintSilver': return { face: cached('mintSilver-face', () => mintTokenFaceTexture('mintSilver')), back: cached('mintSilver-face', () => mintTokenFaceTexture('mintSilver')) }
      case 'mintPlatinum': return { face: cached('mintPlatinum-face', () => mintTokenFaceTexture('mintPlatinum')), back: cached('mintPlatinum-face', () => mintTokenFaceTexture('mintPlatinum')) }
      case 'gold-krugerrand': return { face: cached('kruger', krugerrandFaceTexture), back: cached('kruger', krugerrandFaceTexture) }
      case 'gold-maple': return { face: cached('maple', mapleFaceTexture), back: cached('maple', mapleFaceTexture) }
      case 'gold-eagle': return { face: cached('eagle', eagleFaceTexture), back: cached('eagle', eagleFaceTexture) }
      case 'gold-britannia': return { face: cached('brit', britanniaFaceTexture), back: cached('brit', britanniaFaceTexture) }
      case 'gold-azergold': return { face: cached('azergold', azergoldFaceTexture), back: cached('azergold', azergoldFaceTexture) }
      case 'silver-eagle': return { face: cached('silver-eagle', silverEagleFaceTexture), back: cached('silver-eagle', silverEagleFaceTexture) }
      case 'silver-maple': return { face: cached('silver-maple', silverEagleFaceTexture), back: cached('silver-maple', silverEagleFaceTexture) }
      default: return { face: cached('pc-face', pixelCoinFaceTexture), back: cached('pc-face', pixelCoinFaceTexture) }
    }
  }, [kind])
}

export function useBarFace(itemId: string): THREE.Texture {
  return useMemo(() => {
    switch (itemId) {
      case 'gold-bar-1g': return cached(itemId, () => barFaceTexture({ brand: 'VALCAMBI', weight: '1 g', fineness: '999.9 FINE GOLD', serial: '№ AG0001', metal: 'gold' }))
      case 'gold-bar-10g': return cached(itemId, () => barFaceTexture({ brand: 'PAMP SUISSE', weight: '10 g', fineness: '999.9 FINE GOLD', serial: '№ AG0010', metal: 'gold' }))
      case 'gold-bar-100g': return cached(itemId, () => barFaceTexture({ brand: 'VALCAMBI', weight: '100 g', fineness: '999.9 FINE GOLD', serial: '№ AG0100', metal: 'gold' }))
      case 'gold-bar-1kg': return cached(itemId, () => barFaceTexture({ brand: 'ARGOR-HERAEUS', weight: '1 kg', fineness: '999.9 FINE GOLD', serial: '№ AG1000', metal: 'gold' }))
      case 'silver-bar-1kg': return cached(itemId, () => barFaceTexture({ brand: 'ASAHI', weight: '1 kg', fineness: '999.0 FINE SILVER', serial: '№ AG2001', metal: 'silver' }))
      case 'silver-bar-100oz': return cached(itemId, () => barFaceTexture({ brand: 'ASAHI', weight: '100 oz', fineness: '999.0 FINE SILVER', serial: '№ AG2100', metal: 'silver' }))
      case 'platinum-bar-1oz': return cached(itemId, () => barFaceTexture({ brand: 'VALCAMBI', weight: '1 oz', fineness: '999.5 FINE PLATINUM', serial: '№ AG3001', metal: 'platinum' }))
      default: return cached('gold-bar-100g', () => barFaceTexture({ brand: 'VALCAMBI', weight: '100 g', fineness: '999.9 FINE GOLD', serial: '№ AG0100', metal: 'gold' }))
    }
  }, [itemId])
}

/* ------------------------------------------------------------------ *
 *  GEM — a faceted brilliant cut built by hand (table, crown, girdle,
 *  pavilion), flat-shaded so every facet catches its own highlight.
 * ------------------------------------------------------------------ */
function makeBrilliantGeometry(radius: number): THREE.BufferGeometry {
  const seg = 16
  const tableR = radius * 0.54
  const girdleR = radius
  const crownH = radius * 0.28
  const pavH = radius * 0.82
  const tableY = pavH + crownH
  const girthY = pavH
  const tipY = 0
  const verts: number[] = []
  const push = (x: number, y: number, z: number) => verts.push(x, y, z)
  const ring = (r: number, y: number, count: number, offset = 0) => {
    const pts: [number, number, number][] = []
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + offset
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r])
    }
    return pts
  }
  const table = ring(tableR, tableY, seg)
  const star = ring(girdleR * 0.8, tableY - crownH * 0.55, seg, Math.PI / seg)
  const girdle = ring(girdleR, girthY, seg)
  const girdleLow = ring(girdleR, girthY - radius * 0.06, seg)
  const tip: [number, number, number] = [0, tipY, 0]
  const i = (arr: [number, number, number][], idx: number) => arr[((idx % arr.length) + arr.length) % arr.length]
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    push(a[0], a[1], a[2]); push(b[0], b[1], b[2]); push(c[0], c[1], c[2])
  }
  /* table */
  for (let k = 0; k < seg; k++) tri([0, tableY, 0], i(table, k), i(table, k + 1))
  /* crown */
  for (let k = 0; k < seg; k++) {
    tri(i(table, k), i(star, k), i(table, k + 1))
    tri(i(star, k), i(star, k + 1), i(table, k + 1))
    tri(i(star, k), i(girdle, k), i(star, k + 1))
    tri(i(star, k + 1), i(girdle, k), i(girdle, k + 1))
  }
  /* girdle band */
  for (let k = 0; k < seg; k++) {
    tri(i(girdle, k), i(girdleLow, k), i(girdle, k + 1))
    tri(i(girdle, k + 1), i(girdleLow, k), i(girdleLow, k + 1))
  }
  /* pavilion */
  for (let k = 0; k < seg; k++) tri(i(girdleLow, k), tip, i(girdleLow, k + 1))
  /* bottom cap */
  for (let k = 0; k < seg; k++) tri(tip, i(girdleLow, k + 1), i(girdleLow, k))

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.computeVertexNormals()
  geo.center()
  return geo
}

const _gemGeoCache: Record<string, THREE.BufferGeometry> = {}
function gemGeometry(radius: number) {
  const key = radius.toFixed(3)
  if (!_gemGeoCache[key]) _gemGeoCache[key] = makeBrilliantGeometry(radius)
  return _gemGeoCache[key]
}

export function Gem({
  color = '#20B978',
  emissive = '#0B3D28',
  radius = 0.62,
  transmission = 0.55,
  roughness = 0.08,
}: {
  color?: string
  emissive?: string
  radius?: number
  transmission?: number
  roughness?: number
}) {
  const geo = useMemo(() => gemGeometry(radius), [radius])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color, emissive, emissiveIntensity: 0.3, metalness: 0.0, roughness, transmission,
    thickness: radius * 1.4, ior: 2.2, attenuationColor: new THREE.Color(color),
    attenuationDistance: radius * 1.6, clearcoat: 1, clearcoatRoughness: 0.02,
    specularIntensity: 1, envMapIntensity: 1.7, flatShading: true,
  }), [color, emissive, radius, roughness, transmission])
  return <mesh geometry={geo} material={mat} rotation={[0.22, 0.4, 0]} />
}

/* ------------------------------------------------------------------ *
 *  PIXEL COIN — the signature hero coin.
 * ------------------------------------------------------------------ */
export function PixelCoin({ radius = 1.1, thickness = 0.2 }: { radius?: number; thickness?: number }) {
  const { face } = useCoinFace('pc')
  return (
    <group>
      {/* outer raised border ring */}
      <mesh position={[0, 0, thickness / 2 - 0.005]}>
        <torusGeometry args={[radius - 0.03, 0.05, 14, 120]} />
        <meshStandardMaterial color="#F4CE7A" metalness={1} roughness={0.14} envMapIntensity={1.5} />
      </mesh>
      <mesh position={[0, 0, -thickness / 2 + 0.005]}>
        <torusGeometry args={[radius - 0.03, 0.05, 14, 120]} />
        <meshStandardMaterial color="#F4CE7A" metalness={1} roughness={0.14} envMapIntensity={1.5} />
      </mesh>
      <Coin radius={radius} thickness={thickness} face={face} back={face} color="#E9BA5C" roughness={0.24} envMapIntensity={1.35} />
    </group>
  )
}

/* ------------------------------------------------------------------ *
 *  Vault item → right mesh.
 * ------------------------------------------------------------------ */
export function VaultMesh({ itemId }: { itemId: string }) {
  const coin = useCoinFace(itemId)
  const barFace = useBarFace(itemId)

  switch (itemId) {
    case 'gold-krugerrand':
      return <Coin radius={1} thickness={0.14} face={coin.face} back={coin.back} color="#E5B14F" roughness={0.26} />
    case 'gold-maple':
      return <Coin radius={1} thickness={0.12} face={coin.face} back={coin.back} color="#EDBE60" roughness={0.22} />
    case 'gold-eagle':
      return <Coin radius={1} thickness={0.2} face={coin.face} back={coin.back} color="#E2AC49" roughness={0.28} />
    case 'gold-britannia':
      return <Coin radius={1} thickness={0.12} face={coin.face} back={coin.back} color="#ECBC5E" roughness={0.22} />
    case 'gold-azergold':
      return <Coin radius={1} thickness={0.17} face={coin.face} back={coin.back} color="#E7B450" roughness={0.24} />
    case 'silver-eagle':
      return <Coin radius={1} thickness={0.14} face={coin.face} back={coin.back} color="#C6CFD9" roughness={0.3} edgeColor="#aab4c0" />
    case 'silver-maple':
      return <Coin radius={1} thickness={0.12} face={coin.face} back={coin.back} color="#D4DCE5" roughness={0.24} edgeColor="#b4bdc8" />
    case 'gold-bar-1g':
      return <group scale={0.55}><Bar w={1.1} h={0.68} d={0.2} face={barFace} /></group>
    case 'gold-bar-10g':
      return <group scale={0.78}><Bar w={1.3} h={0.74} d={0.24} face={barFace} /></group>
    case 'gold-bar-100g':
      return <Bar w={1.55} h={0.88} d={0.3} face={barFace} />
    case 'gold-bar-1kg':
      return <group scale={1.18}><Bar w={1.62} h={0.92} d={0.36} face={barFace} /></group>
    case 'silver-bar-1kg':
      return <Bar w={1.5} h={0.86} d={0.3} face={barFace} color="#C3CDD8" roughness={0.3} />
    case 'silver-bar-100oz':
      return <group scale={1.26}><Bar w={1.7} h={0.94} d={0.34} face={barFace} color="#BFC9D4" roughness={0.34} /></group>
    case 'platinum-bar-1oz':
      return <Bar w={1.35} h={0.8} d={0.26} face={barFace} color="#AEB9C4" roughness={0.22} />
    case 'token-mint-gold':
      return <Coin radius={1} thickness={0.15} face={coin.face} back={coin.back} color="#E4B450" roughness={0.24} />
    case 'token-mint-jade':
      return <Coin radius={1} thickness={0.15} face={coin.face} back={coin.back} color="#3BAE7C" roughness={0.26} edgeColor="#2a8a60" />
    default:
      return <Coin radius={1} thickness={0.14} face={coin.face} back={coin.back} color="#E5B14F" roughness={0.26} />
  }
}

/* ------------------------------------------------------------------ *
 *  Slow idle helpers
 * ------------------------------------------------------------------ */
export function useSlowSpin(speed = 0.35, tiltX = 0, bobAmp = 0.05, bobSpeed = 1.1) {
  const ref = useRef<THREE.Group>(null)
  useFrame((state, dt) => {
    const g = ref.current
    if (!g) return
    g.rotation.y += dt * speed
    g.rotation.x = tiltX + Math.sin(state.clock.elapsedTime * 0.7) * 0.06
    g.position.y = Math.sin(state.clock.elapsedTime * bobSpeed) * bobAmp
  })
  return ref
}
