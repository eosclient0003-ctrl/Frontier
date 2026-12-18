import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'

/* ------------------------------------------------------------------ *
 *  A stylised "voxel-hypercar" built from primitives. Its silhouette
 *  reads as a low supercar: wide wedge body, glass canopy, aero wing,
 *  glowing light bar, four alloys. Accent colour comes from the item.
 * ------------------------------------------------------------------ */
export function Car3D({ accent = '#E8C57A', body = '#14171C', glow = 1.4 }: { accent?: string; body?: string; glow?: number }) {
  const wheels = useMemo(() => ([[-0.78, 0.12, 0.62], [0.78, 0.12, 0.62], [-0.78, 0.12, -0.62], [0.78, 0.12, -0.62]]), [])
  const group = useRef<THREE.Group>(null)
  useFrame((state) => {
    if (!group.current) return
    group.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.35) * 0.32 + 0.5
  })
  const bodyMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: body, metalness: 0.85, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 }), [body])
  const accentMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: accent, metalness: 0.8, roughness: 0.22, clearcoat: 1, envMapIntensity: 1.5 }), [accent])
  const glassMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#0b1017', metalness: 0.2, roughness: 0.05, transmission: 0.4, transparent: true, opacity: 0.9, clearcoat: 1, envMapIntensity: 1.6 }), [])
  const tyreMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#0a0b0d', metalness: 0.1, roughness: 0.85 }), [])
  const rimMat = useMemo(() => new THREE.MeshStandardMaterial({ color: accent, metalness: 1, roughness: 0.2, envMapIntensity: 1.4 }), [accent])
  const lightMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: accent, emissiveIntensity: glow * 2.2, toneMapped: false }), [accent, glow])

  return (
    <group ref={group} position={[0, -0.05, 0]}>
      {/* lower chassis / wedge */}
      <RoundedBox args={[1.55, 0.3, 2.7]} radius={0.11} smoothness={4} position={[0, 0.38, 0]} material={bodyMat} />
      {/* upper nose wedge */}
      <RoundedBox args={[1.3, 0.16, 1.25]} radius={0.07} smoothness={4} position={[0, 0.55, 0.72]} rotation={[-0.08, 0, 0]} material={accentMat} />
      {/* canopy */}
      <RoundedBox args={[1.02, 0.34, 1.15]} radius={0.12} smoothness={5} position={[0, 0.74, -0.06]} material={glassMat} />
      {/* rear deck */}
      <RoundedBox args={[1.4, 0.2, 0.7]} radius={0.07} smoothness={4} position={[0, 0.62, -0.96]} material={bodyMat} />
      {/* wing */}
      <RoundedBox args={[1.62, 0.05, 0.3]} radius={0.024} smoothness={3} position={[0, 0.86, -1.16]} material={accentMat} />
      <mesh position={[-0.6, 0.74, -1.12]} material={bodyMat}><boxGeometry args={[0.05, 0.26, 0.12]} /></mesh>
      <mesh position={[0.6, 0.74, -1.12]} material={bodyMat}><boxGeometry args={[0.05, 0.26, 0.12]} /></mesh>
      {/* side skirts */}
      <mesh position={[-0.79, 0.24, 0]} material={accentMat}><boxGeometry args={[0.05, 0.08, 1.9]} /></mesh>
      <mesh position={[0.79, 0.24, 0]} material={accentMat}><boxGeometry args={[0.05, 0.08, 1.9]} /></mesh>
      {/* headlight bar */}
      <mesh position={[0, 0.5, 1.36]} material={lightMat}><boxGeometry args={[1.0, 0.05, 0.03]} /></mesh>
      {/* tail light bar */}
      <mesh position={[0, 0.66, -1.32]} material={lightMat}><boxGeometry args={[1.3, 0.045, 0.03]} /></mesh>
      {/* wheels */}
      {wheels.map(([x, y, z], i) => (
        <group key={i} position={[x, y + 0.06, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh material={tyreMat}><cylinderGeometry args={[0.24, 0.24, 0.17, 32]} /></mesh>
          <mesh position={[0, 0.02, 0]} material={rimMat}><cylinderGeometry args={[0.15, 0.15, 0.18, 24]} /></mesh>
        </group>
      ))}
    </group>
  )
}
