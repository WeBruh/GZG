import React, { useRef, useEffect, useMemo } from 'react'
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber'
import { TextureLoader, NearestFilter, AdditiveBlending, CanvasTexture } from 'three'
import META from './fxmeta.json'

function Sprite({ src, x, y, z, h, breathe = 0, role, anim }) {
  const tex = useLoader(TextureLoader, src)
  tex.magFilter = NearestFilter
  const ref = useRef(), A = useRef({ name: null, t0: -1e9 })
  const w = h * (tex.image.width / tex.image.height)
  useEffect(() => { if (anim) A.current = { name: anim.name, t0: performance.now() } }, [anim && anim.key])
  useFrame(({ clock }) => {
    const el = clock.elapsedTime, n = A.current.name, age = (performance.now() - A.current.t0) / 1000, m = ref.current, boss = role === 'boss'
    let dx = 0, dy = Math.sin(el * 1.6 + x) * 0.07, dz = 0, rz = 0, sx = 1 + Math.sin(el * 1.3) * breathe * 0.4, sy = 1 + Math.sin(el * 1.6) * breathe, op = 1, col = 'N'
    if (n === 'hit' && age < 0.5) { const k = 1 - age / 0.5; dx += Math.sin(age * 80) * 0.25 * k; dz += (boss ? -0.9 : 0.6) * Math.sin(Math.min(age / 0.5, 1) * Math.PI); sy *= 1 - 0.07 * k; if (age < 0.22) col = '#ff7a7a' }
    if (n === 'atk' && !boss && age < 0.55) { const s = Math.sin(age / 0.55 * Math.PI); dx += 2.0 * s; dz -= 3.4 * s; sy += 0.1 * s; rz = -0.18 * s }
    if (n === 'atk' && boss && age < 1.0) { if (age < 0.4) { const p = age / 0.4; sx *= 1 + 0.08 * p; sy *= 1 + 0.08 * p; dx += Math.sin(age * 90) * 0.08 * p; if (p > 0.5) col = '#ff9a8a' } else if (age < 0.7) dz += 2.0 * Math.sin((age - 0.4) / 0.3 * Math.PI) }
    if (n === 'cast' && age < 0.6) { dy += 0.7 * Math.sin(age / 0.6 * Math.PI); if (age < 0.3) col = '#fff4a8' }
    if (n === 'die' && !boss) { const p = Math.min(age / 1.1, 1), e = 1 - (1 - p) * (1 - p); rz = -1.45 * e; dy -= 0.85 * e; dx -= 0.3 * e; op = 1 - 0.3 * e; col = p > 0.3 ? '#9a9aaa' : '#ff7a7a' }
    if (n === 'revive' && !boss) { const p = Math.min(age / 0.7, 1); rz = -1.45 * (1 - p); dy -= 0.85 * (1 - p); if (age < 0.5) col = '#ffe9a0' }
    if (n === 'die' && boss) { const p = Math.min(age / 2.2, 1); dx += p < 0.6 ? Math.sin(age * 85) * (0.04 + 0.45 * p) : 0; dy -= 0.9 * p * p; sx *= 1 + 0.2 * p; sy *= 1 + 0.2 * p
      col = p < 0.55 ? (Math.floor(age / 0.08) % 2 ? 'F' : '#ff3a3a') : 'F'; op = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.3) }
    m.position.set(x + dx, y + dy, z + dz); m.rotation.z = rz; m.scale.set(sx, sy, 1); m.material.opacity = op
    if (col === 'N') m.material.color.set('#ffffff'); else if (col === 'F') m.material.color.setRGB(2.6, 2.2, 2.2); else m.material.color.set(col)
  })
  return (
    <mesh ref={ref}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} transparent alphaTest={0.02} />
    </mesh>
  )
}

function glow(stops, ring) {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')
  if (ring) {
    g.strokeStyle = '#ff2a2a'; g.lineWidth = 7; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke()
    g.lineWidth = 3; g.beginPath(); g.arc(128, 128, 90, 0.3, 2.4); g.stroke(); g.beginPath(); g.arc(128, 128, 90, 3.5, 5.6); g.stroke()
    for (let k = 0; k < 4; k++) { g.save(); g.translate(128, 128); g.rotate(k * Math.PI / 2); g.fillStyle = '#ff2a2a'; g.fillRect(-4, -126, 8, 26); g.restore() }
  } else {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([p, col]) => r.addColorStop(p, col))
    g.fillStyle = r; g.fillRect(0, 0, 256, 256)
  }
  return new CanvasTexture(c)
}

