import { useEffect, useRef, useState } from 'react'
import type { PublicState } from './types'
import { connect, type Transport } from './transport'

/** Subscribes to the quizmaster's state for a room code. */
export function useRemote(code: string | null) {
  const [state, setState] = useState<PublicState | null>(null)
  const [deadline, setDeadline] = useState<number | undefined>()
  const [lastSeen, setLastSeen] = useState(0)
  const [transport, setTransport] = useState<Transport | null>(null)
  const latest = useRef(0)
  useEffect(() => {
    if (!code) return
    const t = connect(code)
    setTransport(t)
    const off1 = t.on('state', (p: PublicState) => {
      if (p.sentAt < latest.current) return
      latest.current = p.sentAt
      setState(p)
      setLastSeen(Date.now())
      setDeadline(p.remainingMs !== undefined ? Date.now() + p.remainingMs : undefined)
    })
    const off2 = t.on('__connected', () => t.send('hello', {}))
    const iv = setInterval(() => { if (Date.now() - latest.current > 6000) t.send('hello', {}) }, 4000)
    return () => { off1(); off2(); clearInterval(iv); t.close(); setTransport(null) }
  }, [code])
  return { state, deadline, transport, lastSeen }
}
