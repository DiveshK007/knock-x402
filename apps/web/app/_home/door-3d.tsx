'use client'
// The 3D door: three.js through react-three-fiber, loaded lazily by story.tsx (never on /k or /approve).
// It is framed exactly over the SVG poster so the swap does not jump. Scroll drives it: crossing into step 1 knocks
// three times, the fanlight lights up (someone is home), the last step swings the door open, and the threshold after
// the story walks the camera through the doorway into the lit hall. It renders on demand: scroll, the pointer and a
// running animation ask for frames; a still door costs nothing.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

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
        camera={{ fov: 30, near: 0.1, far: 60 }}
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
const RAILS = 14

const easeOut = (x: number) => 1 - (1 - x) ** 3
const isWide = (w: number, h: number) => (w >= 1024 && w / h >= 1.15) || (w >= 640 && w / h >= 1.6)
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const lerp = THREE.MathUtils.lerp

// Same box as the SVG poster (viewBox 180 x 325 = 1.8 x 3.25 world units, centre at world y 1.425) and the same
// layout switch as story.css: side by side on wide screens (70% of the height, centre 67% across; 62% and lower on
// short landscape screens), stacked elsewhere (40% of the height, centre 33% down, clear of the header).
// `truck` slides the camera left while a lens shift keeps the door in place, so the reveal shows depth without
// tilting the street. `f` walks the camera through the doorway into the hall (0 outside, 1 inside).
function frame(cam: THREE.PerspectiveCamera, w: number, h: number, dolly: number, truck: number, f: number) {
  const wide = isWide(w, h)
  const short = wide && h < 560
  const H = wide ? (short ? 0.62 : 0.7) : 0.4
  const cy = wide ? (short ? 0.58 : 0.5) : 0.33
  const cx = wide ? 0.67 : 0.5
  cam.fov = 30
  const t = Math.tan(THREE.MathUtils.degToRad(15))
  const d = 3.25 / (2 * t * H)
  const halfH = t * d
  const x0 = -(cx - 0.5) * 2 * halfH * (w / h) - truck * d
  const y0 = 1.425 - (0.5 - cy) * 2 * halfH - dolly * 0.25
  const z0 = d * (1 - dolly)
  const fx = easeOut(Math.min(1, f * 1.6)) // x and y line up with the doorway in the first 60%: lean in
  const fz = f * f * (3 - 2 * f) // z travels the whole way: step through
  const x = THREE.MathUtils.lerp(x0 * (1 - dolly), 0, fx)
  const y = THREE.MathUtils.lerp(y0, 1.12, fx)
  cam.position.set(x, y, THREE.MathUtils.lerp(z0, -2.7, fz))
  cam.filmOffset = cam.getFilmWidth() * truck * (1 - fx)
  cam.fov = 30 + 20 * smooth(0.5, 1, f) // a wider lens inside the hall
  cam.updateProjectionMatrix()
  cam.lookAt(x, THREE.MathUtils.lerp(y0, 1.2, fx), cam.position.z - 5)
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
  // Area railings to the right of the step: one instanced draw for every baluster.
  const rails = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = new THREE.Matrix4()
    for (let i = 0; i < RAILS; i++) rails.current!.setMatrixAt(i, m.makeTranslation(0.98 + i * 0.12, 0.28, 0.62))
    rails.current!.instanceMatrix.needsUpdate = true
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
    if (k.knockReq) (k.knockAt = t), (k.knockReq = false)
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
    leaf.current!.position.z = -0.16 - Math.sin(t * 80) * 0.006 * k.shake
    ring.current!.rotation.x = -swing - k.lift
    // Step 1: the envelope comes up to the door and slides through the letter slot (scrubbed by scroll, reversible).
    const ep = (p - 0.06 - s1 * 1.2) / 0.2
    const m = letter.current
    if (m) {
      m.visible = !!letterMap && ep > 0 && ep < 1
      const a = easeInOut(Math.min(1, ep / 0.7))
      m.position.set(lerp(0.62, 0, a), lerp(1.3, 0.925, a), lerp(3.4, 0.03, a) - 0.34 * smooth(0.7, 1, ep))
      m.rotation.set(lerp(-0.12, -Math.PI / 2, smooth(0.4, 0.72, ep)), 0, lerp(0.18, 0, a))
    }
    glass.current!.emissiveIntensity = 0.08 + k.lit * 1.5
    lamp.current!.emissiveIntensity = 0.05 + k.lit * 2.2 // the lantern comes on with the fanlight: someone is home
    hall.current!.intensity = k.lit * 1.2 + k.open * 7 + 18 * flood
    spill.current!.intensity = k.open * 26 * (1 - smooth(0.3, 0.7, e))
    glowMat.current!.emissiveIntensity = 0.9 + 7 * flood
    gl.toneMappingExposure = 1 + 1.6 * flood
    frame(camera as THREE.PerspectiveCamera, size.width, size.height, k.open * 0.16, (0.05 + 0.13 * k.turn + 0.04 * k.ppx) * (1 - e), e)

    // Shadows: redraw the map only when something that casts one has moved.
    const key = `${leaf.current!.rotation.y.toFixed(4)} ${leaf.current!.position.z.toFixed(4)} ${ring.current!.rotation.x.toFixed(3)}`
    if (key !== k.shadowKey) (gl.shadowMap.needsUpdate = true), (k.shadowKey = key)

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
      new THREE.Vector2(-16, -0.17),
      new THREE.Vector2(16, -0.17),
      new THREE.Vector2(16, 12),
      new THREE.Vector2(-16, 12),
    ])
    const hole = new THREE.Path().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.5, 2.26)
    hole.absarc(0, 2.26, 0.5, 0, Math.PI, false)
    hole.lineTo(-0.5, 0)
    shape.holes.push(hole)
    return new THREE.ShapeGeometry(shape, 40)
  }, [])

  const stucco = <meshStandardMaterial color="#f4efe6" roughness={0.85} />
  const brass = <meshStandardMaterial color="#cda553" metalness={1} roughness={0.26} />
  const iron = <meshStandardMaterial color="#1d1b19" metalness={0.6} roughness={0.5} />

  return (
    <>
      <hemisphereLight args={['#ffffff', '#e2d8c6', 1.3]} />
      {/* High and in front, with a soft edge: the doorcase shades the wall without hard grey wedges. */}
      <directionalLight
        position={[-3, 7, 6]}
        intensity={2.7}
        color="#fff6e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={4}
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
        {/* stucco wall with an arched opening, pavement, step */}
        <mesh geometry={wall} castShadow receiveShadow>
          <meshStandardMaterial color="#fbf6ec" roughness={1} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.17, 20]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#d9cfbd" roughness={1} />
        </mesh>
        <mesh position={[0, -0.085, 0.24]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.17, 0.48]} />
          <meshStandardMaterial color="#cdc2ae" roughness={0.95} />
        </mesh>

        {/* the reveal: jambs and arch soffit give the wall its thickness */}
        {[-0.5, 0.5].map((x) => (
          <mesh key={x} position={[x, 1.13, -0.15]} rotation-y={x < 0 ? Math.PI / 2 : -Math.PI / 2} receiveShadow>
            <planeGeometry args={[0.3, 2.26]} />
            <meshStandardMaterial color="#e3d9c8" roughness={1} />
          </mesh>
        ))}
        <mesh position={[0, 2.26, -0.15]} rotation-x={Math.PI / 2} receiveShadow>
          <cylinderGeometry args={[0.5, 0.5, 0.3, 32, 1, true, Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#e3d9c8" roughness={1} side={THREE.BackSide} />
        </mesh>

        {/* the street: iron area railings beside the step and a bracket lantern on the right */}
        <instancedMesh ref={rails} args={[undefined, undefined, RAILS]} castShadow>
          <cylinderGeometry args={[0.011, 0.011, 0.9, 8]} />
          {iron}
        </instancedMesh>
        {[0.73, -0.08].map((y) => (
          <mesh key={y} position={[0.98 + ((RAILS - 1) * 0.12) / 2, y, 0.62]} castShadow>
            <boxGeometry args={[(RAILS - 1) * 0.12 + 0.05, 0.025, 0.025]} />
            {iron}
          </mesh>
        ))}
        <mesh position={[0.84, 2.12, 0.08]}>
          <boxGeometry args={[0.035, 0.022, 0.16]} />
          {iron}
        </mesh>
        <mesh position={[0.84, 2.05, 0.18]} castShadow>
          <boxGeometry args={[0.1, 0.16, 0.1]} />
          {iron}
        </mesh>
        <mesh position={[0.84, 2.05, 0.18]}>
          <boxGeometry args={[0.08, 0.135, 0.105]} />
          <meshStandardMaterial ref={lamp} color="#4a3a28" emissive="#ffc27a" emissiveIntensity={0.05} roughness={0.3} />
        </mesh>
        <mesh position={[0.84, 2.16, 0.18]}>
          <coneGeometry args={[0.08, 0.06, 4, 1, false, Math.PI / 4]} />
          {iron}
        </mesh>

        {/* doorcase: pilasters, capitals, entablature and cornice, arch moulding */}
        {[-0.61, 0.61].map((x) => (
          <group key={x}>
            <mesh position={[x, 1.41, 0.035]} castShadow receiveShadow>
              <boxGeometry args={[0.18, 2.82, 0.07]} />
              {stucco}
            </mesh>
            <mesh position={[x, 2.78, 0.05]} castShadow>
              <boxGeometry args={[0.23, 0.06, 0.1]} />
              {stucco}
            </mesh>
            <mesh position={[x, 0.06, 0.05]} castShadow>
              <boxGeometry args={[0.23, 0.12, 0.1]} />
              {stucco}
            </mesh>
          </group>
        ))}
        <mesh position={[0, 2.905, 0.06]} castShadow receiveShadow>
          <boxGeometry args={[1.64, 0.17, 0.12]} />
          {stucco}
        </mesh>
        <mesh position={[0, 3.01, 0.09]} castShadow>
          <boxGeometry args={[1.76, 0.05, 0.18]} />
          {stucco}
        </mesh>
        <mesh position={[0, 2.26, 0.01]} castShadow>
          <torusGeometry args={[0.555, 0.045, 12, 48, Math.PI]} />
          {stucco}
        </mesh>

        {/* fanlight: glass that warms up once someone is home, glazing bars, transom */}
        <mesh position={[0, 2.26, -0.2]}>
          <circleGeometry args={[0.5, 40, 0, Math.PI]} />
          <meshStandardMaterial
            ref={glass}
            color="#6f604d"
            emissive="#f6c983"
            emissiveIntensity={0.08}
            roughness={0.3}
          />
        </mesh>
        {Array.from({ length: 7 }, (_, i) => {
          const a = ((i + 1) * Math.PI) / 8
          return (
            <mesh key={i} position={[Math.cos(a) * 0.25, 2.26 + Math.sin(a) * 0.25, -0.18]} rotation-z={a}>
              <boxGeometry args={[0.5, 0.016, 0.02]} />
              {stucco}
            </mesh>
          )
        })}
        <mesh position={[0, 2.26, -0.17]}>
          <circleGeometry args={[0.12, 20, 0, Math.PI]} />
          {stucco}
        </mesh>
        <mesh position={[0, 2.23, -0.16]} castShadow receiveShadow>
          <boxGeometry args={[1, 0.06, 0.08]} />
          {stucco}
        </mesh>

        {/* the door leaf, hinged on the left, opening inwards */}
        <group ref={leaf} position={[-0.5, 0, -0.16]}>
          <mesh position={[0.495, 1.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.99, 2.2, 0.06]} />
            <Lacquer />
          </mesh>
          {[
            [1.9, 0.36],
            [1.3, 0.6],
            [0.49, 0.54],
          ].flatMap(([y, h]) =>
            [0.29, 0.71].map((x) => (
              <group key={`${x}-${y}`} position={[x, y, 0.03]}>
                <mesh position-z={0.003} receiveShadow>
                  <boxGeometry args={[0.34, h, 0.008]} />
                  <meshStandardMaterial color="#5e1c10" roughness={0.6} />
                </mesh>
                <mesh position-z={0.012} castShadow receiveShadow>
                  <boxGeometry args={[0.3, h - 0.04, 0.02]} />
                  <Lacquer />
                </mesh>
              </group>
            )),
          )}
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

        {/* the hall behind the door: dark warm walls, a lamp, light spilling out over the step */}
        <mesh position={[0, 1.6, -2.2]}>
          <boxGeometry args={[3, 3.2, 3.8]} />
          <meshStandardMaterial color="#4a3426" roughness={1} side={THREE.BackSide} />
        </mesh>
        <mesh position={[0, 1.5, -4.08]}>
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
        <primitive object={spillAt} position={[0, -0.17, 2.2]} />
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
