// All sounds are synthesized (no audio files needed). Swap in mp3s later if you want.
let ctx = null, muted = localStorage.getItem('sq_mute') === '1', track = null
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())
document.addEventListener('pointerdown', () => ctx && ctx.state === 'suspended' && ctx.resume())
const N = n => 440 * Math.pow(2, (n - 69) / 12)
function tone(f, t0, d, type = 'square', v = 0.05, f2) {
  const c = ac(), o = c.createOscillator(), g = c.createGain()
  o.type = type; o.frequency.setValueAtTime(f, t0)
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d)
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d)
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02)
}
function noise(t0, d, v = 0.08) {
  const c = ac(), b = c.createBuffer(1, c.sampleRate * d, c.sampleRate), x = b.getChannelData(0)
  for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length)
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = v; s.connect(g).connect(c.destination); s.start(t0)
}
export const isMuted = () => muted
export function setMuted(m) { muted = m; localStorage.setItem('sq_mute', m ? '1' : '0'); if (m) { cur && cur.pause(); cur = null } else if (track) music(track, true) }

export function sfx(name) {
  if (muted) return
  const t = ac().currentTime
  if (name === 'correct') [72, 76, 79].forEach((n, i) => tone(N(n), t + i * 0.07, 0.15, 'square', 0.05))
  if (name === 'hit') { noise(t, 0.2, 0.12); tone(180, t, 0.2, 'sawtooth', 0.06, 50) }
  if (name === 'wrong') { tone(220, t, 0.25, 'sawtooth', 0.06, 110); tone(160, t + 0.12, 0.3, 'sawtooth', 0.06, 70) }
  if (name === 'shield') { tone(600, t, 0.3, 'triangle', 0.08, 1200); noise(t, 0.1, 0.04) }
  if (name === 'power') [76, 81, 88].forEach((n, i) => tone(N(n), t + i * 0.06, 0.12, 'triangle', 0.07))
  if (name === 'gameover') [60, 57, 53, 48].forEach((n, i) => tone(N(n), t + i * 0.28, 0.4, 'sawtooth', 0.06))
  if (name === 'victory') [72, 72, 72, 76, 79, 84].forEach((n, i) => tone(N(n), t + i * 0.13, 0.25, 'square', 0.06))
  if (name === 'click') tone(700, t, 0.05, 'square', 0.04)
}

const FILES = { menu: '/audio/home.mp3', battle: '/audio/battle.mp3' }
const els = {}
let cur = null
function el(tr) { return (els[tr] ||= Object.assign(new Audio(FILES[tr]), { loop: true, volume: 0.45 })) }
function tryPlay(a) { a.play().catch(() => document.addEventListener('pointerdown', () => track && cur === a && a.play(), { once: true })) }
export function music(tr, force) {
  if (tr === track && !force) return
  if (cur) { cur.pause(); cur = null }
  track = tr
  if (!tr || muted) return
  cur = el(tr); cur.currentTime = 0; tryPlay(cur)
}
