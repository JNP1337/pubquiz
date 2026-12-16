import type { Media, PublicQuestion } from '../lib/types'
import { LETTERS } from '../lib/game'
import { MediaView } from './MediaView'
import { OrderImageRow } from './OrderItem'
import type { Transport } from '../lib/transport'

const TYPE_LABEL: Record<string, string> = {
  abcd: 'Multiple Choice', free: 'Freie Antwort', slider: 'Schätzfrage', order: 'Reihenfolge', match: 'Zuordnen', task: 'Aufgabe',
}
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t

/** Big projector rendering of a question. */
export function QuestionDisplay({ q, transport, correctLetters, solutionMedia, solutionOrder }: { q: PublicQuestion; transport?: Transport; correctLetters?: string[]; solutionMedia?: Media; solutionOrder?: string[] }) {
  // play/pause from the quizmaster goes to the solution clip once it is shown, otherwise to the question media
  const solCtl = !!solutionMedia && solutionMedia.type !== 'image'
  return (
    <div className="qdisplay">
      <div className="qprompt">{q.prompt}</div>
      {solutionMedia ? (
        <div className={'media-pair' + (q.media ? '' : ' single')}>
          {q.media && <figure><MediaView media={q.media} transport={solCtl ? undefined : transport} big /><figcaption>Frage</figcaption></figure>}
          <figure className="sol"><MediaView media={solutionMedia} transport={solCtl ? transport : undefined} big /><figcaption>Lösung</figcaption></figure>
        </div>
      ) : q.media && <MediaView media={q.media} transport={transport} big />}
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
