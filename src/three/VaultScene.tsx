import { useMemo, useRef, useState, useEffect } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { Coin, Bar, Gem, useCoinFace, useBarFace, PixelCoin, VaultMesh } from './Bullion'
import { GEM_COLORS, pixelCoinFaceTexture } from './materials'
import { Glow, Spin } from './Rig'
import { BULLION_ITEMS, CORN_PER_PC, PC_USD, type VaultItem } from '../data/market'
import { useWallet } from '../store/wallet'
import type { StageMode } from './Stage3D'

/* ================================================================== *
 *  HOME — a halo of Pixel Coins around one floating hero coin
 * ================================================================== */
export function HomeHero() {
  return (
    <group position={[0, -0.05, 0]}>
      <Glow color="#F2B94B" opacity={0.22} size={9} position={[0, 0, -2.6]} />
      <Spin speed={0.3} bob={0.07} baseTilt={[0.12, 0, -0.06]}>
        <group scale={1.28} rotation={[0.18, 0, 0.06]}>
          <PixelCoin radius={1.05} thickness={0.2} />
        </group>
      </Spin>
      {/* satellite coins orbit */}
      <Orbiters />
    </group>
  )
}

function Orbiters() {
  const g = useRef<THREE.Group>(null)
  const faces = [
    useCoinFace('mintGold'),
    useCoinFace('mintSilver'),
    useCoinFace('gold-krugerrand'),
  ]
  useFrame((state, dt) => {
    if (!g.current) return
    g.current.rotation.y += dt * 0.12
    g.current.children.forEach((c, i) => {
      c.position.y = Math.sin(state.clock.elapsedTime * 0.8 + i * 2.1) * 0.14 + (i - 1) * 0.12
    })
  })
  return (
    <group ref={g}>
      {faces.map((f, i) => {
        const a = (i / 3) * Math.PI * 2 + 0.5
        const R = 2.15
        return (
          <group key={i} position={[Math.cos(a) * R, 0, Math.sin(a) * R * 0.55 - 0.4]} rotation={[0.1, 0.6 - a, 0.05]}>
            <group scale={0.42}>
              <Coin radius={0.72} thickness={0.13} face={f.face} back={f.back} color={i === 1 ? '#C6CFD9' : '#E4B450'} roughness={0.26} />
            </group>
          </group>
        )
      })}
    </group>
  )
}

/* ================================================================== *
 *  CARDS — the full subscription ladder as a 3D fan, active cards
 *          lifted forward. Clicking a card selects it.
 * ================================================================== */
import { Card3D, GhostCard, CARD_W } from './Card3D'
import { CARDS, cardDef, type CardId } from '../data/economy'
import { cardFaceTexture } from './materials'

export function CardsScene({ selected, onSelect }: { selected: CardId; onSelect: (id: CardId) => void }) {
  const cards = useWallet((s) => s.cards)
  const spent = useWallet((s) => s.cards.flow?.spentPc ?? 0)
  /* Flow usage metered so the card visibly deepens with spend */
  const usage = Math.min(1, spent / 60)

  const order: CardId[] = ['flow', 'noir', 'wavix', 'aurum', 'elite', 'porto']
  return (
    <group position={[0, 0.24, 0]}>
      <Glow color="#F2B94B" opacity={0.1} size={10} position={[0, 0, -3.4]} />
      {order.map((id, i) => {
        const total = order.length
        const idx = order.indexOf(selected) === -1 ? 0 : order.indexOf(selected)
        /* arc layout in screen-plane: selected card flies forward, others fan behind */
        const d = i - idx
        const ad = Math.abs(d)
        /* cover-flow: neighbours fan out to either side, far cards tuck behind */
        const x = Math.sign(d) * Math.min(2.9, 1.02 * Math.pow(ad, 0.7))
        const y = -ad * 0.1 + 0.02
        const z = -ad * 0.42
        const rotY = Math.sign(d) * Math.min(0.62, ad * 0.3)
        const rotZ = d * -0.03
        const active = !!cards[id]?.active
        return (
          <CarouselCard
            key={id}
            id={id}
            x={x} y={y} z={z} rotY={rotY} rotZ={rotZ}
            active={active}
            selected={i === idx}
            usage={id === 'flow' ? usage : 0}
            onClick={() => onSelect(id)}
          />
        )
      })}
    </group>
  )
}

