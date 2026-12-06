'use client'
// The 3D door: three.js through react-three-fiber, loaded lazily by story.tsx (never on /k or /approve).
// It stands where the SVG poster stands and crossfades over it, seen in three-quarter view from the street. Scroll
// drives it: crossing into step 1 knocks three times, the fanlight lights up (someone is home), the last step swings
// the door open, and the threshold after the story walks the camera through the doorway into the lit hall. It renders
// on demand: scroll, the pointer and a running animation ask for frames; a still door costs nothing.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type DoorApi = { invalidate(): void; knock(): void }
type Props = {
  name: string
  progress: RefObject<number> // 0..1 through the story's beats
  enter: RefObject<number> // 0..1 through the threshold after the last beat
  api: RefObject<DoorApi | null>
  label?: string // the live price, written on the envelope that goes through the letter slot at step 1
  onReady: () => void
}

export default function Door3D(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)
  const [ready, setReady] = useState(false)
  // Few cores: one pixel per CSS pixel and no shadows from the start.
  const [lite] = useState(() => navigator.hardwareConcurrency <= 4)
  // Stop rendering once the story has scrolled away.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting))
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={box}
      className={`absolute inset-0 transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}
    >
      <Canvas
        shadows={lite ? false : 'percentage'}
        dpr={lite ? 1 : [1, 1.5]}
        frameloop={visible ? 'demand' : 'never'}
        camera={{ fov: 40, near: 0.1, far: 60 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping // keeps the lacquer red and stucco close to the CSS tokens
          gl.shadowMap.autoUpdate = false // only the leaf and the knocker move: redraw shadows when they do
          gl.shadowMap.needsUpdate = true
        }}
      >
        <Scene
          {...props}
          onReady={() => {
            setReady(true)
            props.onReady()
          }}
        />
      </Canvas>
    </div>
  )
}

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b)
const RAP = 0.3 // seconds per rap; three raps per knock
const RAIL_FRONT = 15 // area railings along the pavement
const RAIL_SIDE = 8 // and their return beside the steps, back to the wall
const RAILS = RAIL_FRONT + RAIL_SIDE
const SIDE_GAP = (1.06 - 0.12) / RAIL_SIDE // the return meets the front run's corner bar
const LEAF_Z = -0.26 // the leaf's hinge line, set back in the reveal
const FLOOR = -0.36 // the pavement, three steps below the threshold

const easeOut = (x: number) => 1 - (1 - x) ** 3
const isWide = (w: number, h: number) => (w >= 1024 && w / h >= 1.15) || (w >= 640 && w / h >= 1.6)
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const lerp = THREE.MathUtils.lerp
const deg = THREE.MathUtils.degToRad

// What must stay on screen: the cornice, the bottom step and the lantern.
const HULL = [
  [-0.99, 3.22, 0.37],
  [0.99, 3.22, 0.37],
  [-0.99, 3.22, 0],
  [0.99, 3.22, 0],
  [-1.15, FLOOR, 0.98],
  [1.15, FLOOR, 0.98],
  [-1.15, FLOOR, 0],
  [1.15, FLOOR, 0],
  [1.12, 2.45, 0.32],
].map(([x, y, z]) => new THREE.Vector3(x, y, z))
const pt = new THREE.Vector3()
const EYE = FLOOR + 1.5 // a person standing on the pavement

// The rectangle the door may use, in fractions of the viewport (y down), matching story.css: right of the copy column
// on wide screens, between the header and the caption plate elsewhere. `grow` (the door opening) widens it toward the
// header and the screen edges, so the camera leans in without ever cropping the steps or the cornice.
function target(w: number, h: number, grow: number) {
  if (isWide(w, h)) {
    const copy = Math.max(0, (w - 1152) / 2) + 32 + Math.min(528, 0.48 * w) // .story-copy's right edge
    const short = h < 560
    const y0 = Math.max(short ? 0.2 : 0.13, 72 / h)
    const y1 = short ? 0.93 : 0.89
    return {
      x0: copy / w + 0.04,
      x1: lerp(0.95, 0.98, grow),
      y0: lerp(y0, Math.max(66 / h, y0 - 0.07), grow),
      y1: lerp(y1, Math.min(0.97, y1 + 0.06), grow),
    }
  }
  const y0 = Math.max(0.12, 70 / h)
  return {
    x0: lerp(0.07, 0.04, grow),
    x1: lerp(0.93, 0.96, grow),
    y0: lerp(y0, Math.max(0.09, 64 / h), grow),
    y1: lerp(0.52, 0.54, grow),
  }
}

// A level camera standing off to the left (yaw), at the distance where the hull fills the target rectangle; a lens
// shift (view offset) then moves the door into place, so verticals stay vertical. `f` walks the camera through the
// doorway into the hall (0 outside, 1 inside).
function frame(cam: THREE.PerspectiveCamera, w: number, h: number, yaw: number, grow: number, f: number) {
  const r = target(w, h, grow)
  cam.aspect = w / h
  cam.fov = 40
  cam.filmOffset = 0
  cam.clearViewOffset()
  let d = 7
  let x0 = 0
  let x1 = 0
  let y0 = 0
  let y1 = 0
  for (let i = 0; i < 5; i++) {
    cam.position.set(-Math.sin(yaw) * d, EYE, 0.3 + Math.cos(yaw) * d)
    cam.rotation.set(0, -yaw, 0)
    cam.updateMatrixWorld(true)
    x0 = y0 = Infinity
    x1 = y1 = -Infinity
    for (const p of HULL) {
      pt.copy(p).project(cam)
      x0 = Math.min(x0, pt.x)
      x1 = Math.max(x1, pt.x)
      y0 = Math.min(y0, pt.y)
      y1 = Math.max(y1, pt.y)
    }
    d *= Math.max((y1 - y0) / 2 / (r.y1 - r.y0), (x1 - x0) / 2 / (r.x1 - r.x0))
  }
  // Where the hull landed vs where it should be, in NDC; the lens shift moves it there.
  let dx = r.x0 + r.x1 - 1 - (x0 + x1) / 2
  let dy = 1 - (r.y0 + r.y1) - (y0 + y1) / 2
  const fx = easeOut(Math.min(1, f * 1.6)) // x, y and the turn line up with the doorway in the first 60%: lean in
  const fz = f * f * (3 - 2 * f) // z travels the whole way: step through
  const a = yaw * (1 - fx)
  cam.position.set(lerp(-Math.sin(yaw) * d, 0, fx), lerp(EYE, 1.12, fx), lerp(0.3 + Math.cos(yaw) * d, -2.7, fz))
  cam.rotation.set(0, -a, 0)
  dx *= 1 - fx
  dy *= 1 - fx
  cam.fov = 40 + 15 * smooth(0.5, 1, f) // a wider lens inside the hall
  cam.setViewOffset(w, h, (-dx * w) / 2, (dy * h) / 2, w, h)
}

// One draw call for many static parts that share a material.
function merged(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))
  parts.forEach((p) => p.dispose())
  return g
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
const rbox = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.008) =>
  at(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), x, y, z)

// The stucco doorcase: reeded pilasters with bases and capitals, entablature and a stepped cornice, the archivolt
// and keystone, the transom and the fanlight's glazing bars.
function doorcase() {
  const g: THREE.BufferGeometry[] = []
  for (const x of [-0.69, 0.69]) {
    g.push(rbox(0.28, 0.1, 0.23, x, 0.05, 0.115)) // plinth
    g.push(rbox(0.25, 0.06, 0.205, x, 0.13, 0.1025, 0.02)) // base moulding
    g.push(rbox(0.2, 2.54, 0.16, x, 1.43, 0.08, 0.004)) // shaft
    for (let i = 0; i < 4; i++) g.push(rbox(0.018, 2.3, 0.012, x - 0.054 + i * 0.036, 1.43, 0.163, 0.004)) // reeds
    g.push(rbox(0.25, 0.06, 0.205, x, 2.73, 0.1025, 0.02)) // capital
    g.push(rbox(0.28, 0.05, 0.225, x, 2.785, 0.1125)) // abacus
  }
  g.push(rbox(1.66, 0.09, 0.2, 0, 2.855, 0.1)) // architrave
  g.push(rbox(1.62, 0.15, 0.18, 0, 2.975, 0.09)) // frieze
  g.push(rbox(1.74, 0.04, 0.25, 0, 3.07, 0.125)) // bed moulding
  g.push(rbox(1.86, 0.08, 0.32, 0, 3.13, 0.16, 0.012)) // corona
  g.push(rbox(1.94, 0.04, 0.37, 0, 3.19, 0.185, 0.012)) // cymatium
  const arch = new THREE.TorusGeometry(0.56, 0.05, 12, 48, Math.PI)
  g.push(at(arch, 0, 2.26, 0.03))
  for (const x of [-0.56, 0.56]) g.push(rbox(0.1, 2.26, 0.07, x, 1.13, 0.035, 0.01)) // the architrave down the jambs
  g.push(at(new THREE.BoxGeometry(0.13, 0.2, 0.11), 0, 2.76, 0.055)) // keystone
  g.push(rbox(1, 0.06, 0.1, 0, 2.23, LEAF_Z, 0.006)) // transom
  for (let i = 0; i < 7; i++) {
    const a = ((i + 1) * Math.PI) / 8
    const bar = new THREE.BoxGeometry(0.5, 0.016, 0.02)
    bar.rotateZ(a)
    g.push(at(bar, Math.cos(a) * 0.25, 2.26 + Math.sin(a) * 0.25, LEAF_Z - 0.02))
  }
  g.push(at(new THREE.CircleGeometry(0.12, 20, 0, Math.PI), 0, 2.26, LEAF_Z - 0.005))
  return merged(g)
}

// Three stone steps with rounded nosings, each a little shallower than the one below.
function steps() {
  return merged([
    rbox(2.3, 0.12, 0.98, 0, FLOOR + 0.06, 0.49, 0.015),
    rbox(2.06, 0.12, 0.68, 0, FLOOR + 0.18, 0.34, 0.015),
    rbox(1.82, 0.12, 0.4, 0, FLOOR + 0.3, 0.2, 0.015),
  ])
}

// Raised-and-fielded panels: a moulded frame and a field with chamfered edges that catch the light.
const PANELS = [
  [1.9, 0.36],
  [1.3, 0.6],
  [0.49, 0.54],
].flatMap(([y, h]) => [0.29, 0.71].map((x) => [x, y, h]))
const rect = (w: number, h: number) =>
  new THREE.Shape()
    .moveTo(-w / 2, -h / 2)
    .lineTo(w / 2, -h / 2)
    .lineTo(w / 2, h / 2)
    .lineTo(-w / 2, h / 2)
    .closePath()
function leafLacquer() {
  const g: THREE.BufferGeometry[] = [rbox(0.99, 2.2, 0.06, 0.495, 1.1, 0, 0.006)]
  for (const [x, y, h] of PANELS) {
    const frame = rect(0.33, h - 0.01)
    frame.holes.push(rect(0.31, h - 0.03))
    const opts = {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
      curveSegments: 1,
    }
    g.push(at(new THREE.ExtrudeGeometry(frame, opts), x, y, 0.034))
    const field = new THREE.ExtrudeGeometry(rect(0.26, h - 0.08), { ...opts, bevelThickness: 0.012, bevelSize: 0.02 })
    g.push(at(field, x, y, 0.042))
  }
  return merged(g)
}
function leafRecess() {
  return merged(PANELS.map(([x, y, h]) => new THREE.PlaneGeometry(0.31, h - 0.03).translate(x, y, 0.0305)))
}

// Faint channelled rustication on the wall: horizontal grooves every 0.3, so the facade's perspective shows.
function grooves() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 4, 128)
  const v = g.createLinearGradient(0, 0, 0, 8)
  v.addColorStop(0, '#000')
  v.addColorStop(1, '#fff')
  g.fillStyle = v
  g.fillRect(0, 0, 4, 8)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 1 / 0.3)
  return tex
}

// The brass letter plate, engraved with the name in the page's own wide grotesk.
function plateTexture(name: string) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 366
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const draw = () => {
    const g = c.getContext('2d')!
    const brass = g.createLinearGradient(0, 0, 0, c.height)
    brass.addColorStop(0, '#e2c27a')
    brass.addColorStop(1, '#9c7428')
    g.fillStyle = brass
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = 'rgba(91,67,22,.6)'
    g.fillRect(122, 54, 780, 88) // the letter slot
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-archivo').trim() || 'sans-serif'
    g.fontStretch = 'expanded'
    let size = 130
    do g.font = `800 ${(size -= 4)}px ${family}`
    while (g.measureText(name).width > 820 && size > 24)
    g.fillStyle = '#3d2c0c'
    g.textAlign = 'center'
    g.fillText(name, 512, 300)
    tex.needsUpdate = true
  }
  draw()
  document.fonts.ready.then(draw)
  return tex
}

// The envelope posted at step 1: addressed to the name, with the price read from ENS.
function envelopeTexture(name: string, label: string) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 310
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const draw = () => {
    const g = c.getContext('2d')!
    g.fillStyle = '#f7f1e3'
    g.fillRect(0, 0, c.width, c.height)
    g.strokeStyle = 'rgba(28,25,21,.18)'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(256, 150)
    g.lineTo(512, 0)
    g.stroke()
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-archivo').trim() || 'sans-serif'
    g.fillStyle = '#1c1915'
    g.textAlign = 'center'
    let size = 46
    do g.font = `700 ${(size -= 2)}px ${family}`
    while (g.measureText(`to ${name}`).width > 440 && size > 16)
    g.fillText(`to ${name}`, 256, 222)
    g.fillStyle = '#7a5a1c'
    g.font = `600 34px ${family}`
    g.fillText(`${label} paid`, 256, 272)
    tex.needsUpdate = true
  }
  draw()
  document.fonts.ready.then(draw)
  return tex
}

// Lamplight at the end of the hall: a soft warm pool on the back wall.
function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(150, 120, 4, 150, 120, 150)
  r.addColorStop(0, '#ffe2ae')
  r.addColorStop(0.35, '#d98f45')
  r.addColorStop(1, '#1d130c')
  g.fillStyle = r
  g.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function Scene({ name, progress, enter, api, label, onReady }: Props) {
  const { gl, scene, camera, size, invalidate } = useThree()
  const setDpr = useThree((x) => x.setDpr)
  const leaf = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Group>(null)
  const glass = useRef<THREE.MeshStandardMaterial>(null)
  const glowMat = useRef<THREE.MeshStandardMaterial>(null)
  const hall = useRef<THREE.PointLight>(null)
  const spill = useRef<THREE.SpotLight>(null)
  const plate = useMemo(() => plateTexture(name), [name])
  const spillAt = useMemo(() => new THREE.Object3D(), [])
  const glow = useMemo(() => glowTexture(), [])
  const letter = useRef<THREE.Mesh>(null)
  const letterMap = useMemo(() => (label ? envelopeTexture(name, label) : null), [name, label])
  useEffect(() => () => letterMap?.dispose(), [letterMap])
  const lamp = useRef<THREE.MeshStandardMaterial>(null)
  // Area railings right of the steps, with a return beside them: one instanced draw for the bars, one for the finials.
  const rails = useRef<THREE.InstancedMesh>(null)
  const tips = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = new THREE.Matrix4()
    for (let i = 0; i < RAILS; i++) {
      const [x, z] = i < RAIL_FRONT ? [1.3 + i * 0.12, 1.06] : [1.3, 0.12 + (i - RAIL_FRONT) * SIDE_GAP]
      rails.current!.setMatrixAt(i, m.makeTranslation(x, FLOOR + 0.5, z))
      tips.current!.setMatrixAt(i, m.makeTranslation(x, FLOOR + 1.03, z))
    }
    rails.current!.instanceMatrix.needsUpdate = true
    tips.current!.instanceMatrix.needsUpdate = true
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, invalidate])
  useEffect(() => () => plate.dispose(), [plate])

  // Reflections for the brass and the lacquer's clear coat.
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.3
    pm.dispose()
    invalidate()
    return () => {
      scene.environment = null
      env.dispose()
    }
  }, [gl, scene, invalidate])

  const s = useRef({
    open: 0,
    lit: 0,
    turn: 0,
    lift: 0,
    hover: false,
    shake: 0,
    knockAt: -9,
    knockReq: false,
    lastRap: -1,
    prevP: -1,
    px: 0,
    ppx: 0,
    shadowKey: '',
    slow: 0,
    frames: 0,
  })
  useEffect(() => {
    const k = s.current
    const knock = () => {
      k.knockReq = true // stamped with the clock on the next frame
      invalidate()
    }
    api.current = { invalidate, knock }
    const fine = matchMedia('(pointer: fine)').matches
    const move = (e: PointerEvent) => {
      k.px = (e.clientX / innerWidth) * 2 - 1
      invalidate()
    }
    if (fine) addEventListener('pointermove', move, { passive: true })
    // One knock when the door first appears: the page's single unprompted moment, and only at the top.
    const first = setTimeout(() => (progress.current ?? 0) < 0.08 && knock(), 900)
    const raf = requestAnimationFrame(() => onReady())
    return () => {
      removeEventListener('pointermove', move)
      clearTimeout(first)
      cancelAnimationFrame(raf)
      api.current = null
      document.body.style.cursor = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((state, dt) => {
    const k = s.current
    const p = progress.current ?? 0
    const e = enter.current ?? 0
    const t = state.clock.elapsedTime
    dt = Math.min(dt, 1 / 30)
    if (k.knockReq) ((k.knockAt = t), (k.knockReq = false))
    if (k.prevP < 0) k.prevP = p // opened mid-page: no knock for a step already passed
    // Stacked layouts: step 1 plays a little later, once the hero's caption plate has cleared the door.
    const s1 = isWide(size.width, size.height) ? 0 : 0.12
    if (k.prevP < 0.14 + s1 && p >= 0.14 + s1) k.knockAt = t // one knock each time step 1 arrives
    k.prevP = p
    // A rap lifts the ring slowly and lets it fall fast; the door shudders when it lands.
    const kt = t - k.knockAt
    const knocking = kt >= 0 && kt < RAP * 3
    let swing = 0
    if (knocking) {
      const ph = (kt % RAP) / RAP
      swing = 0.7 * (ph < 0.62 ? Math.sin((ph / 0.62) * (Math.PI / 2)) : Math.cos(((ph - 0.62) / 0.38) * (Math.PI / 2)))
    }
    const rap = knocking ? Math.floor(kt / RAP) : -1
    if (rap !== k.lastRap) {
      if (k.lastRap >= 0) k.shake = 1 // the previous rap just landed
      k.lastRap = rap
    }
    k.shake = THREE.MathUtils.damp(k.shake, 0, 14, dt)

    // Scroll is already smoothed by Lenis: follow it closely (lambda 10) instead of smoothing it a second time.
    const openTo = smooth(0.72, 0.97, p)
    const litTo = smooth(0.18, 0.4, p)
    const turnTo = smooth(0.36, 0.62, p) * (1 - smooth(0.72, 0.95, p))
    k.open = THREE.MathUtils.damp(k.open, openTo, 10, dt)
    k.lit = THREE.MathUtils.damp(k.lit, litTo, 3, dt)
    k.turn = THREE.MathUtils.damp(k.turn, turnTo, 10, dt)
    k.ppx = THREE.MathUtils.damp(k.ppx, k.px, 3, dt)
    k.lift = THREE.MathUtils.damp(k.lift, k.hover ? 0.12 : 0, 12, dt)

    const flood = smooth(0.45, 1, e) // the hall light floods the view as the camera crosses the threshold
    leaf.current!.rotation.y = k.open * 1.3 + 0.3 * smooth(0, 0.35, e) // wide enough to walk past
    leaf.current!.position.z = LEAF_Z - Math.sin(t * 80) * 0.006 * k.shake
    ring.current!.rotation.x = -swing - k.lift
    // Step 1: the envelope comes up to the door and slides through the letter slot (scrubbed by scroll, reversible).
    const ep = (p - 0.06 - s1 * 1.2) / 0.2
    const m = letter.current
    if (m) {
      m.visible = !!letterMap && ep > 0 && ep < 1
      const a = easeInOut(Math.min(1, ep / 0.7))
      m.position.set(lerp(0.62, 0, a), lerp(1.3, 0.925, a), lerp(3.4, LEAF_Z + 0.19, a) - 0.34 * smooth(0.7, 1, ep))
      m.rotation.set(lerp(-0.12, -Math.PI / 2, smooth(0.4, 0.72, ep)), 0, lerp(0.18, 0, a))
    }
    glass.current!.emissiveIntensity = 0.08 + k.lit * 1.5
    lamp.current!.emissiveIntensity = 0.05 + k.lit * 2.2 // the lantern comes on with the fanlight: someone is home
    hall.current!.intensity = k.lit * 1.2 + k.open * 7 + 18 * flood
    spill.current!.intensity = k.open * 26 * (1 - smooth(0.3, 0.7, e))
    glowMat.current!.emissiveIntensity = 0.9 + 7 * flood
    gl.toneMappingExposure = 1 + 1.6 * flood
    // Three-quarter view from the left; step 2 swings further round, the opening turns square-on for the walk-through.
    const yaw = deg(24 + 10 * k.turn - 14 * k.open + 4 * k.ppx)
    frame(camera as THREE.PerspectiveCamera, size.width, size.height, yaw, k.open, e)

    // Shadows: redraw the map only when something that casts one has moved.
    const key = `${leaf.current!.rotation.y.toFixed(4)} ${leaf.current!.position.z.toFixed(4)} ${ring.current!.rotation.x.toFixed(3)}`
    if (key !== k.shadowKey) ((gl.shadowMap.needsUpdate = true), (k.shadowKey = key))

    // Keep drawing only while something is still on its way.
    const busy =
      knocking ||
      k.shake > 1e-3 ||
      Math.abs(k.open - openTo) > 1e-4 ||
      Math.abs(k.lit - litTo) > 1e-3 ||
      Math.abs(k.turn - turnTo) > 1e-4 ||
      Math.abs(k.ppx - k.px) > 1e-3 ||
      Math.abs(k.lift - (k.hover ? 0.12 : 0)) > 1e-3
    if (busy) invalidate()

    // Adaptive quality: if animated frames average over 25 ms, drop to one pixel per CSS pixel.
    if (busy && state.viewport.dpr > 1) {
      k.slow += dt
      if (++k.frames === 40) {
        if (k.slow / 40 > 0.025) setDpr(1)
        k.slow = k.frames = 0
      }
    }
  })

  // The brass knocker: click or tap it to knock.
  const knockerEvents = {
    onClick: (ev: { stopPropagation(): void }) => {
      ev.stopPropagation()
      api.current?.knock()
    },
    onPointerOver: () => {
      s.current.hover = true
      document.body.style.cursor = 'pointer'
      invalidate()
    },
    onPointerOut: () => {
      s.current.hover = false
      document.body.style.cursor = ''
      invalidate()
    },
  }

  const wall = useMemo(() => {
    const shape = new THREE.Shape([
      new THREE.Vector2(-16, FLOOR),
      new THREE.Vector2(16, FLOOR),
      new THREE.Vector2(16, 12),
      new THREE.Vector2(-16, 12),
    ])
    const hole = new THREE.Path().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.5, 2.26)
    hole.absarc(0, 2.26, 0.5, 0, Math.PI, false)
    hole.lineTo(-0.5, 0)
    shape.holes.push(hole)
    return new THREE.ShapeGeometry(shape, 40)
  }, [])
  const geo = useMemo(
    () => ({ doorcase: doorcase(), steps: steps(), lacquer: leafLacquer(), recess: leafRecess(), grooves: grooves() }),
    [],
  )
  useEffect(
    () => () => {
      for (const g of Object.values(geo)) g.dispose()
      wall.dispose()
    },
    [geo, wall],
  )
  // Static ironwork in one draw: the railings' top and bottom rails, the lantern's bracket, frame, posts and cap.
  const ironwork = useMemo(() => {
    const L = (RAIL_FRONT - 1) * 0.12
    const S = 1.06 - 0.12
    return merged([
      rbox(L + 0.05, 0.03, 0.03, 1.3 + L / 2, FLOOR + 0.9, 1.06, 0.006),
      rbox(L + 0.05, 0.03, 0.03, 1.3 + L / 2, FLOOR + 0.12, 1.06, 0.006),
      rbox(0.03, 0.03, S + 0.05, 1.3, FLOOR + 0.9, 0.12 + S / 2, 0.006),
      rbox(0.03, 0.03, S + 0.05, 1.3, FLOOR + 0.12, 0.12 + S / 2, 0.006),
      rbox(0.035, 0.022, 0.2, 1.02, 2.3, 0.1, 0.004),
      rbox(0.13, 0.025, 0.13, 1.02, 2.12, 0.22, 0.004),
      rbox(0.13, 0.025, 0.13, 1.02, 2.33, 0.22, 0.004),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => rbox(0.014, 0.2, 0.014, 1.02 + sx * 0.052, 2.225, 0.22 + sz * 0.052)),
      ),
      at(new THREE.ConeGeometry(0.1, 0.08, 4, 1, false, Math.PI / 4), 1.02, 2.38, 0.22),
    ])
  }, [])
  useEffect(() => () => ironwork.dispose(), [ironwork])

  const stucco = <meshStandardMaterial color="#f6f1e7" roughness={0.8} />
  const brass = <meshStandardMaterial color="#cda553" metalness={1} roughness={0.26} />
  const iron = <meshStandardMaterial color="#1d1b19" metalness={0.5} roughness={0.45} />
  const reveal = <meshStandardMaterial color="#d8ccb7" roughness={1} />

  return (
    <>
      <hemisphereLight args={['#fff8ee', '#d6c9b2', 0.9]} />
      {/* Late sun from the upper right, low enough to rake: the doorcase throws long shadows to the left, the reveal
          shades the leaf, and the sides the camera sees fall into shade. */}
      <directionalLight
        position={[5.5, 6.2, 4.2]}
        intensity={5.2}
        color="#fff4e4"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={20}
      />
      <group>
        {/* stucco wall with an arched opening, pavement, steps */}
        <mesh geometry={wall} castShadow receiveShadow>
          <meshStandardMaterial color="#f0f1f0" roughness={0.95} bumpMap={geo.grooves} bumpScale={0.35} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position={[0, FLOOR, 20]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#cbc8c1" roughness={1} />
        </mesh>
        <mesh geometry={geo.steps} castShadow receiveShadow>
          <meshStandardMaterial color="#d3ccbf" roughness={0.9} />
        </mesh>

        {/* the reveal: jambs and arch soffit give the wall its thickness, a shade darker */}
        {[-0.5, 0.5].map((x) => (
          <mesh key={x} position={[x, 1.13, -0.18]} rotation-y={x < 0 ? Math.PI / 2 : -Math.PI / 2} receiveShadow>
            <planeGeometry args={[0.36, 2.26]} />
            {reveal}
          </mesh>
        ))}
        <mesh position={[0, 2.26, -0.18]} rotation-x={Math.PI / 2} receiveShadow>
          <cylinderGeometry args={[0.5, 0.5, 0.36, 32, 1, true, Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#d8ccb7" roughness={1} side={THREE.BackSide} />
        </mesh>

        {/* the street: iron area railings beside the steps and a bracket lantern on the right */}
        <instancedMesh ref={rails} args={[undefined, undefined, RAILS]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 1, 8]} />
          {iron}
        </instancedMesh>
        <instancedMesh ref={tips} args={[undefined, undefined, RAILS]} castShadow>
          <coneGeometry args={[0.026, 0.08, 8]} />
          {iron}
        </instancedMesh>
        <mesh geometry={ironwork} castShadow>
          {iron}
        </mesh>
        <mesh position={[1.02, 2.225, 0.22]}>
          <boxGeometry args={[0.1, 0.185, 0.1]} />
          <meshStandardMaterial
            ref={lamp}
            color="#8f8064"
            emissive="#ffc27a"
            emissiveIntensity={0.05}
            roughness={0.12}
          />
        </mesh>

        <mesh geometry={geo.doorcase} castShadow receiveShadow>
          {stucco}
        </mesh>

        {/* fanlight glass that warms up once someone is home */}
        <mesh position={[0, 2.26, LEAF_Z - 0.04]}>
          <circleGeometry args={[0.5, 40, 0, Math.PI]} />
          <meshStandardMaterial
            ref={glass}
            color="#6f604d"
            emissive="#f6c983"
            emissiveIntensity={0.08}
            roughness={0.3}
          />
        </mesh>

        {/* the door leaf, hinged on the left, opening inwards */}
        <group ref={leaf} position={[-0.5, 0, LEAF_Z]}>
          <mesh geometry={geo.lacquer} castShadow receiveShadow>
            <Lacquer />
          </mesh>
          <mesh geometry={geo.recess} receiveShadow>
            <meshStandardMaterial color="#5e1c10" roughness={0.6} />
          </mesh>
          {/* knocker: boss and a ring that swings out and falls back */}
          <mesh position={[0.5, 1.66, 0.045]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.03, 0.034, 0.03, 20]} />
            {brass}
          </mesh>
          <group ref={ring} position={[0.5, 1.66, 0.07]}>
            <mesh position={[0, -0.09, 0]} castShadow>
              <torusGeometry args={[0.085, 0.013, 12, 40]} />
              {brass}
            </mesh>
          </group>
          {/* an invisible, finger-sized target over the knocker */}
          <mesh position={[0.5, 1.58, 0.09]} {...knockerEvents}>
            <circleGeometry args={[0.17, 24]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          <mesh position={[0.5, 1.24, 0.06]} castShadow>
            <sphereGeometry args={[0.042, 24, 16]} />
            {brass}
          </mesh>
          <mesh position={[0.5, 0.885, 0.036]} castShadow>
            <boxGeometry args={[0.42, 0.15, 0.012]} />
            <meshStandardMaterial attach="material-0" {...brassProps} />
            <meshStandardMaterial attach="material-1" {...brassProps} />
            <meshStandardMaterial attach="material-2" {...brassProps} />
            <meshStandardMaterial attach="material-3" {...brassProps} />
            <meshStandardMaterial attach="material-4" map={plate} metalness={0.85} roughness={0.32} />
            <meshStandardMaterial attach="material-5" {...brassProps} />
          </mesh>
        </group>

        {letterMap && (
          <mesh ref={letter} visible={false}>
            <boxGeometry args={[0.28, 0.17, 0.006]} />
            <meshStandardMaterial attach="material-0" color="#efe7d6" roughness={0.9} />
            <meshStandardMaterial attach="material-1" color="#efe7d6" roughness={0.9} />
            <meshStandardMaterial attach="material-2" color="#efe7d6" roughness={0.9} />
            <meshStandardMaterial attach="material-3" color="#efe7d6" roughness={0.9} />
            <meshStandardMaterial attach="material-4" map={letterMap} roughness={0.9} />
            <meshStandardMaterial attach="material-5" color="#efe7d6" roughness={0.9} />
          </mesh>
        )}

        {/* the hall behind the door: dark warm walls, a lamp, light spilling out over the steps */}
        <mesh position={[0, 1.6, -2.26]}>
          <boxGeometry args={[3, 3.2, 3.8]} />
          <meshStandardMaterial color="#4a3426" roughness={1} side={THREE.BackSide} />
        </mesh>
        <mesh position={[0, 1.5, -4.14]}>
          <planeGeometry args={[3, 3]} />
          <meshStandardMaterial
            ref={glowMat}
            color="#2a1d14"
            emissive="#ffffff"
            emissiveMap={glow}
            emissiveIntensity={0.9}
          />
        </mesh>
        <pointLight ref={hall} position={[0.2, 2.3, -1.4]} color="#ffc27a" intensity={0} distance={6} decay={1.6} />
        <primitive object={spillAt} position={[0, FLOOR, 2.2]} />
        <spotLight
          ref={spill}
          position={[0, 2.1, -1.2]}
          target={spillAt}
          angle={0.62}
          penumbra={0.8}
          color="#ffc47e"
          intensity={0}
          distance={8}
          decay={1.4}
        />
      </group>
    </>
  )
}

const brassProps = { color: '#cda553', metalness: 1, roughness: 0.26 }

function Lacquer() {
  return <meshPhysicalMaterial color="#a3341f" roughness={0.45} clearcoat={1} clearcoatRoughness={0.28} />
}
