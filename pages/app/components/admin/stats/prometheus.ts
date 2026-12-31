const names = new Map([
  ['llm_proxy_requests_total', '请求数'],
  ['llm_proxy_request_duration_seconds', '耗时计数'],
  ['llm_proxy_ttft_seconds', 'TTFT'],
  ['llm_proxy_success_rate', '成功率'],
  ['llm_proxy_active_requests', '当前并发'],
])

export function familyLabel(name: string) {
  return names.get(name) ?? (name.replace(/^llm_proxy_/, '') || name)
}

type Line = { rawLine: string; ending: string; family: string; index: number }
type ValueKind = 'number' | 'nan' | 'pos-inf' | 'neg-inf' | 'invalid'
export type Sample = Line & {
  kind: 'sample'
  name: string
  labels: Record<string, string>
  valueKind: ValueKind
  value: string
  numericValue: number | null
  timestamp?: number
  valueStart: number
}
export type MetricLine = Sample | (Line & { kind: 'header' | 'comment' | 'malformed' })
type Family = { name: string; help?: string; type?: string; count: number }

const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
function classify(token: string): ValueKind {
  if (decimal.test(token) && Number.isFinite(Number(token))) return 'number'
  const lower = token.toLowerCase()
  if (lower === 'nan') return 'nan'
  if (lower === 'inf' || lower === '+inf') return 'pos-inf'
  if (lower === '-inf') return 'neg-inf'
  return 'invalid'
}

// Consume delimiters only between labels. The original text is kept for export.
function parseLabels(text: string, start: number, labels: Record<string, string>) {
  let i = start + 1
  const skipSpaces = () => {
    while (text[i] === ' ' || text[i] === '\t') i++
  }
  skipSpaces()
  while (i < text.length && text[i] !== '}') {
    const key = /^[a-zA-Z_]\w*/.exec(text.slice(i))?.[0]
    if (!key || Object.hasOwn(labels, key)) return -1
    i += key.length
    skipSpaces()
    if (text[i++] !== '=') return -1
    skipSpaces()
    if (text[i++] !== '"') return -1
    let value = ''
    while (i < text.length && text[i] !== '"') {
      let char = text[i++]
      if (char === '\\') {
        char = text[i++]
        if (char === 'n') char = '\n'
        else if (char !== '"' && char !== '\\') return -1
      }
      value += char
    }
    if (text[i++] !== '"') return -1
    labels[key] = value
    skipSpaces()
    if (text[i] === '}') break
    if (text[i++] !== ',') return -1
    skipSpaces()
  }
  return text[i] === '}' ? i + 1 : -1
}

