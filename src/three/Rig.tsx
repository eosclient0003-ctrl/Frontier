import { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Environment, Lightformer, ContactShadows, Float } from '@react-three/drei'

/* ------------------------------------------------------------------ *
 *  Rig — lighting, environment reflections, contact shadows.
 *  All reflections come from generated Lightformer shapes, no HDRs.
 * ------------------------------------------------------------------ */
export function Rig({ shadowY = -1.55, shadowScale = 9, accent = '#E8C57A' }: { shadowY?: number; shadowScale?: number; accent?: string }) {
  return (
    <>
      <ambientLight intensity={0.22} />
      <directionalLight position={[4, 7, 5]} intensity={1.15} color="#fff4dd" />
      <directionalLight position={[-5, 3, -4]} intensity={0.5} color="#9fb6ff" />
      <pointLight position={[0, 2.2, 3]} intensity={10} distance={12} color={accent} />

      <Environment resolution={256} frames={1} environmentIntensity={1.05}>
        {/* warm key softbox, top */}
        <Lightformer form="rect" intensity={4.2} color="#fff1d2" position={[0, 6, 1]} scale={[9, 4, 1]} target={[0, 0, 0]} />
        {/* cool rim from the right */}
        <Lightformer form="rect" intensity={2.2} color="#9db8ff" position={[7, 1.5, -1]} scale={[5, 6, 1]} target={[0, 0, 0]} />
        {/* gold bounce from the left */}
        <Lightformer form="rect" intensity={2.8} color="#ffcf85" position={[-7, 0.5, 2]} scale={[4, 7, 1]} target={[0, 0, 0]} />
        {/* top strip for metallic highlights */}
        <Lightformer form="ring" intensity={3.4} color="#ffffff" position={[0, 7, -4]} scale={6} target={[0, 0, 0]} />
        {/* floor bounce */}
        <Lightformer form="circle" intensity={0.9} color="#3a2f20" position={[0, -5, 0]} scale={12} rotation-x={Math.PI / 2} />
        {/* tight frontal strip that makes metal read as metal */}
        <Lightformer form="rect" intensity={4.0} color="#ffffff" position={[0, 1.4, 8]} scale={[10, 0.55, 1]} target={[0, 0, 0]} />
        {/* small accent */}
        <Lightformer form="circle" intensity={1.6} color={accent} position={[-3, 3, 4]} scale={1.4} />
      </Environment>

      <ContactShadows position={[0, shadowY, 0]} opacity={0.55} scale={shadowScale} blur={2.6} far={4.5} resolution={512} color="#000000" frames={1} />
    </>
  )
}

/** Slow idle rotation + gentle bob, shared by hero objects. */
export function Spin({
  children,
  speed = 0.32,
  bob = 0.06,
  baseTilt = [0, 0, 0] as [number, number, number],
  offset = 0,
  interactive = true,
}: {
  children: React.ReactNode
  speed?: number
  bob?: number
  baseTilt?: [number, number, number]
  offset?: number
  interactive?: boolean
}) {
  const ref = useRef<THREE.Group>(null)
  const drag = useRef({ active: false, x: 0, y: 0, yaw: 0, pitch: 0, vx: 0, vy: 0 })
  const t = useRef(offset)

  useFrame((state, dt) => {
    t.current += dt
    const g = ref.current
    if (!g) return
    if (interactive) {
      if (!drag.current.active) {
        /* ease back toward the idle yaw while still drifting slowly */
        drag.current.yaw += dt * speed
        drag.current.pitch += (0 - drag.current.pitch) * 0.04
        drag.current.vx *= 0.94
      } else {
        drag.current.yaw += drag.current.vx
        drag.current.pitch = THREE.MathUtils.clamp(drag.current.pitch + drag.current.vy, -0.7, 0.7)
        drag.current.vx *= 0.9
        drag.current.vy *= 0.9
      }
    } else {
      drag.current.yaw += dt * speed
    }
    g.rotation.y = drag.current.yaw
    g.rotation.x = baseTilt[0] + drag.current.pitch
    g.rotation.z = baseTilt[2]
    g.position.y = baseTilt[1] + Math.sin(t.current * 1.15) * bob
  })

  return (
    <group
      ref={ref}
      onPointerDown={(e) => {
        if (!interactive) return
        e.stopPropagation()
        drag.current.active = true
        drag.current.x = e.clientX
        drag.current.y = e.clientY
        drag.current.vx = 0
        drag.current.vy = 0
      }}
      onPointerMove={(e) => {
        if (!drag.current.active) return
        drag.current.vx = (e.clientX - drag.current.x) * 0.011
        drag.current.vy = (e.clientY - drag.current.y) * 0.006
        drag.current.x = e.clientX
        drag.current.y = e.clientY
      }}
      onPointerUp={() => { drag.current.active = false }}
      onPointerOut={() => { drag.current.active = false }}
    >
      {children}
    </group>
  )
}

/** A soft radial glow billboard behind the hero object. */
export function Glow({ color = '#E8C57A', opacity = 0.16, size = 7, position = [0, 0, -2.4] as [number, number, number] }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.42)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    return new THREE.CanvasTexture(c)
  }, [])
  return (
    <mesh position={position} scale={size}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={tex} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>
  )
}

/** Tiny floating dust motes for life. */
export function Motes({ count = 42, color = '#f2d18c', radius = 5 }: { count?: number; color?: string; radius?: number }) {
  const ref = useRef<THREE.Points>(null)
  const { positions, seeds } = useMemo(() => {
    const p = new Float32Array(count * 3)
    const s = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const r = radius * (0.35 + Math.random() * 0.65)
      const a = Math.random() * Math.PI * 2
      p[i * 3] = Math.cos(a) * r
      p[i * 3 + 1] = (Math.random() - 0.5) * 4.2
      p[i * 3 + 2] = Math.sin(a) * r * 0.6 - 1.5
      s[i] = Math.random() * 10
    }
    return { positions: p, seeds: s }
  }, [count, radius])
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return g
  }, [positions])
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime
    const arr = ref.current.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] += Math.sin(t * 0.5 + seeds[i]) * 0.0016
      arr[i * 3] += Math.cos(t * 0.3 + seeds[i]) * 0.0011
    }
    ref.current.geometry.attributes.position.needsUpdate = true
    ref.current.rotation.y = t * 0.02
  })
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.045} color={color} transparent opacity={0.55} sizeAttenuation depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

export function SafeSuspense({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return <Suspense fallback={fallback ?? null}>{children}</Suspense>
}

export { Float }
