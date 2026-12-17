export type QType = 'abcd' | 'free' | 'slider' | 'order' | 'match' | 'task'  // task: no input, quizmaster awards points
export type MediaType = 'image' | 'audio' | 'video'

export interface Media { type: MediaType; src: string }

export interface Question {
  id: string
  type: QType
  prompt: string
  media?: Media
  moreMedia?: Media[]         // further question media (several file names in »Mediendatei«)
  solutionMedia?: Media       // shown together with the solution (e.g. the full picture)
  points: number
  timeLimit?: number
  note?: string               // »Notiz (nur für dich)«: only shown in the quizmaster view
  options?: string[]          // abcd: 4 answers; order: items in correct order (text or image file names)
  pairs?: [string, string][]  // match: correct pairs
  correct?: string            // task: optional note for the quizmaster / solution text; abcd: 'A'..'D' or several letters ('AC') = several correct; free: accepted answers separated by ';'
  answerCount?: number        // free: number of answers asked (>1: ';' separates distinct answers, '/' alternative spellings)
  slider?: { min: number; max: number; step: number; unit?: string; correct: number; tolerance: number }
}

export interface Round { title: string; questions: Question[] }
export interface Quiz { title: string; rounds: Round[] }

/**
 * lobby → roundIntro → question (quizmaster shows questions one by one, teams answer freely)
 * → roundEnd (answers locked, quizmaster grades) → reveal (solutions one by one) → ranking → … → final
 */
export type Phase = 'lobby' | 'roundIntro' | 'question' | 'roundEnd' | 'reveal' | 'ranking' | 'final'

export interface Team { id: string; name: string }

/** Full state, only held by the quizmaster browser. */
export interface HostState {
  code: string
  quiz: Quiz
  phase: Phase
  roundIdx: number
  qIdx: number
  revealed?: Record<string, boolean>  // qid -> solution already shown on the projector
  unlocked: number          // questions of the current round visible on team devices
  shownAt?: number          // when the current question was shown (quizmaster timer)
  roundStartedAt?: number
  teams: Team[]
  answers: Record<string, Record<string, unknown>>  // qid -> teamId -> value
  answeredAt: Record<string, Record<string, number>> // teamId -> qid -> client timestamp of stored answer
  done: Record<string, boolean>                      // teamId -> finished current round
  grades: Record<string, Record<string, number>>    // qid -> teamId -> points (manual, free text)
  bonus: Record<string, number>                     // teamId -> extra points
  history?: { phase: Phase; roundIdx: number; qIdx: number }[]
  modKey?: string                                   // secret for the correction link (second user)
}

/** What the correction helper (second user) gets: answers and solutions, sent on a secret channel. */
export interface ModState {
  code: string
  title: string
  phase: Phase
  roundIdx: number
  unlocked: number
  rounds: Round[]
  teams: Team[]
  answers: HostState['answers']
  grades: HostState['grades']
  bonus: HostState['bonus']
  sentAt: number
}

/** What the question looks like on devices: no solution. */
export interface PublicQuestion {
  id: string
  type: QType
  prompt: string
  media?: Media
  moreMedia?: Media[]
  points: number
  options?: string[]   // abcd answers / shuffled order items
  optionImages?: Record<string, string> // order: item (image file name) -> displayable link
  multi?: boolean      // abcd: several answers can be selected (several are correct)
  answerCount?: number // free: number of answer fields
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
  qIdx: number               // question currently on the projector
  qCount: number
  question?: PublicQuestion  // projector question
  questions?: PublicQuestion[] // unlocked questions of the round (team devices)
  solution?: string          // reveal: solution of question qIdx, only once the quizmaster shows it
  solutionMedia?: Media      // reveal: extra media for the solution
  solutionOrder?: string[]   // reveal: correct order of an order question with images
  correctLetters?: string[]  // reveal: correct letters of an ABCD question
  points?: Record<string, number>  // reveal: teamId -> points for question qIdx (not for free text)
  teams: Team[]
  answeredAt: Record<string, Record<string, number>>
  done: string[]
  ranking?: RankRow[]
  sentAt: number
}

/** Target of a play/pause command: index of the question medium (0 = first) or 'sol' for the solution medium. */
export type MediaTarget = number | 'sol'

/** All media of a question in order. */
export const questionMedia = (q: { media?: Media; moreMedia?: Media[] }): Media[] => (q.media ? [q.media, ...(q.moreMedia ?? [])] : [])
