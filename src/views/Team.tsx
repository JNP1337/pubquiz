import { useEffect, useState } from 'react'
import { hashParams } from '../lib/hooks'
import { uid } from '../lib/game'
import { useRemote } from '../lib/useRemote'
import type { PublicQuestion } from '../lib/types'
import { online } from '../lib/transport'

// In offline demo mode several teams share one browser, so keep team data per tab.
const store = online ? localStorage : sessionStorage
import { AnswerInput, isComplete } from '../components/AnswerInput'
import { MediaView } from '../components/MediaView'
import { Timer } from '../components/Timer'
import { RankingTable } from '../components/RankingTable'

function defaultValue(q: PublicQuestion): unknown {
  if (q.type === 'slider' && q.slider) return Math.round((q.slider.min + q.slider.max) / 2 / q.slider.step) * q.slider.step
  if (q.type === 'order') return q.options
  return undefined
}

export function Team() {
  const initialCode = hashParams().get('code')?.toUpperCase() ?? ''
  const [code, setCode] = useState<string | null>(() => {
    if (!initialCode) return null
    return store.getItem(`pubquiz-team-${initialCode}`) ? initialCode : null
  })
  const [codeInput, setCodeInput] = useState(initialCode)
  const [name, setName] = useState('')
  const stored = code ? JSON.parse(store.getItem(`pubquiz-team-${code}`) ?? 'null') as { id: string; name: string } | null : null

  if (!code || !stored) {
    return (
      <div className="page narrow team">
        <h1>Team beitreten</h1>
        <form onSubmit={e => {
          e.preventDefault()
          const c = codeInput.trim().toUpperCase()
          if (c.length !== 4 || !name.trim()) return
          store.setItem(`pubquiz-team-${c}`, JSON.stringify({ id: uid(), name: name.trim().slice(0, 30) }))
          location.hash = `#/play?code=${c}${location.hash.includes('local') ? '&local' : ''}`
          setCode(c)
        }}>
          <label>Raumcode<input value={codeInput} maxLength={4} autoCapitalize="characters" onChange={e => setCodeInput(e.target.value.toUpperCase())} placeholder="z. B. K7QM" /></label>
          <label>Teamname<input value={name} maxLength={30} onChange={e => setName(e.target.value)} placeholder="Die Besserwisser" autoFocus={!!initialCode} /></label>
          <button className="primary big" disabled={codeInput.trim().length !== 4 || !name.trim()}>Beitreten</button>
        </form>
      </div>
    )
  }
  return <TeamPlay code={code} team={stored} onLeave={() => { store.removeItem(`pubquiz-team-${code}`); setCode(null) }} />
}

