import type { HostState, Media, PublicQuestion, PublicState, Question, RankRow } from './types'

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

function seeded(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/** Stable shuffle that never returns the original order (for >1 items). */
export function shuffle<T>(arr: T[], seed: string): T[] {
  const rnd = seeded(seed)
  const a = [...arr]
  for (let tries = 0; tries < 10; tries++) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]]
    }
    if (a.length < 2 || a.some((x, i) => x !== arr[i])) break
  }
  return a
}

type MediaResolver = (m: Media) => Media

export function publicQuestion(q: Question, resolve: MediaResolver = m => m): PublicQuestion {
  const p: PublicQuestion = { id: q.id, type: q.type, prompt: q.prompt, media: q.media && resolve(q.media), points: q.points }
  if (q.type === 'abcd') { p.options = q.options; if (isMulti(q)) p.multi = true }
  if (q.type === 'free' && (q.answerCount ?? 1) > 1) p.answerCount = q.answerCount
  if (q.type === 'order') p.options = shuffle(q.options ?? [], q.id)
  if (q.type === 'match') {
    p.left = (q.pairs ?? []).map(x => x[0])
    p.right = shuffle((q.pairs ?? []).map(x => x[1]), q.id)
  }
  if (q.type === 'slider' && q.slider) {
    const { min, max, step, unit } = q.slider
    p.slider = { min, max, step, unit }
  }
  return p
}

/** ABCD: correct letters; several letters mean several correct answers. */
export const correctLetters = (q: Question) => [...(q.correct ?? '')].filter(c => LETTERS.includes(c))
export const isMulti = (q: Question) => q.type === 'abcd' && correctLetters(q).length > 1

/** Free text with several answers: list of distinct answers, each with its accepted spellings. */
function freeAnswers(q: Question): string[][] {
  const multi = (q.answerCount ?? 1) > 1
  const parts = (q.correct ?? '').split(';').map(s => s.trim()).filter(Boolean)
  return multi ? parts.map(p => p.split('/').map(s => s.trim()).filter(Boolean)) : [parts]
}

export function solutionText(q: Question): string {
  switch (q.type) {
    case 'abcd':
      return correctLetters(q).map(l => `${l}: ${q.options?.[LETTERS.indexOf(l)] ?? ''}`).join('\n')
    case 'free': {
      const list = freeAnswers(q).map(a => a.join(' / '))
      return (q.answerCount ?? 1) > 1 ? `${q.answerCount} gesucht:\n` + list.map(a => '• ' + a).join('\n') : list.join('')
    }
    case 'slider': return `${q.slider?.correct}${q.slider?.unit ? ' ' + q.slider.unit : ''}`
    case 'order': return (q.options ?? []).map((o, i) => `${i + 1}. ${o}`).join('\n')
    case 'match': return (q.pairs ?? []).map(([l, r]) => `${l} → ${r}`).join('\n')
  }
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ß]/g, '')

/** Suggestion for free text answers: full points if it matches an accepted answer. */
export function suggestFree(q: Question, value: unknown): number {
  const n = q.answerCount ?? 1
  const given = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && !!v.trim()).map(norm)
  const answers = freeAnswers(q).map(a => a.map(norm).filter(Boolean))
  // each correct answer counts once, however often a team wrote it
  const hits = answers.filter(a => given.some(g => a.includes(g))).length
  return half(q.points * Math.min(hits, n) / n)
}

/** Point steps for manual grading of a free text question. */
export function gradeSteps(q: Question): number[] {
  const n = q.answerCount ?? 1
  if (n <= 1) return [0, q.points / 2, q.points]
  return [...new Set(Array.from({ length: n + 1 }, (_, k) => half(q.points * k / n)))]
}

const half = (x: number) => Math.round(x * 2) / 2

