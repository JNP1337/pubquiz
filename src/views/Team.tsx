import { useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { hashParams, useNow } from '../lib/hooks'
import { uid } from '../lib/game'
import { useRemote } from '../lib/useRemote'
import { questionMedia, type PublicQuestion, type PublicState } from '../lib/types'
import { mirrorKey, useMirrorHost, useMirrorView } from '../lib/mirror'
import { online } from '../lib/transport'

// In offline demo mode several teams share one browser, so keep team data per tab.
const store = online ? localStorage : sessionStorage
import { AnswerInput } from '../components/AnswerInput'
import { MediaView } from '../components/MediaView'
import { OrderImageRow } from '../components/OrderItem'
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

type Draft = { value: unknown; at: number }

function TeamPlay({ code, team, onLeave }: { code: string; team: { id: string; name: string }; onLeave: () => void }) {
  const { state: s, transport } = useRemote(code)
  const joined = s?.teams.some(t => t.id === team.id)
  const draftsKey = `pubquiz-drafts-${code}`
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => JSON.parse(store.getItem(draftsKey) ?? '{}'))
  const [cur, setCur] = useState(0)
  const prevUnlocked = useRef(0)
  const mirrorStoreKey = `pubquiz-mirror-${code}-${team.id}`
  const [readKey, setReadKey] = useState<string | null>(() => store.getItem(mirrorStoreKey))
  const [inviteOpen, setInviteOpen] = useState(false)

  // (re)join until the quizmaster has us
  useEffect(() => {
    if (!transport || joined) return
    transport.send('join', { teamId: team.id, name: team.name })
    const iv = setInterval(() => transport.send('join', { teamId: team.id, name: team.name }), 3000)
    return () => clearInterval(iv)
  }, [transport, joined, team.id, team.name])

  const qs = s?.questions ?? []
  const open = s?.phase === 'question'
  const stored = s?.answeredAt[team.id] ?? {}

  // jump to a newly released question
  useEffect(() => {
    if (!s) return
    if (s.phase === 'question' && qs.length > prevUnlocked.current) setCur(qs.length - 1)
    if (s.phase === 'reveal') setCur(s.qIdx)
    if (s.phase !== 'question') prevUnlocked.current = 0
    else prevUnlocked.current = qs.length
  }, [qs.length, s?.phase, s?.qIdx, s?.roundIdx]) // eslint-disable-line react-hooks/exhaustive-deps

  // keep host in sync: resend every local answer the host has not stored yet
  useEffect(() => {
    if (!transport || !open || !joined) return
    const pending = qs.filter(q => drafts[q.id] && (stored[q.id] ?? 0) < drafts[q.id].at)
      .map(q => ({ qid: q.id, value: drafts[q.id].value, at: drafts[q.id].at }))
    if (!pending.length) return
    const t = setTimeout(() => transport.send('answer', { teamId: team.id, items: pending }), 400)
    return () => clearTimeout(t)
  }, [transport, open, joined, drafts, s?.sentAt]) // eslint-disable-line react-hooks/exhaustive-deps

  // team members reading along see the same question and answers
  const shownCur = Math.max(0, Math.min(cur, qs.length - 1))
  const readers = useMirrorHost(code, readKey, { cur: shownCur, drafts: Object.fromEntries(Object.entries(drafts).map(([k, d]) => [k, d.value])) })
  const newReadKey = () => { const k = mirrorKey(); store.setItem(mirrorStoreKey, k); setReadKey(k) }

  const setAnswer = (qid: string, value: unknown) => {
    const next = { ...drafts, [qid]: { value, at: Date.now() } }
    setDrafts(next)
    store.setItem(draftsKey, JSON.stringify(next))
  }

  if (!s) return <div className="page narrow team"><p>Verbinde mit Quiz {code}…</p></div>
  if (!joined) return <div className="page narrow team"><h2>{team.name}</h2><p>Melde Team an…</p><button className="link" onClick={onLeave}>Anderen Namen / Code verwenden</button></div>

  const finish = () => {
    if (!transport) return
    // untouched sliders / orderings count with their current position
    const extra = qs.filter(x => !drafts[x.id] && (x.type === 'slider' || x.type === 'order'))
    if (extra.length) {
      const next = { ...drafts }
      extra.forEach(x => { next[x.id] = { value: defaultValue(x), at: Date.now() } })
      setDrafts(next); store.setItem(draftsKey, JSON.stringify(next))
    }
    transport.send('done', { teamId: team.id, done: true })
  }

  return (
    <TeamScreen s={s} team={team} cur={cur} setCur={setCur}
      drafts={Object.fromEntries(Object.entries(drafts).map(([k, d]) => [k, d.value]))}
      isSaved={qid => !!drafts[qid] && (stored[qid] ?? 0) >= drafts[qid].at}
      setAnswer={setAnswer} finish={finish}
      invite={<>
        <button className="invite-btn" onClick={() => { if (!readKey) newReadKey(); setInviteOpen(true) }}>
          👥 Team-Mitglieder einladen{readers ? ` · ${readers} 👀` : ''}
        </button>
        {inviteOpen && readKey && <InviteDialog code={code} teamId={team.id} readKey={readKey} readers={readers} onRenew={newReadKey} onClose={() => setInviteOpen(false)} />}
      </>} />
  )
}

