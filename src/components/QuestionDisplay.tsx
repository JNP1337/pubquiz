import { questionMedia, type Media, type PublicQuestion } from '../lib/types'
import { LETTERS } from '../lib/game'
import { MediaList, MediaView } from './MediaView'
import { OrderImageRow } from './OrderItem'
import type { Transport } from '../lib/transport'

const TYPE_LABEL: Record<string, string> = {
  abcd: 'Multiple Choice', free: 'Freie Antwort', slider: 'Schätzfrage', order: 'Reihenfolge', match: 'Zuordnen', task: 'Aufgabe',
}
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t

/** Big projector rendering of a question. */
export function QuestionDisplay({ q, transport, correctLetters, solutionMedia, solutionOrder }: { q: PublicQuestion; transport?: Transport; correctLetters?: string[]; solutionMedia?: Media; solutionOrder?: string[] }) {
  const qm = questionMedia(q)
  return (
    <div className="qdisplay">
      <div className="qprompt">{q.prompt}</div>
      {solutionMedia ? (
        <div className={'media-pair' + (qm.length ? '' : ' single')}>
          {qm.length > 0 && <figure><MediaList list={qm} transport={transport} big /><figcaption>Frage</figcaption></figure>}
          <figure className="sol"><MediaView media={solutionMedia} transport={transport} target="sol" big /><figcaption>Lösung</figcaption></figure>
        </div>
      ) : qm.length > 0 && <MediaList list={qm} transport={transport} big />}
      {(q.multi || (q.answerCount ?? 1) > 1) && (
        <div className="multi-hint">{q.multi ? 'Mehrere Antworten können richtig sein' : `Nennt ${q.answerCount} Antworten`}</div>
      )}
      {q.type === 'abcd' && (
        <div className="abcd-grid">
          {q.options?.map((o, i) => (
            <div key={i} className={'abcd-tile c' + i + (correctLetters && !correctLetters.includes(LETTERS[i]) ? ' dim' : '')}>
              <b>{LETTERS[i]}</b> {o}
            </div>
          ))}
        </div>
      )}
      {q.type === 'order' && q.optionImages && <OrderImageRow items={solutionOrder ?? q.options ?? []} images={q.optionImages} numbered={!!solutionOrder} big />}
      {q.type === 'order' && !q.optionImages && (
        <div className="chips">{q.options?.map(o => <span key={o} className="chip">{o}</span>)}</div>
      )}
      {q.type === 'match' && (
        <div className="match-cols">
          <div>{q.left?.map(l => <div key={l} className="chip">{l}</div>)}</div>
          <div>{q.right?.map(r => <div key={r} className="chip alt">{r}</div>)}</div>
        </div>
      )}
      {q.type === 'task' && <div className="multi-hint">Aufgabe · bis zu {q.points} Punkte</div>}
      {q.type === 'slider' && q.slider && (
        <div className="slider-range">Wert zwischen {q.slider.min} und {q.slider.max}{q.slider.unit ? ' ' + q.slider.unit : ''}</div>
      )}
    </div>
  )
}