/** Points for automatically graded types. Free text returns undefined (manual). */
export function autoScore(q: Question, value: unknown): number | undefined {
  if (value === undefined || value === null) return 0
  switch (q.type) {
    case 'abcd': {
      const ok = correctLetters(q)
      if (ok.length <= 1) return value === q.correct ? q.points : 0
      // several correct: right picks minus wrong picks, never below 0
      const picked = [...String(value)].filter(c => LETTERS.includes(c))
      const hits = picked.filter(c => ok.includes(c)).length, wrong = picked.length - hits
      return half(q.points * Math.max(0, hits - wrong) / ok.length)
    }
    case 'free': return undefined
    case 'slider': {
      const s = q.slider!
      return Math.abs(Number(value) - s.correct) <= (s.tolerance ?? 0) + 1e-9 ? q.points : 0
    }
    case 'order': {
      const items = q.options ?? []
      const v = value as string[]
      const hits = items.filter((it, i) => v[i] === it).length
      return items.length ? half(q.points * hits / items.length) : 0
    }
    case 'match': {
      const pairs = q.pairs ?? []
      const v = value as string[]
      const hits = pairs.filter(([, r], i) => v[i] === r).length
      return pairs.length ? half(q.points * hits / pairs.length) : 0
    }
  }
}

export function scoreFor(s: HostState, q: Question, teamId: string): number {
  const val = s.answers[q.id]?.[teamId]
  const auto = autoScore(q, val)
  if (auto !== undefined) return auto
  const g = s.grades[q.id]?.[teamId]
  return g ?? suggestFree(q, val)
}

export function ranking(s: HostState, uptoRound: number): RankRow[] {
  const rows = s.teams.map(t => {
    const rounds = s.quiz.rounds.slice(0, uptoRound + 1).map(r =>
      r.questions.reduce((sum, q) => sum + scoreFor(s, q, t.id), 0))
    const total = rounds.reduce((a, b) => a + b, 0) + (s.bonus[t.id] ?? 0)
    return { id: t.id, name: t.name, total, rounds, place: 0 }
  }).sort((a, b) => b.total - a.total)
  rows.forEach((r, i) => { r.place = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].place : i + 1 })
  return rows
}

export function currentQuestion(s: HostState): Question | undefined {
  return s.quiz.rounds[s.roundIdx]?.questions[s.qIdx]
}

export function toPublic(s: HostState, resolve?: MediaResolver): PublicState {
  const round = s.quiz.rounds[s.roundIdx]
  const q = currentQuestion(s)
  const p: PublicState = {
    code: s.code,
    title: s.quiz.title,
    phase: s.phase,
    roundIdx: s.roundIdx,
    roundCount: s.quiz.rounds.length,
    roundTitle: round?.title ?? '',
    qIdx: s.qIdx,
    qCount: round?.questions.length ?? 0,
    teams: s.teams,
    answeredAt: s.answeredAt,
    done: Object.keys(s.done).filter(k => s.done[k]),
    sentAt: Date.now(),
  }
  if ((s.phase === 'question' || s.phase === 'reveal') && q) p.question = publicQuestion(q, resolve)
  if (['question', 'roundEnd', 'reveal'].includes(s.phase) && round) {
    p.questions = round.questions.slice(0, s.phase === 'question' ? s.unlocked : round.questions.length).map(x => publicQuestion(x, resolve))
  }
  if (s.phase === 'reveal' && q && s.revealed?.[q.id]) {
    p.solution = solutionText(q)
    if (q.type === 'abcd') p.correctLetters = correctLetters(q)
    if (q.solutionMedia) p.solutionMedia = resolve ? resolve(q.solutionMedia) : q.solutionMedia
    if (q.type !== 'free' || s.grades[q.id]) p.points = Object.fromEntries(s.teams.map(t => [t.id, scoreFor(s, q, t.id)]))
  }
  if (s.phase === 'ranking' || s.phase === 'final') p.ranking = ranking(s, s.roundIdx)
  return p
}

export function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function formatAnswer(q: Question, v: unknown): string {
  if (v === undefined || v === null) return '–'
  switch (q.type) {
    case 'abcd': return [...String(v)].map(l => `${l}: ${q.options?.[LETTERS.indexOf(l)] ?? ''}`).join(', ') || '–'
    case 'free': return Array.isArray(v) ? v.map(x => String(x ?? '').trim() || '–').join(' · ') : String(v)
    case 'slider': return `${v}${q.slider?.unit ? ' ' + q.slider.unit : ''}`
    case 'order': return (v as string[]).join(' → ')
    case 'match': return (q.pairs ?? []).map(([l], i) => `${l}=${(v as string[])[i] || '?'}`).join(', ')
  }
}
