import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { DepthOfField, EffectComposer, ToneMapping, wrapEffect } from '@react-three/postprocessing'
import { Effect, EffectAttribute, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { S, useStore } from '../live/store'
import { between, paint, WORLDS } from '../worlds'
import { Book, COLUMNS, FIRST, PITCH } from './book'
import { drive, type Shot } from './rig'
import { rig } from './state'
import { room, SUN, TABLE, W, type Kit } from './rooms'

class Smear extends Effect {
  constructor() {
    super('Smear', `uniform float amount; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { vec4 c = inputColor; if (abs(amount) > .0004) { for (float i = 1.; i < 7.; i++) c += texture2D(inputBuffer, uv + vec2(amount * i / 6., 0.)) + texture2D(inputBuffer, uv - vec2(amount * i / 6., 0.)); c /= 13.; } outputColor = c; }`, { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map([['amount', new THREE.Uniform(0)]]) })
  }
  override update() { this.uniforms.get('amount')!.value = THREE.MathUtils.clamp(rig.speed * 0.006, -0.05, 0.05) }
}
const Whip = wrapEffect(Smear)

const shotOf = (page: string): Shot => (page === 'home' || page === 'enter' ? 'home' : page === 'room' ? 'room' : 'row')

function Room({ index, digits }: { index: number; digits: THREE.Texture }) {
  const gl = useThree((s) => s.gl), [kit, setKit] = useState<Kit | null>(null), group = useRef<THREE.Group>(null)
  const { symbol } = WORLDS[index], high = useStore((s) => s.tier === 'high')
  useEffect(() => { let on = true; room(index, gl).then((k) => on && setKit(k), () => on && S().set({ webgl: false })); return () => { on = false } }, [index, gl])
  const book = useMemo(() => (kit ? new Book(kit, digits, high) : null), [kit, digits, high])
  useEffect(() => () => book?.dispose(), [book])
  useFrame((_, dt) => {
    if (!book || !group.current) return
    const s = S(), view = s.views[symbol], here = s.place.page === 'room' && s.place.symbol === symbol
    group.current.visible = Math.abs(index - rig.at) < 1.35 || shotOf(s.place.page) === 'row'
    if (!group.current.visible) return
    if (view) book.update(view, new Set(s.open.filter((o) => o.instrument === symbol).map((o) => o.id)), s.reduced)
    book.tick(dt, here ? s.hover : null, here && s.who ? s.draft : null)
  })
  const column = (x: number) => {
    const v = S().views[symbol], i = Math.round((Math.abs(x) - FIRST) / PITCH)
    if (!v || i < 0 || i >= COLUMNS) return null
    const price = [...new Set((x > 0 ? v.asks : v.bids).map((o) => o.price))][i]
    return price === undefined ? null : `${x > 0 ? 'SELL' : 'BUY'}:${price}`
  }
  if (!kit || !book) return null
  return (
    <group ref={group} position-x={index * W}>
      <primitive object={kit.group} />
      <primitive object={book.group} />
      <mesh position={[0, 1.4, -TABLE.front - 0.3]}
        onPointerMove={(e) => { if (S().place.page === 'room') { const h = column(e.point.x - index * W); if (h !== S().hover) S().set({ hover: h }) } }}
        onPointerOut={() => S().hover && S().set({ hover: null })}
        onClick={(e) => { const h = S().place.page === 'room' ? column(e.point.x - index * W) : null; if (h && e.delta < 6) S().set({ draft: { ...S().draft, type: 'LIMIT', price: h.split(':')[1] } }) }}>
        <planeGeometry args={[TABLE.half * 2, 2.8]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent />
      </mesh>
    </group>
  )
}

function World() {
  const { camera, scene } = useThree(), sun = useRef<THREE.DirectionalLight>(null), dof = useRef<DepthOfFieldEffect>(null), high = useStore((s) => s.tier === 'high')
  const [wanted, setWanted] = useState<number[]>([]), [digits, setDigits] = useState<THREE.Texture | null>(null), focus = useMemo(() => new THREE.Vector3(), []), sky = useMemo(() => new THREE.Color(), [])
  useEffect(() => { new THREE.TextureLoader().load('/rooms/digits.webp', (t) => { t.anisotropy = 8; setDigits(t) }) }, [])
  useFrame(({ size }, dt) => {
    const s = S(), shot = shotOf(s.place.page), row = drive(camera as THREE.PerspectiveCamera, shot, size.width, size.height, dt, s.reduced)
    paint(rig.at); scene.background = sky.set(between(rig.at).sky)
    if (sun.current) { const x = Math.round(rig.at * W * 8) / 8; sun.current.target.position.set(x, 1, -2.7); sun.current.position.copy(sun.current.target.position).addScaledVector(SUN, -12); sun.current.target.updateMatrixWorld() }
    if (dof.current) { dof.current.target = focus.set(rig.at * W, 1.1, -TABLE.front); dof.current.bokehScale = THREE.MathUtils.damp(dof.current.bokehScale, shot === 'room' ? 3 : 0, 4, dt) }
    // The room we are in first, then its neighbours, then the rest if the whole row is shown.
    const here = Math.round(rig.at), next = shot === 'row' || row > 0.02 ? WORLDS.map((_, i) => i) : [here, here + 1, here - 1].filter((i) => i >= 0 && i < WORLDS.length)
    if (next.some((i) => !wanted.includes(i))) { const add = next.find((i) => !wanted.includes(i))!; setWanted([...wanted, add]) }
  }, -1)
  return (
    <>
      <directionalLight ref={sun} color={new THREE.Color(1, 0.93, 0.8)} intensity={3.2} castShadow shadow-mapSize={high ? [2048, 2048] : [1024, 1024]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-camera-near={2} shadow-camera-far={24} shadow-bias={-0.0004} shadow-normalBias={0.012} shadow-radius={2.2} />
      {digits && wanted.map((i) => <Room key={i} index={i} digits={digits} />)}
      {high && (
        <EffectComposer multisampling={4} enableNormalPass={false}>
          <DepthOfField ref={dof} worldFocusRange={15} bokehScale={0} resolutionScale={0.5} />
          <Whip />
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      )}
    </>
  )
}

export default function Stage() {
  const high = useStore((s) => s.tier === 'high')
  return (
    <Canvas className="stage" aria-hidden shadows={{ type: THREE.PCFShadowMap }} dpr={high ? [1, 1.75] : [1, 1.25]} camera={{ near: 0.5, far: 160, position: [0, 3, 14] }}
      gl={{ antialias: !high, powerPreference: 'high-performance', toneMapping: high ? THREE.NoToneMapping : THREE.NeutralToneMapping }} key={high ? 'high' : 'low'}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S().set(S().tier === 'high' ? { tier: 'low' } : { webgl: false }) })}
      onPointerMove={(e) => { rig.pointer.x = (e.clientX / innerWidth) * 2 - 1; rig.pointer.y = (e.clientY / innerHeight) * 2 - 1 }}>
      <World />
    </Canvas>
  )
}
