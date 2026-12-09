import { useEffect, useState } from 'react'
import { FORMAT_LABELS, type Project, type TableFormat, type TableShape } from '../project'

interface Props {
  project: Project
  onApply: (shape: TableShape) => void
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v) || lo))

/** Table structure: number of data sets × sub-columns per data set, rows, format. */
export function TableSetup({ project: p, onApply }: Props) {
  const current = (): TableShape => ({
    format: p.format,
    groups: p.groups.length,
    replicates: p.replicates,
    rows: p.rows.length,
  })
  const [shape, setShape] = useState<TableShape>(current)
  // Re-sync when the table is replaced (sample, import, open project).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setShape(current()), [p.format, p.groups.length, p.replicates, p.rows.length])

  const replicateMode = shape.format === 'replicates'
  const dirty = JSON.stringify(shape) !== JSON.stringify(current())
  const lossy = shape.format !== p.format ||
    shape.groups < p.groups.length || shape.rows < p.rows.length ||
    (replicateMode && shape.replicates < p.replicates)
  const set = (k: keyof TableShape, v: number | TableFormat) => setShape((s) => ({ ...s, [k]: v }))

  return (
    <div className="table-setup">
      <label>
        Format
        <select value={shape.format} onChange={(e) => set('format', e.target.value as TableFormat)}>
          {(Object.keys(FORMAT_LABELS) as TableFormat[]).map((f) => (
            <option key={f} value={f}>{FORMAT_LABELS[f]}</option>
          ))}
        </select>
      </label>
      <label>
        Data sets
        <input type="number" min={1} max={26} value={shape.groups}
          onChange={(e) => set('groups', clamp(+e.target.value, 1, 26))} />
      </label>
      <label title={replicateMode ? 'Replicate columns per data set' : 'Fixed: Mean, SD/SEM, N'}>
        Columns / set
        <input type="number" min={1} max={20} disabled={!replicateMode}
          value={replicateMode ? shape.replicates : 3}
          onChange={(e) => set('replicates', clamp(+e.target.value, 1, 20))} />
      </label>
      <label>
        Rows
        <input type="number" min={1} max={1000} value={shape.rows}
          onChange={(e) => set('rows', clamp(+e.target.value, 1, 1000))} />
      </label>
      <button className="primary" disabled={!dirty} onClick={() => {
        if (lossy && !confirm('Some existing values will be removed by this change. Continue?')) return
        onApply(shape)
      }}>
        Apply
      </button>
      <span className="hint">
        {shape.groups} × {replicateMode ? shape.replicates : 3} = {shape.groups * (replicateMode ? shape.replicates : 3)} Y columns
        {dirty ? ' · existing values are kept where they fit' : ''}
      </span>
    </div>
  )
}
