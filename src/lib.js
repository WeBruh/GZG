import { createClient } from '@supabase/supabase-js'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdfjs.GlobalWorkerOptions.workerSrc = worker

export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

export const ITEMS = {
  hint:   { n: 'Hint', r: 'Common', p: 40, d: 'Reveals the first letter and length of the answer' },
  extra:  { n: 'Extra Attempt', r: 'Common', p: 50, d: 'Retry once after a wrong answer, no penalty' },
  slow:   { n: 'Slow Time', r: 'Common', p: 60, d: '+10 seconds on the timer' },
  skip:   { n: 'Skip Question', r: 'Common', p: 50, d: 'Skip the current question' },
  double: { n: 'Double Damage', r: 'Rare', p: 120, d: 'Next hit deals 2x damage' },
  shield: { n: 'Shield', r: 'Rare', p: 100, d: 'Blocks one penalty' },
  revive: { n: 'Revive Potion', r: 'Legendary', p: 300, d: 'Continue the fight at 3 hearts after defeat' },
}
export const DEFAULT = { coins: 50, char: 'knight', lessons: [], inv: { revive: 1, hint: 2 }, stock: {}, done: [],
  stats: { wins: 0, losses: 0, answered: 0, correct: 0 } }

export const shuffle = a => [...a].sort(() => Math.random() - 0.5)
export const norm = s => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()

export function rollLoot(hard) {
  const w = hard ? [0.4, 0.4, 0.2] : [0.8, 0.18, 0.02]
  return Array.from({ length: 3 }, () => {
    const x = Math.random(), r = x < w[0] ? 'Common' : x < w[0] + w[1] ? 'Rare' : 'Legendary'
    return shuffle(Object.keys(ITEMS).filter(k => ITEMS[k].r === r))[0]
  })
}

export async function readFile(f) {
  if (f.name.toLowerCase().endsWith('.pdf')) {
    const d = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise
    let t = ''
    for (let i = 1; i <= d.numPages; i++) t += (await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' ') + '\n'
    return t
  }
  return f.text()
}

export async function generate(text, apiKey) {
  const prompt = `Analyze this lesson. Return ONLY JSON (no markdown fences):
{"reviewer":"a complete reviewer covering ALL topics, definitions and key facts, organized with headings and bullet lines","questions":[{"q":"question","answer":"short answer, 1-4 words","wrong":["plausible wrong 1","wrong 2","wrong 3"],"hint":"a clue without giving the answer"}]}
Make 15 questions drawn only from the lesson, answers short enough for identification.

LESSON:
${text.slice(0, 30000)}`
  let lastErr = 'AI error'
  for (const model of ['gemini-2.5-flash', 'gemini-2.5-flash-lite']) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8000 } }),
    })
    const j = await r.json()
    if (!r.ok) { lastErr = j.error?.message || 'AI error'; if (r.status === 400 || r.status === 403) break; continue }
    const raw = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').replace(/```json|```/g, '').trim()
    try { return JSON.parse(raw) } catch { lastErr = 'AI returned bad JSON, try again' }
  }
  throw new Error(lastErr)
}

export async function askAI(prompt, apiKey) {
  let lastError = 'AI did not return a story.'
  for (const model of ['gemini-2.5-flash', 'gemini-2.5-flash-lite']) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 600 } }),
    })
    const result = await response.json()
    if (!response.ok) {
      lastError = result.error?.message || `AI request failed (${response.status}).`
      if (response.status === 400 || response.status === 403) break
      continue
    }
    const text = (result.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('').trim()
    if (text) return text
    lastError = 'AI returned an empty response.'
  }
  throw new Error(lastError)
}
