import Plotly from 'plotly.js-dist-min'
import { useEffect, useMemo, useRef } from 'react'
import type { AnalysisResult, Band } from '../api'

// Same palette/markers as the backend matplotlib theme, so preview == export.
export const PALETTE = ['#000000', '#E41A1C', '#1F4FE0', '#1A9850', '#984EA3', '#FF7F00', '#A65628']
const MARKERS = ['circle', 'square', 'triangle-up', 'triangle-down', 'diamond', 'cross', 'x']
const FONT = 'Arial, Helvetica, sans-serif'

interface Props {
  result: AnalysisResult | null
  band: Band
  title: string
  xLabel: string
  yLabel: string
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

const prismAxis = (title: string): Partial<Plotly.LayoutAxis> => ({
  title: { text: `<b>${title}</b>`, font: { size: 15, family: FONT } },
  showline: true,
  linewidth: 2,
  linecolor: '#000',
  ticks: 'outside',
  tickwidth: 2,
  ticklen: 6,
  tickcolor: '#000',
  tickfont: { size: 13, family: FONT, color: '#000' },
  showgrid: false,
  zeroline: false,
  mirror: false,
})

export function GraphView({ result, band, title, xLabel, yLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  const data = useMemo(() => {
    const traces: Plotly.Data[] = []
    result?.series.forEach((s, i) => {
      const color = PALETTE[i % PALETTE.length]
      const fit = s.fit
      if (fit && band !== 'none') {
        const lo = band === 'confidence' ? fit.conf_low : fit.pred_low
        const hi = band === 'confidence' ? fit.conf_high : fit.pred_high
        traces.push(
          { x: fit.curve_x, y: lo, mode: 'lines', line: { color, width: 1, dash: 'dash' }, hoverinfo: 'skip', showlegend: false },
          {
            x: fit.curve_x, y: hi, mode: 'lines', fill: 'tonexty', fillcolor: hexA(color, 0.12),
            line: { color, width: 1, dash: 'dash' }, hoverinfo: 'skip', showlegend: false,
          },
        )
      }
      if (fit) {
        traces.push({
          x: fit.curve_x, y: fit.curve_y, mode: 'lines', line: { color, width: 2.5 },
          name: `${s.name} fit`, hoverinfo: 'skip', showlegend: false,
        })
      }
      const hasErr = s.err.some((e) => e !== null)
      traces.push({
        x: s.x, y: s.mean, mode: 'markers', name: s.name, type: 'scatter',
        marker: { color, size: 9, symbol: MARKERS[i % MARKERS.length] },
        error_y: hasErr
          ? { type: 'data', array: s.err.map((e) => e ?? 0), color, thickness: 1.5, width: 5, visible: true }
          : undefined,
        hovertemplate: `${s.name}<br>X=%{x:.4g}<br>Y=%{y:.4g}<extra></extra>`,
      })
    })
    return traces
  }, [result, band])

  const layout = useMemo<Partial<Plotly.Layout>>(
    () => ({
      title: title ? { text: `<b>${title}</b>`, font: { size: 17, family: FONT } } : undefined,
      xaxis: prismAxis(xLabel),
      yaxis: prismAxis(yLabel),
      font: { family: FONT, color: '#000' },
      paper_bgcolor: '#fff',
      plot_bgcolor: '#fff',
      showlegend: (result?.series.length ?? 0) > 1,
      legend: { font: { size: 13, family: FONT }, bgcolor: 'rgba(0,0,0,0)', x: 1.02, y: 1, traceorder: 'normal' },
      margin: { l: 70, r: 20, t: title ? 50 : 20, b: 60 },
    }),
    [title, xLabel, yLabel, result],
  )

  useEffect(() => {
    if (ref.current) Plotly.react(ref.current, data, layout, { displaylogo: false, responsive: true })
  }, [data, layout])

  useEffect(() => {
    const el = ref.current
    return () => {
      if (el) Plotly.purge(el)
    }
  }, [])

  return <div ref={ref} className="plot" />
}