function readUrl(code: string, teamId: string, key: string) {
  return `${location.origin}${location.pathname}#/mitlesen?code=${code}&team=${teamId}&key=${key}${location.hash.includes('local') ? '&local' : ''}`
}

function InviteDialog({ code, teamId, readKey, readers, onRenew, onClose }: {
  code: string; teamId: string; readKey: string; readers: number; onRenew: () => void; onClose: () => void
}) {
  const url = readUrl(code, teamId, readKey)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 360 }).then(setQr) }, [url])
  return (
    <div className="invite" onClick={onClose}>
      <div className="invite-box" onClick={e => e.stopPropagation()}>
        <h2>Team-Mitglieder einladen</h2>
        <p>Lasst eure Teammitglieder diesen Code mit der Handykamera scannen. Sie sehen dann live genau das, was auf diesem Gerät zu sehen ist, können aber nichts eintragen oder abgeben.</p>
        {qr && <img src={qr} alt="QR-Code zum Mitlesen" className="qr" />}
        <p className={readers ? '' : 'muted'}>{readers ? `👀 ${readers} ${readers === 1 ? 'Person liest' : 'Personen lesen'} mit` : 'Noch niemand liest mit.'}</p>
        <div className="actions">
          <button onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })}>{copied ? '✓ kopiert' : '📋 Link kopieren'}</button>
          <button onClick={onRenew} title="Alter Code funktioniert danach nicht mehr">🔄 Neuer Code</button>
        </div>
        <p className="muted small">»Neuer Code« sperrt alle, die bisher mitlesen, z. B. wenn der Code an ein anderes Team gegangen ist.</p>
        <button className="primary big" onClick={onClose}>Schließen</button>
      </div>
    </div>
  )
}

/** Read-only view for team members: mirrors the captain's device. */
export function Mitlesen() {
  const p = hashParams()
  const code = p.get('code')?.toUpperCase() ?? ''
  const teamId = p.get('team') ?? ''
  const key = p.get('key') ?? ''
  if (!code || !teamId || !key) return <div className="page narrow team"><h2>Ungültiger Link</h2><p>Bitte scannt den QR-Code auf dem Gerät eures Teamchefs noch einmal.</p></div>
  return <Reader code={code} teamId={teamId} readKey={key} />
}

function Reader({ code, teamId, readKey }: { code: string; teamId: string; readKey: string }) {
  const { state: s } = useRemote(code)
  const { view, lastSeen } = useMirrorView(code, readKey)
  const now = useNow(2000)
  const team = s?.teams.find(t => t.id === teamId)
  if (!s || !view) return <div className="page narrow team"><p>Verbinde mit dem Gerät eures Teamchefs…</p><p className="muted small">Klappt das nicht, lasst euch vom Teamchef einen neuen Code zeigen.</p></div>
  if (!team) return <div className="page narrow team"><p>Euer Team ist (noch) nicht im Quiz angemeldet.</p></div>
  const stale = now - lastSeen > 15000
  return (
    <TeamScreen s={s} team={team} cur={view.cur} drafts={view.drafts}
      banner={<p className={'read-banner' + (stale ? ' stale' : '')}>{stale ? '⚠️ Keine Verbindung zum Teamchef. Die Anzeige ist evtl. nicht aktuell.' : '👀 Ihr lest beim Teamchef mit. Antworten trägt nur der Teamchef ein.'}</p>} />
  )
}

