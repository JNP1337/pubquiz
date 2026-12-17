import { useEffect, useRef } from 'react'
import type { Media, MediaTarget } from '../lib/types'
import type { Transport } from '../lib/transport'

/**
 * Renders media. On the projector it obeys play/pause commands from the quizmaster
 * that are addressed to its `target` (question medium index or 'sol').
 */
export function MediaView({ media, transport, big, target = 0, label }: { media: Media; transport?: Transport; big?: boolean; target?: MediaTarget; label?: string }) {
  const ref = useRef<HTMLMediaElement | null>(null)
  useEffect(() => {
    if (!transport) return
    return transport.on('media', ({ action, target: to }: { action: string; target?: MediaTarget }) => {
      const el = ref.current
      if (!el || (to ?? 0) !== target) return
      if (action === 'play') void el.play().catch(() => {})
      if (action === 'pause') el.pause()
      if (action === 'restart') { el.currentTime = 0; void el.play().catch(() => {}) }
    })
  }, [transport, media.src, target])
  const cls = big ? 'media big' : 'media'
  if (media.type === 'image') return <img className={cls} src={media.src} alt="" />
  if (media.type === 'audio') return (
    <div className={cls + ' audio'}>
      <div className="audio-icon">🔊{label && <span className="audio-label">{label}</span>}</div>
      <audio ref={el => { ref.current = el }} src={media.src} controls preload="auto" />
    </div>
  )
  return <video className={cls} ref={el => { ref.current = el }} src={media.src} controls preload="auto" playsInline />
}

/** Several question media: numbered when there is more than one. */
export function MediaList({ list, transport, big }: { list: Media[]; transport?: Transport; big?: boolean }) {
  if (list.length === 1) return <MediaView media={list[0]} transport={transport} big={big} />
  return (
    <div className={'media-list' + (big ? ' big' : '')}>
      {list.map((m, i) => <MediaView key={i} media={m} transport={transport} big={big} target={i} label={String(i + 1)} />)}
    </div>
  )
}
