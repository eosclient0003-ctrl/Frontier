// Vault stage: rotating 3D coin / gemstone / gold bar / token on a pedestal.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { coinFaceTexture, barTexture, tokenTexture, floorTexture, clampLidUV, hexA } from './textures.js'
import { GEM_BY_ID, MINTS } from '../data/catalog.js'

function roundedShape(w, h, r) {
  const s = new THREE.Shape()
  const x = -w / 2, y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

export class VaultStage {
  constructor(container, { onPick } = {}) {
    this.container = container
    this.onPick = onPick
    this.disposed = false
    this.dragging = false
    this.lastX = 0
    this.lastY = 0
    this.dragDist = 0
    this.rotY = 0
    this.rotX = 0.1
    this.velY = 0
    this.time = 0
    this.current = null
    this.kind = null

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.append(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60)
    this.camera.position.set(0, 1.35, 6.2)
    this.camera.lookAt(0, 0.35, 0)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    const key = new THREE.SpotLight(0xfff4de, 60, 30, Math.PI / 5, 0.45, 1.6)
    key.position.set(3.2, 7, 4)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.bias = -0.0004
    this.scene.add(key)

    const rim = new THREE.DirectionalLight(0x9db8ff, 1.4)
    rim.position.set(-4, 3, -5)
    this.scene.add(rim)
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.3))

    // floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.95, metalness: 0 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.72
    floor.receiveShadow = true
    this.scene.add(floor)

    // pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.7, 0.5, 64),
      new THREE.MeshStandardMaterial({ color: 0x14171f, metalness: 0.75, roughness: 0.4 }),
    )
    ped.position.y = -0.46
    ped.receiveShadow = true
    ped.castShadow = true
    this.scene.add(ped)

    const pedTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.52, 1.5, 0.06, 64),
      new THREE.MeshStandardMaterial({ color: 0x2a2f3c, metalness: 0.9, roughness: 0.25 }),
    )
    pedTop.position.y = -0.185
    pedTop.receiveShadow = true
    this.scene.add(pedTop)

    this.holder = new THREE.Group()
    this.holder.position.y = 0.42
    this.scene.add(this.holder)

    this.raycaster = new THREE.Raycaster()
    this.pointer = new THREE.Vector2()

    const dom = this.renderer.domElement
    dom.style.touchAction = 'pan-y'
    dom.style.cursor = 'grab'
    dom.addEventListener('pointerdown', (e) => this.onDown(e))
    window.addEventListener('pointermove', (e) => this.onMove(e))
    window.addEventListener('pointerup', (e) => this.onUp(e))

    this.resize()
    this._ro = new ResizeObserver(() => this.resize())
    this._ro.observe(container)
    this.raf = requestAnimationFrame(() => this.tick())
  }

  onDown(e) {
    this.dragging = true
    this.dragDist = 0
    this.lastX = e.clientX
    this.lastY = e.clientY
    this.velY = 0
    this.renderer.domElement.style.cursor = 'grabbing'
  }

  onMove(e) {
    if (!this.dragging) return
    const dx = e.clientX - this.lastX
    const dy = e.clientY - this.lastY
    this.lastX = e.clientX
    this.lastY = e.clientY
    this.dragDist += Math.abs(dx) + Math.abs(dy)
    this.rotY += dx * 0.008
    this.rotX = Math.max(-0.5, Math.min(0.6, this.rotX + dy * 0.005))
    this.velY = dx * 0.008
  }

  onUp(e) {
    if (!this.dragging) return
    this.dragging = false
    this.renderer.domElement.style.cursor = 'grab'
    if (this.dragDist < 8 && this.onPick) {
      const rect = this.renderer.domElement.getBoundingClientRect()
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      this.raycaster.setFromCamera(this.pointer, this.camera)
      const hits = this.raycaster.intersectObject(this.holder, true)
      if (hits.length) this.onPick(this.kind)
    }
  }

  // ── Model builders ───────────────────────────────────────────────────────
  buildCoin() {
    const group = new THREE.Group()
    const faceTex = coinFaceTexture({ label: 'PXC' })
    const side = new THREE.MeshStandardMaterial({ color: 0xd9a93f, metalness: 1, roughness: 0.28 })
    const face = new THREE.MeshStandardMaterial({ map: faceTex, metalness: 0.85, roughness: 0.3 })
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.16, 72), [side, face, face])
    coin.rotation.x = Math.PI / 2
    coin.castShadow = true
    group.add(coin)

    // stacked companion coins
    const under = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.14, 72), side)
    under.position.set(0.1, -0.17, -0.12)
    under.rotation.x = Math.PI / 2
    under.rotation.z = 0.2
    under.castShadow = true
    group.add(under)
    return group
  }

  buildGem(gemId) {
    const gem = GEM_BY_ID[gemId] || GEM_BY_ID.jade
    const group = new THREE.Group()
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(gem.color).lerp(new THREE.Color('#ffffff'), 0.25),
      metalness: 0,
      roughness: 0.05,
      transmission: 0.82,
      thickness: 1.6,
      ior: 2.15,
      attenuationColor: new THREE.Color(gem.color),
      attenuationDistance: 1.4,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      flatShading: true,
      envMapIntensity: 1.6,
      specularIntensity: 1,
    })
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), mat)
    stone.castShadow = true
    stone.scale.set(1, 1.25, 1)
    group.add(stone)

    // small satellite stones
    const sat = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat)
    sat.position.set(1.05, -0.5, 0.35)
    sat.rotation.set(0.5, 0.4, 0)
    sat.castShadow = true
    group.add(sat)
    const sat2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), mat)
    sat2.position.set(-1.0, -0.55, -0.2)
    sat2.rotation.set(0.2, 0.9, 0.3)
    sat2.castShadow = true
    group.add(sat2)
    return group
  }

  buildBar(grams = 10, mintId = 'pamp') {
    const mint = MINTS.find((m) => m.id === mintId) || MINTS[0]
    const weightLabel = grams >= 31 ? `${(grams / 31.1035).toFixed(1)} OZ` : `${grams} G`
    const w = grams >= 90 ? 3.0 : grams >= 31 ? 2.4 : 1.9
    const h = w * 0.52
    const d = grams >= 90 ? 0.5 : grams >= 31 ? 0.42 : 0.34

    const group = new THREE.Group()
    const shape = roundedShape(w, h, 0.09)
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 8,
    })
    geo.center()
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf2c75f, metalness: 1, roughness: 0.22, envMapIntensity: 1.35,
    })
    const stampTex = clampLidUV(barTexture(mint.short, weightLabel), w, h)
    const stampMat = new THREE.MeshStandardMaterial({
      map: stampTex, metalness: 0.95, roughness: 0.26, envMapIntensity: 1.2,
    })
    const bar = new THREE.Mesh(geo, [stampMat, goldMat])
    bar.rotation.x = -Math.PI / 2 + 0.0
    bar.castShadow = true
    group.add(bar)
    group.rotation.x = 0.35
    return group
  }

  buildToken() {
    const group = new THREE.Group()
    const faceTex = tokenTexture()
    const side = new THREE.MeshStandardMaterial({ color: 0x9aa2b5, metalness: 1, roughness: 0.32 })
    const face = new THREE.MeshStandardMaterial({ map: faceTex, metalness: 0.8, roughness: 0.34 })
    const token = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.17, 6), [side, face, face])
    token.rotation.x = Math.PI / 2
    token.rotation.z = Math.PI / 6
    token.castShadow = true
    group.add(token)

    const under = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.15, 6), side)
    under.position.set(0.15, -0.18, -0.1)
    under.rotation.x = Math.PI / 2
    under.rotation.z = Math.PI / 6 + 0.25
    under.castShadow = true
    group.add(under)
    return group
  }

  show(kind, data = {}) {
    if (this.current) {
      this.holder.remove(this.current)
      this.current.traverse((n) => {
        if (n.isMesh) {
          n.geometry?.dispose()
          const mats = Array.isArray(n.material) ? n.material : [n.material]
          mats.forEach((m) => { m.map?.dispose(); m.dispose() })
        }
      })
    }
    let model
    if (kind === 'coin') model = this.buildCoin()
    else if (kind === 'gem') model = this.buildGem(data.gemId)
    else if (kind === 'bar') model = this.buildBar(data.grams, data.mintId)
    else if (kind === 'token') model = this.buildToken()
    else model = this.buildCoin()

    model.scale.setScalar(0.55)
    this.holder.add(model)
    this.current = model
    this.kind = kind
    this.pop = 1 // triggers scale-in
    this.rotY = 0
    this.rotX = 0.1
  }

  resize() {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  tick() {
    if (this.disposed) return
    if (this.container.offsetParent === null) { // hidden tab — skip work
      this.raf = requestAnimationFrame(() => this.tick())
      return
    }
    this.time += 1 / 60
    if (!this.dragging) {
      this.velY *= 0.95
      this.rotY += this.velY + 0.004
      this.rotX += (0.1 - this.rotX) * 0.02
    }
    this.holder.rotation.y = this.rotY
    this.holder.rotation.x = this.rotX
    this.holder.position.y = 0.42 + Math.sin(this.time * 1.5) * 0.045

    if (this.pop != null && this.current) {
      this.pop += (0 - this.pop) * 0.12
      const s = 0.55 + (1 - 0.55) * (1 - this.pop)
      const overshoot = 1 + Math.sin(this.pop * Math.PI) * 0.08
      this.current.scale.setScalar(s * overshoot)
      if (this.pop < 0.004) { this.current.scale.setScalar(1); this.pop = null }
    }

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(() => this.tick())
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this._ro.disconnect()
    this.scene.traverse((n) => {
      if (n.isMesh) {
        n.geometry?.dispose()
        const mats = Array.isArray(n.material) ? n.material : [n.material]
        mats.forEach((m) => { m.map?.dispose(); m.dispose() })
      }
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

export { hexA }
