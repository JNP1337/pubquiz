import type { RankRow } from '../lib/types'

export function RankingTable({ rows, roundCount, highlight, onBonus }: {
  rows: RankRow[]; roundCount: number; highlight?: string; onBonus?: (id: string, d: number) => void
}) {
  const fmt = (n: number) => n.toLocaleString('de-DE')
  const shown = rows[0]?.rounds.length ?? 0
  return (
    <table className="ranking">
      <thead>
        <tr>
          <th>Platz</th><th>Team</th>
          {Array.from({ length: shown }, (_, i) => <th key={i} className="num">R{i + 1}</th>)}
          <th className="num">Gesamt</th>
          {onBonus && <th>Bonus</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.id} className={(r.id === highlight ? 'me ' : '') + (r.place <= 3 ? 'top' + r.place : '')} style={{ animationDelay: `${(rows.length - i) * 0.15}s` }}>
            <td className="place">{r.place}.</td>
            <td>{r.name}</td>
            {r.rounds.map((p, j) => <td key={j} className="num">{fmt(p)}</td>)}
            <td className="num total">{fmt(r.total)}</td>
            {onBonus && <td className="bonus"><button onClick={() => onBonus(r.id, -1)}>−1</button><button onClick={() => onBonus(r.id, 1)}>+1</button></td>}
          </tr>
        ))}
      </tbody>
      {roundCount > shown && <caption>nach Runde {shown} von {roundCount}</caption>}
    </table>
  )
}
