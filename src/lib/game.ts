import type { HostState, Media, ModState, PublicQuestion, PublicState, Question, RankRow } from './types'
import { isImageItem, itemLabel } from './items'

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
  if (q.moreMedia?.length) p.moreMedia = q.moreMedia.map(resolve)
  if (q.type === 'abcd') { p.options = q.options; if (isMulti(q)) p.multi = true }
  if (q.type === 'free' && (q.answerCount ?? 1) > 1) p.answerCount = q.answerCount
  if (q.type === 'order') {
    p.options = shuffle(q.options ?? [], q.id)
    const imgs = (q.options ?? []).filter(isImageItem)
    if (imgs.length) p.optionImages = Object.fromEntries(imgs.map(o => [o, resolve({ type: 'image', src: o }).src]))
  }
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
    case 'order': return (q.options ?? []).map((o, i) => `${i + 1}. ${itemLabel(o)}`).join('\n')
    case 'match': return (q.pairs ?? []).map(([l, r]) => `${l} → ${r}`).join('\n')
    case 'task': return q.correct ?? ''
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
  if (q.type === 'task') return Array.from({ length: Math.max(1, Math.round(q.points)) + 1 }, (_, k) => k)
  const n = q.answerCount ?? 1
  if (n <= 1) return [0, q.points / 2, q.points]
  return [...new Set(Array.from({ length: n + 1 }, (_, k) => half(q.points * k / n)))]
}

const half = (x: number) => Math.round(x * 2) / 2

/** Points for automatically graded types. Free text returns undefined (manual). */
export function autoScore(q: Question, value: unknown): number | undefined {
  if (q.type === 'task') return undefined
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

export function scoreFor(s: Pick<HostState, 'answers' | 'grades'>, q: Question, teamId: string): number {
  const val = s.answers[q.id]?.[teamId]
  // a manual grade wins for every type, so points can also be corrected for auto-graded questions
  const g = s.grades[q.id]?.[teamId]
  if (g !== undefined) return g
  if (q.type === 'task') return 0
  const auto = autoScore(q, val)
  return auto ?? suggestFree(q, val)
}

export function ranking(s: Pick<HostState, 'answers' | 'grades' | 'teams' | 'bonus'> & { quiz: { rounds: HostState['quiz']['rounds'] } }, uptoRound: number): RankRow[] {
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
    if (q.type === 'order' && q.options?.some(isImageItem)) p.solutionOrder = q.options
    if (q.solutionMedia) p.solutionMedia = resolve ? resolve(q.solutionMedia) : q.solutionMedia
    if ((q.type !== 'free' && q.type !== 'task') || s.grades[q.id]) p.points = Object.fromEntries(s.teams.map(t => [t.id, scoreFor(s, q, t.id)]))
  }
  if (s.phase === 'ranking' || s.phase === 'final') p.ranking = ranking(s, s.roundIdx)
  return p
}

/** State for the correction helper: everything needed to see answers and solutions and to fix points. */
export function toMod(s: HostState): ModState {
  return {
    code: s.code, title: s.quiz.title, phase: s.phase, roundIdx: s.roundIdx, unlocked: s.unlocked,
    rounds: s.quiz.rounds, teams: s.teams, answers: s.answers, grades: s.grades, bonus: s.bonus, sentAt: Date.now(),
  }
}

/** Point steps offered when correcting a question by hand. */
export function correctionSteps(q: Question): number[] {
  if (q.type === 'free' || q.type === 'task') return gradeSteps(q)
  const n = q.type === 'order' ? q.options?.length ?? 1 : q.type === 'match' ? q.pairs?.length ?? 1 : q.type === 'abcd' ? Math.max(1, correctLetters(q).length) : 1
  return [...new Set(Array.from({ length: n + 1 }, (_, k) => half(q.points * k / n)))]
}

export function newKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
}

export function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function formatAnswer(q: Question, v: unknown): string {
  if (q.type === 'task') return 'keine Eingabe'
  if (v === undefined || v === null) return '–'
  switch (q.type) {
    case 'abcd': return [...String(v)].map(l => `${l}: ${q.options?.[LETTERS.indexOf(l)] ?? ''}`).join(', ') || '–'
    case 'free': return Array.isArray(v) ? v.map(x => String(x ?? '').trim() || '–').join(' · ') : String(v)
    case 'slider': return `${v}${q.slider?.unit ? ' ' + q.slider.unit : ''}`
    case 'order': return (v as string[]).map(itemLabel).join(' → ')
    case 'match': return (q.pairs ?? []).map(([l], i) => `${l}=${(v as string[])[i] || '?'}`).join(', ')
  }
}
