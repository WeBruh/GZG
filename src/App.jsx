import React, { useState, useEffect, useRef } from 'react'
import { sb, ITEMS, DEFAULT, shuffle, norm, rollLoot, readFile, generate, askAI } from './lib.js'
import Battle3D from './Battle3D.jsx'
import FxCanvas from './FxCanvas.jsx'
import { sfx, music, isMuted, setMuted } from './sound.js'

function Mute() {
  const [m, setM] = useState(isMuted())
  return <button onClick={() => { setMuted(!m); setM(!m) }}>{m ? '🔇' : '🔊'}</button>
}

const HEROES = { knight: 'Knight', robot: 'Robot', mage: 'Mage' }
const BOSSES = ['Ignis, Fire Demon', 'Grimhorn, Minotaur', 'Cerberus, Hell Hound']
const ENVS = { forest: 'Eternal Garden', cave: 'Sandy Cave', lava: 'Lava Cavern', dungeon: 'Torch Dungeon' }
const GUEST_SAVE_KEY = 'gzg_guest_save'
const GEMINI_KEY = 'sq_key'

function getGeminiKey() {
  return localStorage.getItem(GEMINI_KEY) || localStorage.getItem('gemini_key') || ''
}

function readGuestSave() {
  const stored = localStorage.getItem(GUEST_SAVE_KEY)
  if (!stored) return DEFAULT
  const data = JSON.parse(stored)
  return {
    ...DEFAULT,
    ...data,
    inv: { ...DEFAULT.inv, ...data.inv },
    stock: { ...DEFAULT.stock, ...data.stock },
    stats: { ...DEFAULT.stats, ...data.stats },
    lessons: Array.isArray(data.lessons) ? data.lessons : [],
    done: Array.isArray(data.done) ? data.done : [],
  }
}

export default function App() {
  const [user, setUser] = useState(null), [save, setSave] = useState(null)
  const [guestMode, setGuestMode] = useState(false)
  const [guestSave, setGuestSave] = useState(readGuestSave)
  const loaded = useRef(false)
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null))
    const { data: l } = sb.auth.onAuthStateChange((_, s) => setUser(s?.user ?? null))
    return () => l.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    loaded.current = false
    if (!user) return setSave(null)
    sb.from('saves').select('data').eq('user_id', user.id).maybeSingle().then(({ data }) => {
      setSave({ ...DEFAULT, ...(data?.data || {}) }); loaded.current = true
    })
  }, [user])
  useEffect(() => {
    if (!user || !save || !loaded.current) return
    const t = setTimeout(() => sb.from('saves').upsert({ user_id: user.id, data: save, updated_at: new Date().toISOString() }), 800)
    return () => clearTimeout(t)
  }, [save])
  useEffect(() => {
    if (guestMode) localStorage.setItem(GUEST_SAVE_KEY, JSON.stringify(guestSave))
  }, [guestMode, guestSave])
  if (guestMode) return <Game user={{ email: 'Guest Player', isGuest: true }} save={guestSave} setSave={setGuestSave} onLogout={() => setGuestMode(false)} />
  if (!user) return <Auth onGuest={() => setGuestMode(true)} />
  if (!save) return <div className="wrap">Loading...</div>
  return <Game user={user} save={save} setSave={setSave} onLogout={() => sb.auth.signOut()} />
}

function Auth({ onGuest }) {
  const [email, setE] = useState(''), [pw, setP] = useState(''), [msg, setM] = useState(''), [up, setUp] = useState(false)
  const go = async () => {
    const r = up ? await sb.auth.signUp({ email, password: pw }) : await sb.auth.signInWithPassword({ email, password: pw })
    setM(r.error?.message || (up && !r.data.session ? 'Check your email to confirm.' : ''))
  }
  return (
    <div className="home"><div className="wrap" style={{ maxWidth: 420 }}>
      <h1 className="logo">GZG</h1>
      <div className="card">
        <input placeholder="Email" value={email} onChange={e => setE(e.target.value)} />
        <input placeholder="Password" type="password" value={pw} onChange={e => setP(e.target.value)} />
        <button onClick={go}>{up ? 'Sign Up' : 'Log In'}</button>
        <button onClick={() => setUp(!up)}>{up ? 'Have account?' : 'New hero?'}</button>
        <button onClick={onGuest}>Continue as Guest</button>
        <div className="msg">{msg}</div>
      </div>
    </div>
    </div>
  )
}