function CarouselCard({
  id, x, y, z, rotY, rotZ, active, selected, usage, onClick,
}: {
  id: CardId; x: number; y: number; z: number; rotY: number; rotZ: number; active: boolean; selected: boolean; usage: number; onClick: () => void
}) {
  const g = useRef<THREE.Group>(null)
  const [hover, setHover] = useState(false)
  const pos = useMemo(() => new THREE.Vector3(x, y, z), [x, y, z])
  const rot = useMemo(() => new THREE.Euler(0.06, rotY, rotZ), [rotY, rotZ])
  const scale = selected ? 1.04 : 0.92
  const pop = useRef(0)
  useEffect(() => { pop.current = 1 }, [selected])

  useFrame((state, dt) => {
    const grp = g.current
    if (!grp) return
    const k = 1 - Math.pow(0.001, Math.min(dt, 0.05))
    grp.position.lerp(pos, k)
    grp.rotation.x += (rot.x - grp.rotation.x) * k
    grp.rotation.y += (rot.y - grp.rotation.y) * k
    grp.rotation.z += (rot.z - grp.rotation.z) * k
    const targetScale = (selected ? 1.06 : 0.9) * (hover ? 1.04 : 1)
    grp.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), k)
    /* gentle float, selected breathes more */
    grp.position.y += Math.sin(state.clock.elapsedTime * 1.2 + x) * (selected ? 0.0016 : 0.0008)
    grp.position.z += Math.sin(state.clock.elapsedTime * 0.9 + x) * 0.0006
  })

  return (
    <group
      ref={g}
      position={[x, y, z]}
      rotation={[0.06, rotY, rotZ]}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}
      scale={scale}
    >
      <group rotation={[0, 0, 0]}>
        <Card3D id={id} usage={usage} active={active} holder="PLAYER ONE" last4={id === 'flow' ? '8656' : id === 'noir' ? '0001' : id === 'wavix' ? '4784' : id === 'aurum' ? '3040' : id === 'elite' ? '7777' : '0007'} />
      </group>
      {/* halo under the selected card */}
      {selected && <SelectedHalo accent={cardDef(id).accent} />}
    </group>
  )
}

