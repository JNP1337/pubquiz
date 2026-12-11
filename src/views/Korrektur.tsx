import { useEffect, useMemo, useRef, useState } from 'react'
import type { ModState, Question } from '../lib/types'
import { connect, type Transport } from '../lib/transport'
import { autoScore, correctionSteps, ranking, scoreFor, solutionText, suggestFree } from '../lib/game'
import { hashParams, useNow } from '../lib/hooks'
import { typeLabel } from '../components/QuestionDisplay'
import { AnswerText } from '../components/AnswerText'
import { RankingTable } from '../components/RankingTable'

const PHASE: Record<string, string> = {
  lobby: 'Warten auf Teams', roundIntro: 'Rundenstart', question: 'Teams antworten', roundEnd: 'Abgabe geschlossen',
  reveal: 'Auflösung', ranking: 'Rangliste', final: 'Endstand',
}

/** Second user: sees all answers and solutions and corrects points. Changes go to the quizmaster browser. */
export function Korrektur() {
  const p = hashParams()
  const code = p.get('code')?.toUpperCase() ?? ''
  const key = p.get('key') ?? ''
  const [s, setS] = useState<ModState | null>(null)
  const [seen, setSeen] = useState(0)
  const latest = useRef(0)
  const tRef = useRef<Transport | null>(null)
  const now = useNow(1000)
  const [round, setRound] = useState<number | null>(null)
  const [onlyOpen, setOnlyOpen] = useState(false)

  useEffect(() => {
    if (!code || !key) return
    const t = connect(`${code}-${key}`)
    tRef.current = t
    const off1 = t.on('mod', (m: ModState) => {
      if (m.sentAt < latest.current) return
      latest.current = m.sentAt
      setS(m)
      setSeen(Date.now())
    })
    const off2 = t.on('__connected', () => t.send('hello', {}))
    const iv = setInterval(() => t.send('hello', {}), 5000)
    return () => { off1(); off2(); clearInterval(iv); t.close() }
  }, [code, key])

  const send = (event: string, payload: unknown) => tRef.current?.send(event, payload)
  // apply locally right away, the quizmaster's next update confirms it
  const grade = (qid: string, teamId: string, points: number | null) => {
    send('grade', { qid, teamId, points })
    setS(x => {
      if (!x) return x
      const grades = { ...x.grades, [qid]: { ...x.grades[qid] } }
      if (points === null) delete grades[qid][teamId]; else grades[qid][teamId] = points
      return { ...x, grades }
    })
  }

  const rIdx = Math.min(round ?? s?.roundIdx ?? 0, (s?.rounds.length ?? 1) - 1)
  const rank = useMemo(() => s ? ranking({ ...s, quiz: { rounds: s.rounds } }, s.roundIdx) : [], [s])

  if (!code || !key) return <div className="page narrow"><h1>Korrektur</h1><p className="error">Der Link ist unvollständig. Lass dir den Korrektur-Link vom Quizmaster geben.</p></div>
  if (!s) return <div className="page narrow"><h1>Korrektur</h1><p className="muted">Verbinde mit dem Quizmaster (Raum {code})… Die Quizmaster-Steuerung muss geöffnet sein. Kommt nichts, ist der Link evtl. veraltet.</p></div>

  const stale = now - seen > 15000
  const r = s.rounds[rIdx]
  const visible = r ? r.questions.slice(0, rIdx === s.roundIdx && s.phase === 'question' ? s.unlocked : rIdx > s.roundIdx || (rIdx === s.roundIdx && s.phase === 'roundIntro') ? 0 : r.questions.length) : []
  const isOpen = (q: Question, teamId: string) => q.type === 'task' ? s.grades[q.id]?.[teamId] === undefined : q.type === 'free' && s.answers[q.id]?.[teamId] !== undefined && s.grades[q.id]?.[teamId] === undefined
  const openCount = visible.reduce((n, q) => n + s.teams.filter(t => isOpen(q, t.id)).length, 0)

  return (
    <div className="host korrektur">
      <header className="host-head">
        <div><b>{s.title}</b> · Korrektur · Raum <span className="code">{s.code}</span></div>
        <span className={stale ? 'error' : 'muted'}>{stale ? '⚠ keine Verbindung zum Quizmaster' : `🟢 verbunden · ${PHASE[s.phase]}${s.phase !== 'lobby' && s.phase !== 'final' ? `, Runde ${s.roundIdx + 1}` : ''}`}</span>
      </header>

      <div className="actions">
        {s.rounds.map((_, i) => (
          <button key={i} className={i === rIdx ? 'primary' : ''} onClick={() => setRound(i)}>Runde {i + 1}{i === s.roundIdx ? ' •' : ''}</button>
        ))}
        <label className="inline"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} /> nur unbewertete Freitexte/Aufgaben</label>
      </div>

      <section className="panel">
        <h2>Runde {rIdx + 1}: {r?.title}</h2>
        {visible.length === 0 && <p className="muted">Noch keine Fragen dieser Runde freigegeben.</p>}
        {visible.length > 0 && <p className="muted small">{openCount ? `${openCount} Freitext-Antwort(en)/Aufgaben noch nicht bewertet (grün umrandet = Vorschlag).` : 'Alle Freitexte und Aufgaben bewertet.'} Ein Klick auf eine Punktzahl legt sie fest, ↺ setzt auf die automatische Wertung zurück.</p>}
        {visible.map((q, i) => {
          const teams = onlyOpen ? s.teams.filter(t => isOpen(q, t.id)) : s.teams
          if (onlyOpen && !teams.length) return null
          return (
            <div key={q.id} className="grade-block">
              <div className="q-head"><span className="tag">{i + 1} · {typeLabel(q.type)} · {q.points} P.</span></div>
              <h3>{q.prompt}</h3>
              {(q.type !== 'task' || solutionText(q)) && <p className="solution"><b>{q.type === 'task' ? 'Notiz:' : 'Gesucht:'}</b> <span className="pre">{solutionText(q)}</span></p>}
              <table className="answers">
                <thead><tr><th>Team</th><th>Antwort</th><th className="num">Punkte</th></tr></thead>
                <tbody>
                  {teams.map(t => {
                    const v = s.answers[q.id]?.[t.id]
                    const manual = s.grades[q.id]?.[t.id]
                    const pts = scoreFor(s, q, t.id)
                    const auto = autoScore(q, v) ?? suggestFree(q, v)
                    return (
                      <tr key={t.id} className={v === undefined ? 'missing' : ''}>
                        <td>{t.name}</td>
                        <td><AnswerText q={q} v={v} /></td>
                        <td className="num">
                          <span className="grade">
                            {correctionSteps(q).map(p => (
                              <button key={p} className={pts === p ? (manual === undefined ? 'sel suggested' : 'sel') : ''}
                                onClick={() => grade(q.id, t.id, p)}>{p}</button>
                            ))}
                            <button title={`automatisch: ${auto}`} disabled={manual === undefined} onClick={() => grade(q.id, t.id, null)}>↺</button>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        })}
      </section>

      <section className="panel">
        <h2>Zwischenstand nach Runde {s.roundIdx + 1}</h2>
        <RankingTable rows={rank} roundCount={s.rounds.length} onBonus={(teamId, delta) => send('bonus', { teamId, delta })} />
      </section>
    </div>
  )
}
