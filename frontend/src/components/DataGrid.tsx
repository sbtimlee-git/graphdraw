import type { ClipboardEvent } from 'react'
import { autoGroups, type Project } from '../project'

interface Props {
  project: Project
  onChange: (p: Project) => void
}

/** Editable XY data table. Right-click a cell to exclude/include it (Prism-style). */
export function DataGrid({ project: p, onChange }: Props) {
  const excluded = new Set(p.excluded)
  const nCols = p.columns.length

  const setCell = (r: number, c: number, v: string) => {
    const rows = p.rows.map((row) => [...row])
    rows[r][c] = v
    onChange({ ...p, rows })
  }

  const setColumnName = (c: number, name: string) => {
    const columns = [...p.columns]
    columns[c] = name
    onChange({ ...p, columns })
  }

  const setGroup = (c: number, g: string) => {
    const groups = [...p.groups]
    groups[c] = g
    onChange({ ...p, groups })
  }

  const setX = (c: number) => onChange({ ...p, xCol: c, groups: autoGroups(p.columns, c) })

  const toggleExclude = (r: number, c: number) => {
    const key = `${r}:${c}`
    const next = new Set(excluded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onChange({ ...p, excluded: [...next] })
  }

  const addRow = () => onChange({ ...p, rows: [...p.rows, Array(nCols).fill('')] })
  const addCol = () =>
    onChange({
      ...p,
      columns: [...p.columns, `Y${nCols}`],
      groups: [...p.groups, 'Data'],
      rows: p.rows.map((r) => [...r, '']),
    })
  const removeRow = () => p.rows.length > 1 && onChange({ ...p, rows: p.rows.slice(0, -1) })

  // Paste a block copied from Excel/Sheets (tab-separated) starting at (r, c).
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData('text').replace(/\r/g, '')
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const block = text.replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    const width = Math.max(nCols, c + Math.max(...block.map((b) => b.length)))
    const columns = [...p.columns]
    const groups = [...p.groups]
    while (columns.length < width) {
      columns.push(`Y${columns.length}`)
      groups.push('Data')
    }
    const rows = p.rows.map((row) => [...row, ...Array(width - row.length).fill('')])
    while (rows.length < r + block.length) rows.push(Array(width).fill(''))
    block.forEach((line, i) => line.forEach((v, j) => (rows[r + i][c + j] = v.trim())))
    onChange({ ...p, columns, groups, rows })
  }

  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="rownum" />
            {p.columns.map((name, c) => (
              <th key={c} className={c === p.xCol ? 'xcol' : ''}>
                <input value={name} onChange={(e) => setColumnName(c, e.target.value)} />
              </th>
            ))}
          </tr>
          <tr className="roles">
            <th className="rownum">role</th>
            {p.columns.map((_, c) => (
              <th key={c} className={c === p.xCol ? 'xcol' : ''}>
                {c === p.xCol ? (
                  <span className="xbadge">X</span>
                ) : (
                  <div className="role">
                    <button title="Use as X column" onClick={() => setX(c)}>X</button>
                    <input
                      placeholder="(unused)"
                      title="Series name — columns with the same name are replicates"
                      value={p.groups[c] ?? ''}
                      onChange={(e) => setGroup(c, e.target.value)}
                    />
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.rows.map((row, r) => (
            <tr key={r}>
              <td className="rownum">{r + 1}</td>
              {p.columns.map((_, c) => {
                const ex = excluded.has(`${r}:${c}`)
                return (
                  <td key={c} className={`${c === p.xCol ? 'xcol' : ''} ${ex ? 'excluded' : ''}`}>
                    <input
                      value={row[c] ?? ''}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      onPaste={(e) => onPaste(e, r, c)}
                      onContextMenu={(e) => {
                        if (c === p.xCol) return
                        e.preventDefault()
                        toggleExclude(r, c)
                      }}
                      title={ex ? 'Excluded — right-click to include' : undefined}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid-actions">
        <button onClick={addRow}>+ Row</button>
        <button onClick={removeRow}>− Row</button>
        <button onClick={addCol}>+ Column</button>
        <span className="hint">Paste from Excel into any cell · right-click a value to exclude it</span>
      </div>
    </div>
  )
}
