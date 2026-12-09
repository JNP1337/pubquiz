import { createClient, type RealtimeChannel } from '@supabase/supabase-js'

type Handler = (payload: any) => void

export interface Transport {
  send(event: string, payload: unknown): void
  on(event: string, cb: Handler): () => void
  close(): void
  kind: 'supabase' | 'local'
}

// The publishable key is meant to be public (it ships in the page anyway).
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://mrbpsbupturqvhqdlxky.supabase.co'
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'sb_publishable_PsqPmojE5a0B8u8TVOAR7w_x2Gwa4-H'

export const online = Boolean(URL && KEY)

let client: ReturnType<typeof createClient> | undefined

/** Shared Supabase client (realtime + storage + quizmaster login). */
export function supabase() {
  client ??= createClient(URL!, KEY!, { realtime: { params: { eventsPerSecond: 20 } } })
  return client
}

function supabaseTransport(code: string): Transport {
  supabase()
  const handlers = new Map<string, Set<Handler>>()
  const queue: [string, unknown][] = []
  let ready = false
  const ch: RealtimeChannel = client!.channel(`pubquiz-${code}`, { config: { broadcast: { self: false, ack: false } } })
  ch.on('broadcast', { event: '*' }, ({ event, payload }) => handlers.get(event)?.forEach(h => h(payload)))
  ch.subscribe(status => {
    if (status === 'SUBSCRIBED') {
      ready = true
      queue.splice(0).forEach(([e, p]) => ch.send({ type: 'broadcast', event: e, payload: p }))
      handlers.get('__connected')?.forEach(h => h(null))
    }
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') ready = false
  })
  return {
    kind: 'supabase',
    send(event, payload) {
      if (ready) ch.send({ type: 'broadcast', event, payload })
      else queue.push([event, payload])
    },
    on(event, cb) {
      if (!handlers.has(event)) handlers.set(event, new Set())
      handlers.get(event)!.add(cb)
      return () => handlers.get(event)!.delete(cb)
    },
    close() { client?.removeChannel(ch) },
  }
}

/** Fallback without server: works between tabs of the same browser (for demos/tests). */
function localTransport(code: string): Transport {
  const bc = new BroadcastChannel(`pubquiz-${code}`)
  const handlers = new Map<string, Set<Handler>>()
  bc.onmessage = (e) => handlers.get(e.data.event)?.forEach(h => h(e.data.payload))
  setTimeout(() => handlers.get('__connected')?.forEach(h => h(null)), 0)
  return {
    kind: 'local',
    send(event, payload) { bc.postMessage({ event, payload }) },
    on(event, cb) {
      if (!handlers.has(event)) handlers.set(event, new Set())
      handlers.get(event)!.add(cb)
      return () => handlers.get(event)!.delete(cb)
    },
    close() { bc.close() },
  }
}

export function connect(code: string): Transport {
  const forceLocal = new URLSearchParams(location.hash.split('?')[1] ?? '').has('local')
  return online && !forceLocal ? supabaseTransport(code) : localTransport(code)
}
