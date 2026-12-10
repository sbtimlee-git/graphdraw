import type { AnalysisResult, ComparisonCommon, Num, SeriesResult } from '../api'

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
          {result.compare_names && <>
            {section(`Compare: ${result.compare_names[0]} vs. ${result.compare_names[1]} (dashed)`)}
            {cmpRows(series)}
          </>}
        </tbody>
      </table>
      {result.comparison && <SharedTable c={result.comparison} />}
      {result.comparison_error && <p className="warn">⚠ {result.comparison_error}</p>}
      {series.filter((s) => s.fit_alt_error).map((s) => (
        <p className="warn" key={`alt-${s.name}`}>⚠ {s.name} (comparison model): {s.fit_alt_error}</p>
      ))}
      {series.flatMap((s) => s.fit?.warnings.map((w) => <p className="warn" key={s.name + w}>⚠ {s.name}: {w}</p>) ?? [])}
      {series.filter((s) => s.fit_error).map((s) => <p className="warn" key={s.name}>⚠ {s.name}: {s.fit_error}</p>)}
    </div>
  )
}

const pText = (p: Num) => (p === null ? '—' : p < 0.0001 ? '<0.0001' : p.toFixed(4))
const pct = (v: Num) => (v === null ? '—' : `${(v * 100).toFixed(2)}%`)

/** F test + AICc rows shared by both comparison layouts. */
function comparisonLines(c: ComparisonCommon, nameA: string, nameB: string): [string, string][] {
  return [
    ['F (DFn, DFd)', c.f === null ? '—' : `${fmt(c.f)} (${c.dfn}, ${c.dfd})`],
    ['P value', pText(c.p)],
    ['Preferred (F test, α = 0.05)', c.f_preferred ?? '—'],
    [`AICc ${nameA}`, fmt(c.aicc_a)],
    [`AICc ${nameB}`, fmt(c.aicc_b)],
    ['Difference in AICc', fmt(c.delta)],
    [`Probability ${nameA} is correct`, pct(c.prob_a)],
    [`Probability ${nameB} is correct`, pct(c.prob_b)],
    ['Preferred (AICc)', c.preferred ?? '—'],
  ]
}

function cmpRows(series: SeriesResult[]) {
  const first = series.find((s) => s.comparison)?.comparison
  if (!first) return null
  const lines = series.map((s) => (s.comparison ? comparisonLines(s.comparison, 'A', 'B') : null))
  const labels = comparisonLines(first, 'A', 'B').map(([k]) => k)
  return (
    <>
      <tr key="cmp-legend"><td className="label" colSpan={series.length + 1}>
        A = {first.a} ({first.k_a} params) · B = {first.b} ({first.k_b} params)
        {first.f_note ? ` · ${first.f_note}` : ''}
      </td></tr>
      {labels.map((label, li) => (
        <tr key={`cmp-${label}`}>
          <td className="label">{label}</td>
          {lines.map((l, i) => <td key={i}>{l ? l[li][1] : ''}</td>)}
        </tr>
      ))}
    </>
  )
}

function SharedTable({ c }: { c: NonNullable<AnalysisResult['comparison']> }) {
  const param = c.kind === 'param'
  return (
    <table className="compare-table">
      <thead>
        <tr><th colSpan={2}>
          {param
            ? `Compare: is ${c.param} the same for all ${c.data_sets} data sets? (null = shared ${c.param}, dashed)`
            : `Compare: does one curve fit all ${c.data_sets} data sets? (null = shared curve, dashed grey)`}
        </th></tr>
      </thead>
      <tbody>
        {param && <>
          <tr><td className="label">Shared {c.param} (global fit)</td><td>{fmt(c.shared_value)} ± {fmt(c.shared_se)}</td></tr>
          <tr><td className="label">95% CI of shared {c.param}</td><td>{fmt(c.shared_ci_low)} to {fmt(c.shared_ci_high)}</td></tr>
        </>}
        <tr><td className="label">Parameters: shared vs. separate</td><td>{c.k_shared} vs. {c.k_separate}</td></tr>
        <tr><td className="label">Sum of squares: shared vs. separate</td><td>{fmt(c.sse_shared)} vs. {fmt(c.sse_separate)}</td></tr>
        {comparisonLines(c, param ? `shared ${c.param}` : 'shared', 'separate').map(([k, v]) => (
          <tr key={k}><td className="label">{k}</td><td>{v}</td></tr>
        ))}
      </tbody>
    </table>
  )
}
