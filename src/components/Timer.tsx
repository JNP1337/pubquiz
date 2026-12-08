import { useNow } from '../lib/hooks'

const mmss = (ms: number) => {
  const t = Math.floor(Math.abs(ms) / 1000)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** Quizmaster-only clock: time since the question was shown, with optional guide time. */
export function HostClock({ since, guide, label }: { since?: number; guide?: number; label: string }) {
  const now = useNow(500)
  if (!since) return null
  const elapsed = now - since
  if (!guide) return <span className="clock">{label} {mmss(elapsed)}</span>
  const left = guide * 1000 - elapsed
  return <span className={'clock' + (left <= 0 ? ' over' : left <= 10000 ? ' soon' : '')}>{label} {left > 0 ? mmss(left) : '+' + mmss(left)} <small>/ Richtzeit {guide}s</small></span>
}
