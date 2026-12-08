export type QType = 'abcd' | 'free' | 'slider' | 'order' | 'match'
export type MediaType = 'image' | 'audio' | 'video'

export interface Media { type: MediaType; src: string }

export interface Question {
  id: string
  type: QType
  prompt: string
  media?: Media
  points: number
  timeLimit?: number
  options?: string[]          // abcd: 4 answers; order: items in correct order
  pairs?: [string, string][]  // match: correct pairs
  correct?: string            // abcd: 'A'..'D'; free: accepted answers separated by ';'
  slider?: { min: number; max: number; step: number; unit?: string; correct: number; tolerance: number }
}

export interface Round { title: string; questions: Question[] }
export interface Quiz { title: string; rounds: Round[] }

export type Phase = 'lobby' | 'roundIntro' | 'question' | 'closed' | 'reveal' | 'roundEnd' | 'ranking' | 'final'

export interface Team { id: string; name: string }

/** Full state, only held by the quizmaster browser. */
export interface HostState {
  code: string
  quiz: Quiz
  phase: Phase
  roundIdx: number
  qIdx: number
  deadline?: number
  teams: Team[]
  answers: Record<string, Record<string, unknown>>  // qid -> teamId -> value
  grades: Record<string, Record<string, number>>    // qid -> teamId -> points (manual, free text)
  bonus: Record<string, number>                     // teamId -> extra points
  history?: { phase: Phase; roundIdx: number; qIdx: number }[]
}

/** What the question looks like on devices: no solution. */
export interface PublicQuestion {
  id: string
  type: QType
  prompt: string
  media?: Media
  points: number
  options?: string[]   // abcd answers / shuffled order items
  left?: string[]      // match
  right?: string[]     // match, shuffled
  slider?: { min: number; max: number; step: number; unit?: string }
}

export interface RankRow { id: string; name: string; total: number; rounds: number[]; place: number }

export interface PublicState {
  code: string
  title: string
  phase: Phase
  roundIdx: number
  roundCount: number
  roundTitle: string
  qIdx: number
  qCount: number
  question?: PublicQuestion
  solution?: string            // human readable, only in reveal
  points?: Record<string, number>  // teamId -> points for current question, only in reveal
  remainingMs?: number
  teams: Team[]
  submitted: string[]
  ranking?: RankRow[]
  sentAt: number
}
