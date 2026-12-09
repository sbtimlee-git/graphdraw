import type { GroupResult } from '../api'
import { fmt } from './ResultsTable'

/** Descriptive statistics, test summary and multiple comparisons (Column / Grouped). */
export function GroupResults({ result }: { result: GroupResult | null }) {
  if (!result) return null
  const t = result.test
  const grouped = result.table_type === 'grouped'
  return (
    <div className="results">
      {t?.error && <div className="error inline">{t.name ? `${t.name}: ` : ''}{t.error}</div>}
      {t && !t.error && (
        <table>
          <thead>
            <tr><th colSpan={2}>{t.name}</th></tr>
          </thead>
          <tbody>
            {t.rows.map(([k, v]) => (
              <tr key={k}><td className="label">{k}</td><td>{v}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {t && !t.error && t.comparisons.length > 0 && (
        <table className="comparisons">
          <thead>
            <tr>
              <th>{t.posthoc ?? 'Comparison'}</th>
              {grouped && <th>Row</th>}
              <th>Mean diff.</th>
              <th>95% CI of diff.</th>
              <th>Adjusted P</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            {t.comparisons.map((c, i) => (
              <tr key={i} className={c.significant ? 'sig' : ''}>
                <td className="label">{c.a} vs. {c.b}</td>
                {grouped && <td>{c.row_label ?? ''}</td>}
                <td>{fmt(c.diff)}</td>
                <td>{c.ci_low === null ? '—' : `${fmt(c.ci_low)} to ${fmt(c.ci_high)}`}</td>
                <td>{c.p_text}</td>
                <td><b>{c.stars}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <table>
        <thead>
          <tr>
            <th>Descriptive statistics</th>
            <th>N</th><th>Mean</th><th>SD</th><th>SEM</th><th>Median</th><th>Min</th><th>Max</th>
          </tr>
        </thead>
        <tbody>
          {result.descriptives.map((d) => (
            <tr key={d.name}>
              <td className="label">{d.name}</td>
              <td>{fmt(d.n)}</td><td>{fmt(d.mean)}</td><td>{fmt(d.sd)}</td><td>{fmt(d.sem)}</td>
              <td>{fmt(d.median)}</td><td>{fmt(d.min)}</td><td>{fmt(d.max)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
