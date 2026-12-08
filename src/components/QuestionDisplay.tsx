import type { PublicQuestion } from '../lib/types'
import { LETTERS } from '../lib/game'
import { MediaView } from './MediaView'
import type { Transport } from '../lib/transport'

const TYPE_LABEL: Record<string, string> = {
  abcd: 'Multiple Choice', free: 'Freie Antwort', slider: 'Schätzfrage', order: 'Reihenfolge', match: 'Zuordnen',
}
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t

/** Big projector rendering of a question. */
export function QuestionDisplay({ q, transport, correctLetter }: { q: PublicQuestion; transport?: Transport; correctLetter?: string }) {
  return (
    <div className="qdisplay">
      <div className="qprompt">{q.prompt}</div>
      {q.media && <MediaView media={q.media} transport={transport} big />}
      {q.type === 'abcd' && (
        <div className="abcd-grid">
          {q.options?.map((o, i) => (
            <div key={i} className={'abcd-tile c' + i + (correctLetter && correctLetter !== LETTERS[i] ? ' dim' : '')}>
              <b>{LETTERS[i]}</b> {o}
            </div>
          ))}
        </div>
      )}
      {q.type === 'order' && (
        <div className="chips">{q.options?.map(o => <span key={o} className="chip">{o}</span>)}</div>
      )}
      {q.type === 'match' && (
        <div className="match-cols">
          <div>{q.left?.map(l => <div key={l} className="chip">{l}</div>)}</div>
          <div>{q.right?.map(r => <div key={r} className="chip alt">{r}</div>)}</div>
        </div>
      )}
      {q.type === 'slider' && q.slider && (
        <div className="slider-range">Wert zwischen {q.slider.min} und {q.slider.max}{q.slider.unit ? ' ' + q.slider.unit : ''}</div>
      )}
    </div>
  )
}