function BossFx({ y, z, dead }) {
  const aura = useMemo(() => glow([[0, 'rgba(255,40,20,.85)'], [0.5, 'rgba(160,0,30,.35)'], [1, 'rgba(0,0,0,0)']]), [])
  const shadow = useMemo(() => glow([[0, 'rgba(0,0,0,.8)'], [1, 'rgba(0,0,0,0)']]), [])
  const ring = useMemo(() => glow(null, true), [])
  const a = useRef(), r = useRef(), v = useRef(1)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime; v.current += ((dead ? 0 : 1) - v.current) * 0.06
    a.current.material.opacity = (0.55 + Math.sin(t * 2.2) * 0.2) * v.current; a.current.scale.setScalar(1 + Math.sin(t * 2.2) * 0.05)
    r.current.rotation.z = -t * 0.7; r.current.material.opacity = (0.6 + Math.sin(t * 5) * 0.25) * v.current
  })
  return <>
    <mesh position={[0, 0.05, z + 0.3]} scale={[1, 0.22, 1]}><planeGeometry args={[11, 11]} /><meshBasicMaterial map={shadow} transparent depthWrite={false} /></mesh>
    <mesh ref={a} position={[0, y, z - 0.6]}><planeGeometry args={[17, 17]} /><meshBasicMaterial map={aura} transparent depthWrite={false} blending={AdditiveBlending} /></mesh>
    <mesh ref={r} position={[0, y + 0.4, z + 0.2]}><planeGeometry args={[9, 9]} /><meshBasicMaterial map={ring} transparent depthWrite={false} blending={AdditiveBlending} /></mesh>
  </>
}

function Dust() {
  const ref = useRef()
  const pos = useMemo(() => Float32Array.from({ length: 150 }, (_, i) => i % 3 === 0 ? (Math.random() - 0.5) * 22 : i % 3 === 1 ? Math.random() * 9 : -12 + Math.random() * 18), [])
  useFrame((_, dt) => { const p = ref.current.geometry.attributes.position; for (let i = 1; i < p.array.length; i += 3) { p.array[i] += dt * 0.35; if (p.array[i] > 9) p.array[i] = 0 } p.needsUpdate = true })
  return <points ref={ref}><bufferGeometry><bufferAttribute attach="attributes-position" array={pos} count={50} itemSize={3} /></bufferGeometry><pointsMaterial size={0.09} color="#7fe8ff" transparent opacity={0.6} depthWrite={false} blending={AdditiveBlending} /></points>
}

const boss0 = t => t === 'boss'
function Fx({ id, name, target, onDone }) {
  const m = META[name]
  const texs = useLoader(TextureLoader, Array.from({ length: m.n }, (_, i) => `/fx/${name}_${i}.png`))
  const ref = useRef(), t0 = useRef(null), done = useRef(false)
  if (m.nearest) texs.forEach(t => (t.magFilter = NearestFilter))
  const boss = target === 'boss', H = m.h * (boss0(target) ? 1.5 : 1)
  const y = m.anchor === 'bottom' ? (boss ? 0.1 : -0.5) + H / 2 : (boss ? 4.2 : 1)
  useFrame(({ clock }) => {
    if (t0.current === null) t0.current = clock.elapsedTime
    const i = Math.floor((clock.elapsedTime - t0.current) * m.fps)
    if (i >= m.n) { if (!done.current) { done.current = true; onDone(id) } return }
    if (ref.current.material.map !== texs[i]) { ref.current.material.map = texs[i]; ref.current.material.needsUpdate = true }
  })
  return (
    <mesh ref={ref} position={[boss ? 0 : -2.2, y, boss ? -4.3 : 2.6]} renderOrder={10}>
      <planeGeometry args={[H * m.aspect, H]} />
      <meshBasicMaterial map={texs[0]} transparent depthWrite={false} blending={m.add ? AdditiveBlending : 1} />
    </mesh>
  )
}

function Backdrop({ env }) {
  const tex = useLoader(TextureLoader, `/env-${env}-blur.jpg`)
  const h = 26, w = h * (tex.image.width / tex.image.height)
  return <mesh position={[0, 5, -16]}><planeGeometry args={[Math.max(w, 46), h]} /><meshBasicMaterial map={tex} fog={false} /></mesh>
}

function Rig({ hit }) {
  const { camera } = useThree()
  const t0 = useRef(-9)
  useEffect(() => { if (hit) t0.current = performance.now() }, [hit])
  useFrame(({ clock }) => {
    const age = (performance.now() - t0.current) / 1000, e = clock.elapsedTime
    const s = age < 0.5 ? (1 - age / 0.5) * (hit === 'player' ? 0.25 : 0.14) : 0
    camera.position.set(Math.sin(e * 0.4) * 0.25 + Math.sin(e * 90) * s, 2.7 + Math.cos(e * 70) * s, 7)
    camera.lookAt(0, 3.6, -6)
  })
  return null
}

export default function Battle3D({ char, env, boss, hit, fxs = [], onFxDone = () => {}, heroAnim, bossAnim }) {
  return (
    <Canvas camera={{ fov: 55 }} style={{ position: 'absolute', inset: 0 }}>
      <color attach="background" args={['#000']} />
      <Rig hit={hit} />
      <React.Suspense fallback={null}>
        <Backdrop env={env} />
        <BossFx y={4.6} z={-5} dead={bossAnim && bossAnim.name === 'die'} />
        <Sprite src={boss.src} role="boss" x={0} y={4.7} z={-5} h={9.4} breathe={0.012} anim={bossAnim} />
        <Dust />
        <Sprite src={`/${char}_back.png`} x={-2.2} y={1.0} z={2.2} h={char === 'robot' ? 3.2 : 2.6} role="hero" anim={heroAnim} />
        {fxs.map(f => <Fx key={f.id} {...f} onDone={onFxDone} />)}
      </React.Suspense>
    </Canvas>
  )
}
