import { useEffect, useRef, useState } from 'react'
import { connect, type Transport } from './transport'

/**
 * Team members read along on their own phones: they see exactly what the team captain sees
 * (current question, the captain's answers), but cannot change anything.
 * Captain and readers talk on their own channel whose name contains a secret key from the
 * captain's QR code, so other teams cannot listen in on the team's answers.
 */
export interface MirrorView {
  cur: number                       // question index the captain has open
  drafts: Record<string, unknown>   // qid -> captain's current answer
  at: number
}

const channel = (code: string, key: string) => `${code}-mit-${key}`

export function mirrorKey() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
}

/** Captain side: sends the current view to everybody reading along; returns how many read along. */
export function useMirrorHost(code: string, key: string | null, view: Omit<MirrorView, 'at'>) {
  const tRef = useRef<Transport | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const [readers, setReaders] = useState<Record<string, number>>({})

  useEffect(() => {
    if (!key) return
    const t = connect(channel(code, key))
    tRef.current = t
    const send = () => t.send('view', { ...viewRef.current, at: Date.now() })
    const off1 = t.on('hello', (p: { id?: string }) => {
      if (p?.id) setReaders(r => ({ ...r, [p.id!]: Date.now() }))
      send()
    })
    const off2 = t.on('__connected', send)
    const iv = setInterval(send, 5000)
    return () => { off1(); off2(); clearInterval(iv); t.close(); tRef.current = null; setReaders({}) }
  }, [code, key])

  // send changes promptly (slightly delayed while typing)
  const sig = JSON.stringify(view)
  useEffect(() => {
    const t = setTimeout(() => tRef.current?.send('view', { ...viewRef.current, at: Date.now() }), 250)
    return () => clearTimeout(t)
  }, [sig])

  const [now, setNow] = useState(Date.now())
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 3000); return () => clearInterval(iv) }, [])
  return Object.values(readers).filter(x => now - x < 15000).length
}

/** Reader side: receives the captain's view. */
export function useMirrorView(code: string, key: string) {
  const [view, setView] = useState<MirrorView | null>(null)
  const [lastSeen, setLastSeen] = useState(0)
  useEffect(() => {
    const id = mirrorKey()
    const t = connect(channel(code, key))
    let latest = 0
    const off1 = t.on('view', (p: MirrorView) => {
      if (p.at < latest) return
      latest = p.at
      setView(p)
      setLastSeen(Date.now())
    })
    const hello = () => t.send('hello', { id })
    const off2 = t.on('__connected', hello)
    const iv = setInterval(hello, 5000)
    return () => { off1(); off2(); clearInterval(iv); t.close() }
  }, [code, key])
  return { view, lastSeen }
}