/** What a team device shows. Without setAnswer it is read-only (team members reading along). */
function TeamScreen({ s, team, cur, setCur, drafts, isSaved, setAnswer, finish, invite, banner }: {
  s: PublicState; team: { id: string; name: string }; cur: number; drafts: Record<string, unknown>
  setCur?: (i: number) => void; isSaved?: (qid: string) => boolean; setAnswer?: (qid: string, v: unknown) => void
  finish?: () => void; invite?: ReactNode; banner?: ReactNode
}) {
  const readOnly = !setAnswer
  const go = setCur ?? (() => {})
  const qs = s.questions ?? []
  const open = s.phase === 'question'
  const stored = s.answeredAt[team.id] ?? {}
  const has = (qid: string) => drafts[qid] !== undefined
  const myRank = s.ranking?.find(r => r.id === team.id)
  const q: PublicQuestion | undefined = qs[Math.max(0, Math.min(cur, qs.length - 1))]
  const idx = q ? qs.indexOf(q) : 0
  const value = q ? (has(q.id) ? drafts[q.id] : defaultValue(q)) : undefined
  const answered = (qid: string) => has(qid) || !!stored[qid]
  const done = s.done.includes(team.id)
  const unanswered = qs.filter(x => x.type !== 'task' && !answered(x.id)).length

  return (
    <div className={'page narrow team' + (readOnly ? ' reading' : '')}>
      <div className="team-head"><b>{team.name}</b><span className="muted">{s.phase !== 'lobby' ? `Runde ${s.roundIdx + 1}/${s.roundCount}` : s.code}</span></div>
      {banner}
      {invite}

      {s.phase === 'lobby' && <div className="wait"><h2>Ihr seid dabei! 🎉</h2><p>Gleich geht's los. Schaut auf den Beamer.</p></div>}
      {s.phase === 'roundIntro' && <div className="wait"><h2>Runde {s.roundIdx + 1}</h2><p>{s.roundTitle}</p></div>}

      {(open || s.phase === 'reveal') && q && (
        <>
          <div className="q-tabs">
            {qs.map((x, i) => (
              <button key={x.id} disabled={readOnly && i !== idx} className={(i === idx ? 'active ' : '') + (answered(x.id) ? 'answered' : '')} onClick={() => go(i)}>
                {i + 1}{x.type === 'task' ? ' 🎭' : answered(x.id) ? ' ✓' : ''}
              </button>
            ))}
            {open && qs.length < s.qCount && Array.from({ length: s.qCount - qs.length }, (_, i) => <button key={'l' + i} disabled className="locked">{qs.length + i + 1} 🔒</button>)}
          </div>
          <div className="t-question">
            <div className="t-top"><span>Frage {idx + 1}/{s.qCount} · {q.points} P.</span>
              {open && isSaved && has(q.id) && <span className={isSaved(q.id) ? 'saved' : 'muted'}>{isSaved(q.id) ? '✓ gespeichert' : 'speichert…'}</span>}</div>
            <h2>{q.prompt}</h2>
            {questionMedia(q).filter(m => m.type === 'image').map((m, i) => <MediaView key={i} media={m} />)}
            {questionMedia(q).some(m => m.type === 'audio') && <p className="muted small">🔊 Der Ton läuft vorne.</p>}
            {questionMedia(q).some(m => m.type === 'video') && <p className="muted small">🎬 Das Video läuft vorne am Beamer.</p>}
            <AnswerInput q={q} value={value} onChange={v => setAnswer?.(q.id, v)} disabled={!open || readOnly} />
            {open && !readOnly && (q.type === 'slider' || q.type === 'order') && !has(q.id) && <p className="muted small center-text">Ohne Änderung zählt die aktuelle Position, sobald ihr abgebt.</p>}
            {open && !readOnly && (
              <div className="t-nav">
                <button disabled={idx === 0} onClick={() => go(idx - 1)}>◀ Frage {idx}</button>
                {idx < qs.length - 1 && <button onClick={() => go(idx + 1)}>Frage {idx + 2} ▶</button>}
              </div>
            )}
            {s.phase === 'reveal' && (
              <div className="t-reveal">
                {idx === s.qIdx && s.solution !== undefined ? <>
                  {s.solution && !(s.solutionOrder && q.optionImages) && <div><b>Lösung:</b> <span className="pre">{s.solution}</span></div>}
                  {s.solutionOrder && q.optionImages && <div><b>Lösung:</b><OrderImageRow items={s.solutionOrder} images={q.optionImages} numbered /></div>}
                  {s.solutionMedia?.type === 'image' && <MediaView media={s.solutionMedia} />}
                  {s.points ? <div className="t-points">{(s.points[team.id] ?? 0) > 0 ? `+${s.points[team.id]} Punkte 🎉` : '0 Punkte'}</div>
                    : <div className="muted">Wird vom Quizmaster bewertet.</div>}
                </> : <div className="muted">{idx < s.qIdx ? 'Die Lösung wurde schon gezeigt.' : idx === s.qIdx ? 'Gleich kommt die Lösung am Beamer…' : 'Die Lösung kommt gleich am Beamer.'}</div>}
              </div>
            )}
          </div>
          {open && (
            <div className="t-finish">
              {done
                ? <p className="notice">✓ {readOnly ? 'Euer Team hat als fertig gemeldet.' : 'Ihr habt als fertig gemeldet.'} Bis der Quizmaster die Runde schließt, {readOnly ? 'kann der Teamchef' : 'könnt ihr'} noch ändern.</p>
                : finish
                  ? <button className="primary big submit" onClick={finish}>Fertig – Runde abgeben{unanswered ? ` (${unanswered} offen)` : ''}</button>
                  : <p className="muted small center-text">{unanswered ? `${unanswered} Fragen noch offen.` : 'Alles beantwortet.'} Abgeben kann nur der Teamchef.</p>}
              {!readOnly && <p className="muted small center-text">Alle Antworten werden automatisch gespeichert.</p>}
            </div>
          )}
        </>
      )}

      {s.phase === 'roundEnd' && <div className="wait"><h2>Abgabe geschlossen</h2><p>Der Quizmaster wertet Runde {s.roundIdx + 1} aus…</p></div>}
      {(s.phase === 'ranking' || s.phase === 'final') && s.ranking && (
        <div className="wait">
          {myRank && <h2>{s.phase === 'final' ? 'Endergebnis' : 'Zwischenstand'}: Platz {myRank.place} mit {myRank.total} Punkten</h2>}
          <RankingTable rows={s.ranking} roundCount={s.roundCount} highlight={team.id} />
        </div>
      )}
    </div>
  )
}
