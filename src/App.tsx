import { useEffect, useState } from 'react'
import { Host } from './views/Host'
import { Beamer } from './views/Beamer'
import { Team, Mitlesen } from './views/Team'
import { Korrektur } from './views/Korrektur'

function route() { return location.hash.replace(/^#\/?/, '').split('?')[0] }

export default function App() {
  const [r, setR] = useState(route())
  useEffect(() => {
    const f = () => setR(route())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  if (r === 'host') return <Host />
  if (r === 'beamer') return <Beamer key={location.hash} />
  if (r === 'play') return <Team />
  if (r === 'mitlesen') return <Mitlesen key={location.hash} />
  if (r === 'korrektur') return <Korrektur />
  return (
    <div className="page narrow home">
      <h1>🍻 Pubquiz</h1>
      <a className="btn primary big" href="#/play">Mit meinem Team beitreten</a>
      <a className="btn big" href="#/host">Quiz leiten (Quizmaster)</a>
    </div>
  )
}
