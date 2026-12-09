import { useEffect, useState } from 'react'
import {
  FORMAT_LABELS, normalizeShape, TABLE_LABELS, type Project, type TableFormat, type TableShape, type TableType,
} from '../project'

interface Props {
  project: Project
  onApply: (shape: TableShape) => void
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v) || lo))

/** Table structure: type, format, number of data sets × sub-columns, rows. */
export function TableSetup({ project: p, onApply }: Props) {
  const current = (): TableShape => ({
    tableType: p.tableType,
    format: p.format,
    groups: p.groups.length,
    replicates: p.replicates,
    rows: p.rows.length,
  })
  const [shape0, setShape] = useState<TableShape>(current)
  // Re-sync when the table is replaced (sample, import, open project).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setShape(current()), [p.tableType, p.format, p.groups.length, p.replicates, p.rows.length])

  const shape = normalizeShape(shape0)
  const column = shape.tableType === 'column'
  const replicateMode = shape.format === 'replicates'
  const k = replicateMode ? shape.replicates : 3
  const dirty = JSON.stringify(shape) !== JSON.stringify(current())
  const lossy = shape.format !== p.format || shape.tableType !== p.tableType ||
    shape.groups < p.groups.length || shape.rows < p.rows.length ||
    (replicateMode && shape.replicates < p.replicates)
  const set = (key: keyof TableShape, v: number | TableFormat | TableType) => setShape((s) => ({ ...s, [key]: v }))

  const hint = column
    ? replicateMode
      ? `${shape.groups} groups × up to ${shape.rows} values each`
      : `${shape.groups} groups × (Mean, ${shape.format === 'mean_sd_n' ? 'SD' : 'SEM'}, N)`
    : `${shape.groups} × ${k} = ${shape.groups * k} Y columns${shape.tableType === 'grouped' ? ` · ${shape.rows} rows (row factor)` : ''}`

  return (
    <div className="table-setup">
      <label>
        Table
        <select value={shape.tableType} onChange={(e) => set('tableType', e.target.value as TableType)}
          title="XY: curve fitting · Column: compare groups · Grouped: two factors">
          {(Object.keys(TABLE_LABELS) as TableType[]).map((t) => (
            <option key={t} value={t}>{TABLE_LABELS[t]}</option>
          ))}
        </select>
      </label>
      <label>
        Format
        <select value={shape.format} onChange={(e) => set('format', e.target.value as TableFormat)}>
          {(Object.keys(FORMAT_LABELS) as TableFormat[]).map((f) => (
            <option key={f} value={f}>{column && f === 'replicates' ? 'Raw values' : FORMAT_LABELS[f]}</option>
          ))}
        </select>
      </label>
      <label>
        {column ? 'Groups' : 'Data sets'}
        <input type="number" min={1} max={26} value={shape.groups}
          onChange={(e) => set('groups', clamp(+e.target.value, 1, 26))} />
      </label>
      {!column && (
        <label title={replicateMode ? 'Replicate columns per data set' : 'Fixed: Mean, SD/SEM, N'}>
          Columns / set
          <input type="number" min={1} max={20} disabled={!replicateMode}
            value={k} onChange={(e) => set('replicates', clamp(+e.target.value, 1, 20))} />
        </label>
      )}
      {!(column && !replicateMode) && (
        <label>
          {column ? 'Values / group' : 'Rows'}
          <input type="number" min={1} max={1000} value={shape.rows}
            onChange={(e) => set('rows', clamp(+e.target.value, 1, 1000))} />
        </label>
      )}
      <button className="primary" disabled={!dirty} onClick={() => {
        if (lossy && !confirm('Some existing values will be removed by this change. Continue?')) return
        onApply(shape)
      }}>
        Apply
      </button>
      <span className="hint">
        {hint}
        {dirty ? ' · existing values are kept where they fit' : ''}
      </span>
    </div>
  )
}
