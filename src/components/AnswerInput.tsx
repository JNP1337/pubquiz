import type { PublicQuestion } from '../lib/types'
import { useState } from 'react'
import { LETTERS } from '../lib/game'
import { OrderItem } from './OrderItem'

/** Input for one question on a team device. value is controlled. */
export function AnswerInput({ q, value, onChange, disabled }: {
  q: PublicQuestion; value: unknown; onChange: (v: unknown) => void; disabled?: boolean
}) {
  switch (q.type) {
    case 'abcd': {
      const picked = typeof value === 'string' ? value : ''
      const toggle = (l: string) => {
        const next = picked.includes(l) ? picked.replace(l, '') : [...picked + l].sort().join('')
        onChange(next || undefined)
      }
      return (
        <>
          {q.multi && <p className="multi-hint small">Mehrere Antworten können richtig sein. Tippt alle an, die ihr für richtig haltet. Falsch angetippte kosten Punkte.</p>}
          <div className="abcd-buttons">
            {q.options?.map((o, i) => (
              <button key={i} disabled={disabled} className={'abcd-btn c' + i + ((q.multi ? picked.includes(LETTERS[i]) : value === LETTERS[i]) ? ' selected' : '')}
                onClick={() => q.multi ? toggle(LETTERS[i]) : onChange(LETTERS[i])}>
                <b>{q.multi ? (picked.includes(LETTERS[i]) ? '☑' : '☐') + ' ' : ''}{LETTERS[i]}</b> {o}
              </button>
            ))}
          </div>
        </>
      )
    }
    case 'free':
      if ((q.answerCount ?? 1) > 1) {
        const n = q.answerCount!
        const vals = Array.isArray(value) ? (value as string[]) : []
        return (
          <div className="free-multi">
            <p className="multi-hint small">Nennt {n} Antworten.</p>
            {Array.from({ length: n }, (_, i) => (
              <input key={i} className="free-input" disabled={disabled} placeholder={`Antwort ${i + 1}`} value={vals[i] ?? ''}
                onChange={e => { const a = Array.from({ length: n }, (_, j) => vals[j] ?? ''); a[i] = e.target.value; onChange(a) }} />
            ))}
          </div>
        )
      }
      return (
        <textarea className="free-input" disabled={disabled} rows={3} placeholder="Eure Antwort…"
          value={(value as string) ?? ''} onChange={e => onChange(e.target.value)} />
      )
    case 'slider': {
      const s = q.slider!
      const v = value === undefined ? Math.round((s.min + s.max) / 2 / s.step) * s.step : Number(value)
      return (
        <div className="slider-input">
          <div className="slider-value">{v}{s.unit ? ' ' + s.unit : ''}</div>
          <input type="range" min={s.min} max={s.max} step={s.step} value={v} disabled={disabled}
            onChange={e => onChange(Number(e.target.value))} />
          <div className="slider-steps">
            <button disabled={disabled || v <= s.min} onClick={() => onChange(Math.max(s.min, +(v - s.step).toFixed(6)))}>−</button>
            <input type="number" min={s.min} max={s.max} step={s.step} value={v} disabled={disabled}
              onChange={e => { const n = Number(e.target.value); if (!Number.isNaN(n)) onChange(Math.min(s.max, Math.max(s.min, n))) }} />
            <button disabled={disabled || v >= s.max} onClick={() => onChange(Math.min(s.max, +(v + s.step).toFixed(6)))}>+</button>
          </div>
          <div className="slider-minmax"><span>{s.min}</span><span>{s.max}</span></div>
        </div>
      )
    }
    case 'order':
      return <OrderInput q={q} value={value} onChange={onChange} disabled={disabled} />
    case 'task':
      return (
        <div className="task-note">
          <p>🎭 Hier müsst ihr nichts eintragen.</p>
          <p className="muted small">Der Quizmaster erklärt die Aufgabe vorne und vergibt am Ende 0 bis {q.points} Punkte.</p>
        </div>
      )
    case 'match': {
      const sel = (value as string[] | undefined) ?? (q.left ?? []).map(() => '')
      return (
        <div className="match-input">
          {q.left?.map((l, i) => (
            <label key={l}>
              <span>{l}</span>
              <select disabled={disabled} value={sel[i] ?? ''}
                onChange={e => { const a = [...sel]; a[i] = e.target.value; onChange(a) }}>
                <option value="">– wählen –</option>
                {q.right?.map(r => (
                  <option key={r} value={r}>{r}{sel.includes(r) && sel[i] !== r ? ' (vergeben)' : ''}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )
    }
  }
}

function OrderInput({ q, value, onChange, disabled }: {
  q: PublicQuestion; value: unknown; onChange: (v: unknown) => void; disabled?: boolean
}) {
  const [zoom, setZoom] = useState<string | null>(null)
  const items = (value as string[] | undefined) ?? q.options ?? []
  const move = (i: number, d: number) => {
    const a = [...items]; [a[i], a[i + d]] = [a[i + d], a[i]]; onChange(a)
  }
  const pics = !!q.optionImages
  return (
    <>
      {pics && <p className="muted small">Tippt auf ein Bild, um es groß zu sehen.</p>}
      <ol className={'order-list' + (pics ? ' pics' : '')}>
        {items.map((it, i) => (
          <li key={it}>
            <span className="order-no">{i + 1}</span>
            <OrderItem item={it} images={q.optionImages} className="order-text" onZoom={setZoom} />
            <button disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label="nach oben">▲</button>
            <button disabled={disabled || i === items.length - 1} onClick={() => move(i, 1)} aria-label="nach unten">▼</button>
          </li>
        ))}
      </ol>
      {zoom && <div className="zoom" onClick={() => setZoom(null)}><img src={zoom} alt="" /><span>Tippen zum Schließen</span></div>}
    </>
  )
}

export function isComplete(q: PublicQuestion, v: unknown) {
  if (q.type === 'free') return Array.isArray(v) ? v.some(x => typeof x === 'string' && x.trim()) : typeof v === 'string' && v.trim().length > 0
  if (q.type === 'match') return Array.isArray(v) && v.every(Boolean)
  return true
}
