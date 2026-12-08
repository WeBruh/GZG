import React, { useRef, useEffect, useImperativeHandle, forwardRef } from 'react'

const BOSS = { x: 0.5, y: 0.4 }, HERO = { x: 0.25, y: 0.68 }
const PAL = {
  1: { core: '#fff6d0', mid: '#ff9a1a', halo: '#9b3bff' },   // fire demon: orange/white lightning, purple halo
  2: { core: '#ffe9ff', mid: '#ff4ad8', halo: '#6a1bff' },   // minotaur: purple shockwave
  3: { core: '#ffe0e0', mid: '#ff2a2a', halo: '#7a0000' },   // cerberus: red claws
}
const CAST = { hint: '#ffe14a', extra: '#6bff8a', slow: '#4fe3ff', double: '#ff8a2a', shield: '#7aa8ff', skip: '#ffffff', revive: '#ffd24a' }
const rnd = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

function bolt(ax, ay, bx, by, amp, segs = 18) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, pts = [[ax, ay]]
  for (let i = 1; i < segs; i++) { const s = i / segs, j = rnd(-amp, amp) * Math.sin(s * Math.PI); pts.push([ax + dx * s + nx * j, ay + dy * s + ny * j]) }
  pts.push([bx, by]); return pts
}
function stroke(g, pts, w, col, blur, alpha = 1) {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = w; g.shadowColor = col; g.shadowBlur = blur; g.lineJoin = g.lineCap = 'round'; g.stroke(); g.globalAlpha = 1
}
function orb(g, x, y, r, col, alpha = 1) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, col); gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.globalAlpha = alpha; g.fillStyle = gr; g.shadowBlur = 0; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1
}
function ring(g, x, y, r, col, w, alpha) { g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = w; g.shadowColor = col; g.shadowBlur = 18; g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0, 0, 7); g.stroke(); g.globalAlpha = 1 }
function parts(e, dt, g) {
  e.p.forEach(p => {
    p.life -= dt; if (p.life <= 0) return
    p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt
    orb(g, p.x, p.y, p.r, p.col, clamp(p.life / p.max))
  })
  e.p = e.p.filter(p => p.life > 0)
}
const mk = (x, y, col, n, o) => Array.from({ length: n }, () => { const a = rnd(0, 6.28), s = rnd(o.s0, o.s1); return { x: x + rnd(-(o.sp || 0), o.sp || 0), y, vx: Math.cos(a) * s * (o.flat || 1), vy: Math.sin(a) * s + (o.up || 0), g: o.g, r: rnd(o.r0, o.r1), life: rnd(o.l0, o.l1), max: o.l1, col } }) 

const DUR = { bossAtk: 1.25, bossDie: 3.0, cast: 1.5, spirit: 3.0 }

