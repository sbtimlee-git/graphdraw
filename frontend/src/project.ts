// Project state: the single JSON document that is saved/loaded (web: download,
// desktop: local file). Keep it plain data so the format stays portable.
import type { AnalyzeRequest, Band, ErrorKind, Num, XTransform } from './api'

/** Prism-style XY table formats. */
export type TableFormat = 'replicates' | 'mean_sd_n' | 'mean_sem_n'

export const FORMAT_LABELS: Record<TableFormat, string> = {
  replicates: 'Replicate values (Y1, Y2, …)',
  mean_sd_n: 'Mean, SD, N',
  mean_sem_n: 'Mean, SEM, N',
}

// ------------------------------------------------------------ graph style
export type MarkerId = 'circle' | 'square' | 'triangle-up' | 'triangle-down' | 'diamond' | 'cross' | 'x'
export const MARKERS: MarkerId[] = ['circle', 'square', 'triangle-up', 'triangle-down', 'diamond', 'cross', 'x']
// Prism's default series styling; shared by preview and export.
export const PALETTE = ['#000000', '#E41A1C', '#1F4FE0', '#1A9850', '#984EA3', '#FF7F00', '#A65628']

export interface SeriesStyle {
  color?: string
  marker?: MarkerId
}

export interface GraphStyle {
  xScale: 'linear' | 'log'
  yScale: 'linear' | 'log'
  xMin: string
  xMax: string
  yMin: string
  yMax: string
  points: 'mean' | 'individual'
  markerSize: number
  lineWidth: number
  legend: 'auto' | 'show' | 'hide'
  showResiduals: boolean
  series: SeriesStyle[] // by data set index
}

export const defaultStyle = (): GraphStyle => ({
  xScale: 'linear',
  yScale: 'linear',
  xMin: '',
  xMax: '',
  yMin: '',
  yMax: '',
  points: 'mean',
  markerSize: 7,
  lineWidth: 2,
  legend: 'auto',
  showResiduals: false,
  series: [],
})

export const seriesColor = (st: GraphStyle, i: number) => st.series[i]?.color || PALETTE[i % PALETTE.length]
export const seriesMarker = (st: GraphStyle, i: number): MarkerId => st.series[i]?.marker || MARKERS[i % MARKERS.length]

/** Fill in fields added after a project file was saved. */
export function withDefaults(p: Project): Project {
  return { ...p, style: { ...defaultStyle(), ...(p.style ?? {}) } }
}

export interface Project {
  version: 2
  format: TableFormat
  xTitle: string
  groups: string[] // data set names (one header block each)
  replicates: number // sub-columns per data set when format === 'replicates'
  rows: string[][] // [x, set0 sub0, set0 sub1, …, set1 sub0, …] raw cell text
  excluded: string[] // "row:col" keys (col = index into a row array)
  model: string
  xTransform: XTransform
  error: ErrorKind
  band: Band
  title: string
  xLabel: string
  yLabel: string
  style: GraphStyle
}

export interface TableShape {
  format: TableFormat
  groups: number
  replicates: number
  rows: number
}

export const subcolCount = (p: Pick<Project, 'format' | 'replicates'>) =>
  p.format === 'replicates' ? p.replicates : 3

export function subcolLabels(p: Pick<Project, 'format' | 'replicates'>): string[] {
  if (p.format === 'mean_sd_n') return ['Mean', 'SD', 'N']
  if (p.format === 'mean_sem_n') return ['Mean', 'SEM', 'N']
  return Array.from({ length: p.replicates }, (_, i) => `Y${i + 1}`)
}

export const colIndex = (p: Project, g: number, s: number) => 1 + g * subcolCount(p) + s

export const defaultGroupName = (i: number) =>
  `Data set ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`

export function parseCell(s: string): Num {
  const t = s.trim().replace(/,/g, '')
  if (t === '') return null
  const v = Number(t)
  return Number.isFinite(v) ? v : null
}

/**
 * Build a table of the requested shape. Existing names and values are kept
 * wherever they still fit (so this is used for both "new" and "resize").
 */
