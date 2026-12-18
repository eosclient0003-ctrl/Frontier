import { useMemo } from 'react'
import * as THREE from 'three'
import { cardFaceTexture } from './materials'
import { CARD_W, CARD_H, CARD_D } from './Card3D'

/* A card-shaped skin preview: a beveled slab whose face texture is the
 * "skin" artwork (gradient wash + sigil), wrapped onto a metal card blank. */
export function Skin3D({ id, accent, body, name }: { id: string; accent: string; body: string; name: string }) {
  const tex = useMemo(() => cardFaceTexture({ id: 'skin-' + id, brand: 'MetaMark', name, holder: 'PLAYER ONE', last4: '3040', expiry: '12/28', accent }), [id, accent, name])
  const geo = useMemo(() => {
    const w = CARD_W, h = CARD_H, r = 0.15
    const s = new THREE.Shape()
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2)
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r)
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2)
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r)
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
    const depth = CARD_D - 2 * 0.012
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSegments: 4, bevelSize: 0.013, bevelThickness: 0.012, curveSegments: 12, steps: 1 })
    g.translate(0, 0, -depth / 2)
    g.computeVertexNormals()
    return g
  }, [])
  const sideMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: body, metalness: 0.9, roughness: 0.3, clearcoat: 0.8, envMapIntensity: 1.2 }), [body])
  return (
    <group>
      <mesh geometry={geo} material={sideMat} />
      <mesh position={[0, 0, CARD_D / 2 + 0.0012]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshBasicMaterial map={tex} />
      </mesh>
      <mesh position={[0, 0, CARD_D / 2 + 0.0022]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshPhysicalMaterial color="#ffffff" transparent opacity={0.16} metalness={0.9} roughness={0.16} clearcoat={1} clearcoatRoughness={0.04} envMapIntensity={1.3} iridescence={0.85} iridescenceIOR={1.5} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, -CARD_D / 2 - 0.0015]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[CARD_W - 0.015, CARD_H - 0.015]} />
        <meshBasicMaterial color={accent} />
      </mesh>
    </group>
  )
}
