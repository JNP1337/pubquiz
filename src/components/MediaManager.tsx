import { useCallback, useEffect, useState } from 'react'
import { online } from '../lib/transport'
import { currentUser, deleteFiles, listFiles, signIn, signOut, uploadFile, type StoredFile } from '../lib/media'

const DEMO_FILES = new Set(['skyline.svg', 'ton.mp3', 'clip.mp4'])
const fmt = (b: number) => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`

/**
 * Login + upload for the private media bucket. Quiz media are referenced in the
 * catalog by file name and must be uploaded here under exactly that name.
 */
export function MediaManager({ needed = [], onChange }: { needed?: string[]; onChange?: () => void }) {
  const [user, setUser] = useState<string | null | undefined>(undefined)
  const [files, setFiles] = useState<StoredFile[]>([])
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')

  const refresh = useCallback(async () => {
    const u = await currentUser()
    setUser(u)
    if (u) { try { setFiles(await listFiles()) } catch (e) { setErr('Medienliste nicht abrufbar: ' + (e as Error).message) } }
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const run = async (label: string, fn: () => Promise<void>) => {
    setErr(''); setBusy(label)
    try { await fn() } catch (e) { setErr((e as Error).message) }
    setBusy('')
    await refresh()
    onChange?.()
  }

  if (!online) return <p className="muted small">Medien hochladen geht nur mit Supabase-Verbindung.</p>
  if (user === undefined) return <p className="muted small">Medien werden geladen…</p>

  if (!user) return (
    <form className="media-login" onSubmit={e => { e.preventDefault(); void run('Anmelden…', () => signIn(email.trim(), pw)) }}>
      <p className="small">Bilder, Songs und Videos liegen privat bei Supabase. Melde dich als Quizmaster an, damit das Quiz sie anzeigen kann und du neue hochladen kannst.</p>
      <div className="row">
        <input type="email" placeholder="E-Mail" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} />
        <input type="password" placeholder="Passwort" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} />
        <button className="primary" disabled={!email || !pw || !!busy}>Anmelden</button>
      </div>
      {busy && <p className="muted small">{busy}</p>}
      {err && <p className="error small">{err}</p>}
    </form>
  )

  const have = new Set(files.map(f => f.name))
  const missing = needed.filter(n => !have.has(n) && !DEMO_FILES.has(n))
  return (
    <div className="media-manager">
      <p className="small">Angemeldet als {user} · <button className="link" onClick={() => void run('', signOut)}>abmelden</button></p>
      {needed.length > 0 && (missing.length
        ? <p className="error small"><b>Fehlende Mediendateien:</b> {missing.join(', ')}. Lade sie mit genau diesem Dateinamen hoch.</p>
        : <p className="small">✓ Alle {needed.length} Mediendateien des Quiz sind hochgeladen.</p>)}
      <label className="file small">Medien hochladen (Bilder, MP3, MP4; Dateiname wie in der Excel-Spalte »Mediendatei«)
        <input type="file" multiple accept="image/*,audio/*,video/*" disabled={!!busy} onChange={e => {
          const list = [...(e.target.files ?? [])]
          e.target.value = ''
          if (list.length) void run(`Lade ${list.length} Datei(en) hoch…`, async () => { for (const f of list) await uploadFile(f) })
        }} />
      </label>
      {busy && <p className="muted small">{busy}</p>}
      {err && <p className="error small">{err}</p>}
      {files.length > 0 && (
        <details>
          <summary className="small">{files.length} Dateien gespeichert</summary>
          <ul className="small">
            {files.map(f => <li key={f.name}>{f.name} <span className="muted">({fmt(f.size)})</span> <button className="link" onClick={() => void run('Lösche…', () => deleteFiles([f.name]))}>löschen</button></li>)}
          </ul>
          <button className="danger small" onClick={() => { if (confirm(`Alle ${files.length} Mediendateien löschen?`)) void run('Lösche…', () => deleteFiles(files.map(f => f.name))) }}>Alle Medien löschen</button>
        </details>
      )}
    </div>
  )
}