function Game({ user, save, setSave, onLogout }) {
  const [view, setView] = useState('home'), [tab, setTab] = useState('play')
  const [cfg, setCfg] = useState({ lesson: save.lessons[0]?.id, hard: false, env: 'forest', level: 1 })
  const [result, setResult] = useState(null)
  useEffect(() => { if (view !== 'battle') music('menu') }, [view])
  const upd = f => setSave(s => f(s))
  const give = (k, n = 1) => upd(s => ({ ...s, inv: { ...s.inv, [k]: (s.inv[k] || 0) + n } }))
  const use = k => { if (!(save.inv[k] > 0)) return false; upd(s => ({ ...s, inv: { ...s.inv, [k]: s.inv[k] - 1 } })); return true }
  const lesson = save.lessons.find(l => l.id === cfg.lesson)
  const cleared = lv => save.done.includes(`${cfg.lesson}:${lv}`)

  if (view === 'reviewer') return (
    <div className="wrap"><h2>📖 Reviewer: {lesson.title}</h2>
      <div className="card rev">{lesson.reviewer}</div>
      <button onClick={() => setView('battle')}>⚔ Begin Boss Fight</button><button onClick={() => setView('home')}>Back</button></div>)

  if (view === 'battle') return (
    <Battle lesson={lesson} cfg={cfg} char={save.char} inv={save.inv} use={use} give={give} onLeave={() => setView('home')}
      onEnd={(win, pts, loot) => {
        upd(s => {
          const inv = { ...s.inv }; if (win) loot.forEach(k => inv[k] = (inv[k] || 0) + 1)
          const key = `${cfg.lesson}:${cfg.level}`
          return { ...s, inv, coins: s.coins + pts + (win ? 50 * cfg.level : 0),
            done: win && !s.done.includes(key) ? [...s.done, key] : s.done,
            stats: { ...s.stats, wins: s.stats.wins + (win ? 1 : 0), losses: s.stats.losses + (win ? 0 : 1) } }
        })
        setResult({ win, pts, loot }); setView(win ? 'reward' : 'home')
      }} />)

  if (view === 'reward') return (
    <div className="wrap"><h1>🏆 Victory!</h1><p>+{result.pts + 50 * cfg.level} coins</p>
      <div className="grid">{result.loot.map((k, i) => <div className="card" key={i}><h3 className={ITEMS[k].r}>{ITEMS[k].n}</h3><div className={ITEMS[k].r}>{ITEMS[k].r}</div>{ITEMS[k].d}</div>)}</div>
      <button onClick={() => setView('home')}>Home</button></div>)

  return (
    <div className="home"><div className="wrap">
      <div className="bar"><h1 className="logo">GZG</h1><div>💰 {save.coins} <Mute /><button onClick={onLogout}>{user.isGuest ? 'Exit Guest' : 'Logout'}</button></div></div>
      <div>{['play', 'lessons', 'heroes', 'inventory', 'shop', 'profile'].map(t => <button key={t} className={tab === t ? 'sel' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {result && !result.win && <div className="card msg">You were defeated. Study the reviewer and try again!</div>}
      {tab === 'play' && (save.lessons.length === 0 ? <div className="card">Upload a lesson first (Lessons tab).</div> : <div className="card">
        <h2>Start Game</h2>
        <select value={cfg.lesson} onChange={e => setCfg({ ...cfg, lesson: e.target.value })}>{save.lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
        <select value={cfg.hard ? 'h' : 'e'} onChange={e => setCfg({ ...cfg, hard: e.target.value === 'h' })}><option value="e">Easy: Multiple Choice</option><option value="h">Hard: Identification</option></select>
        <select value={cfg.env} onChange={e => setCfg({ ...cfg, env: e.target.value })}>{Object.entries(ENVS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select value={cfg.level} onChange={e => setCfg({ ...cfg, level: +e.target.value })}>
          {[1, 2, 3].map(l => <option key={l} value={l} disabled={l > 1 && !cleared(l - 1)}>Boss {l}: {BOSSES[l - 1]}{cleared(l) ? ' ✔' : l > 1 && !cleared(l - 1) ? ' 🔒' : ''}</option>)}</select>
        <button onClick={() => { setResult(null); setView('reviewer') }}>▶ Start (read reviewer first)</button>
      </div>)}
      {tab === 'lessons' && <Lessons save={save} upd={upd} />}
      {tab === 'heroes' && <div className="grid">{Object.entries(HEROES).map(([k, n]) => <HeroCard key={k} k={k} name={n} sel={save.char === k} onPick={() => upd(s => ({ ...s, char: k }))} />)}</div>}
      {tab === 'inventory' && <div className="grid">{Object.entries(ITEMS).map(([k, it]) => <div className="card" key={k}><h3 className={it.r}>{it.n}</h3>x{save.inv[k] || 0}<br />{it.d}</div>)}</div>}
      {tab === 'shop' && <><div className="grid shopgrid">{Object.entries(ITEMS).map(([k, it]) => {
        const st = save.stock[k] ?? 10
        return <div className="card" key={k}><h3 className={it.r}>{it.n}</h3><div className={it.r}>{it.r}</div>{it.d}<br />💰 {it.p} | Stock {st} | Owned {save.inv[k] || 0}<br />
          <button disabled={save.coins < it.p || st < 1} onClick={() => upd(s => ({ ...s, coins: s.coins - it.p, stock: { ...s.stock, [k]: st - 1 }, inv: { ...s.inv, [k]: (s.inv[k] || 0) + 1 } }))}>Buy</button></div>
      })}</div><Keeper name={user.email.split('@')[0]} topic={(lesson && lesson.title) || 'your lesson'} /></>}
      {tab === 'profile' && <Profile user={user} save={save} />}
    </div></div>
  )
}

function Profile({ user, save }) {
  const [key, setKey] = useState(getGeminiKey)
  const s = save.stats
  return <div className="card"><h2>{user.email}</h2>
    <p>Wins {s.wins} | Losses {s.losses}<br />Answered {s.answered} | Correct {s.correct}<br />Bosses cleared: {save.done.length}/{save.lessons.length * 3}</p>
    <h3>Gemini API key (free)</h3><input type="password" value={key} placeholder="AIza..." onChange={e => { setKey(e.target.value); localStorage.setItem(GEMINI_KEY, e.target.value) }} />
    <small>Get one free at aistudio.google.com/apikey. Saved only in this browser.</small></div>
}

function Lessons({ save, upd }) {
  const [text, setText] = useState(''), [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const key = getGeminiKey()
  const add = async () => {
    if (!key) return setErr('Add your free Gemini API key in Profile.')
    if (text.length < 100) return setErr('Lesson is too short.')
    setBusy(true); setErr('')
    try {
      const g = await generate(text, key)
      upd(s => ({ ...s, lessons: [...s.lessons, { id: crypto.randomUUID(), title: title || 'Untitled lesson', reviewer: g.reviewer, questions: g.questions }] }))
      setText(''); setTitle('')
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return <>
    <div className="card"><h2>Upload Lesson</h2>
      <input placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} />
      <input type="file" accept=".pdf,.txt,.md" onChange={async e => { const f = e.target.files[0]; if (f) { setText(await readFile(f)); setTitle(t => t || f.name.replace(/\.\w+$/, '')) } }} />
      <textarea rows={6} placeholder="...or paste lesson text" value={text} onChange={e => setText(e.target.value)} />
      <button disabled={busy} onClick={add}>{busy ? 'AI analyzing...' : 'Generate Reviewer + Questions'}</button><div className="msg">{err}</div></div>
    <h2>My Lessons</h2>
    {save.lessons.map(l => <div className="card bar" key={l.id}><span>{l.title} ({l.questions.length} Qs)</span>
      <button onClick={() => upd(s => ({ ...s, lessons: s.lessons.filter(x => x.id !== l.id) }))}>Delete</button></div>)}
  </>
}

function Battle({ lesson, cfg, char, inv, use, give, onEnd, onLeave }) {
  const { hard, level } = cfg
  const maxT = 60
  const [qs, setQs] = useState(() => shuffle(lesson.questions).slice(0, 8).map(q => ({ ...q, choices: shuffle([q.answer, ...q.wrong]) })))
  const [bossHp, setBossHp] = useState(qs.length * 10 * (0.8 + level * 0.1)), [maxHp] = useState(bossHp)
  const [hp, setHp] = useState(5), [pts, setPts] = useState(0), [t, setT] = useState(maxT), [ans, setAns] = useState('')
  const [fx, setFx] = useState({ dbl: false, shield: false, extra: false }), [hint, setHint] = useState(''), [msg, setMsg] = useState(''), [hit, setHit] = useState(null)
  const [loot, setLoot] = useState([]), [over, setOver] = useState(false), done = useRef(false)
  const q = qs[0]
  const [hitKey, setHitKey] = useState(0), [dmgs, setDmgs] = useState([]), [taunt, setTaunt] = useState('Prepare to be studied...')
  const addDmg = (side, text) => { const id = Math.random(); setDmgs(d => [...d, { id, side, text }]); setTimeout(() => setDmgs(d => d.filter(x => x.id !== id)), 1100) }
  const say = bad => { const L = bad ? ['Pathetic!', 'Did you even read?', 'Your mind is weak!', 'Is that all?'] : ['Impossible...', 'Argh! Lucky!', 'You will pay!']; setTaunt(L[Math.floor(Math.random() * L.length)]); setTimeout(() => setTaunt(''), 2200) }
  useEffect(() => { const id = setTimeout(() => setTaunt(''), 2500); return () => clearTimeout(id) }, [])
  useEffect(() => { music('battle'); return () => music(null) }, [])
  const boss = { src: `/boss${level}.png` }
  const [fxs, setFxs] = useState([])
  const addFx = (name, target) => setFxs(f => [...f, { id: Math.random(), name, target }])
  const HERO_FX = { knight: 'slash', robot: 'boom', mage: 'mage' }
  const [heroAnim, setHeroAnim] = useState(null), [bossAnim, setBossAnim] = useState(null), [locked, setLocked] = useState(false), [leave, setLeave] = useState(false), fxc = useRef()
  const play = (who, name) => (who === 'hero' ? setHeroAnim : setBossAnim)({ name, key: Math.random() })
  const win = () => {
    if (locked) return
    setLocked(true)
    setTimeout(() => { play('boss', 'die'); fxc.current?.spawn('bossDie'); sfx('gameover') }, 600)
    setTimeout(() => finish(true), 3600)
  }

  const finish = (win) => { if (done.current) return; done.current = true; sfx(win ? 'victory' : 'gameover'); onEnd(win, pts, win ? rollLoot(hard) : []) }
  const next = (list, bh) => { setHint(''); setAns(''); setT(maxT); setQs(list); if (bh <= 0 || list.length === 0) win() }
  useEffect(() => { if (over || locked || leave) return; const id = setInterval(() => setT(x => x - 1), 1000); return () => clearInterval(id) }, [over, locked, leave])
  useEffect(() => { if (t <= 0 && !over && !locked) wrong('Time up!') }, [t])

  const flash = (who) => { setHit(null); setHitKey(k => k + 1); setTimeout(() => setHit(who), 0) }
  const right = () => {
    sfx('correct')
    const bh = bossHp - 10 * (fx.dbl ? 2 : 1); setBossHp(bh); setPts(p => p + 10); setFx(f => ({ ...f, dbl: false })); play('hero', 'atk'); const dbl = fx.dbl; setTimeout(() => { flash('boss'); play('boss', 'hit'); sfx('hit'); addFx(HERO_FX[char], 'boss'); addDmg('boss', '-' + 10 * (dbl ? 2 : 1)); if (dbl) addFx('pillar', 'boss') }, 260); say(false)
    setMsg('Correct! ✨')
    if (Math.random() < 0.35) { const k = shuffle(['hint', 'extra', 'slow', 'double', 'shield', 'skip'])[0]; give(k); setMsg(`Correct! Power-up: ${ITEMS[k].n}`); sfx('power') }
    next(qs.slice(1), bh)
  }
  const wrong = (why) => {
    if (locked) return
    if (fx.extra && why !== 'Time up!') { setFx(f => ({ ...f, extra: false })); setMsg('Wrong, but Extra Attempt! Try again'); return }
    play('boss', 'atk'); fxc.current?.spawn('bossAtk', { level }); say(true)
    if (fx.shield) { setFx(f => ({ ...f, shield: false })); setMsg(`${why} Shield blocked it!`); setTimeout(() => { addFx('dome', 'player'); sfx('shield') }, 650) }
    else {
      const nh = hp - 1; setHp(nh); setPts(p => Math.max(0, p - 5)); setMsg(`${why} -1 ❤ (answer: ${q.answer})`)
      setTimeout(() => { flash('player'); play('hero', 'hit'); sfx('wrong'); addDmg('player', '-1 HP') }, 650)
      if (nh <= 0) { setLocked(true); setTimeout(() => { play('hero', 'die'); fxc.current?.spawn('spirit') }, 900); setTimeout(() => { setOver(true); sfx('gameover') }, 2400) }
    }
    next([...qs.slice(1), q], bossHp)
  }
  const submit = a => { if (over || locked) return; norm(a) === norm(q.answer) ? right() : wrong('Wrong!') }
  const power = k => {
    if (over || locked || !use(k)) return
    sfx('power'); play('hero', 'cast'); fxc.current?.spawn('cast', { kind: k, col: { hint: '#ffe14a', extra: '#6bff8a', slow: '#4fe3ff', double: '#ff8a2a', shield: '#7aa8ff', skip: '#ffffff' }[k] })
    if (k === 'hint') setHint(q.hint || `Starts with "${q.answer[0]}", ${q.answer.length} letters`)
    if (k === 'extra') setFx(f => ({ ...f, extra: true }))
    if (k === 'slow') setT(x => x + 10)
    if (k === 'double') setFx(f => ({ ...f, dbl: true }))
    if (k === 'shield') { setFx(f => ({ ...f, shield: true })); addFx('dome', 'player') }
    if (k === 'skip') next(qs.slice(1), bossHp)
  }
  const revive = () => { if (use('revive')) { setHp(3); setOver(false); setLocked(false); setT(maxT); play('hero', 'revive'); sfx('power'); fxc.current?.spawn('cast', { kind: 'revive', col: '#ffd24a' }) } }

  const pct = Math.max(0, t) / maxT, tc = t > 20 ? '#4fe3ff' : t > 10 ? '#ffd24a' : '#ff4a4a'
  return (
    <div className="battle">
      <Battle3D char={char} env={cfg.env} boss={boss} hit={hit} fxs={fxs} heroAnim={heroAnim} bossAnim={bossAnim} onFxDone={id => setFxs(f => f.filter(x => x.id !== id))} />
      <FxCanvas ref={fxc} />
      <button className="back" onClick={() => setLeave(true)}>← Leave</button>
      {leave && <div className="overlay"><h2>Leave the fight?</h2><p>Progress and rewards for this fight will be lost.</p><button onClick={() => setLeave(false)}>Keep fighting</button><button onClick={onLeave}>Leave</button></div>}
      <div className="grade" /><div key={'f' + hitKey} className={'fl ' + (hit || '')} />{hp <= 2 && <div className="vig" />}
      <div className="topbar"><div className="tb-l"><button className="back" onClick={() => setLeave(true)}>← Leave</button><Mute /></div>
        <div className="tb-m"><div className="bname">{BOSSES[level - 1]}</div><div className="bossbar"><div style={{ width: Math.max(0, bossHp / maxHp * 100) + '%' }} /></div></div>
        <div className="tb-r"><span className="hearts">{'❤'.repeat(Math.max(0, hp))}</span><span>{fx.shield ? '🛡 ' : ''}{fx.dbl ? '⚡x2 ' : ''}⭐ {pts}</span></div></div>
      <div className={'timer-ring' + (t <= 10 ? ' urgent' : '')}>
        <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" className="trk" /><circle cx="50" cy="50" r="44" className="prg" transform="rotate(-90 50 50)" style={{ stroke: tc, strokeDasharray: 276.5, strokeDashoffset: 276.5 * (1 - pct) }} /></svg>
        <b style={{ color: tc }}>{Math.max(0, t)}</b></div>
      {q && <div className="hud top qtop"><div className="qbox"><b>{q.q}</b>{hint && <div>💡 {hint}</div>}<div className="msg">{msg}</div></div></div>}
      {taunt && <div className="taunt">{taunt}</div>}
      {dmgs.map(d => <div key={d.id} className={'dmg ' + d.side}>{d.text}</div>)}
      {q && <div className="choices" key={q.q}>
        {hard ? <><input autoFocus value={ans} placeholder="Type your answer" onChange={e => setAns(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit(ans)} /><button style={{ animationDelay: '.15s' }} onClick={() => submit(ans)}>⚔ Attack</button></>
          : q.choices.map((c, i) => <button key={c} style={{ animationDelay: i * 0.12 + 's, ' + (0.6 + i * 0.12) + 's' }} onClick={() => submit(c)}><b>{String.fromCharCode(65 + i)}</b> {c}</button>)}</div>}
      {q && <div className="hud bot slim"><div className="row pw">{['hint', 'extra', 'slow', 'double', 'shield', 'skip'].map(k => <button key={k} disabled={!(inv[k] > 0)} onClick={() => power(k)}>{ITEMS[k].n} x{inv[k] || 0}</button>)}</div></div>}
      {over && <div className="overlay"><h1>💀 Game Over</h1>
        {inv.revive > 0 && <button onClick={revive}>Use Revive Potion (x{inv.revive})</button>}
        <button onClick={() => finish(false)}>Return Home</button></div>}
    </div>
  )
}

function HeroCard({ k, name, sel, onPick }) {
  const [m, setM] = useState({ x: 0, y: 0, on: false }), [fi, setFi] = useState(0)
  const fxName = { knight: 'slash', robot: 'boom', mage: 'mage' }[k], N = { slash: 7, boom: 8, mage: 7 }[fxName]
  useEffect(() => { if (!sel) return; const id = setInterval(() => setFi(i => (i + 1) % (N + 4)), 110); return () => clearInterval(id) }, [sel, N])
  const move = e => { const r = e.currentTarget.getBoundingClientRect(); setM({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5, on: true }) }
  return (
    <div role="button" tabIndex={0} aria-pressed={sel} className={'card hero ' + (sel ? 'sel' : '')} onMouseMove={move} onMouseLeave={() => setM({ x: 0, y: 0, on: false })} onClick={onPick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick() } }}>
      <div className="stage" style={{ transform: `translate(${m.x * 46}px, ${m.y * 20}px) rotate(${m.x * 14}deg) scale(${m.on ? 1.12 : 1})` }}>
        <img className={'sprite ' + (sel ? 'act-' + k : '')} src={`/${k}.png`} />
        {sel && fi < N && <img className={'hfx fx-' + k} src={`/fx/${fxName}_${fi}.png`} />}
      </div>
      <div>{name}</div>{sel && <div className="chosen">✔ CHOSEN</div>}
    </div>
  )
}

const ADVICE = [
  'Read the reviewer BEFORE the fight, little scholar. Knowledge is the only armor that never breaks.',
  'Wrong answers bleed hearts. A Shield costs coins... ignorance costs far more.',
  'Hard mode rewards the bold. But only if you remember what you read.',
  'Keep a Revive Potion. Death comes for the unprepared. Always.',
  'Use a Hint when the timer burns low. A clue is cheaper than a funeral.',
  'Study in short bursts, then rest. The dead cannot cram.',
]
const STORIES = [
  (n, t) => `There was a student named ${n}. "I'll wing ${t}," they laughed, and closed the reviewer. The boss asked its first question. ${n} stared at the blank. The timer reached zero... and the lights went out. On quiet nights, you can still hear ${n} whispering a wrong answer. Study, or join them.`,
  (n, t) => `${n} skipped ${t} and played all night instead. At dawn the boss came knocking, hungry. Every wrong answer took a heart, then a memory, then a name. They say ${n} forgot even their own. Don't be ${n}.`,
  (n, t) => `Long ago, ${n} bought only potions and never opened the reviewer on ${t}. The potions ran out first. The boss was patient... it is always patient. Now ${n} stands at the back of my shop, silent, still waiting for the right answer.`,
]
function Keeper({ name, topic }) {
  const [full, setFull] = useState(`Hehehe... a visitor. I am the Keeper. Buy what you need, ${name}... or ask me for advice. Or a story.`)
  const [txt, setTxt] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { setTxt(''); let i = 0; const id = setInterval(() => { i += 2; setTxt(full.slice(0, i)); if (i >= full.length) clearInterval(id) }, 28); return () => clearInterval(id) }, [full])
  const advice = () => setFull(ADVICE[Math.floor(Math.random() * ADVICE.length)])
  const story = async () => {
    const key = getGeminiKey()
    if (!key) {
      setFull(STORIES[Math.floor(Math.random() * STORIES.length)](name, topic))
      return
    }
    setBusy(true); setFull('...let me remember...')
    try {
      setFull(await askAI(`You are a creepy shopkeeper in a study RPG. Tell a scary story of about 80 words about a student named ${name} who did not study "${topic}" and was defeated by a boss. No gore. End with one short line of study advice. Plain text only.`, key))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown AI error'
      setFull(`The Keeper could not reach the spirits: ${message}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="keeper">
      <div className="bubble">{txt}<span className="caret">▌</span><div><button disabled={busy} onClick={advice}>Advice</button><button disabled={busy} onClick={story}>Scary story</button></div></div>
      <img src="/keeper.webp" alt="Shop keeper" />
    </div>
  )
}
