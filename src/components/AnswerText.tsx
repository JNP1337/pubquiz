import type { Question } from '../lib/types'
import { formatAnswer } from '../lib/game'

/** A team's answer in grading tables. Matching answers get one pair per line, marked right or wrong. */
export function AnswerText({ q, v }: { q: Question; v: unknown }) {
  if (q.type === 'task') return <i className="muted">keine Eingabe nötig</i>
  if (v === undefined || v === null) return <i className="muted">keine Antwort</i>
  if (q.type === 'match' && Array.isArray(v)) {
    return (
      <ul className="pairs">
        {(q.pairs ?? []).map(([l, r], i) => {
          const given = v[i] as string | undefined
          const ok = given === r
          return <li key={i} className={ok ? 'ok' : 'bad'}>{ok ? '✓' : '✗'} {l} → {given || '?'}</li>
        })}
      </ul>
    )
  }
  return <>{formatAnswer(q, v)}</>
}
