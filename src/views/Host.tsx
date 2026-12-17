import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { questionMedia, type HostState, type MediaTarget, type Question, type Quiz } from '../lib/types'
import { connect, type Transport } from '../lib/transport'
import { currentQuestion, gradeSteps, newCode, newKey, ranking, scoreFor, solutionText, suggestFree, toMod, toPublic } from '../lib/game'
import { demoQuiz } from '../lib/demoQuiz'
import { importFile, type ImportResult } from '../lib/importQuiz'
import { modUrl, playUrl, useNow } from '../lib/hooks'
import { HostClock } from '../components/Timer'
import { AnswerText } from '../components/AnswerText'
import { RankingTable } from '../components/RankingTable'
import { MediaView } from '../components/MediaView'
import { OrderImageRow } from '../components/OrderItem'
import { isImageItem } from '../lib/items'
import { typeLabel } from '../components/QuestionDisplay'
import { MediaManager } from '../components/MediaManager'
import { quizMediaNames, resolveMedia, signAll, type Signed } from '../lib/media'

const KEY = 'pubquiz-host'

function load(): HostState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as HostState | null
    if (!s || s.answeredAt === undefined) return null  // ignore states from older versions
    return s
  } catch { return null }
}

export function Host() {
  const [state, setState] = useState<HostState | null>(load)
  if (!state) return <Setup onStart={quiz => {
    const s: HostState = { code: newCode(), quiz, phase: 'lobby', roundIdx: 0, qIdx: 0, unlocked: 0, teams: [], answers: {}, answeredAt: {}, done: {}, grades: {}, bonus: {} }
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
      const r = await importFile(f, '')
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
      <section className="panel">
        <h2>Medien</h2>
        <MediaManager needed={res ? quizMediaNames(res.quiz) : []} />
      </section>
      <p><button onClick={() => onStart(demoQuiz)}>Demo-Quiz starten</button> <span className="muted small">alle Fragetypen in drei Runden, mit Bild, Ton und Video</span></p>
    </div>
  )
}

function HostRunning({ initial: init0, onReset }: { initial: HostState; onReset: () => void }) {
  const [initial] = useState(() => {
    if (init0.modKey) return init0
    const x = { ...init0, modKey: newKey() }
    localStorage.setItem(KEY, JSON.stringify(x))
    return x
  })
  const [s, setS] = useState<HostState>(initial)
  const sRef = useRef(s); sRef.current = s
  const tRef = useRef<Transport | null>(null)
  const [qr, setQr] = useState('')
  const [signed, setSigned] = useState<Signed>({})
  const signedRef = useRef(signed); signedRef.current = signed
  const pub = (d: HostState) => toPublic(d, m => resolveMedia(m, signedRef.current))

  const broadcast = useCallback(() => tRef.current?.send('state', pub(sRef.current)), [])

  // Second channel for the correction helper; its name contains the secret key, so teams never see it.
  const modRef = useRef<Transport | null>(null)
  const modTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [modSeen, setModSeen] = useState(0)
  const sendMod = useCallback(() => {
    clearTimeout(modTimer.current)
    modTimer.current = undefined
    modRef.current?.send('mod', toMod(sRef.current))
  }, [])
  const sendModSoon = useCallback(() => { modTimer.current ??= setTimeout(sendMod, 400) }, [sendMod])

  const update = useCallback((fn: (d: HostState) => void) => {
    const d = structuredClone(sRef.current)
    fn(d)
    sRef.current = d
    localStorage.setItem(KEY, JSON.stringify(d))
    setS(d)
    tRef.current?.send('state', pub(d))
    sendModSoon()
  }, [sendModSoon])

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
      t.on('answer', ({ teamId, items }: { teamId: string; items: { qid: string; value: unknown; at: number }[] }) => {
        const cur = sRef.current
        const round = cur.quiz.rounds[cur.roundIdx]
        const open = new Set(round?.questions.slice(0, cur.unlocked).map(q => q.id))
        if (cur.phase !== 'question' || !cur.teams.some(x => x.id === teamId)) return broadcast()
        const fresh = items.filter(it => open.has(it.qid) && (cur.answeredAt[teamId]?.[it.qid] ?? 0) < it.at)
        if (!fresh.length) return broadcast()
        update(d => {
          for (const it of fresh) {
            (d.answers[it.qid] ??= {})[teamId] = it.value;
            (d.answeredAt[teamId] ??= {})[it.qid] = it.at
          }
        })
      }),
      t.on('done', ({ teamId, done }: { teamId: string; done: boolean }) => {
        if (sRef.current.phase !== 'question' || !!sRef.current.done[teamId] === done) return broadcast()
        update(d => { d.done[teamId] = done })
      }),
    ]
    const hb = setInterval(broadcast, 3000)
    return () => { offs.forEach(o => o()); clearInterval(hb); t.close() }
  }, [initial.code, broadcast, update])

  useEffect(() => {
    if (!s.modKey) return
    const t = connect(`${initial.code}-${s.modKey}`)
    modRef.current = t
    const offs = [
      t.on('__connected', sendMod),
      t.on('hello', () => { setModSeen(Date.now()); sendMod() }),
      t.on('grade', ({ qid, teamId, points }: { qid: string; teamId: string; points: number | null }) => {
        setModSeen(Date.now())
        const q = sRef.current.quiz.rounds.flatMap(r => r.questions).find(x => x.id === qid)
        if (!q || !sRef.current.teams.some(x => x.id === teamId)) return sendMod()
        if (points !== null && !(typeof points === 'number' && points >= 0 && points <= q.points)) return sendMod()
        update(d => {
          if (points === null) delete d.grades[qid]?.[teamId]
          else (d.grades[qid] ??= {})[teamId] = points
        })
      }),
      t.on('bonus', ({ teamId, delta }: { teamId: string; delta: number }) => {
        setModSeen(Date.now())
        if (!sRef.current.teams.some(x => x.id === teamId) || ![-1, 1].includes(delta)) return sendMod()
        update(d => { d.bonus[teamId] = (d.bonus[teamId] ?? 0) + delta })
      }),
    ]
    const hb = setInterval(sendMod, 5000)
    return () => { offs.forEach(o => o()); clearInterval(hb); t.close(); modRef.current = null }
  }, [initial.code, s.modKey, sendMod, update])

  // Signed links to the private media; renewed regularly so they never expire during the quiz.
  const mediaNames = useMemo(() => quizMediaNames(s.quiz), [s.quiz])
  const [mediaErr, setMediaErr] = useState('')
  const sign = useCallback(() => {
    signAll(mediaNames).then(x => { setSigned(x); signedRef.current = x; setMediaErr(''); broadcast() })
      .catch(e => setMediaErr('Medien konnten nicht geladen werden: ' + (e as Error).message))
  }, [mediaNames, broadcast])
  useEffect(() => { sign(); const iv = setInterval(sign, 6 * 3600_000); return () => clearInterval(iv) }, [sign])
  const missingMedia = mediaNames.filter(n => !signed[n] && !['skyline.svg', 'skyline-loesung.svg', 'ton.mp3', 'ton-tief.mp3', 'ton-hoch.mp3', 'clip.mp4', 'form-dreieck.svg', 'form-viereck.svg', 'form-fuenfeck.svg', 'form-sechseck.svg'].includes(n))

  useEffect(() => { QRCode.toDataURL(playUrl(s.code), { margin: 1, width: 240 }).then(setQr) }, [s.code])

  const round = s.quiz.rounds[s.roundIdx]
  const q = currentQuestion(s)
  const nQ = round?.questions.length ?? 0
  const lastQ = s.qIdx >= nQ - 1
  const lastRound = s.roundIdx >= s.quiz.rounds.length - 1
  const isRevealed = !!(q && s.revealed?.[q.id])

  const go = (fn: (d: HostState) => void) => update(d => {
    (d.history ??= []).push({ phase: d.phase, roundIdx: d.roundIdx, qIdx: d.qIdx })
    fn(d)
  })
  const show = (d: HostState, idx: number) => {
    d.qIdx = idx
    d.shownAt = Date.now()
    if (d.phase === 'question' && idx + 1 > d.unlocked) { d.unlocked = idx + 1; d.done = {} }
  }
  const back = () => update(d => {
    const h = d.history?.pop(); if (!h) return
    d.phase = h.phase; d.roundIdx = h.roundIdx; d.qIdx = h.qIdx
  })
  const media = (action: string, target: MediaTarget) => tRef.current?.send('media', { action, target })
  const openBeamer = () => window.open(`${location.pathname}#/beamer?code=${s.code}${location.hash.includes('local') ? '&local' : ''}`, 'beamer', 'width=1280,height=720')

  const [showMod, setShowMod] = useState(false)
  const rank = useMemo(() => ranking(s, s.roundIdx), [s])
  const answeredCount = (teamId: string) => round ? round.questions.filter(x => s.answers[x.id]?.[teamId] !== undefined).length : 0
  const freeQs = round?.questions.filter(x => x.type === 'free' || x.type === 'task') ?? []
  const answerable = (round?.questions ?? []).slice(0, s.unlocked).filter(x => x.type !== 'task').length

  return (
    <div className="host">
      <header className="host-head">
        <div><b>{s.quiz.title}</b> · Raumcode <span className="code">{s.code}</span></div>
        <div className="head-actions">
          <span className="muted">{s.teams.length} Teams · {tRef.current?.kind === 'local' ? 'Offline-Modus (nur dieser Browser)' : 'online'}</span>
          <button onClick={openBeamer}>📽 Beamer-Fenster öffnen</button>
          <button className={showMod ? 'sel' : ''} onClick={() => setShowMod(!showMod)}>👥 Korrektur-Zugang</button>
          <button onClick={back} disabled={!s.history?.length}>◀ Zurück</button>
          <button className="danger" onClick={() => { if (confirm('Quiz wirklich beenden? Alle Antworten und Punkte gehen verloren.')) onReset() }}>Quiz beenden</button>
        </div>
      </header>

      {showMod && s.modKey && <ModAccess code={s.code} modKey={s.modKey} seen={modSeen}
        onRenew={() => { if (confirm('Neuen Link erzeugen? Der bisherige Link funktioniert danach nicht mehr.')) update(d => { d.modKey = newKey() }) }} />}

      {(mediaErr || missingMedia.length > 0) && (
        <div className="error host-warn">⚠ {mediaErr || `${missingMedia.length} Mediendatei(en) nicht verfügbar: ${missingMedia.join(', ')}. In der Lobby anmelden bzw. hochladen.`}</div>
      )}

      <div className="host-status">
        {s.phase === 'lobby' && 'Warten auf Teams'}
        {s.phase !== 'lobby' && s.phase !== 'final' && <>Runde {s.roundIdx + 1}/{s.quiz.rounds.length}: {round.title}</>}
        {s.phase === 'question' && <> · Frage {s.qIdx + 1}/{nQ} am Beamer · {s.unlocked}/{nQ} freigeschaltet</>}
        {s.phase === 'reveal' && <> · Auflösung {s.qIdx + 1}/{nQ}{isRevealed ? ' · Lösung sichtbar' : ' · Lösung verborgen'}</>}
        {s.phase === 'final' && 'Siegerehrung'}
        {s.phase === 'question' && <span className="clocks"><HostClock label="Frage" since={s.shownAt} guide={q?.timeLimit} /><HostClock label="Runde" since={s.roundStartedAt} /></span>}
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
            <details className="lobby-media" open={missingMedia.length > 0}>
              <summary>Medien</summary>
              <MediaManager needed={mediaNames} onChange={sign} />
            </details>
          </div>
        </section>
      )}

      {s.phase === 'roundIntro' && (
        <section className="panel">
          <h2>Runde {s.roundIdx + 1}: {round.title}</h2>
          <p>{nQ} Fragen. Der Beamer zeigt gerade den Rundentitel.</p>
          <div className="actions">
            <button className="primary big" onClick={() => go(d => { d.phase = 'question'; d.unlocked = 0; d.done = {}; d.roundStartedAt = Date.now(); show(d, 0) })}>Frage 1 zeigen und freigeben ▶</button>
          </div>
        </section>
      )}

      {s.phase === 'question' && q && (
        <section className="panel">
          <QuestionCard q={q} media={media} signed={signed} />
          <div className="actions">
            <button disabled={s.qIdx === 0} onClick={() => go(d => show(d, d.qIdx - 1))}>◀ Frage {s.qIdx} nochmal zeigen</button>
            {!lastQ && <button className="primary" onClick={() => go(d => show(d, d.qIdx + 1))}>Frage {s.qIdx + 2} zeigen und freigeben ▶</button>}
            <button className={lastQ ? 'primary' : ''} onClick={() => {
              const missing = s.unlocked < nQ ? `\n\nAchtung: ${nQ - s.unlocked} Fragen wurden noch nicht gezeigt.` : ''
              if (confirm(`Abgabe für Runde ${s.roundIdx + 1} schließen? Danach können die Teams nichts mehr ändern.${missing}`)) go(d => { d.phase = 'roundEnd' })
            }}>🔒 Abgabe schließen</button>
          </div>
          <h3>Fortschritt der Teams</h3>
          <table className="answers">
            <thead><tr><th>Team</th><th className="num">beantwortet</th><th>Status</th></tr></thead>
            <tbody>
              {s.teams.map(t => (
                <tr key={t.id}><td>{t.name}</td><td className="num">{answeredCount(t.id)}/{answerable}</td><td>{s.done[t.id] ? '✓ fertig' : <span className="muted">antwortet…</span>}</td></tr>
              ))}
            </tbody>
          </table>
          <details><summary>Antworten zu dieser Frage ansehen</summary>
            <AnswersTable s={s} q={q} onGrade={(teamId, p) => update(d => { (d.grades[q.id] ??= {})[teamId] = p })} />
          </details>
        </section>
      )}

      {s.phase === 'roundEnd' && (
        <section className="panel">
          <h2>Runde {s.roundIdx + 1}: Abgabe geschlossen</h2>
          {freeQs.length === 0
            ? <p>In dieser Runde gibt es keine Freitextfragen oder Aufgaben, alles ist automatisch gewertet.</p>
            : <p>Bewerte die Freitext-Antworten und Aufgaben. Grün markiert ist der Vorschlag (bei Freitext: stimmt mit der Lösung überein). Ein Klick legt die Punkte fest. Aufgaben stehen auf 0, bis du Punkte vergibst; das geht auch noch während der Auflösung.</p>}
          {freeQs.map(fq => (
            <div key={fq.id} className="grade-block">
              <h3>{round.questions.indexOf(fq) + 1}. {fq.prompt}</h3>
              {solutionText(fq) && <p className="solution"><b>{fq.type === 'task' ? 'Notiz:' : 'Lösung:'}</b> <span className="pre">{solutionText(fq)}</span></p>}
              {fq.note && <NoteBox note={fq.note} />}
              <AnswersTable s={s} q={fq} onGrade={(teamId, p) => update(d => { (d.grades[fq.id] ??= {})[teamId] = p })} />
            </div>
          ))}
          <div className="actions">
            <button className="primary big" onClick={() => go(d => { d.phase = 'reveal'; show(d, 0) })}>Auflösung am Beamer starten ▶</button>
            <button onClick={() => go(d => { d.phase = 'ranking' })}>Auflösung überspringen, direkt zur Rangliste</button>
          </div>
        </section>
      )}

      {s.phase === 'reveal' && q && (
        <section className="panel">
          <p className={'reveal-state' + (isRevealed ? ' on' : '')}>{isRevealed
            ? '✓ Lösung ist am Beamer und auf den Handys zu sehen.'
            : 'Der Beamer zeigt gerade nur die Frage. Lies sie vor, sammle Tipps aus dem Publikum und zeig dann die Lösung.'}</p>
          <QuestionCard q={q} media={media} signed={signed} />
          <div className="actions">
            <button disabled={s.qIdx === 0} onClick={() => go(d => show(d, d.qIdx - 1))}>◀ Vorherige</button>
            {!isRevealed
              ? <button className="primary big" onClick={() => update(d => { (d.revealed ??= {})[q.id] = true })}>💡 Lösung zeigen</button>
              : <button onClick={() => update(d => { (d.revealed ??= {})[q.id] = false })}>Lösung wieder verbergen</button>}
            {!lastQ
              ? <button className={isRevealed ? 'primary' : ''} onClick={() => go(d => show(d, d.qIdx + 1))}>Nächste Frage ▶</button>
              : <button className={isRevealed ? 'primary' : ''} onClick={() => go(d => { d.phase = 'ranking' })}>Rangliste zeigen ▶</button>}
          </div>
          <AnswersTable s={s} q={q} onGrade={(teamId, p) => update(d => { (d.grades[q.id] ??= {})[teamId] = p })} />
        </section>
      )}

      {(s.phase === 'ranking' || s.phase === 'final') && (
        <section className="panel">
          <h2>{s.phase === 'final' ? 'Endstand' : `Rangliste nach Runde ${s.roundIdx + 1}`}</h2>
          <RankingTable rows={rank} roundCount={s.quiz.rounds.length}
            onBonus={(id, dlt) => update(d => { d.bonus[id] = (d.bonus[id] ?? 0) + dlt })} />
          {s.phase === 'ranking' && (lastRound
            ? <button className="primary big" onClick={() => go(d => { d.phase = 'final' })}>Siegerehrung ▶</button>
            : <button className="primary big" onClick={() => go(d => { d.phase = 'roundIntro'; d.roundIdx += 1; d.qIdx = 0; d.unlocked = 0 })}>Nächste Runde ▶</button>)}
        </section>
      )}
    </div>
  )
}