function SelectedHalo({ accent }: { accent: string }) {
  return (
    <mesh position={[0, -1.18, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.5, 0.42, 1]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color={accent} transparent opacity={0.28} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>
  )
}

function GhostIcon({ id }: { id: CardId }) {
  const def = cardDef(id)
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512; c.height = 320
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, 512, 320)
    return new THREE.CanvasTexture(c)
  }, [])
  void tex
  return (
    <group position={[0, 0, 0.035]}>
      <mesh>
        <ringGeometry args={[0.24, 0.3, 48]} />
        <meshBasicMaterial color={def.accent} transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

/* ================================================================== *
 *  VAULT — the hero object for whatever holding is selected:
 *          coins, bars, mint tokens or faceted gems. All real 3D.
 * ================================================================== */
export function VaultHero({ itemId }: { itemId: string }) {
  const item = BULLION_ITEMS.find((b) => b.id === itemId) ?? BULLION_ITEMS[0]
  const accent = item.kind === 'gem' ? (GEM_COLORS[item.gem ?? 'jade']?.color ?? '#2FBE7A') : item.metal === 'silver' ? '#C6CFD9' : item.metal === 'platinum' ? '#B6C0CA' : '#E9BA5C'
  return (
    <group position={[0, 0.05, 0]}>
      <Glow color={accent} opacity={0.18} size={8} position={[0, 0, -2.8]} />
      <Spin speed={item.kind === 'gem' ? 0.5 : 0.34} bob={0.07} baseTilt={item.kind === 'bar' ? [0.1, 0, -0.05] : [0.08, 0, 0]}>
        <group scale={item.kind === 'bar' ? 1.0 : item.kind === 'gem' ? 1.18 : 1.05}>
          {item.kind === 'gem' ? <GemItem item={item} /> : <VaultMesh itemId={item.id} />}
        </group>
      </Spin>
    </group>
  )
}

function GemItem({ item }: { item: VaultItem }) {
  const g = GEM_COLORS[item.gem ?? 'jade'] ?? GEM_COLORS.jade
  return (
    <group>
      <Gem color={g.color} emissive={g.emissive} radius={0.62} transmission={g.transmission} roughness={g.roughness} />
      {/* small metal base ring */}
      <mesh position={[0, -0.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.5, 0.03, 12, 64]} />
        <meshStandardMaterial color="#D2AE6A" metalness={1} roughness={0.22} envMapIntensity={1.4} />
      </mesh>
    </group>
  )
}

/* ================================================================== *
 *  VAULT GRID — a shelf of small 3D pieces for the holdings "shelves".
 *          Rendered as a row of mini coins/bars/gems in the list view.
 * ================================================================== */
export function VaultMini({ item, count = 1 }: { item: VaultItem; count?: number }) {
  const accent = item.kind === 'gem' ? (GEM_COLORS[item.gem ?? 'jade']?.color ?? '#2FBE7A') : item.metal === 'silver' ? '#C6CFD9' : item.metal === 'platinum' ? '#B6C0CA' : '#E9BA5C'
  const ref = useRef<THREE.Group>(null)
  useFrame((state) => {
    if (ref.current) ref.current.rotation.y = state.clock.elapsedTime * 0.55
  })
  return (
    <group>
      <Glow color={accent} opacity={0.14} size={4.2} position={[0, 0, -1.4]} />
      <group ref={ref}>
        {item.kind === 'gem' ? <Gem color={accent} emissive={GEM_COLORS[item.gem ?? 'jade']?.emissive ?? '#000'} radius={0.66} /> : <VaultMesh itemId={item.id} />}
      </group>
    </group>
  )
}

/* ================================================================== *
 *  STORE — 3D previews for the store item types
 * ================================================================== */
import { Car3D } from './Car3D'
import { Skin3D } from './Skin3D'
import { storeItem } from '../data/economy'

export function StoreHero({ itemId }: { itemId: string }) {
  const it = storeItem(itemId)
  return (
    <group position={[0, it.kind === 'vehicle' ? -0.42 : 0.04, 0]}>
      <Glow color={it.accent} opacity={0.16} size={it.kind === 'vehicle' ? 9 : 7} position={[0, 0, -2.8]} />
      {it.kind === 'vehicle' ? (
        <group scale={1.18}>
          <Car3D accent={it.accent} body={it.body} />
        </group>
      ) : (
        <Spin speed={0.42} bob={0.07} baseTilt={[0.1, 0, 0]}>
          <group scale={1.08} rotation={[0.05, -0.35, 0.02]}>
            <Skin3D id={it.id} accent={it.accent} body={it.body} name={it.name} />
          </group>
        </Spin>
      )}
    </group>
  )
}

/* ================================================================== *
 *  PLAY — Pixel Coin as the match entry stake
 * ================================================================== */
export function PlayHero({ tierIndex = 1 }: { tierIndex?: number }) {
  const scales = [0.86, 1.0, 1.14, 1.3]
  const s = scales[Math.min(3, Math.max(0, tierIndex))]
  return (
    <group position={[0, 0.12, 0]}>
      <Glow color="#F2B94B" opacity={0.2} size={9} position={[0, 0, -2.6]} />
      <Spin speed={0.28} bob={0.06} baseTilt={[0.16, 0, -0.08]}>
        <group scale={s} rotation={[0.2, 0, 0.05]}>
          <PixelCoin radius={1.0} thickness={0.18} />
        </group>
      </Spin>
    </group>
  )
}