export function reshape(prev: Project, shape: TableShape): Project {
  const next: Project = {
    ...prev,
    format: shape.format,
    replicates: Math.max(1, shape.replicates),
    groups: Array.from({ length: shape.groups }, (_, g) => prev.groups[g] ?? defaultGroupName(g)),
    excluded: [],
    rows: [],
  }
  const sameFormat = prev.format === shape.format
  const oldK = subcolCount(prev)
  const newK = subcolCount(next)
  next.rows = Array.from({ length: Math.max(1, shape.rows) }, (_, r) => {
    const old = prev.rows[r]
    const row = Array(1 + shape.groups * newK).fill('')
    if (!old) return row
    row[0] = old[0] ?? ''
    if (sameFormat) {
      for (let g = 0; g < Math.min(shape.groups, prev.groups.length); g++)
        for (let s = 0; s < Math.min(oldK, newK); s++) row[1 + g * newK + s] = old[1 + g * oldK + s] ?? ''
    }
    return row
  })
  if (sameFormat) {
    next.excluded = prev.excluded.filter((key) => {
      const [r, c] = key.split(':').map(Number)
      const g = Math.floor((c - 1) / oldK)
      const s = (c - 1) % oldK
      return r < shape.rows && g < shape.groups && s < newK && oldK === newK
    })
  }
  return next
}

export function buildRequest(p: Project): AnalyzeRequest {
  const ex = new Set(p.excluded)
  const cell = (r: number, c: number): Num => (ex.has(`${r}:${c}`) ? null : parseCell(p.rows[r][c] ?? ''))
  const k = subcolCount(p)
  const series: AnalyzeRequest['series'] = []
  p.groups.forEach((name0, g) => {
    const name = name0.trim() || defaultGroupName(g)
    const col = (s: number) => p.rows.map((_, r) => cell(r, 1 + g * k + s))
    if (p.format === 'replicates') {
      const Y = p.rows.map((_, r) => Array.from({ length: k }, (_, s) => cell(r, 1 + g * k + s)))
      if (Y.some((row) => row.some((v) => v !== null))) series.push({ name, Y })
    } else {
      const mean = col(0)
      if (!mean.some((v) => v !== null)) return
      const spread = col(1)
      series.push({
        name,
        mean,
        ...(p.format === 'mean_sd_n' ? { sd: spread } : { sem: spread }),
        n: col(2),
      })
    }
  })
  return {
    x: p.rows.map((r) => parseCell(r[0] ?? '')),
    series,
    model: p.model,
    x_transform: p.xTransform,
    x_scale: p.style.xScale,
    error: p.error,
  }
}

const BASE_SETTINGS = {
  version: 2 as const,
  excluded: [] as string[],
  model: 'linear',
  xTransform: 'none' as XTransform,
  error: 'sem' as ErrorKind,
  band: 'none' as Band,
  title: '',
  xLabel: 'X',
  yLabel: 'Y',
  style: defaultStyle(),
}

export function blankProject(shape: TableShape): Project {
  const empty: Project = {
    ...BASE_SETTINGS,
    format: shape.format,
    xTitle: 'X',
    groups: [],
    replicates: shape.replicates,
    rows: [],
  }
  return reshape(empty, shape)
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
  return {
    ...BASE_SETTINGS,
    format: 'replicates',
    xTitle: 'Dose (M)',
    groups: ['Agonist A', 'Agonist B'],
    replicates: 3,
    rows,
    model: '4pl',
    xTransform: 'log10',
    title: 'Dose–response',
    xLabel: 'log[Agonist] (M)',
    yLabel: 'Response (%)',
  }
}

// ------------------------------------------------------------ file import
const SUMMARY_SUFFIX = /[\s_.:-]*(mean|avg|average|sd|stdev|std|sem|se|n|count)$/i
const kindOf = (h: string): 'mean' | 'sd' | 'sem' | 'n' | null => {
  const m = h.trim().match(/(mean|avg|average|sd|stdev|std|sem|se|n|count)$/i)
  if (!m) return null
  const t = m[1].toLowerCase()
  if (['mean', 'avg', 'average'].includes(t)) return 'mean'
  if (['sd', 'stdev', 'std'].includes(t)) return 'sd'
  if (['sem', 'se'].includes(t)) return 'sem'
  return 'n'
}

