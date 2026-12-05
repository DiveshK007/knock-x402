'use client'
// The 3D door: three.js through react-three-fiber, loaded lazily by story.tsx (never on /k or /approve).
// It is framed exactly over the SVG poster so the swap does not jump. Scroll drives it: crossing into step 1 knocks
// three times, the fanlight lights up (someone is home), and the last step swings the door open onto a warm hall.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

type Props = { name: string; progress: RefObject<number>; onReady: () => void }

export default function Door3D(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)
  const [ready, setReady] = useState(false)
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
        shadows
        dpr={[1, 1.75]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ fov: 30, near: 0.1, far: 60 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping // keeps the lacquer red and stucco close to the CSS tokens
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

// Same box as the SVG poster (viewBox 180 x 325 = 1.8 x 3.25 world units, centre at world y 1.425):
// wide screens 74% of the height with its centre 68% across, phones 44% of the height with its centre 30% down.
function frame(cam: THREE.PerspectiveCamera, w: number, h: number, dolly: number) {
  const wide = w >= 768
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
  const d = 3.25 / (2 * t * (wide ? 0.74 : 0.44))
  const halfH = t * d
  const x = wide ? -0.36 * halfH * (w / h) : 0
  const y = 1.425 - (wide ? 0 : 0.4 * halfH)
  cam.position.set(x * (1 - dolly), y - dolly * 0.25, d * (1 - dolly))
  cam.lookAt(cam.position.x, cam.position.y, 0)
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

function Scene({ name, progress, onReady }: Props) {
  const { gl, scene, camera, size } = useThree()
  const world = useRef<THREE.Group>(null)
  const leaf = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Group>(null)
  const glass = useRef<THREE.MeshStandardMaterial>(null)
  const hall = useRef<THREE.PointLight>(null)
  const spill = useRef<THREE.SpotLight>(null)
  const plate = useMemo(() => plateTexture(name), [name])
  const spillAt = useMemo(() => new THREE.Object3D(), [])
  const glow = useMemo(() => glowTexture(), [])
  useEffect(() => () => plate.dispose(), [plate])

  // Reflections for the brass and the lacquer's clear coat.
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.35
    pm.dispose()
    return () => {
      scene.environment = null
      env.dispose()
    }
  }, [gl, scene])

  const s = useRef({ open: 0, lit: 0, turn: 0, tilt: 0, shake: 0, knockAt: -9, lastRap: -1, prevP: -1, px: 0, py: 0 })
  useEffect(() => {
    const k = s.current
    const fine = matchMedia('(pointer: fine)').matches
    const move = (e: PointerEvent) => {
      k.px = (e.clientX / innerWidth) * 2 - 1
      k.py = (e.clientY / innerHeight) * 2 - 1
    }
    if (fine) addEventListener('pointermove', move, { passive: true })
    const raf = requestAnimationFrame(() => onReady())
    return () => {
      removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((state, dt) => {
    const k = s.current
    const p = progress.current ?? 0
    const t = state.clock.elapsedTime
    dt = Math.min(dt, 0.1)
    // One knock when the door first appears (the page's single unprompted moment), one each time step 1 arrives.
    if (k.knockAt === -9 && t > 0.9 && p < 0.08) k.knockAt = t
    if (k.prevP < 0) k.prevP = p // opened mid-page: no knock for a step already passed
    if (k.prevP < 0.14 && p >= 0.14) k.knockAt = t
    k.prevP = p
    // A rap lifts the ring slowly and lets it fall fast; the door shudders when it lands.
    const kt = t - k.knockAt
    let swing = 0
    if (kt >= 0 && kt < RAP * 3) {
      const ph = (kt % RAP) / RAP
      swing = 0.7 * (ph < 0.62 ? Math.sin((ph / 0.62) * (Math.PI / 2)) : Math.cos(((ph - 0.62) / 0.38) * (Math.PI / 2)))
    }
    const rap = kt >= 0 && kt < RAP * 3 ? Math.floor(kt / RAP) : -1
    if (rap !== k.lastRap) {
      if (k.lastRap >= 0) k.shake = 1 // the previous rap just landed
      k.lastRap = rap
    }
    k.shake = THREE.MathUtils.damp(k.shake, 0, 14, dt)

    k.open = THREE.MathUtils.damp(k.open, smooth(0.72, 0.97, p), 4, dt)
    k.lit = THREE.MathUtils.damp(k.lit, smooth(0.18, 0.4, p), 3, dt)
    const turn = -0.24 * smooth(0.36, 0.62, p) * (1 - smooth(0.72, 0.95, p)) + k.px * 0.07
    k.turn = THREE.MathUtils.damp(k.turn, turn, 3, dt)
    k.tilt = THREE.MathUtils.damp(k.tilt, k.py * 0.025, 3, dt)

    world.current!.rotation.set(k.tilt, k.turn, 0)
    leaf.current!.rotation.y = k.open * 1.3
    leaf.current!.position.z = -0.16 - Math.sin(t * 80) * 0.006 * k.shake
    ring.current!.rotation.x = -swing
    glass.current!.emissiveIntensity = 0.08 + k.lit * 1.5
    hall.current!.intensity = k.lit * 1.2 + k.open * 7
    spill.current!.intensity = k.open * 26
    frame(camera as THREE.PerspectiveCamera, size.width, size.height, k.open * 0.16)
  })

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

  return (
    <>
      <hemisphereLight args={['#ffffff', '#e2d8c6', 1.45]} />
      <directionalLight
        position={[-5, 5.5, 4]}
        intensity={2.5}
        color="#fffaf1"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={20}
      />
      <group ref={world} position={[0, 0, 0]}>
        {/* stucco wall with an arched opening, pavement, step */}
        <mesh geometry={wall} castShadow receiveShadow>
          <meshStandardMaterial color="#fbf6ec" roughness={1} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.17, 6]} receiveShadow>
          <planeGeometry args={[32, 12]} />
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

        {/* the hall behind the door: dark warm walls, a lamp, light spilling out over the step */}
        <mesh position={[0, 1.6, -2.2]}>
          <boxGeometry args={[3, 3.2, 3.8]} />
          <meshStandardMaterial color="#4a3426" roughness={1} side={THREE.BackSide} />
        </mesh>
        <mesh position={[0, 1.5, -4.08]}>
          <planeGeometry args={[3, 3]} />
          <meshStandardMaterial color="#2a1d14" emissive="#ffffff" emissiveMap={glow} emissiveIntensity={0.9} />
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
  return <meshPhysicalMaterial color="#a3341f" roughness={0.45} clearcoat={1} clearcoatRoughness={0.16} />
}
