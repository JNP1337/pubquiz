import { useEffect, useState } from 'react'

export function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t) }, [interval])
  return now
}

export function hashParams() {
  return new URLSearchParams(location.hash.split('?')[1] ?? '')
}

export function playUrl(code: string) {
  return `${location.origin}${location.pathname}#/play?code=${code}`
}

export function modUrl(code: string, key: string) {
  return `${location.origin}${location.pathname}#/korrektur?code=${code}&key=${key}${location.hash.includes('local') ? '&local' : ''}`
}
