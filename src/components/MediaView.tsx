import { useEffect, useRef } from 'react'
import type { Media } from '../lib/types'
import type { Transport } from '../lib/transport'

/** Renders media. On the projector it obeys play/pause commands from the quizmaster. */
export function MediaView({ media, transport, big }: { media: Media; transport?: Transport; big?: boolean }) {
  const ref = useRef<HTMLMediaElement | null>(null)
  useEffect(() => {
    if (!transport) return
    return transport.on('media', ({ action }: { action: string }) => {
      const el = ref.current
      if (!el) return
      if (action === 'play') void el.play().catch(() => {})
      if (action === 'pause') el.pause()
      if (action === 'restart') { el.currentTime = 0; void el.play().catch(() => {}) }
    })
  }, [transport, media.src])
  const cls = big ? 'media big' : 'media'
  if (media.type === 'image') return <img className={cls} src={media.src} alt="" />
  if (media.type === 'audio') return (
    <div className={cls + ' audio'}>
      <div className="audio-icon">🔊</div>
      <audio ref={el => { ref.current = el }} src={media.src} controls preload="auto" />
    </div>
  )
  return <video className={cls} ref={el => { ref.current = el }} src={media.src} controls preload="auto" playsInline />
}