function TeamPlay({ code, team, onLeave }: { code: string; team: { id: string; name: string }; onLeave: () => void }) {
  const { state: s, deadline, transport } = useRemote(code)
  const joined = s?.teams.some(t => t.id === team.id)
  const q = s?.question
  const draftKey = q ? `pubquiz-draft-${code}-${q.id}` : ''
  const [draft, setDraft] = useState<{ qid: string; value: unknown; sent: string | null } | null>(null)

  // (re)join until the quizmaster has us
  useEffect(() => {
    if (!transport || joined) return
    transport.send('join', { teamId: team.id, name: team.name })
    const iv = setInterval(() => transport.send('join', { teamId: team.id, name: team.name }), 3000)
    return () => clearInterval(iv)
  }, [transport, joined, team.id, team.name])

  // load the stored draft when the question changes; until then use the default
  useEffect(() => {
    if (!q) return
    const d = store.getItem(draftKey)
    const parsed = d ? JSON.parse(d) : null
    setDraft({ qid: q.id, value: parsed ? parsed.value : defaultValue(q), sent: parsed?.sent ?? null })
  }, [q?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = q && draft?.qid === q.id ? draft : null
  const value = fresh ? fresh.value : q ? defaultValue(q) : undefined
  const sentValue = fresh?.sent ?? null

  const save = (v: unknown, sent: string | null) => {
    if (!q) return
    setDraft({ qid: q.id, value: v, sent })
    store.setItem(draftKey, JSON.stringify({ value: v, sent }))
  }
  const change = (v: unknown) => save(v, sentValue)
  const submit = () => {
    if (!q || !transport) return
    transport.send('answer', { teamId: team.id, qid: q.id, value })
    save(value, JSON.stringify(value))
  }

  const submittedHere = q && s?.submitted.includes(team.id)
  const dirty = sentValue !== JSON.stringify(value)
  const open = s?.phase === 'question'

  if (!s) return <div className="page narrow team"><p>Verbinde mit Quiz {code}…</p></div>
  if (!joined) return <div className="page narrow team"><h2>{team.name}</h2><p>Melde Team an…</p><button className="link" onClick={onLeave}>Anderen Namen / Code verwenden</button></div>

  const myRank = s.ranking?.find(r => r.id === team.id)

  return (
    <div className="page narrow team">
      <div className="team-head"><b>{team.name}</b><span className="muted">{s.phase !== 'lobby' ? `Runde ${s.roundIdx + 1}/${s.roundCount}` : code}</span></div>

      {s.phase === 'lobby' && <div className="wait"><h2>Ihr seid dabei! 🎉</h2><p>Gleich geht's los. Schaut auf den Beamer.</p></div>}
      {s.phase === 'roundIntro' && <div className="wait"><h2>Runde {s.roundIdx + 1}</h2><p>{s.roundTitle}</p></div>}

      {q && (
        <div className="t-question">
          <div className="t-top">
            <span>Frage {s.qIdx + 1}/{s.qCount} · {q.points} P.</span>
            {open && <Timer deadline={deadline} />}
          </div>
          <h2>{q.prompt}</h2>
          {q.media?.type === 'image' && <MediaView media={q.media} />}
          {q.media && q.media.type !== 'image' && <p className="muted small">{q.media.type === 'audio' ? '🔊 Hört genau hin, der Ton läuft vorne.' : '🎬 Schaut auf den Beamer.'}</p>}
          <AnswerInput q={q} value={value} onChange={change} disabled={!open} />
          {open && (
            <button className={'primary big submit' + (submittedHere && !dirty ? ' done' : '')} disabled={!isComplete(q, value) || (submittedHere && !dirty)} onClick={submit}>
              {submittedHere && !dirty ? '✓ Abgegeben' : submittedHere ? 'Änderung abgeben' : 'Antwort abgeben'}
            </button>
          )}
          {open && submittedHere && !dirty && <p className="muted small center-text">Ihr könnt bis zum Schließen noch ändern.</p>}
          {s.phase === 'closed' && <p className="notice">{submittedHere ? '✓ Eure Antwort ist eingegangen.' : 'Antworten sind geschlossen. Ihr habt nichts abgegeben.'}</p>}
          {s.phase === 'reveal' && (
            <div className="t-reveal">
              <div><b>Lösung:</b> <span className="pre">{s.solution}</span></div>
              {s.points && <div className="t-points">{(s.points[team.id] ?? 0) > 0 ? `+${s.points[team.id]} Punkte 🎉` : '0 Punkte'}</div>}
              {!s.points && <div className="muted">Wird am Rundenende vom Quizmaster bewertet.</div>}
            </div>
          )}
        </div>
      )}

      {s.phase === 'roundEnd' && <div className="wait"><h2>Runde {s.roundIdx + 1} beendet</h2><p>Der Quizmaster wertet aus…</p></div>}
      {(s.phase === 'ranking' || s.phase === 'final') && s.ranking && (
        <div className="wait">
          {myRank && <h2>{s.phase === 'final' ? 'Endergebnis' : 'Zwischenstand'}: Platz {myRank.place} mit {myRank.total} Punkten</h2>}
          <RankingTable rows={s.ranking} roundCount={s.roundCount} highlight={team.id} />
        </div>
      )}
    </div>
  )
}