function parseSample(line: Line): MetricLine {
  const { rawLine } = line
  const match = /^\s*([a-zA-Z_:][\w:]*)/.exec(rawLine)
  const malformed = { ...line, kind: 'malformed' as const }
  if (!match) return malformed
  const labels: Record<string, string> = Object.create(null)
  let start = match[0].length
  const brace = /^\s*\{/.exec(rawLine.slice(start))
  if (brace) start = parseLabels(rawLine, start + brace[0].length - 1, labels)
  if (start < 0) return malformed
  const tokens = /^(\s+)(\S+)(?:\s+(\S+))?\s*$/.exec(rawLine.slice(start))
  if (!tokens || (tokens[3] && classify(tokens[3]) !== 'number')) return malformed
  const value = tokens[2]
  const valueKind = classify(value)
  return {
    ...line,
    kind: 'sample',
    name: match[1],
    labels,
    value,
    valueKind,
    valueStart: start + tokens[1].length,
    numericValue: valueKind === 'number' ? Number(value) : null,
    timestamp: tokens[3] ? Number(tokens[3]) : undefined,
  }
}

// Associate suffixes only with a known family, including snapshots without headers.
function resolveFamily(metric: string, families: ReadonlyMap<string, Family>): string {
  const base = metric.replace(/_(bucket|count|sum|created|total)$/, '')
  return families.has(metric) || names.has(metric) || (!families.has(base) && !names.has(base))
    ? metric
    : base
}

export function parseMetrics(raw: string) {
  const families = new Map<string, Family>()
  function family(name: string) {
    let entry = families.get(name)
    if (!entry) {
      entry = { name, count: 0 }
      families.set(name, entry)
    }
    return entry
  }
  const lines: MetricLine[] = []
  for (const match of raw.matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)) {
    if (!match[0]) continue
    const [, rawLine, ending] = match
    const line = { rawLine, ending, family: '', index: lines.length }
    const header = /^\s*#\s+(HELP|TYPE)\s+([a-zA-Z_:][\w:]*)(?:\s+(.*))?$/.exec(rawLine)
    if (header) {
      const entry = family(header[2])
      if (header[1] === 'HELP') entry.help = header[3]
      else entry.type = header[3]?.trim()
      lines.push({ ...line, family: entry.name, kind: 'header' })
    } else if (/^\s*(?:#|$)/.test(rawLine)) {
      lines.push({ ...line, kind: 'comment' })
    } else lines.push(parseSample(line))
  }
  let total = 0
  for (const line of lines) {
    if (line.kind !== 'sample') continue
    line.family = resolveFamily(line.name, families)
    family(line.family).count++
    total++
  }
  for (const line of lines) {
    if (line.kind !== 'malformed') continue
    const token = /^\s*([a-zA-Z_:][\w:]*)(?=$|[\s{])/.exec(line.rawLine)?.[1]
    line.family = token ? resolveFamily(token, families) : ''
  }
  return { raw, lines, families, total }
}

export function filterMetrics(
  data: ReturnType<typeof parseMetrics>,
  family: string,
  keyword: string,
  nonZeroOnly: boolean
) {
  const matched = new Set<string>()
  const samples: Sample[] = []
  const visible = new Set<number>()
  let malformed = 0
  let special = 0
  for (const line of data.lines) {
    if (line.kind === 'malformed') {
      // Malformed lines cannot be safely tested for zero.
      if (
        (!family || line.family === family) &&
        (!keyword || line.rawLine.toLowerCase().includes(keyword))
      ) {
        if (line.family) matched.add(line.family)
        visible.add(line.index)
        malformed++
      }
    }
    if (line.kind !== 'sample' || (family && line.family !== family)) continue
    if (nonZeroOnly && line.numericValue === 0) continue
    if (
      keyword &&
      !line.rawLine.toLowerCase().includes(keyword) &&
      !familyLabel(line.family).toLowerCase().includes(keyword) &&
      !Object.values(line.labels).some((text) => text.toLowerCase().includes(keyword))
    )
      continue
    samples.push(line)
    matched.add(line.family)
    visible.add(line.index)
    if (line.valueKind !== 'number') special++
  }
  const filtered = !!family || !!keyword || nonZeroOnly
  const lines = filtered
    ? data.lines.filter((line) =>
        line.kind === 'header' ? matched.has(line.family) : visible.has(line.index)
      )
    : data.lines
  const output = filtered ? lines.map((line) => line.rawLine + line.ending).join('') : data.raw
  return { lines, samples, malformed, special, output }
}

type Column = 'success' | 'failure' | 'duration' | 'rate' | 'streaming' | 'nonStreaming' | 'active'
type Field =
  | Exclude<Column, 'streaming' | 'nonStreaming'>
  | 'streamSum'
  | 'streamCount'
  | 'nonStreamSum'
  | 'nonStreamCount'
export type Reading = {
  text: string
  number: number | null
  warning?: boolean
  shared?: boolean
  muted?: boolean
  title?: string
  note?: string
}
export type Comparison = {
  id: string
  model: string
  backend: string
  lines: Sample[]
  cells: Record<Column, Reading>
  anomalous: boolean
  requests: number | null
}

function fieldFor(sample: Sample): Field | undefined {
  const { name, labels } = sample
  switch (name) {
    case 'llm_proxy_active_requests':
      return 'active'
    case 'llm_proxy_requests_total':
      if (labels.status === 'success' || labels.status === 'failure') return labels.status
      break
    case 'llm_proxy_success_rate':
      return 'rate'
    case 'llm_proxy_request_duration_seconds_count':
      return 'duration'
    case 'llm_proxy_ttft_seconds_sum':
      if (labels.stream_type === 'streaming') return 'streamSum'
      if (labels.stream_type === 'non-streaming') return 'nonStreamSum'
      break
    case 'llm_proxy_ttft_seconds_count':
      if (labels.stream_type === 'streaming') return 'streamCount'
      if (labels.stream_type === 'non-streaming') return 'nonStreamCount'
  }
}

const modelKeys = ['model', 'backend_id'] as const
const requestKeys = ['model', 'backend_id', 'status'] as const
const missing: Reading = { text: '-', number: null }
const warning = (text: string): Reading => ({ text, number: null, warning: true })

function pairKey(model: string, backend: string) {
  return JSON.stringify([model, backend])
}

function isCleanZero(samples: Sample[], knownKeys: readonly string[]) {
  return (
    samples.length === 1 && samples[0].numericValue === 0 && !extraLabelsNote(samples[0], knownKeys)
  )
}

function isAbsentOrCleanZero(samples: Sample[], knownKeys: readonly string[]) {
  return !samples.length || isCleanZero(samples, knownKeys)
}

// Identify (model, backend_id) pairs confirmed to have zero completed requests from
// the complete unfiltered snapshot, since the exporter defaults success_rate to 1.
export function zeroRequestPairs(allSamples: Sample[]): Set<string> {
  const evidence = new Map<
    string,
    { success: Sample[]; failure: Sample[]; duration: Sample[]; contradiction: boolean }
  >()
  const entry = (id: string) => {
    let item = evidence.get(id)
    if (!item) {
      item = { success: [], failure: [], duration: [], contradiction: false }
      evidence.set(id, item)
    }
    return item
  }

  for (const sample of allSamples) {
    const { model, backend_id: backend } = sample.labels
    if (model === undefined || backend === undefined) continue
    const id = pairKey(model, backend)
    if (sample.name === 'llm_proxy_requests_total') {
      const ev = entry(id)
      if (sample.labels.status === 'success') ev.success.push(sample)
      else if (sample.labels.status === 'failure') ev.failure.push(sample)
      else ev.contradiction = true
    } else if (sample.name === 'llm_proxy_request_duration_seconds_count') {
      entry(id).duration.push(sample)
    } else if (sample.name === 'llm_proxy_ttft_seconds_count') {
      if (sample.numericValue !== 0) entry(id).contradiction = true
    }
  }

  const zero = new Set<string>()
  for (const [id, ev] of evidence) {
    if (ev.contradiction) continue
    const hasZeroTotals =
      (isCleanZero(ev.success, requestKeys) && isCleanZero(ev.failure, requestKeys)) ||
      isCleanZero(ev.duration, modelKeys)
    if (
      hasZeroTotals &&
      isAbsentOrCleanZero(ev.success, requestKeys) &&
      isAbsentOrCleanZero(ev.failure, requestKeys) &&
      isAbsentOrCleanZero(ev.duration, modelKeys)
    ) {
      zero.add(id)
    }
  }
  return zero
}

export function reading(sample: Sample, zeroRequests?: ReadonlySet<string>): Reading {
  const { numericValue: number, value, valueKind } = sample
  if (number === null) return warning(valueKind === 'invalid' ? `格式异常 · ${value}` : value)
  if (sample.name === 'llm_proxy_success_rate') {
    if (number < 0 || number > 1) return warning(value)
    const { model, backend_id: backend } = sample.labels
    if (
      number === 1 &&
      model !== undefined &&
      backend !== undefined &&
      zeroRequests?.has(pairKey(model, backend)) &&
      !extraLabelsNote(sample, modelKeys)
    ) {
      return {
        text: '无请求',
        number: null,
        muted: true,
        title: `当前快照无请求（Prometheus 原始值 ${value}）`,
      }
    }
    return { number, text: `${Number((number * 100).toFixed(2))}%` }
  }
  return { number, text: value }
}

function sameLabels(a: Sample['labels'], b: Sample['labels']) {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

export function extraLabelsNote(sample: Sample, knownKeys: readonly string[]) {
  return Object.entries(sample.labels)
    .filter(([key]) => !knownKeys.includes(key))
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(' · ')
}

function single(
  samples: Sample[],
  knownKeys: readonly string[],
  zeroRequests?: ReadonlySet<string>
): Reading {
  if (!samples.length) return missing
  if (samples.length > 1) return warning('多条样本')
  const cell = reading(samples[0], zeroRequests)
  const note = extraLabelsNote(samples[0], knownKeys)
  return note ? { ...cell, note } : cell
}

function concurrency(samples: Sample[], sharedCount: number): Reading {
  if (!samples.length) return missing
  const active = single(samples, ['backend_id'])
  if (sharedCount <= 1)
    return { ...active, note: ['按 backend_id', active.note].filter(Boolean).join(' · ') }

  const scope = `按 backend_id · ${sharedCount} 模型共用`
  return {
    ...active,
    shared: true,
    text: active.warning ? active.text : `共享 ${active.text}`,
    note: (active.warning ? [active.note, scope] : [scope, active.note])
      .filter(Boolean)
      .join(' · '),
  }
}

function ttft(sumSamples: Sample[], countSamples: Sample[]): Reading {
  if (!sumSamples.length && !countSamples.length) return missing
  if (sumSamples.length > 1 || countSamples.length > 1) return warning('多条样本')
  if (!countSamples.length) return warning('缺少 _count')
  if (!sumSamples.length) return warning('缺少 _sum')
  if (!sameLabels(sumSamples[0].labels, countSamples[0].labels)) return warning('标签不匹配')
  const sum = reading(sumSamples[0])
  const count = reading(countSamples[0])
  if (sum.warning || count.warning)
    return warning(
      [...new Set([sum, count].filter((r) => r.warning).map((r) => r.text))].join(' · ')
    )
  if (sum.number === null || count.number === null) return missing
  if (count.number < 0) return warning(`n=${count.text}`)
  if (sum.number < 0) return warning(`sum=${sum.text}`)
  if (count.number === 0) return sum.number > 0 ? warning('样本错配') : missing
  const ms = (sum.number / count.number) * 1000
  if (!Number.isFinite(ms)) return warning('超出范围')
  const extra = extraLabelsNote(sumSamples[0], ['model', 'backend_id', 'stream_type'])
  return {
    number: ms,
    text: `${ms.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} ms`,
    note: extra ? `n=${count.text} · ${extra}` : `n=${count.text}`,
  }
}

export function compareMetrics(samples: Sample[], allSamples: Sample[] = samples) {
  // Filtering a snapshot must not make shared backend concurrency look model-specific.
  const backendModels = new Map<string, Set<string>>()
  for (const {
    labels: { model, backend_id: backend },
  } of allSamples) {
    if (model === undefined || backend === undefined) continue
    if (!backendModels.has(backend)) backendModels.set(backend, new Set())
    backendModels.get(backend)!.add(model)
  }

  const zeroRequests = zeroRequestPairs(allSamples)
  const groups = new Map<string, { model: string; backend: string; lines: Sample[] }>()
  const active = new Map<string, Sample[]>()
  const other: Sample[] = []
  for (const sample of samples) {
    const { model, backend_id: backend } = sample.labels
    const field = fieldFor(sample)
    if (field === 'active' && backend !== undefined) {
      if (!active.has(backend)) active.set(backend, [])
      active.get(backend)!.push(sample)
    } else if (field && model !== undefined && backend !== undefined) {
      const id = pairKey(model, backend)
      if (!groups.has(id)) groups.set(id, { model, backend, lines: [] })
      groups.get(id)!.lines.push(sample)
    } else other.push(sample)
  }

  const comparisons: Comparison[] = []
  const joined = new Set<string>()
  for (const [id, group] of groups) {
    const { model, backend } = group
    joined.add(backend)
    const lines = [...group.lines, ...(active.get(backend) ?? [])].sort((a, b) => a.index - b.index)
    const fields = new Map<Field, Sample[]>()
    for (const line of lines) {
      const field = fieldFor(line)!
      if (!fields.has(field)) fields.set(field, [])
      fields.get(field)!.push(line)
    }
    const get = (key: Field) => fields.get(key) ?? []
    const cells = {
      success: single(get('success'), requestKeys),
      failure: single(get('failure'), requestKeys),
      rate: single(get('rate'), modelKeys, zeroRequests),
      duration: single(get('duration'), modelKeys),
      streaming: ttft(get('streamSum'), get('streamCount')),
      nonStreaming: ttft(get('nonStreamSum'), get('nonStreamCount')),
      active: concurrency(get('active'), backendModels.get(backend)?.size ?? 1),
    }
    const { success, failure, rate } = cells
    const anomalous =
      Object.values(cells).some((cell) => cell.warning) ||
      (failure.number !== null && failure.number > 0) ||
      (rate.number !== null && rate.number < 0.99)
    const requests =
      success.warning || failure.warning
        ? null
        : success.number !== null && failure.number !== null
          ? success.number + failure.number
          : (cells.duration.number ?? success.number ?? failure.number)
    comparisons.push({ id, model, backend, lines, cells, anomalous, requests })
  }
  for (const [backend, lines] of active) {
    if (!joined.has(backend)) other.push(...lines)
  }
  comparisons.sort(
    (a, b) =>
      Number(b.anomalous) - Number(a.anomalous) ||
      (b.requests ?? -Infinity) - (a.requests ?? -Infinity) ||
      a.model.localeCompare(b.model) ||
      a.backend.localeCompare(b.backend)
  )
  return { comparisons, other: other.sort((a, b) => a.index - b.index) }
}
