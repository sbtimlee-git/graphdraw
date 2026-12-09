import { useEffect, useMemo, useRef, useState } from 'react'
import { api, ENGINE, type AnalysisResult, type Band, type ErrorKind, type ExportFormat, type ModelInfo, type XTransform } from './api'
import { subscribeStatus } from './pyodideEngine'
import { DataGrid } from './components/DataGrid'
import { StylePanel } from './components/StylePanel'
import { TableSetup } from './components/TableSetup'
import { GraphView } from './components/GraphView'
import { ResultsTable } from './components/ResultsTable'
import {
  alignStyle, blankProject, buildRequest, defaultGroupName, FORMAT_LABELS, parseCell, projectFromGrid, reshape,
  sampleProject, sampleSummaryProject, withDefaults, type Project,
} from './project'
import './App.css'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export default function App() {
  const [project, setProject] = useState<Project>(sampleProject)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const projRef = useRef<HTMLInputElement>(null)

  const request = useMemo(() => buildRequest(project), [project])
  const requestKey = JSON.stringify(request)
  const model = models.find((m) => m.id === project.model)
  const graphStyle = useMemo(
    () => alignStyle(project, result?.series.map((s) => s.name) ?? request.series.map((s) => s.name)),
    [project, result, request],
  )
  const set = <K extends keyof Project>(k: K, v: Project[K]) => setProject((p) => ({ ...p, [k]: v }))

  const [engineStatus, setEngineStatus] = useState<string | null>(null)

  useEffect(() => (ENGINE === 'pyodide' ? subscribeStatus(setEngineStatus) : undefined), [])

  useEffect(() => {
    api.models().then(setModels).catch((e: Error) => setError(`Engine unavailable: ${e.message}`))
  }, [])

  // Live recalculation (debounced): edit data -> fit -> graph, like Prism.
  useEffect(() => {
    if (request.series.length === 0) {
      setResult(null)
      return
    }
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      setBusy(true)
      api
        .analyze(request, ctrl.signal)
        .then((r) => {
          setResult(r)
          setError(null)
        })
        .catch((e: Error) => e.name !== 'AbortError' && setError(e.message))
        .finally(() => setBusy(false))
    }, 300)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  const openData = async (f: File) => {
    try {
      const grid = await api.upload(f)
      setProject(projectFromGrid(grid.columns, grid.rows))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const openProject = async (f: File) => {
    try {
      const p = JSON.parse(await f.text()) as Project
      if (p.version !== 2 || !Array.isArray(p.rows) || !Array.isArray(p.groups)) throw new Error('Not a GraphDraw project file')
      setProject(withDefaults(p))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const exportGraph = async (format: ExportFormat) => {
    try {
      const blob = await api.export(
        request,
        {
          title: project.title, x_label: project.xLabel, y_label: project.yLabel, band: project.band, dpi: 300,
          x_scale: graphStyle.xScale, y_scale: graphStyle.yScale,
          x_min: parseCell(graphStyle.xMin), x_max: parseCell(graphStyle.xMax),
          y_min: parseCell(graphStyle.yMin), y_max: parseCell(graphStyle.yMax),
          points: graphStyle.points, marker_size: graphStyle.markerSize, line_width: graphStyle.lineWidth,
          legend: graphStyle.legend === 'auto' ? null : graphStyle.legend === 'show',
          series: graphStyle.series,
        },
        format,
      )
      download(blob, `${project.title || 'graph'}.${format}`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const exportResults = () => {
    if (!result) return
    const lines = [['Series', 'Parameter', 'Value', 'SE', 'CI low', 'CI high'].join(',')]
    result.series.forEach((s) => {
      s.fit?.params.forEach((p) => lines.push([s.name, p.name, p.value, p.se, p.ci_low, p.ci_high].join(',')))
      Object.entries(s.fit?.derived ?? {}).forEach(([k, v]) => lines.push([s.name, k, v, '', '', ''].join(',')))
      if (s.fit) lines.push([s.name, 'R squared', s.fit.r_squared, '', '', ''].join(','))
    })
    download(new Blob([lines.join('\n')], { type: 'text/csv' }), 'results.csv')
  }

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">GraphDraw</div>

        <section>
          <label>File</label>
          <button onClick={() => setProject(blankProject({ format: 'replicates', groups: 2, replicates: 3, rows: 8 }))}>
            New table
          </button>
          <select value="" title="Load example data" onChange={(e) => {
            if (e.target.value === 'rep') setProject(sampleProject())
            if (e.target.value === 'sum') setProject(sampleSummaryProject())
          }}>
            <option value="" disabled>Sample…</option>
            <option value="rep">Replicates (triplicates)</option>
            <option value="sum">Mean, SD, N</option>
          </select>
          <button onClick={() => fileRef.current?.click()}>Import CSV/XLSX</button>
          <button onClick={() => projRef.current?.click()}>Open project</button>
          <button
            onClick={() =>
              download(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), 'project.graphdraw.json')
            }
          >
            Save project
          </button>
          <input ref={fileRef} type="file" hidden accept=".csv,.tsv,.txt,.xlsx,.xls"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) openData(f); e.target.value = '' }} />
          <input ref={projRef} type="file" hidden accept=".json"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = '' }} />
        </section>

        <section>
          <label>Analysis</label>
          <select value={project.model} onChange={(e) => set('model', e.target.value)} title={model?.equation}>
            <option value="none">No fit (data only)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <select value={project.xTransform} onChange={(e) => set('xTransform', e.target.value as XTransform)}>
            <option value="none">X as is</option>
            <option value="log10">X → log10(X)</option>
          </select>
          <select value={project.error} onChange={(e) => set('error', e.target.value as ErrorKind)}>
            <option value="sem">Mean ± SEM</option>
            <option value="sd">Mean ± SD</option>
            <option value="none">Mean only</option>
          </select>
          <select value={project.band} onChange={(e) => set('band', e.target.value as Band)}>
            <option value="none">No band</option>
            <option value="confidence">95% confidence band</option>
            <option value="prediction">95% prediction band</option>
          </select>
        </section>

        <section>
          <label>Export</label>
          <button onClick={() => exportGraph('png')}>PNG</button>
          <button onClick={() => exportGraph('svg')}>SVG</button>
          <button onClick={() => exportGraph('pdf')}>PDF</button>
          <button onClick={exportResults} disabled={!result || project.model === 'none'}>Results CSV</button>
        </section>
      </header>

      {engineStatus && <div className="loading"><span className="spinner" />{engineStatus}</div>}
      {error && <div className="error" onClick={() => setError(null)}>{error}</div>}
      {model?.note && project.model !== 'none' && <div className="note">ℹ {model.note}</div>}

      <main className="panes">
        <div className="pane left">
          <h2>Data table <small>XY · {FORMAT_LABELS[project.format]}</small></h2>
          <TableSetup project={project} onApply={(shape) => setProject((p) => reshape(p, shape))} />
          <DataGrid project={project} onChange={setProject} />
        </div>
        <div className="pane right">
          <h2>Graph {busy && <small className="busy">updating…</small>}</h2>
          <div className="labels">
            <input placeholder="Title" value={project.title} onChange={(e) => set('title', e.target.value)} />
            <input placeholder="X axis" value={project.xLabel} onChange={(e) => set('xLabel', e.target.value)} />
            <input placeholder="Y axis" value={project.yLabel} onChange={(e) => set('yLabel', e.target.value)} />
          </div>
          <StylePanel
            style={project.style}
            seriesNames={project.groups.map((g, i) => g.trim() || defaultGroupName(i))}
            onChange={(st) => set('style', st)}
          />
          <GraphView result={result} band={project.band} title={project.title} xLabel={project.xLabel}
            yLabel={project.yLabel} style={graphStyle} />
          <h2>Results</h2>
          <ResultsTable result={result} />
        </div>
      </main>
    </div>
  )
}
