import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { hashParams, playUrl } from '../lib/hooks'
import { useRemote } from '../lib/useRemote'
import { QuestionDisplay, typeLabel } from '../components/QuestionDisplay'
import { RankingTable } from '../components/RankingTable'

export function Beamer() {
  const code = hashParams().get('code')?.toUpperCase() ?? null
  const { state: s, transport } = useRemote(code)
  const [qr, setQr] = useState('')
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (code) QRCode.toDataURL(playUrl(code), { margin: 1, width: 400 }).then(setQr) }, [code])

  if (!code) return <div className="beamer center"><h1>Kein Raumcode angegeben</h1></div>
  if (!s) return <div className="beamer center"><h1>Verbinde mit Quiz {code}…</h1></div>

  const correctLetters = s.phase === 'reveal' ? s.correctLetters : undefined

  return (
    <div className="beamer" onClick={() => setArmed(true)}>
      {!armed && <div className="arm-hint">Einmal ins Fenster klicken, damit Ton und Video abspielen dürfen. F11 für Vollbild.</div>}

      {s.phase === 'lobby' && (
        <div className="b-lobby">
          <div>
            <h1>{s.title}</h1>
            <p className="b-join">Mit dem Handy scannen<br />oder Code eingeben: <span className="code huge">{s.code}</span></p>
            <p className="muted">{playUrl(s.code).replace(/^https?:\/\//, '')}</p>
          </div>
          {qr && <img className="qr big" src={qr} alt="QR-Code" />}
          <div className="b-teams">{s.teams.map(t => <span key={t.id} className="team-chip pop">{t.name}</span>)}</div>
        </div>
      )}

      {s.phase === 'roundIntro' && (
        <div className="center">
          <div className="round-no">Runde {s.roundIdx + 1}</div>
          <h1 className="round-title">{s.roundTitle}</h1>
          <p className="muted">{s.qCount} Fragen</p>
        </div>
      )}

      {s.question && (
        <div className="b-question">
          <div className="b-top">
            <span>Runde {s.roundIdx + 1} · Frage {s.qIdx + 1}/{s.qCount} · {typeLabel(s.question.type)} · {s.question.points} P.</span>
            {s.phase === 'reveal' && <span className="tag ok">Auflösung</span>}
          </div>
          <QuestionDisplay q={s.question} transport={transport ?? undefined} correctLetters={correctLetters} solutionMedia={s.solutionMedia} solutionOrder={s.phase === 'reveal' ? s.solutionOrder : undefined} />
          {s.phase === 'reveal' && s.solution && !s.solutionOrder && (
            <div className="b-solution"><span>Lösung</span><div className="pre">{s.solution}</div></div>
          )}
          <div className="b-submitted">
            {s.phase === 'question' && s.teams.map(t => {
              const done = s.done.includes(t.id)
              const n = s.questions?.filter(q => s.answeredAt[t.id]?.[q.id]).length ?? 0
              return <span key={t.id} className={'team-chip' + (done ? ' done' : '')}>{done ? '✓ ' : ''}{t.name}{!done && <small> {n}/{s.questions?.length ?? 0}</small>}</span>
            })}
          </div>
        </div>
      )}

      {s.phase === 'roundEnd' && (
        <div className="center">
          <div className="round-no">Runde {s.roundIdx + 1}: Abgabe geschlossen</div>
          <h1>Die Antworten werden ausgewertet…</h1>
        </div>
      )}

      {s.phase === 'ranking' && s.ranking && (
        <div className="b-ranking">
          <h1>Zwischenstand nach Runde {s.roundIdx + 1}</h1>
          <RankingTable rows={s.ranking} roundCount={s.roundCount} />
        </div>
      )}

      {s.phase === 'final' && s.ranking && (
        <div className="b-ranking">
          <h1>🏆 Endstand</h1>
          <div className="podium">
            {[1, 0, 2].map(i => s.ranking![i] && (
              <div key={i} className={'pod p' + (i + 1)}>
                <div className="pod-name">{s.ranking![i].name}</div>
                <div className="pod-pts">{s.ranking![i].total} P.</div>
                <div className="pod-block">{s.ranking![i].place}</div>
              </div>
            ))}
          </div>
          {s.ranking.length > 3 && <RankingTable rows={s.ranking.slice(3)} roundCount={s.roundCount} />}
        </div>
      )}
    </div>
  )
}