function draw(g, W, H, e, age, dt) {
  const A = { x: W * BOSS.x, y: H * BOSS.y }, B = { x: W * HERO.x, y: H * HERO.y }
  if (e.type === 'bossAtk') {
    const pal = PAL[e.level] || PAL[1], L = e.level
    if (age < 0.45) { const p = age / 0.45; orb(g, A.x, A.y, 14 + 56 * p, pal.mid, 0.9)
      for (let i = 0; i < 9; i++) { const a = rnd(0, 6.28), l = rnd(20, 40 + 60 * p); stroke(g, [[A.x, A.y], [A.x + Math.cos(a) * l, A.y + Math.sin(a) * l]], 2, pal.core, 10, 0.9) } }
    if (age >= 0.4 && age < 0.85) {
      const f = 1 - (age - 0.4) / 0.45 * 0.5
      if (L === 1) { const P = bolt(A.x, A.y, B.x, B.y - 40, 46); stroke(g, P, 34, pal.halo, 40, 0.3 * f); stroke(g, P, 14, pal.mid, 24, 0.95 * f); stroke(g, P, 4, pal.core, 10, f)
        for (let k = 0; k < 2; k++) stroke(g, bolt(A.x, A.y, B.x + rnd(-70, 70), B.y + rnd(-60, 30), 70, 14), 3, pal.core, 14, 0.8 * f) }
      if (L === 2) { const s = { x: A.x, y: H * 0.66 }; const P = bolt(s.x, s.y, B.x, B.y + 50, 26, 22)
        stroke(g, P, 40, pal.halo, 40, 0.35 * f); stroke(g, P, 16, pal.mid, 26, 0.95 * f); stroke(g, P, 5, pal.core, 10, f)
        const p = (age - 0.4) / 0.45; ring(g, s.x, s.y, 40 + (B.x - s.x) * -p * 0.9, pal.mid, 6, 0.8 * (1 - p)) }
      if (L === 3) { for (let k = 0; k < 3; k++) { const pr = clamp((age - 0.4 - k * 0.07) / 0.14); if (pr <= 0) continue
        const sx = B.x + 120 + k * 46, sy = B.y - 190, ex = B.x - 70 + k * 46, ey = B.y + 110, cx = sx + (ex - sx) * pr, cy = sy + (ey - sy) * pr
        const P = [[sx, sy], [(sx + cx) / 2 + 14, (sy + cy) / 2], [cx, cy]]; stroke(g, P, 24, pal.halo, 30, 0.4 * f); stroke(g, P, 11, pal.mid, 20, f); stroke(g, P, 3, pal.core, 8, f) }
        stroke(g, bolt(A.x, A.y, B.x, B.y - 60, 40, 14), 3, pal.mid, 16, 0.5 * f) }
    }
    if (age >= 0.75 && age < 1.2) { const p = (age - 0.75) / 0.45; orb(g, B.x, B.y - 30, 40 + 150 * p, pal.mid, 0.9 * (1 - p)); ring(g, B.x, B.y + 30, 30 + 220 * p, pal.core, 5, 0.9 * (1 - p)) }
  }
  if (e.type === 'bossDie') {
    if (age < 1.3) for (let i = 0; i < 3; i++) { const x = A.x + rnd(-130, 130), y = A.y + rnd(-170, 170); stroke(g, bolt(x, y, x + rnd(-60, 60), y + rnd(-60, 60), 14, 5), 2.5, '#fff1b0', 12, rnd(0.4, 0.9)) }
    if (age >= 1.1 && !e.burst) { e.burst = 1; e.p = mk(A.x, A.y, '#ff9a1a', 90, { s0: 120, s1: 700, r0: 4, r1: 16, l0: 0.9, l1: 1.9, g: 260 }).concat(mk(A.x, A.y, '#ffffff', 40, { s0: 80, s1: 420, r0: 3, r1: 8, l0: 0.6, l1: 1.3, g: 120 })) }
    if (age >= 1.1) [0, 0.18, 0.36].forEach((d, i) => { const p = clamp((age - 1.1 - d) / 0.9); if (p > 0 && p < 1) ring(g, A.x, A.y, 30 + (300 + i * 90) * p, i ? '#ff6a1a' : '#fff1b0', 10 - 6 * p, 1 - p) })
    if (age > 1.05 && age < 1.6) { const p = (age - 1.05) / 0.55, a = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7; g.globalAlpha = 0.85 * a; g.fillStyle = '#fff'; g.shadowBlur = 0; g.fillRect(0, 0, W, H); g.globalAlpha = 1; orb(g, A.x, A.y, 120 + 380 * p, '#ff9a1a', a) }
  }
  if (e.type === 'cast') {
    const col = e.col
    if (!e.burst) { e.burst = 1; e.p = mk(B.x, B.y + 60, col, 36, { s0: 20, s1: 120, r0: 3, r1: 9, l0: 0.7, l1: 1.4, up: -170, sp: 70 }) }
    const p = clamp(age / 0.9); ring(g, B.x, B.y + 60, 20 + 130 * p, col, 8 - 5 * p, 1 - p); if (age > 0.2) ring(g, B.x, B.y + 60, 20 + 100 * clamp((age - 0.2) / 0.9), '#fff', 4, 1 - clamp((age - 0.2) / 0.9))
    if (e.kind === 'revive') { const a = age < 0.4 ? age / 0.4 : clamp(1 - (age - 0.4) / 1.0); const gr = g.createLinearGradient(0, 0, 0, B.y + 70); gr.addColorStop(0, 'rgba(255,210,74,0)'); gr.addColorStop(1, 'rgba(255,240,170,.9)')
      g.globalAlpha = a; g.fillStyle = gr; g.shadowBlur = 0; g.fillRect(B.x - 55, 0, 110, B.y + 70); g.globalAlpha = 1 }
  }
  if (e.type === 'spirit') { if (!e.burst) { e.burst = 1; e.p = mk(B.x, B.y + 20, '#a8c8ff', 26, { s0: 5, s1: 40, r0: 4, r1: 10, l0: 1.6, l1: 3, up: -60, sp: 50, flat: 0.5 }) } }
  parts(e, dt, g)
}

export default forwardRef(function FxCanvas(_, ref) {
  const cv = useRef(), list = useRef([])
  useImperativeHandle(ref, () => ({ spawn: (type, o = {}) => { list.current.push({ type, t0: performance.now(), p: [], ...o }) } }))
  useEffect(() => {
    let raf, last = performance.now()
    const loop = () => {
      const c = cv.current; if (!c) return
      const W = c.clientWidth, H = c.clientHeight; if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
      const g = c.getContext('2d'), now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now
      g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'
      list.current = list.current.filter(e => (now - e.t0) / 1000 < DUR[e.type])
      list.current.forEach(e => draw(g, W, H, e, (now - e.t0) / 1000, dt))
      g.shadowBlur = 0; raf = requestAnimationFrame(loop)
    }
    loop(); return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={cv} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 2, pointerEvents: 'none' }} />
})
export { CAST }
