// Project state: the single JSON document that is saved/loaded (web: download,
// desktop: local file). Keep it plain data so the format stays portable.
import type { AnalyzeRequest, Band, ErrorKind, Num, XTransform } from './api'

export interface Project {
  version: 1
  columns: string[]
  groups: string[] // per column: series name ('' = unused); ignored for the X column
  xCol: number
  rows: string[][] // raw cell text, so partially typed numbers survive
  excluded: string[] // "row:col" keys
  model: string
  xTransform: XTransform
  error: ErrorKind
  band: Band
  title: string
  xLabel: string
  yLabel: string
}

/** "Drug A_1", "Drug A rep2", "Drug A.3" -> "Drug A" (replicate grouping). */
export function baseName(col: string): string {
  return col.replace(/[\s_.-]*(rep|r)?\s*\d+$/i, '').trim() || col
}

export function autoGroups(columns: string[], xCol: number): string[] {
  return columns.map((c, i) => (i === xCol ? '' : baseName(c)))
}

export function parseCell(s: string): Num {
  const t = s.trim().replace(/,/g, '')
  if (t === '') return null
  const v = Number(t)
  return Number.isFinite(v) ? v : null
}

export function buildRequest(p: Project): AnalyzeRequest {
  const order: string[] = []
  p.groups.forEach((g, c) => {
    if (c !== p.xCol && g && !order.includes(g)) order.push(g)
  })
  const ex = new Set(p.excluded)
  return {
    x: p.rows.map((r) => parseCell(r[p.xCol] ?? '')),
    series: order.map((name) => {
      const cols = p.groups.map((g, c) => (g === name && c !== p.xCol ? c : -1)).filter((c) => c >= 0)
      return {
        name,
        Y: p.rows.map((r, ri) => cols.map((c) => (ex.has(`${ri}:${c}`) ? null : parseCell(r[c] ?? '')))),
      }
    }),
    model: p.model,
    x_transform: p.xTransform,
    error: p.error,
  }
}

/** Demo dataset: two agonists, log-spaced doses, triplicates (4PL-shaped). */
export function sampleProject(): Project {
  const doses = [1e-9, 3e-9, 1e-8, 3e-8, 1e-7, 3e-7, 1e-6, 3e-6, 1e-5]
  let seed = 7
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647) * 2 - 1
  }
  const fourPL = (x: number, b: number, t: number, ec: number, h: number) =>
    b + (t - b) / (1 + 10 ** ((ec - Math.log10(x)) * h))
  const rows = doses.map((d) => {
    const a = [0, 1, 2].map(() => (fourPL(d, 3, 98, -7.3, 1.1) + rand() * 5).toFixed(1))
    const b = [0, 1, 2].map(() => (fourPL(d, 6, 85, -6.4, 0.9) + rand() * 6).toFixed(1))
    return [String(d), ...a, ...b]
  })
  const columns = ['Dose (M)', 'Agonist A_1', 'Agonist A_2', 'Agonist A_3', 'Agonist B_1', 'Agonist B_2', 'Agonist B_3']
  return {
    version: 1,
    columns,
    groups: autoGroups(columns, 0),
    xCol: 0,
    rows,
    excluded: [],
    model: '4pl',
    xTransform: 'log10',
    error: 'sem',
    band: 'none',
    title: 'Dose–response',
    xLabel: 'log[Agonist] (M)',
    yLabel: 'Response (%)',
  }
}

export function projectFromGrid(columns: string[], rows: Num[][]): Project {
  const base = sampleProject()
  return {
    ...base,
    columns,
    groups: autoGroups(columns, 0),
    xCol: 0,
    rows: rows.map((r) => r.map((v) => (v === null ? '' : String(v)))),
    excluded: [],
    model: 'linear',
    xTransform: 'none',
    title: '',
    xLabel: columns[0] ?? 'X',
    yLabel: 'Y',
  }
}
