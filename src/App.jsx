import React, { useState, useEffect, useRef } from 'react'
import { sb, ITEMS, DEFAULT, shuffle, norm, rollLoot, readFile, generate } from './lib.js'
import Battle3D from './Battle3D.jsx'
import { sfx, music, isMuted, setMuted } from './sound.js'

function Mute() {
  const [m, setM] = useState(isMuted())
  return <button onClick={() => { setMuted(!m); setM(!m) }}>{m ? '🔇' : '🔊'}</button>
}

const HEROES = { knight: 'Knight', robot: 'Robot', mage: 'Mage' }
const BOSSES = ['Ignis, Fire Demon', 'Grimhorn, Minotaur', 'Cerberus, Hell Hound']
const ENVS = { forest: 'Eternal Garden', cave: 'Sandy Cave', lava: 'Lava Cavern', dungeon: 'Torch Dungeon' }
const GUEST_SAVE_KEY = 'gzg_guest_save'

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
    <Battle lesson={lesson} cfg={cfg} char={save.char} inv={save.inv} use={use} give={give}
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
      {tab === 'heroes' && <div className="grid">{Object.entries(HEROES).map(([k, n]) => <div key={k} className={'card ' + (save.char === k ? 'sel' : '')}><img className="sprite" src={`/${k}.png`} /><div>{n}</div><button onClick={() => upd(s => ({ ...s, char: k }))}>{save.char === k ? 'Selected' : 'Select'}</button></div>)}</div>}
      {tab === 'inventory' && <div className="grid">{Object.entries(ITEMS).map(([k, it]) => <div className="card" key={k}><h3 className={it.r}>{it.n}</h3>x{save.inv[k] || 0}<br />{it.d}</div>)}</div>}
      {tab === 'shop' && <div className="grid">{Object.entries(ITEMS).map(([k, it]) => {
        const st = save.stock[k] ?? 10
        return <div className="card" key={k}><h3 className={it.r}>{it.n}</h3><div className={it.r}>{it.r}</div>{it.d}<br />💰 {it.p} | Stock {st} | Owned {save.inv[k] || 0}<br />
          <button disabled={save.coins < it.p || st < 1} onClick={() => upd(s => ({ ...s, coins: s.coins - it.p, stock: { ...s.stock, [k]: st - 1 }, inv: { ...s.inv, [k]: (s.inv[k] || 0) + 1 } }))}>Buy</button></div>
      })}</div>}
      {tab === 'profile' && <Profile user={user} save={save} />}
    </div></div>
  )
}

function Profile({ user, save }) {
  const [key, setKey] = useState(localStorage.getItem('gemini_key') || '')
  const s = save.stats
  return <div className="card"><h2>{user.email}</h2>
    <p>Wins {s.wins} | Losses {s.losses}<br />Answered {s.answered} | Correct {s.correct}<br />Bosses cleared: {save.done.length}/{save.lessons.length * 3}</p>
    <h3>Google Gemini API key</h3><input type="password" value={key} placeholder="AIza..." onChange={e => { setKey(e.target.value); localStorage.setItem('gemini_key', e.target.value) }} />
    <small>Saved only in this browser.</small></div>
}

function Lessons({ save, upd }) {
  const [text, setText] = useState(''), [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const key = localStorage.getItem('gemini_key')
  const add = async () => {
    if (!key) return setErr('Add your Google Gemini API key in Profile.')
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

function Battle({ lesson, cfg, char, inv, use, give, onEnd }) {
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

  const finish = (win) => { if (done.current) return; done.current = true; sfx(win ? 'victory' : 'gameover'); onEnd(win, pts, win ? rollLoot(hard) : []) }
  const next = (list, bh) => { setHint(''); setAns(''); setT(maxT); setQs(list); if (bh <= 0 || list.length === 0) finish(true) }
  useEffect(() => { if (over) return; const id = setInterval(() => setT(x => x - 1), 1000); return () => clearInterval(id) }, [over])
  useEffect(() => { if (t <= 0 && !over) wrong('Time up!') }, [t])

  const flash = (who) => { setHit(null); setHitKey(k => k + 1); setTimeout(() => setHit(who), 0) }
  const right = () => {
    sfx('hit'); sfx('correct')
    const bh = bossHp - 10 * (fx.dbl ? 2 : 1); setBossHp(bh); setPts(p => p + 10); setFx(f => ({ ...f, dbl: false })); flash('boss'); addFx(HERO_FX[char], 'boss'); addDmg('boss', '-' + 10 * (fx.dbl ? 2 : 1)); say(false); if (fx.dbl) addFx('pillar', 'boss')
    setMsg('Correct! ✨')
    if (Math.random() < 0.35) { const k = shuffle(['hint', 'extra', 'slow', 'double', 'shield', 'skip'])[0]; give(k); setMsg(`Correct! Power-up: ${ITEMS[k].n}`); sfx('power') }
    next(qs.slice(1), bh)
  }
  const wrong = (why) => {
    if (fx.extra && why !== 'Time up!') { setFx(f => ({ ...f, extra: false })); setMsg('Wrong, but Extra Attempt! Try again'); return }
    if (fx.shield) { setFx(f => ({ ...f, shield: false })); setMsg(`${why} Shield blocked it!`); addFx('dome', 'player'); sfx('shield') }
    else { setHp(h => { if (h - 1 <= 0) { setOver(true); sfx('gameover') }; return h - 1 }); setPts(p => Math.max(0, p - 5)); flash('player'); addFx('orb', 'player'); sfx('wrong'); addDmg('player', '-1 HP'); say(true); setMsg(`${why} -1 ❤ (answer: ${q.answer})`) }
    next([...qs.slice(1), q], bossHp)
  }
  const submit = a => { if (over) return; norm(a) === norm(q.answer) ? right() : wrong('Wrong!') }
  const power = k => {
    if (over || !use(k)) return
    sfx('power')
    if (k === 'hint') setHint(q.hint || `Starts with "${q.answer[0]}", ${q.answer.length} letters`)
    if (k === 'extra') setFx(f => ({ ...f, extra: true }))
    if (k === 'slow') setT(x => x + 10)
    if (k === 'double') setFx(f => ({ ...f, dbl: true }))
    if (k === 'shield') { setFx(f => ({ ...f, shield: true })); addFx('dome', 'player') }
    if (k === 'skip') next(qs.slice(1), bossHp)
  }
  const revive = () => { if (use('revive')) { setHp(3); setOver(false); setT(maxT) } }

  const pct = Math.max(0, t) / maxT, tc = t > 20 ? '#4fe3ff' : t > 10 ? '#ffd24a' : '#ff4a4a'
  return (
    <div className="battle">
      <Battle3D char={char} env={cfg.env} boss={boss} hit={hit} fxs={fxs} onFxDone={id => setFxs(f => f.filter(x => x.id !== id))} />
      <div className="grade" /><div key={'f' + hitKey} className={'fl ' + (hit || '')} />{hp <= 2 && <div className="vig" />}
      <div className="hud top"><div className="bname">{BOSSES[level - 1]}</div><div className="bossbar"><div style={{ width: Math.max(0, bossHp / maxHp * 100) + '%' }} /></div>
        <div className="bar"><span>{'❤'.repeat(Math.max(0, hp))}{fx.shield ? ' 🛡' : ''}{fx.dbl ? ' ⚡x2' : ''}</span><span><Mute /></span><span>⭐ {pts}</span></div></div>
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