function ModAccess({ code, modKey, seen, onRenew }: { code: string; modKey: string; seen: number; onRenew: () => void }) {
  const url = modUrl(code, modKey)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const now = useNow(2000)
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 240 }).then(setQr) }, [url])
  const live = seen && now - seen < 15000
  return (
    <section className="panel lobby">
      {qr && <img src={qr} alt="QR-Code Korrektur" className="qr" />}
      <div className="grow">
        <h2>Korrektur-Zugang für einen zweiten Helfer</h2>
        <p>Mit diesem Link sieht dein Helfer alle Antworten der Teams und die Lösungen und kann während der Runden Freitexte bewerten, Punkte korrigieren und Bonuspunkte vergeben. Gib ihn <b>nur deinem Helfer</b>, nicht den Teams.</p>
        <p className="small"><code className="break">{url}</code></p>
        <div className="actions">
          <button onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })}>{copied ? '✓ kopiert' : '📋 Link kopieren'}</button>
          <button onClick={onRenew}>🔄 Neuen Link erzeugen</button>
        </div>
        <p className={live ? '' : 'muted'}>{live ? '🟢 Helfer ist verbunden' : '⚪ Kein Helfer verbunden'}</p>
      </div>
    </section>
  )
}

function NoteBox({ note }: { note: string }) {
  return <p className="host-note"><b>📝 Deine Notiz:</b> <span className="pre">{note}</span></p>
}

