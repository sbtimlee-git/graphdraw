import type { ReactNode } from 'react'
import { MARKERS, seriesColor, seriesMarker, type GraphStyle, type MarkerId, type SeriesStyle } from '../project'

const MARKER_GLYPH: Record<MarkerId, string> = {
  circle: '●', square: '■', 'triangle-up': '▲', 'triangle-down': '▼', diamond: '◆', cross: '✚', x: '✖',
}

interface Props {
  style: GraphStyle
  seriesNames: string[]
  onChange: (s: GraphStyle) => void
  /** XY graphs have an X axis, point mode and residuals; Column/Grouped don't. */
  xy?: boolean
  children?: ReactNode
}

/** Axis, point and per-data-set appearance. Shared by preview and export. */
export function StylePanel({ style: st, seriesNames, onChange, xy = true, children }: Props) {
  const set = <K extends keyof GraphStyle>(k: K, v: GraphStyle[K]) => onChange({ ...st, [k]: v })
  const setSeries = (i: number, patch: SeriesStyle) => {
    const series = [...st.series]
    while (series.length <= i) series.push({})
    series[i] = { ...series[i], ...patch }
    onChange({ ...st, series })
  }

  const axisRow = (axis: 'x' | 'y') => {
    const scaleKey = axis === 'x' ? 'xScale' : 'yScale'
    const minKey = axis === 'x' ? 'xMin' : 'yMin'
    const maxKey = axis === 'x' ? 'xMax' : 'yMax'
    return (
      <div className="style-row">
        <span className="axis-name">{axis.toUpperCase()} axis</span>
        <select value={st[scaleKey]} onChange={(e) => set(scaleKey, e.target.value as 'linear' | 'log')}>
          <option value="linear">Linear</option>
          <option value="log">Log10</option>
        </select>
        <input placeholder="min (auto)" value={st[minKey]} onChange={(e) => set(minKey, e.target.value)} />
        <span>to</span>
        <input placeholder="max (auto)" value={st[maxKey]} onChange={(e) => set(maxKey, e.target.value)} />
      </div>
    )
  }

  return (
    <details className="style-panel">
      <summary>Graph style</summary>
      {xy && axisRow('x')}
      {axisRow('y')}
      <div className="style-row">
        {xy && <label>
          Points
          <select value={st.points} onChange={(e) => set('points', e.target.value as GraphStyle['points'])}>
            <option value="mean">Mean ± error</option>
            <option value="individual">Individual values</option>
          </select>
        </label>}
        <label>
          Size
          <input type="range" min={3} max={16} value={st.markerSize} onChange={(e) => set('markerSize', +e.target.value)} />
        </label>
        <label>
          Line
          <input type="range" min={0.5} max={5} step={0.5} value={st.lineWidth} onChange={(e) => set('lineWidth', +e.target.value)} />
        </label>
        <label>
          Legend
          <select value={st.legend} onChange={(e) => set('legend', e.target.value as GraphStyle['legend'])}>
            <option value="auto">Auto</option>
            <option value="show">Show</option>
            <option value="hide">Hide</option>
          </select>
        </label>
        {xy && <label className="check">
          <input type="checkbox" checked={st.showResiduals} onChange={(e) => set('showResiduals', e.target.checked)} />
          Residual plot
        </label>}
        {children}
      </div>
      <div className="series-styles">
        {seriesNames.map((name, i) => (
          <div key={i} className="series-style">
            <input type="color" value={seriesColor(st, i)} onChange={(e) => setSeries(i, { color: e.target.value })}
              title="Color" />
            <select value={seriesMarker(st, i)} onChange={(e) => setSeries(i, { marker: e.target.value as MarkerId })}
              style={{ color: seriesColor(st, i) }} title="Marker">
              {MARKERS.map((m) => (
                <option key={m} value={m}>{MARKER_GLYPH[m]} {m}</option>
              ))}
            </select>
            <span>{name}</span>
          </div>
        ))}
        <button onClick={() => onChange({ ...st, series: [] })}>Reset colors</button>
      </div>
    </details>
  )
}
