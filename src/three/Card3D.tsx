import { useMemo } from 'react'
import * as THREE from 'three'
import { cardFaceTexture, cardBackTexture } from './materials'
import { cardDef, type CardId } from '../data/economy'

/* Card geometry shared across all cards (credit-card aspect, 85.6 × 53.98 mm) */
export const CARD_W = 2.4
export const CARD_H = CARD_W * (53.98 / 85.6)
export const CARD_D = 0.05

type CardLook = {
  edge: string
  edgeRoughness: number
  faceRoughness: number
  clearcoat: number
  env: number
  back: string
}

const LOOKS: Record<CardId, CardLook> = {
  flow: { edge: '#0B2A18', edgeRoughness: 0.5, faceRoughness: 0.34, clearcoat: 0.6, env: 0.9, back: '#3BE07C' },
  noir: { edge: '#3B3F46', edgeRoughness: 0.28, faceRoughness: 0.26, clearcoat: 0.75, env: 1.25, back: '#EDEFF2' },
  wavix: { edge: '#2A1510', edgeRoughness: 0.4, faceRoughness: 0.32, clearcoat: 0.65, env: 1.05, back: '#FF7A2F' },
  aurum: { edge: '#D9AE55', edgeRoughness: 0.2, faceRoughness: 0.24, clearcoat: 0.8, env: 1.4, back: '#E5B655' },
  elite: { edge: '#232B45', edgeRoughness: 0.22, faceRoughness: 0.26, clearcoat: 0.8, env: 1.3, back: '#8FA8FF' },
  porto: { edge: '#E4B98A', edgeRoughness: 0.16, faceRoughness: 0.14, clearcoat: 1, env: 1.55, back: '#F3B37A' },
}

export function Card3D({
  id,
  holder = 'PLAYER ONE',
  last4 = '3040',
  expiry = '12/28',
  usage = 0.2,
  active = true,
}: {
  id: CardId
  holder?: string
  last4?: string
  expiry?: string
  usage?: number
  active?: boolean
}) {
  const def = cardDef(id)
  const look = LOOKS[id]

  const faceTex = useMemo(() => cardFaceTexture({
    id, brand: def.brand, name: def.name, holder, last4, expiry, usage: Math.round(usage * 20) / 20,
  }), [id, def.brand, def.name, holder, last4, expiry, usage])
  const backTex = useMemo(() => cardBackTexture(look.back), [look.back])

  return (
    <group>
      {/* main body — extruded rounded rectangle gives real thickness + rounded edges */}
      <CardBody color={look.edge} roughness={look.edgeRoughness} env={look.env} />

      {/* front face — printed artwork (unlit so it always reads) + a clear metal glaze for sheen */}
      <mesh position={[0, 0, CARD_D / 2 + 0.0012]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshBasicMaterial map={faceTex} />
      </mesh>
      <mesh position={[0, 0, CARD_D / 2 + 0.0022]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.16}
          metalness={0.9}
          roughness={look.faceRoughness}
          clearcoat={look.clearcoat}
          clearcoatRoughness={0.06}
          envMapIntensity={look.env}
          iridescence={id === 'porto' ? 1 : 0}
          iridescenceIOR={1.6}
          iridescenceThicknessRange={[180, 620]}
          depthWrite={false}
        />
      </mesh>
      {/* back face */}
      <mesh position={[0, 0, -CARD_D / 2 - 0.0015]} rotation={[0, Math.PI, 0]} renderOrder={1}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshBasicMaterial map={backTex} />
      </mesh>
      {!active && (
        <mesh position={[0, 0, CARD_D / 2 + 0.003]}>
          <planeGeometry args={[CARD_W - 0.02, CARD_H - 0.02]} />
          <meshBasicMaterial color="#07090C" transparent opacity={0.0} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}

/* The card body as an extruded rounded rectangle (so corners are truly rounded 
 * in silhouette, not just texture). */
function CardBody({ color, roughness, env }: { color: string; roughness: number; env: number }) {
  const geo = useMemo(() => {
    const w = CARD_W, h = CARD_H, r = 0.15
    const s = new THREE.Shape()
    s.moveTo(-w / 2 + r, -h / 2)
    s.lineTo(w / 2 - r, -h / 2)
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
    s.lineTo(w / 2, h / 2 - r)
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
    s.lineTo(-w / 2 + r, h / 2)
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
    s.lineTo(-w / 2, -h / 2 + r)
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
    const depth = CARD_D - 2 * 0.012
    const g = new THREE.ExtrudeGeometry(s, {
      depth, bevelEnabled: true, bevelSegments: 4, bevelSize: 0.013, bevelThickness: 0.012, curveSegments: 12, steps: 1,
    })
    g.translate(0, 0, -depth / 2)
    g.computeVertexNormals()
    return g
  }, [])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color, metalness: 1, roughness, envMapIntensity: env, clearcoat: 0.5, clearcoatRoughness: 0.15,
  }), [color, roughness, env])
  return <mesh geometry={geo} material={mat} />
}

/* A blank, un-issued card silhouette shown when a card is not subscribed. */
export function GhostCard({ accent = '#8a97a8' }: { accent?: string }) {
  return (
    <group>
      <CardBody color="#14181e" roughness={0.5} env={0.6} />
      <mesh position={[0, 0, CARD_D / 2 + 0.0015]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshPhysicalMaterial color="#1b2129" metalness={0.3} roughness={0.5} transparent opacity={0.72} />
      </mesh>
      <mesh position={[0, 0, CARD_D / 2 + 0.003]}>
        <ringGeometry args={[0.26, 0.33, 64]} />
        <meshBasicMaterial color={accent} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}
