import { Suspense, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Rig } from './Rig'

/* ------------------------------------------------------------------ *
 *  Stage — the single persistent WebGL canvas behind every screen.
 *  Scenes swap in/out as children; lighting and environment persist.
 *
 *  Framing is aspect-aware: each mode declares the world-space box that
 *  must stay visible (fitW × fitH). The camera distance is derived from
 *  whichever of the two is tighter for the current viewport, so the hero
 *  reads the same on a phone, a tablet and a wide desktop.
 * ------------------------------------------------------------------ */

export type StageMode = 'home' | 'cards' | 'vault' | 'store' | 'play'

type Framing = {
  fitW: number
  fitH: number
  fov: number
  look: [number, number, number]
  lift: number
}

const FRAMING: Record<StageMode, Framing> = {
  home: { fitW: 5.9, fitH: 3.6, fov: 34, look: [0, 0.0, 0], lift: 0.3 },
  cards: { fitW: 7.0, fitH: 3.0, fov: 34, look: [0, -0.05, 0], lift: 0.14 },
  vault: { fitW: 3.5, fitH: 2.9, fov: 34, look: [0, 0.0, 0], lift: 0.26 },
  store: { fitW: 3.9, fitH: 3.0, fov: 34, look: [0, 0.1, 0], lift: 0.62 },
  play: { fitW: 4.3, fitH: 3.3, fov: 34, look: [0, 0.04, 0], lift: 0.5 },
}

function CameraRig({ mode }: { mode: StageMode }) {
  const { camera, size } = useThree()
  const curPos = useRef(new THREE.Vector3(0, 0.3, 8))
  const curLook = useRef(new THREE.Vector3(0, 0, 0))
  const wantPos = useRef(new THREE.Vector3(0, 0.3, 8))
  const wantLook = useRef(new THREE.Vector3(0, 0, 0))
  const first = useRef(true)

  const f = FRAMING[mode]
  const aspect = Math.max(0.45, size.width / Math.max(1, size.height))
  const half = Math.tan((f.fov * Math.PI) / 360)
  const dist = Math.max(f.fitH / (2 * half), f.fitW / (2 * half * aspect))
  wantPos.current.set(0, f.lift, dist)
  wantLook.current.set(f.look[0], f.look[1], f.look[2])

  if (first.current) {
    first.current = false
    curPos.current.copy(wantPos.current)
    curLook.current.copy(wantLook.current)
    camera.position.copy(curPos.current)
    camera.lookAt(curLook.current)
  }

  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.0006, Math.min(dt, 0.05))
    curPos.current.lerp(wantPos.current, k)
    curLook.current.lerp(wantLook.current, k)
    camera.position.copy(curPos.current)
    camera.lookAt(curLook.current)
  })
  return null
}

/** Gentle pointer parallax: the whole hero leans toward the cursor. */
function Parallax({ children, amount = 0.09 }: { children: ReactNode; amount?: number }) {
  const ref = useRef<THREE.Group>(null)
  useFrame((state, dt) => {
    const g = ref.current
    if (!g) return
    const k = 1 - Math.pow(0.002, Math.min(dt, 0.05))
    g.rotation.y += (state.pointer.x * amount - g.rotation.y) * k
    g.rotation.x += (-state.pointer.y * amount * 0.6 - g.rotation.x) * k
  })
  return <group ref={ref}>{children}</group>
}

export function Stage3D({
  mode,
  children,
  interactive = true,
}: {
  mode: StageMode
  children: ReactNode
  interactive?: boolean
}) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0.3, 8], fov: FRAMING[mode].fov, near: 0.1, far: 90 }}
      style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.08
      }}
    >
      <CameraRig mode={mode} />
      <Rig />
      <Parallax amount={interactive ? 0.07 : 0}>
        <Suspense fallback={null}>{children}</Suspense>
      </Parallax>
    </Canvas>
  )
}
