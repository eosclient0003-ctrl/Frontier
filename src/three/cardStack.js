// Interactive 3D card carousel for the Wallet hero.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { cardFaceTexture, cardBackTexture, clampLidUV } from './textures.js'

const CARD_W = 3.42
const CARD_H = 2.16
const CARD_D = 0.05
const BEVEL = 0.013
const RADIUS = 1.9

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

function buildCard(plan) {
  const shape = roundedShape(CARD_W, CARD_H, 0.16)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: CARD_D, bevelEnabled: true,
    bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 3, curveSegments: 10,
  })
  geo.center()

  const faceTex = clampLidUV(cardFaceTexture(plan), CARD_W, CARD_H)
  const lidMat = new THREE.MeshStandardMaterial({
    map: faceTex, metalness: 0.55, roughness: 0.32, envMapIntensity: 1.1, transparent: true,
  })
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x171a21, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.2, transparent: true,
  })
  const mesh = new THREE.Mesh(geo, [lidMat, edgeMat])

  // back face (covers the rear lid with a proper back design)
  const backTex = cardBackTexture(plan)
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD_W - 0.02, CARD_H - 0.02),
    new THREE.MeshStandardMaterial({ map: backTex, metalness: 0.5, roughness: 0.36, transparent: true }),
  )
  back.position.z = -(CARD_D / 2 + BEVEL + 0.002)
  back.rotation.y = Math.PI
  mesh.add(back)

  mesh.castShadow = true
  return mesh
}

export class CardStack {
  constructor(container, plans, { onSelect } = {}) {
    this.container = container
    this.plans = plans
    this.onSelect = onSelect
    this.selected = plans.length - 1
    this.angle = 0
    this.angleTarget = 0
    this.dragging = false
    this.dragMoved = 0
    this.lastX = 0
    this.velocity = 0
    this.time = 0
    this.disposed = false

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    container.append(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
    this.camera.position.set(0, 0.35, 7.4)
    this.camera.lookAt(0, -0.05, 0)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    const key = new THREE.DirectionalLight(0xfff2d8, 2.2)
    key.position.set(4, 6, 5)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x8fb4ff, 1.1)
    rim.position.set(-5, 2, -4)
    this.scene.add(rim)
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25))

    this.group = new THREE.Group()
    this.scene.add(this.group)

    this.cards = plans.map((plan, i) => {
      const card = buildCard(plan)
      const base = (i - (plans.length - 1) / 2) * (Math.PI * 2 / plans.length)
      card.userData = { plan, base, index: i }
      this.group.add(card)
      return card
    })

    this.raycaster = new THREE.Raycaster()
    this.pointer = new THREE.Vector2()

    this._onDown = (e) => this.onDown(e)
    this._onMove = (e) => this.onMove(e)
    this._onUp = (e) => this.onUp(e)
    const dom = this.renderer.domElement
    dom.style.touchAction = 'pan-y'
    dom.style.cursor = 'grab'
    dom.addEventListener('pointerdown', this._onDown)
    window.addEventListener('pointermove', this._onMove)
    window.addEventListener('pointerup', this._onUp)

    this.resize()
    this._ro = new ResizeObserver(() => this.resize())
    this._ro.observe(container)

    this.raf = requestAnimationFrame(() => this.tick())
  }

  onDown(e) {
    this.dragging = true
    this.dragMoved = 0
    this.lastX = e.clientX
    this.downX = e.clientX
    this.downY = e.clientY
    this.velocity = 0
    this.renderer.domElement.style.cursor = 'grabbing'
  }

  onMove(e) {
    if (!this.dragging) return
    const dx = e.clientX - this.lastX
    this.lastX = e.clientX
    this.dragMoved += Math.abs(dx)
    this.angleTarget += dx * 0.006
    this.angle += dx * 0.006
    this.velocity = dx * 0.006
  }

  onUp() {
    if (!this.dragging) return
    this.dragging = false
    this.renderer.domElement.style.cursor = 'grab'
    if (this.dragMoved < 6) {
      // treat as tap → pick card under pointer
      this.pick()
      return
    }
    // snap to nearest card
    const step = (Math.PI * 2) / this.cards.length
    const nearest = Math.round(this.angleTarget / step) * step
    this.angleTarget = nearest + this.velocity * 6
  }

  pick() {
    // raycast the tap — only react when a card was actually hit
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((this.downX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((this.downY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.cards, true)
    if (!hits.length) return

    // choose the card closest to front (angle 0), snap to it
    let best = 0
    let bestZ = -Infinity
    const step = (Math.PI * 2) / this.cards.length
    const snapped = Math.round(this.angleTarget / step) * step
    this.angleTarget = snapped
    this.cards.forEach((card, i) => {
      const a = card.userData.base - snapped
      const z = Math.cos(a)
      if (z > bestZ) { bestZ = z; best = i }
    })
    this.selected = best
    if (this.onSelect) this.onSelect(this.cards[best].userData.plan)
  }

  frontPlan() {
    const step = (Math.PI * 2) / this.cards.length
    const snapped = Math.round(this.angleTarget / step) * step
    let best = 0
    let bestZ = -Infinity
    this.cards.forEach((card, i) => {
      const z = Math.cos(card.userData.base - snapped)
      if (z > bestZ) { bestZ = z; best = i }
    })
    return this.plans[best]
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
    if (!this.dragging) this.angleTarget += 0.0012 // gentle idle drift
    this.angle += (this.angleTarget - this.angle) * 0.09

    const step = (Math.PI * 2) / this.cards.length
    let frontIndex = 0
    let frontZ = -Infinity
    this.cards.forEach((card, i) => {
      const a = card.userData.base - this.angle
      const x = Math.sin(a) * RADIUS
      const z = Math.cos(a) * RADIUS
      const isFront = Math.cos(a) > 0.55
      const lift = isFront ? 0.12 + Math.sin(this.time * 1.4) * 0.03 : 0
      card.position.set(x, lift, z)
      card.rotation.set(-0.06, a, Math.sin(a) * -0.06)
      card.renderOrder = Math.round(z * 100)
      if (z > frontZ) { frontZ = z; frontIndex = i }
      // dim back cards slightly
      const depth = (z + RADIUS) / (RADIUS * 2)
      const opacity = 0.45 + depth * 0.55
      card.traverse((n) => {
        if (n.isMesh && n.material && n.material.opacity !== undefined) {
          n.material.opacity = opacity
        }
      })
    })
    void frontIndex

    // camera subtle parallax
    this.camera.position.x = Math.sin(this.time * 0.4) * 0.18
    this.camera.lookAt(0, -0.05, 0)

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(() => this.tick())
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this._ro.disconnect()
    const dom = this.renderer.domElement
    dom.removeEventListener('pointerdown', this._onDown)
    window.removeEventListener('pointermove', this._onMove)
    window.removeEventListener('pointerup', this._onUp)
    this.scene.traverse((n) => {
      if (n.isMesh) {
        n.geometry?.dispose()
        const mats = Array.isArray(n.material) ? n.material : [n.material]
        mats.forEach((m) => {
          m.map?.dispose()
          m.dispose()
        })
      }
    })
    this.renderer.dispose()
    dom.remove()
  }
}