/** "Drug A_1", "Drug A rep2", "Drug A.3" -> "Drug A" (replicate grouping). */
export function baseName(col: string): string {
  return col.replace(/[\s_.-]*(rep|r)?\s*\d+$/i, '').trim() || col
}

/**
 * Map an uploaded sheet (first column = X) onto a structured table.
 * Detects "<name> Mean / SD|SEM / N" triplets, otherwise groups replicate
 * columns by base name ("A_1, A_2, A_3" -> data set "A" with 3 replicates).
 */
export function projectFromGrid(columns: string[], data: Num[][]): Project {
  const ycols = columns.slice(1)
  const str = (v: Num | undefined) => (v === null || v === undefined ? '' : String(v))
  const settings = { ...BASE_SETTINGS, xTitle: columns[0] ?? 'X', xLabel: columns[0] ?? 'X' }

  const kinds = ycols.map(kindOf)
  const triplets = ycols.length > 0 && ycols.length % 3 === 0 &&
    Array.from({ length: ycols.length / 3 }).every((_, g) => {
      const [a, b, c] = kinds.slice(g * 3, g * 3 + 3)
      return a === 'mean' && (b === 'sd' || b === 'sem') && c === 'n'
    })
  if (triplets) {
    const format: TableFormat = kinds[1] === 'sem' ? 'mean_sem_n' : 'mean_sd_n'
    return {
      ...settings,
      format,
      replicates: 3,
      groups: Array.from({ length: ycols.length / 3 }, (_, g) =>
        ycols[g * 3].replace(SUMMARY_SUFFIX, '').trim() || defaultGroupName(g)),
      rows: data.map((r) => r.map(str)),
    }
  }

  // Replicates: consecutive columns sharing a base name form one data set.
  const sets: { name: string; cols: number[] }[] = []
  ycols.forEach((h, i) => {
    const name = baseName(h)
    const last = sets[sets.length - 1]
    if (last && last.name === name) last.cols.push(i + 1)
    else sets.push({ name, cols: [i + 1] })
  })
  const k = Math.max(1, ...sets.map((s) => s.cols.length))
  return {
    ...settings,
    format: 'replicates',
    replicates: k,
    groups: sets.map((s) => s.name),
    rows: data.map((r) => [
      str(r[0]),
      ...sets.flatMap((s) => Array.from({ length: k }, (_, j) => (j < s.cols.length ? str(r[s.cols[j]]) : ''))),
    ]),
  }
}

/** Same demo, entered as Mean / SD / N (Prism's summary-data table). */
export function sampleSummaryProject(): Project {
  const rep = sampleProject()
  const rows = rep.rows.map((r) => {
    const out = [r[0]]
    for (let g = 0; g < rep.groups.length; g++) {
      const v = r.slice(1 + g * 3, 4 + g * 3).map(Number)
      const m = v.reduce((a, b) => a + b, 0) / v.length
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))
      out.push(m.toFixed(2), sd.toFixed(2), String(v.length))
    }
    return out
  })
  return { ...rep, format: 'mean_sd_n', rows, error: 'sd', title: 'Dose–response (Mean ± SD, N)' }
}

/**
 * Empty data sets are not sent for analysis, so result series may be a subset
 * of the table's data sets. Resolve each result series' color/marker by its
 * data set (stable even when another set is empty).
 */
export function alignStyle(p: Project, resultNames: string[]): GraphStyle {
  const names = p.groups.map((g, i) => g.trim() || defaultGroupName(i))
  return {
    ...p.style,
    series: resultNames.map((n, i) => {
      const gi = names.indexOf(n)
      const idx = gi >= 0 ? gi : i
      return { color: seriesColor(p.style, idx), marker: seriesMarker(p.style, idx) }
    }),
  }
}
