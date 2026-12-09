import type { ClipboardEvent } from 'react'
import { colIndex, defaultGroupName, subcolCount, subcolLabels, type Project } from '../project'

interface Props {
  project: Project
  onChange: (p: Project) => void
}

/**
 * Prism-style XY data table: an X column plus one header block per data set,
 * each with fixed sub-columns (Y1…Yn, or Mean/SD/N). Right-click a value to
 * exclude/include it.
 */
export function DataGrid({ project: p, onChange }: Props) {
  const excluded = new Set(p.excluded)
  const k = subcolCount(p)
  const labels = subcolLabels(p)
  const width = 1 + p.groups.length * k
  const column = p.tableType === 'column'
  const grouped = p.tableType === 'grouped'
  const showSub = !(column && p.format === 'replicates')

  const setCell = (r: number, c: number, v: string) => {
    const rows = p.rows.map((row) => [...row])
    rows[r][c] = v
    onChange({ ...p, rows })
  }

  const setGroupName = (g: number, name: string) => {
    const groups = [...p.groups]
    groups[g] = name
    onChange({ ...p, groups })
  }

  const toggleExclude = (r: number, c: number) => {
    const key = `${r}:${c}`
    const next = new Set(excluded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onChange({ ...p, excluded: [...next] })
  }

  const addRow = () => onChange({ ...p, rows: [...p.rows, Array(width).fill('')] })
  const removeRow = () => p.rows.length > 1 && onChange({ ...p, rows: p.rows.slice(0, -1) })

  // Paste a block copied from Excel/Sheets (tab-separated) starting at (r, c).
  // Columns are fixed by the table setup; extra rows are added as needed.
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData('text').replace(/\r/g, '')
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const block = text.replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    const rows = p.rows.map((row) => [...row])
    while (rows.length < r + block.length) rows.push(Array(width).fill(''))
    let clipped = false
    block.forEach((line, i) =>
      line.forEach((v, j) => {
        if (c + j < width) rows[r + i][c + j] = v.trim()
        else clipped = true
      }),
    )
    onChange({ ...p, rows })
    if (clipped) alert('Pasted data was wider than the table — increase "Data sets" or "Columns / set" to fit it.')
  }

  const cellInput = (r: number, c: number, isX: boolean) => {
    const ex = excluded.has(`${r}:${c}`)
    return (
      <td key={c} className={`${isX ? 'xcol' : ''} ${ex ? 'excluded' : ''} ${!isX && (c - 1) % k === 0 ? 'setstart' : ''}`}>
        <input
          value={p.rows[r][c] ?? ''}
          onChange={(e) => setCell(r, c, e.target.value)}
          onPaste={(e) => onPaste(e, r, c)}
          onContextMenu={(e) => {
            if (isX) return
            e.preventDefault()
            toggleExclude(r, c)
          }}
          title={ex ? 'Excluded — right-click to include' : undefined}
        />
      </td>
    )
  }

  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="rownum" rowSpan={showSub ? 2 : 1} />
            {!column && (
              <th className="xcol" rowSpan={2}>
                <input value={p.xTitle} onChange={(e) => onChange({ ...p, xTitle: e.target.value })}
                  title={grouped ? 'Row factor name' : 'X column title'} />
                <span className="sub">{grouped ? 'Row label' : 'X'}</span>
              </th>
            )}
            {p.groups.map((name, g) => (
              <th key={g} colSpan={k} className="setstart sethead">
                <input value={name} placeholder={defaultGroupName(g)} onChange={(e) => setGroupName(g, e.target.value)}
                  title={column ? 'Group name' : 'Data set name'} />
              </th>
            ))}
          </tr>
          {showSub && <tr className="subhead">
            {p.groups.map((_, g) =>
              labels.map((l, s) => (
                <th key={`${g}-${s}`} className={s === 0 ? 'setstart' : ''}>{l}</th>
              )),
            )}
          </tr>}
        </thead>
        <tbody>
          {p.rows.map((_, r) => (
            <tr key={r}>
              <td className="rownum">{r + 1}</td>
              {!column && cellInput(r, 0, true)}
              {p.groups.map((_, g) => labels.map((_, s) => cellInput(r, colIndex(p, g, s), false)))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid-actions">
        <button onClick={addRow}>+ Row</button>
        <button onClick={removeRow}>− Row</button>
        <span className="hint">Paste from Excel into any cell · right-click a value to exclude it</span>
      </div>
    </div>
  )
}
