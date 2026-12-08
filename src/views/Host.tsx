import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { HostState, Question, Quiz } from '../lib/types'
import { connect, type Transport } from '../lib/transport'
import { currentQuestion, formatAnswer, newCode, ranking, scoreFor, solutionText, suggestFree, toPublic } from '../lib/game'
import { demoQuiz } from '../lib/demoQuiz'
import { importFile, type ImportResult } from '../lib/importQuiz'
import { playUrl } from '../lib/hooks'
import { Timer } from '../components/Timer'
import { RankingTable } from '../components/RankingTable'
import { MediaView } from '../components/MediaView'
import { typeLabel } from '../components/QuestionDisplay'

const KEY = 'pubquiz-host'

function load(): HostState | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

export function Host() {
  const [state, setState] = useState<HostState | null>(load)
  if (!state) return <Setup onStart={quiz => {
    const s: HostState = { code: newCode(), quiz, phase: 'lobby', roundIdx: 0, qIdx: 0, teams: [], answers: {}, grades: {}, bonus: {} }
    localStorage.setItem(KEY, JSON.stringify(s)); setState(s)
  }} />
  return <HostRunning initial={state} onReset={() => { localStorage.removeItem(KEY); setState(null) }} />
}

function Setup({ onStart }: { onStart: (q: Quiz) => void }) {
  const [res, setRes] = useState<ImportResult | null>(() => {
    const last = localStorage.getItem('pubquiz-lastquiz')
    return last ? { quiz: JSON.parse(last), errors: [], skippedExamples: 0 } : null
  })
  const [err, setErr] = useState('')
  const onFile = async (f: File) => {
    setErr('')
    try {
      const r = await importFile(f, import.meta.env.BASE_URL + 'media/')
      setRes(r)
      if (r.quiz.rounds.length) localStorage.setItem('pubquiz-lastquiz', JSON.stringify(r.quiz))
    } catch (e) { setErr('Datei konnte nicht gelesen werden: ' + (e as Error).message) }
  }
  const count = res?.quiz.rounds.reduce((n, r) => n + r.questions.length, 0) ?? 0
  return (
    <div className="page narrow">
      <h1>Quiz leiten</h1>
      <p>Lade deinen Fragenkatalog (Excel-Vorlage) oder starte das Demo-Quiz. Danach bekommst du einen Raumcode, mit dem die Teams beitreten.</p>
      <label className="file">Fragenkatalog laden (.xlsx)
        <input type="file" accept=".xlsx,.json" onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
      </label>
      {err && <p className="error">{err}</p>}
      {res && (
        <div className="panel">
          <label>Titel<input value={res.quiz.title} onChange={e => setRes({ ...res, quiz: { ...res.quiz, title: e.target.value } })} /></label>
          <ul>{res.quiz.rounds.map((r, i) => <li key={i}>Runde {i + 1}: {r.title} ({r.questions.length} Fragen)</li>)}</ul>
          {res.skippedExamples > 0 && <p className="muted small">{res.skippedExamples} Beispielzeilen aus der Vorlage übersprungen.</p>}
          {res.errors.length > 0 && <div className="error"><b>{res.errors.length} {res.errors.length === 1 ? "Zeile konnte" : "Zeilen konnten"} nicht übernommen werden:</b><ul>{res.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
          <button className="primary big" disabled={!count} onClick={() => onStart(res.quiz)}>Mit {count} Fragen starten ▶</button>
        </div>
      )}
      <p><button onClick={() => onStart(demoQuiz)}>Demo-Quiz starten</button> <span className="muted small">alle fünf Fragetypen in drei Runden, mit Bild, Ton und Video</span></p>
    </div>
  )
}

function HostRunning({ initial, onReset }: { initial: HostState; onReset: () => void }) {
  const [s, setS] = useState<HostState>(initial)
  const sRef = useRef(s); sRef.current = s
  const tRef = useRef<Transport | null>(null)
  const [qr, setQr] = useState('')

  const broadcast = useCallback(() => tRef.current?.send('state', toPublic(sRef.current)), [])

  const update = useCallback((fn: (d: HostState) => void) => {
    const d = structuredClone(sRef.current)
    fn(d)
    sRef.current = d
    localStorage.setItem(KEY, JSON.stringify(d))
    setS(d)
    tRef.current?.send('state', toPublic(d))
  }, [])

  useEffect(() => {
    const t = connect(initial.code)
    tRef.current = t
    const offs = [
      t.on('__connected', broadcast),
      t.on('hello', broadcast),
      t.on('join', ({ teamId, name }: { teamId: string; name: string }) => {
        const clean = String(name).trim().slice(0, 30)
        if (!clean) return
        const ex = sRef.current.teams.find(x => x.id === teamId)
        if (ex && ex.name === clean) return broadcast()
        update(d => {
          const t2 = d.teams.find(x => x.id === teamId)
          if (t2) t2.name = clean; else d.teams.push({ id: teamId, name: clean })
        })
      }),
      t.on('answer', ({ teamId, qid, value }: { teamId: string; qid: string; value: unknown }) => {
        const cur = sRef.current
        const q = currentQuestion(cur)
        if (cur.phase !== 'question' || !q || q.id !== qid || !cur.teams.some(x => x.id === teamId)) return broadcast()
        update(d => { (d.answers[qid] ??= {})[teamId] = value })
      }),
    ]
    const hb = setInterval(broadcast, 3000)
    return () => { offs.forEach(o => o()); clearInterval(hb); t.close() }
  }, [initial.code, broadcast, update])

  // close question automatically when the timer runs out
  useEffect(() => {
    if (s.phase !== 'question' || !s.deadline) return
    const t = setTimeout(() => update(d => { if (d.phase === 'question') { d.phase = 'closed'; d.deadline = undefined } }), Math.max(0, s.deadline - Date.now()))
    return () => clearTimeout(t)
  }, [s.phase, s.deadline, update])

  useEffect(() => { QRCode.toDataURL(playUrl(s.code), { margin: 1, width: 240 }).then(setQr) }, [s.code])

  const round = s.quiz.rounds[s.roundIdx]
  const q = currentQuestion(s)
  const lastQ = s.qIdx >= (round?.questions.length ?? 0) - 1
  const lastRound = s.roundIdx >= s.quiz.rounds.length - 1

  const go = (fn: (d: HostState) => void) => update(d => {
    (d.history ??= []).push({ phase: d.phase, roundIdx: d.roundIdx, qIdx: d.qIdx })
    d.deadline = undefined
    fn(d)
  })
  const openQuestion = (d: HostState, idx: number) => {
    d.qIdx = idx; d.phase = 'question'
    const qq = d.quiz.rounds[d.roundIdx].questions[idx]
    d.deadline = qq.timeLimit ? Date.now() + qq.timeLimit * 1000 : undefined
  }
  const back = () => update(d => {
    const h = d.history?.pop(); if (!h) return
    d.phase = h.phase; d.roundIdx = h.roundIdx; d.qIdx = h.qIdx; d.deadline = undefined
  })
  const media = (action: string) => tRef.current?.send('media', { action })
  const openBeamer = () => window.open(`${location.pathname}#/beamer?code=${s.code}${location.hash.includes('local') ? '&local' : ''}`, 'beamer', 'width=1280,height=720')

  const rank = useMemo(() => ranking(s, s.roundIdx), [s])

  return (
    <div className="host">
      <header className="host-head">
        <div><b>{s.quiz.title}</b> · Raumcode <span className="code">{s.code}</span></div>
        <div className="head-actions">
          <span className="muted">{s.teams.length} Teams · {tRef.current?.kind === 'local' ? 'Offline-Modus (nur dieser Browser)' : 'online'}</span>
          <button onClick={openBeamer}>📽 Beamer-Fenster öffnen</button>
          <button onClick={back} disabled={!s.history?.length}>◀ Zurück</button>
          <button className="danger" onClick={() => { if (confirm('Quiz wirklich beenden? Alle Antworten und Punkte gehen verloren.')) onReset() }}>Quiz beenden</button>
        </div>
      </header>

      <div className="host-status">
        {s.phase === 'lobby' && 'Warten auf Teams'}
        {s.phase !== 'lobby' && s.phase !== 'final' && <>Runde {s.roundIdx + 1}/{s.quiz.rounds.length}: {round.title}</>}
        {['question', 'closed', 'reveal'].includes(s.phase) && <> · Frage {s.qIdx + 1}/{round.questions.length}</>}
        {s.phase === 'final' && 'Siegerehrung'}
      </div>

      {s.phase === 'lobby' && (
        <section className="panel lobby">
          <div>
            {qr && <img src={qr} alt="QR-Code" className="qr" />}
            <p className="muted small">{playUrl(s.code)}</p>
          </div>
          <div className="grow">
            <h2>Teams ({s.teams.length})</h2>
            {s.teams.length === 0 && <p className="muted">Noch keine Teams. Lass sie den QR-Code scannen.</p>}
            <ul className="team-list">
              {s.teams.map(t => <li key={t.id}>{t.name} <button className="link" onClick={() => update(d => { d.teams = d.teams.filter(x => x.id !== t.id) })}>entfernen</button></li>)}
            </ul>
            <button className="primary big" disabled={!s.teams.length} onClick={() => go(d => { d.phase = 'roundIntro'; d.roundIdx = 0 })}>Quiz starten ▶</button>
          </div>
        </section>
      )}

      {s.phase === 'roundIntro' && (
        <section className="panel">
          <h2>Runde {s.roundIdx + 1}: {round.title}</h2>
          <p>{round.questions.length} Fragen. Der Beamer zeigt gerade den Rundentitel.</p>
          <button className="primary big" onClick={() => go(d => openQuestion(d, 0))}>Erste Frage zeigen ▶</button>
        </section>
      )}

      {q && ['question', 'closed', 'reveal'].includes(s.phase) && (
        <section className="panel">
          <div className="q-head">
            <span className="tag">{typeLabel(q.type)} · {q.points} P.</span>
            {s.phase === 'question' && <Timer deadline={s.deadline} />}
            {s.phase === 'closed' && <span className="tag warn">Antworten geschlossen</span>}
            {s.phase === 'reveal' && <span className="tag ok">Lösung wird gezeigt</span>}
          </div>
          <h2>{q.prompt}</h2>
          {q.media && (
            <div className="media-ctl">
              <MediaView media={q.media} />
              {q.media.type !== 'image' && <div>
                <p className="muted small">Steuert das Medium auf dem Beamer:</p>
                <button onClick={() => media('play')}>▶ Abspielen</button>
                <button onClick={() => media('pause')}>⏸ Pause</button>
                <button onClick={() => media('restart')}>⏮ Von vorn</button>
              </div>}
            </div>
          )}
          <p className="solution"><b>Lösung:</b> <span className="pre">{solutionText(q)}</span></p>

          <div className="actions">
            {s.phase === 'question' && <button className="primary" onClick={() => go(d => { d.phase = 'closed' })}>Antworten schließen</button>}
            {s.phase === 'closed' && <button onClick={() => go(d => { d.phase = 'question' })}>Wieder öffnen</button>}
            {s.phase === 'closed' && <button className="primary" onClick={() => go(d => { d.phase = 'reveal' })}>Lösung zeigen</button>}
            {s.phase !== 'question' && (lastQ
              ? <button className="primary" onClick={() => go(d => { d.phase = 'roundEnd' })}>Runde beenden ▶</button>
              : <button className="primary" onClick={() => go(d => openQuestion(d, d.qIdx + 1))}>Nächste Frage ▶</button>)}
          </div>

          <AnswersTable s={s} q={q} onGrade={(teamId, p) => update(d => { (d.grades[q.id] ??= {})[teamId] = p })} />
        </section>
      )}

      {s.phase === 'roundEnd' && (
        <section className="panel">
          <h2>Runde {s.roundIdx + 1} auswerten</h2>
          {round.questions.filter(x => x.type === 'free').length === 0
            ? <p>In dieser Runde gibt es keine Freitextfragen, alles ist automatisch gewertet.</p>
            : <p>Prüfe die Freitext-Antworten. Grün markierte Antworten stimmen mit der Lösung überein. Ein Klick ändert die Punkte.</p>}
          {round.questions.filter(x => x.type === 'free').map(fq => (
            <div key={fq.id} className="grade-block">
              <h3>{fq.prompt}</h3>
              <p className="solution"><b>Lösung:</b> {solutionText(fq)}</p>
              <AnswersTable s={s} q={fq} onGrade={(teamId, p) => update(d => { (d.grades[fq.id] ??= {})[teamId] = p })} />
            </div>
          ))}
          <button className="primary big" onClick={() => go(d => { d.phase = 'ranking' })}>Rangliste auf Beamer zeigen ▶</button>
        </section>
      )}

      {(s.phase === 'ranking' || s.phase === 'final') && (
        <section className="panel">
          <h2>{s.phase === 'final' ? 'Endstand' : `Rangliste nach Runde ${s.roundIdx + 1}`}</h2>
          <RankingTable rows={rank} roundCount={s.quiz.rounds.length}
            onBonus={(id, dlt) => update(d => { d.bonus[id] = (d.bonus[id] ?? 0) + dlt })} />
          {s.phase === 'ranking' && (lastRound
            ? <button className="primary big" onClick={() => go(d => { d.phase = 'final' })}>Siegerehrung ▶</button>
            : <button className="primary big" onClick={() => go(d => { d.phase = 'roundIntro'; d.roundIdx += 1; d.qIdx = 0 })}>Nächste Runde ▶</button>)}
        </section>
      )}
    </div>
  )
}

function AnswersTable({ s, q, onGrade }: { s: HostState; q: Question; onGrade: (teamId: string, p: number) => void }) {
  const ans = s.answers[q.id] ?? {}
  return (
    <table className="answers">
      <thead><tr><th>Team</th><th>Antwort</th><th className="num">Punkte</th></tr></thead>
      <tbody>
        {s.teams.map(t => {
          const v = ans[t.id]
          const pts = scoreFor(s, q, t.id)
          const manual = s.grades[q.id]?.[t.id]
          return (
            <tr key={t.id} className={v === undefined ? 'missing' : ''}>
              <td>{t.name}</td>
              <td>{v === undefined ? <i className="muted">keine Antwort</i> : formatAnswer(q, v)}</td>
              <td className="num">
                {q.type === 'free' && v !== undefined ? (
                  <span className="grade">
                    {[0, q.points / 2, q.points].map(p => (
                      <button key={p} className={pts === p ? (manual === undefined ? 'sel suggested' : 'sel') : ''}
                        title={manual === undefined && suggestFree(q, v) === p ? 'Vorschlag' : ''}
                        onClick={() => onGrade(t.id, p)}>{p === 0 ? '✗ 0' : p === q.points ? `✓ ${p}` : `½ ${p}`}</button>
                    ))}
                  </span>
                ) : pts}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
