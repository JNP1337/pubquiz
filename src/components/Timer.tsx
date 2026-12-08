import { useNow } from '../lib/hooks'

export function Timer({ deadline }: { deadline?: number }) {
  const now = useNow()
  if (!deadline) return null
  const s = Math.max(0, Math.ceil((deadline - now) / 1000))
  return <div className={'timer' + (s <= 5 ? ' urgent' : '')}>⏱ {s}s</div>
}