function QuestionCard({ q, media, signed }: { q: Question; media: (a: string, target: MediaTarget) => void; signed: Signed }) {
  const qm = questionMedia(q)
  const ctl = (target: MediaTarget, label: string) => (
    <div>
      <p className="muted small">Steuert {label} auf dem Beamer:</p>
      <button onClick={() => media('play', target)}>▶ Abspielen</button>
      <button onClick={() => media('pause', target)}>⏸ Pause</button>
      <button onClick={() => media('restart', target)}>⏮ Von vorn</button>
    </div>
  )
  return (
    <>
      <div className="q-head"><span className="tag">{typeLabel(q.type)} · {q.points} P.</span></div>
      <h2>{q.prompt}</h2>
      {qm.map((m, i) => (
        <div className="media-ctl" key={i}>
          {qm.length > 1 && <b className="media-no">{i + 1}</b>}
          <MediaView media={resolveMedia(m, signed)} />
          {m.type !== 'image' && ctl(i, qm.length > 1 ? `Medium ${i + 1}` : 'das Medium')}
        </div>
      ))}
      {q.type === 'task'
        ? <p className="solution"><b>Aufgabe ohne Eingabe:</b> Teams tippen nichts ein, du vergibst 0 bis {q.points} Punkte (nach Abgabeschluss oder bei der Auflösung).{solutionText(q) && <><br /><b>Notiz:</b> <span className="pre">{solutionText(q)}</span></>}</p>
        : <p className="solution"><b>Lösung:</b> <span className="pre">{solutionText(q)}</span></p>}
      {q.note && <NoteBox note={q.note} />}
      {q.type === 'order' && q.options?.some(isImageItem) && (
        <OrderImageRow items={q.options} numbered
          images={Object.fromEntries(q.options.filter(isImageItem).map(o => [o, resolveMedia({ type: 'image', src: o }, signed).src]))} />
      )}
      {q.solutionMedia && (
        <div className="media-ctl">
          <div><p className="muted small">Lösungsmedium (erscheint mit der Lösung):</p><MediaView media={resolveMedia(q.solutionMedia, signed)} /></div>
          {q.solutionMedia.type !== 'image' && ctl('sol', 'das Lösungsmedium')}
        </div>
      )}
    </>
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
              <td><AnswerText q={q} v={v} /></td>
              <td className="num">
                {(q.type === 'free' && v !== undefined) || q.type === 'task' ? (
                  <span className="grade">
                    {gradeSteps(q).map(p => (
                      <button key={p} className={pts === p ? (manual === undefined ? 'sel suggested' : 'sel') : ''}
                        title={manual === undefined && suggestFree(q, v) === p ? 'Vorschlag' : ''}
                        onClick={() => onGrade(t.id, p)}>{q.type === 'task' ? String(p) : p === 0 ? '✗ 0' : p === q.points ? `✓ ${p}` : (q.answerCount ?? 1) > 1 ? String(p) : `½ ${p}`}</button>
                    ))}
                  </span>
                ) : <>{manual !== undefined && <span className="muted small" title="von Hand korrigiert">✎ </span>}{pts}</>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
