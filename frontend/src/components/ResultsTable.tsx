import type { AnalysisResult, Num } from '../api'

export function fmt(v: Num | undefined): string {
  if (v === null || v === undefined) return '—'
  if (v === 0) return '0'
  const a = Math.abs(v)
  return a >= 1e5 || a < 1e-3 ? v.toExponential(3) : Number(v.toPrecision(4)).toString()
}

/** Prism-like "Table of results": one column per data set. */
export function ResultsTable({ result }: { result: AnalysisResult | null }) {
  if (!result || result.model === 'none') return null
  const series = result.series
  const fitted = series.find((s) => s.fit)?.fit
  const paramNames = fitted?.params.map((p) => p.name) ?? []
  const derivedNames = fitted ? Object.keys(fitted.derived) : []
  const pct = Math.round((fitted?.conf_level ?? 0.95) * 100)

  const row = (label: string, get: (i: number) => string, cls = '') => (
    <tr className={cls} key={label}>
      <td className="label">{label}</td>
      {series.map((s, i) => (
        <td key={s.name}>{s.fit ? get(i) : ''}</td>
      ))}
    </tr>
  )
  const section = (label: string) => (
    <tr className="section" key={`sec-${label}`}>
      <td colSpan={series.length + 1}>{label}</td>
    </tr>
  )
  const param = (i: number, name: string) => series[i].fit!.params.find((p) => p.name === name)!

  return (
    <div className="results">
      <table>
        <thead>
          <tr>
            <th>{fitted?.equation ?? ''}</th>
            {series.map((s) => (
              <th key={s.name}>{s.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {series.some((s) => s.fit_error) &&
            row('Fit status', (i) => series[i].fit_error ?? 'OK', 'warn')}
          {section('Best-fit values')}
          {paramNames.map((n) => row(n, (i) => fmt(param(i, n).value)))}
          {derivedNames.map((n) => row(n, (i) => fmt(series[i].fit!.derived[n])))}
          {section('Std. Error')}
          {paramNames.map((n) => row(n, (i) => fmt(param(i, n).se)))}
          {section(`${pct}% CI`)}
          {paramNames.map((n) =>
            row(n, (i) => `${fmt(param(i, n).ci_low)} to ${fmt(param(i, n).ci_high)}`),
          )}
          {section('Goodness of fit')}
          {row('Degrees of freedom', (i) => String(series[i].fit!.dof))}
          {row('R squared', (i) => fmt(series[i].fit!.r_squared))}
          {row('Sum of squares', (i) => fmt(series[i].fit!.sse))}
          {row('Sy.x', (i) => fmt(series[i].fit!.sy_x))}
          {row('Number of points', (i) => String(series[i].fit!.n))}
        </tbody>
      </table>
      {series.flatMap((s) => s.fit?.warnings.map((w) => <p className="warn" key={s.name + w}>⚠ {s.name}: {w}</p>) ?? [])}
      {series.filter((s) => s.fit_error).map((s) => <p className="warn" key={s.name}>⚠ {s.name}: {s.fit_error}</p>)}
    </div>
  )
}
