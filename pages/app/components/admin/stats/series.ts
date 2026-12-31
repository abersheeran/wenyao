import type { HistoricalStatsData } from '~/apis'
import type { StatsRangeConfig } from './time-ranges'

export const TTFT_SPIKE_MS = 5000
export const COMPARE_SLOTS = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)'] as const
export type CompareSlot = { identity: string; slot: 0 | 1 | 2 }
export type ComparedSeries = { item: Series; color: string }

export type HistoryWindow = {
  history: HistoricalStatsData
  start: Date
  end: Date
  range: StatsRangeConfig
}

export type Bucket = {
  time: number
  present: boolean
  requests: number
  success: number
  failed: number
  rate: number | null
  streaming: number | null
  nonStreaming: number | null
}

export function prepareSeries({ history, start, end, range }: HistoryWindow) {
  const step = range.intervalMinutes * 60000
  const first = Math.floor(start.getTime() / step) * step
  const last = Math.floor(end.getTime() / step) * step
  const times = Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step)
  const entities = Object.keys(history)
    .sort()
    .flatMap((model) =>
      Object.keys(history[model])
        .filter((backendId) => history[model][backendId].length > 0)
        .sort()
        .map((backendId) => ({ model, backendId }))
    )

  return entities.map(({ model, backendId }, index) => {
    const points = new Map(
      history[model][backendId].map((point) => [new Date(point.timestamp).getTime(), point])
    )
    const buckets: Bucket[] = times.map((time) => {
      const point = points.get(time)
      return {
        time,
        present: point !== undefined,
        requests: point?.requestsInPeriod ?? 0,
        success: point?.successfulRequests ?? 0,
        failed: point?.failedRequests ?? 0,
        rate: point?.requestsInPeriod
          ? (point.successfulRequests * 100) / point.requestsInPeriod
          : null,
        streaming: point?.averageStreamingTTFT || null,
        nonStreaming: point?.averageNonStreamingTTFT || null,
      }
    })
    return {
      model,
      backendId,
      buckets,
      totals: summarize([{ buckets }]),
      // Model and backend names may both contain slashes.
      identity: JSON.stringify([model, backendId]),
      key: `s${index}`,
      label: `${model}/${backendId}`,
      color: `var(--viz-${(index % 8) + 1})`,
      dash: [undefined, '6 3', '2 2'][Math.floor(index / 8) % 3],
    }
  })
}

export type Series = ReturnType<typeof prepareSeries>[number]

export function summarize(series: { buckets: Bucket[] }[]) {
  let requests = 0,
    success = 0,
    failed = 0
  let streaming = 0,
    streamingCount = 0,
    nonStreaming = 0,
    nonStreamingCount = 0
  let streamingMax: number | null = null
  let streamingMaxTime: number | null = null
  let nonStreamingMax: number | null = null
  let nonStreamingMaxTime: number | null = null
  const activeTimes = new Set<number>()
  let worst: Bucket | undefined
  for (const { buckets } of series) {
    for (const bucket of buckets) {
      if (bucket.requests > 0) activeTimes.add(bucket.time)
      requests += bucket.requests
      success += bucket.success
      failed += bucket.failed
      if (bucket.rate !== null && bucket.rate < (worst?.rate ?? Infinity)) worst = bucket
      // History exposes one average per stream type, without sample counts.
      if (bucket.streaming !== null) {
        streaming += bucket.streaming
        streamingCount++
        if (streamingMax === null || bucket.streaming > streamingMax) {
          streamingMax = bucket.streaming
          streamingMaxTime = bucket.time
        }
      }
      if (bucket.nonStreaming !== null) {
        nonStreaming += bucket.nonStreaming
        nonStreamingCount++
        if (nonStreamingMax === null || bucket.nonStreaming > nonStreamingMax) {
          nonStreamingMax = bucket.nonStreaming
          nonStreamingMaxTime = bucket.time
        }
      }
    }
  }
  return {
    requests,
    success,
    failed,
    worst,
    rate: requests ? (success * 100) / requests : null,
    streaming: streamingCount ? streaming / streamingCount : null,
    nonStreaming: nonStreamingCount ? nonStreaming / nonStreamingCount : null,
    streamingCount,
    nonStreamingCount,
    activeBuckets: activeTimes.size,
    streamingMax,
    streamingMaxTime,
    nonStreamingMax,
    nonStreamingMaxTime,
    maxTtft: maxSample(streamingMax, nonStreamingMax),
  }
}

const two = (n: number) => String(n).padStart(2, '0')
export function tickTime(timestamp: number, date: boolean) {
  const t = new Date(timestamp)
  const local = `${two(t.getHours())}:${two(t.getMinutes())}`
  return date ? `${two(t.getMonth() + 1)}-${two(t.getDate())} ${local}` : local
}

export function bucketTime(time: number, range: StatsRangeConfig) {
  const start = tickTime(time, true)
  if (range.intervalMinutes === 1) return start
  const end = time + range.intervalMinutes * 60000
  return `${start}–${tickTime(end, new Date(time).toDateString() !== new Date(end).toDateString())}`
}

export function percent(value?: number | null) {
  if (value == null) return '-'
  if (value <= 0) return '0.0%'
  if (value >= 100) return '100.0%'
  if (value < 0.01) return '<0.01%'
  if (value > 99.99) return '>99.99%'
  if (
    value < 0.05 ||
    value >= 99.95 ||
    (value >= 98.95 && value < 99) ||
    (value >= 94.95 && value < 95)
  ) {
    return `${(Math.floor(value * 100 + 1e-11) / 100).toFixed(2)}%`
  }
  return `${value.toFixed(1)}%`
}

export function exactPercent(value?: number | null, success?: number, requests?: number) {
  if (value == null) return '-'
  const rounded = Number(value.toFixed(4))
  const label =
    value > 0 && rounded === 0
      ? '<0.0001%'
      : value < rounded && [95, 99, 100].includes(rounded)
        ? `>${(rounded - 0.0001).toFixed(4)}%`
        : `${Number.isInteger(rounded) ? rounded.toFixed(1) : rounded}%`
  return success !== undefined && requests ? `${label} (${success}/${requests})` : label
}

export function bucketStatus(b: Pick<Bucket, 'present' | 'requests'>) {
  return !b.present ? '无记录' : b.requests === 0 ? '0 次 · 无请求' : null
}

export const duration = (value: number | null) =>
  value === null ? '-' : `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} ms`

export function compactRequests(value: number): string {
  const count =
    value >= 10000
      ? value.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
      : value.toLocaleString('zh-CN')
  return `${count} 次`
}

export function rateTone(rate: number | null): string {
  if (rate === null) return 'text-muted-foreground'
  if (rate < 95) return 'text-destructive'
  return rate < 99 ? 'text-warning' : 'text-muted-foreground'
}

export function isAnomaly({ totals: { rate } }: Series) {
  return rate !== null && rate < 99
}

export function byVolume(a: Series, b: Series) {
  return b.totals.requests - a.totals.requests
}

export function prioritySeries(selected: Series[]) {
  const worst = selected.filter(needsAttention).sort(bySeverity).slice(0, 4)
  const busiest = selected.filter((item) => !worst.includes(item)).sort(byVolume)
  return [...worst, ...busiest.slice(0, 6 - worst.length)]
}

function maxSample(a: number | null, b: number | null) {
  return a === null ? b : b === null ? a : Math.max(a, b)
}

export function hasLatencySpike({ totals }: Series) {
  return (
    (totals.streamingMax ?? 0) >= TTFT_SPIKE_MS || (totals.nonStreamingMax ?? 0) >= TTFT_SPIKE_MS
  )
}

export function needsAttention(item: Series) {
  return isAnomaly(item) || hasLatencySpike(item)
}

export function isSparseSeries({ buckets, totals }: Series) {
  return (
    buckets.length > 0 &&
    totals.activeBuckets > 0 &&
    totals.activeBuckets <= Math.max(3, Math.floor(buckets.length * 0.08))
  )
}

type SeverityStats = Pick<Series['totals'], 'rate' | 'maxTtft' | 'requests'>

function compareSeverity(a: SeverityStats, b: SeverityStats) {
  // Critical success rates first, then combined incidents, spikes and degraded rates.
  function severity(stats: SeverityStats) {
    const rate = stats.rate ?? 100
    return (rate < 95 ? 4 : 0) + ((stats.maxTtft ?? 0) >= TTFT_SPIKE_MS ? 2 : 0) + Number(rate < 99)
  }
  return (
    severity(b) - severity(a) ||
    (a.rate ?? 100) - (b.rate ?? 100) ||
    (b.maxTtft ?? 0) - (a.maxTtft ?? 0) ||
    b.requests - a.requests
  )
}

export function bySeverity(a: Series, b: Series) {
  return compareSeverity(a.totals, b.totals)
}

export type ScopeBucket = Omit<Bucket, 'streaming' | 'nonStreaming'> & {
  streamingMean: number | null
  streamingPeak: number | null
  nonStreamingMean: number | null
  nonStreamingPeak: number | null
  maxPeak: number | null
  affected: Series[]
}

export function buildScopeBuckets(series: Series[]): ScopeBucket[] {
  return (series[0]?.buckets ?? []).map(({ time }, i) => {
    const affected: (SeverityStats & { item: Series })[] = []
    let present = false
    let requests = 0,
      success = 0,
      failed = 0
    let streamingSum = 0,
      streamingCount = 0,
      nonStreamingSum = 0,
      nonStreamingCount = 0
    let streamingPeak: number | null = null,
      nonStreamingPeak: number | null = null

    for (const item of series) {
      const b = item.buckets[i]
      if (!b.present) continue
      present = true
      requests += b.requests
      success += b.success
      failed += b.failed
      if (b.streaming !== null) {
        streamingSum += b.streaming
        streamingCount++
        streamingPeak = maxSample(streamingPeak, b.streaming)
      }
      if (b.nonStreaming !== null) {
        nonStreamingSum += b.nonStreaming
        nonStreamingCount++
        nonStreamingPeak = maxSample(nonStreamingPeak, b.nonStreaming)
      }
      const maxTtft = maxSample(b.streaming, b.nonStreaming)
      if (b.failed > 0 || (maxTtft ?? 0) >= TTFT_SPIKE_MS) {
        affected.push({ item, rate: b.rate, requests: b.requests, maxTtft })
      }
    }
    const maxPeak = maxSample(streamingPeak, nonStreamingPeak)
    return {
      time,
      present,
      requests,
      success,
      failed,
      rate: requests > 0 ? (success * 100) / requests : null,
      streamingMean: streamingCount ? streamingSum / streamingCount : null,
      streamingPeak,
      nonStreamingMean: nonStreamingCount ? nonStreamingSum / nonStreamingCount : null,
      nonStreamingPeak,
      maxPeak,
      affected: affected.sort(compareSeverity).map(({ item }) => item),
    }
  })
}

export function formatDuration(value: number | null) {
  if (value === null) return '-'
  if (value >= 10000) return `${(value / 1000).toFixed(1)} s`
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`
}

export function formatAxisDuration(ms: number) {
  if (ms === 0) return '0'
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s`
  return `${Math.round(ms)} ms`
}

export function formatAxisCount(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(n % 10000 ? 1 : 0)} 万`
  return n.toLocaleString('zh-CN')
}

export function niceLinearTicks(maxVal: number, intervals = 2, integer = false) {
  const raw = maxVal > 0 ? maxVal / intervals : 1
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  let step = [1, 2, 2.5, 5, 10].find((n) => n * magnitude >= raw)! * magnitude
  if (integer) step = Math.max(1, Math.ceil(step))
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => Number((step * i).toPrecision(12)))
  return { max: ticks[intervals], ticks }
}

export function compareShortLabel(item: Series, compared: ComparedSeries[]) {
  const duplicate = compared.some(
    (entry) => entry.item.identity !== item.identity && entry.item.backendId === item.backendId
  )
  return duplicate ? item.label : item.backendId
}

const clockSteps = {
  1: [5, 10, 15, 20, 30],
  5: [30, 60, 120, 180],
  15: [120, 180, 240, 360, 480, 720],
  60: [1440, 2880, 4320],
}

export function buildTimeTicks(times: number[], range: StatsRangeConfig, plotW: number) {
  const interval = range.intervalMinutes
  const steps = clockSteps[interval]
  const minSpacing = interval === 15 ? 92 : 58
  const slot = plotW / Math.max(1, times.length - 1)
  const step =
    steps.find((minutes) => (minutes / interval) * slot > minSpacing) ?? steps[steps.length - 1]
  const ticks: { index: number; label: string }[] = []
  let lastX = -Infinity
  function addTick(index: number, label: string) {
    const x = index * slot
    if (x - lastX < minSpacing) return
    ticks.push({ index, label })
    lastX = x
  }
  if (interval === 60) {
    // Count calendar days even when a DST transition changes their duration.
    const days = buildDayBoundaries(times)
    if (times.length && new Date(times[0]).setHours(0, 0, 0, 0) === times[0]) days.unshift(0)
    days.forEach((index, day) => {
      if (day % (step / 1440) !== 0) return
      const date = new Date(times[Math.ceil(index)])
      addTick(index, `${two(date.getMonth() + 1)}-${two(date.getDate())}`)
    })
  } else {
    times.forEach((time, index) => {
      const date = new Date(time)
      const minute = date.getHours() * 60 + date.getMinutes()
      if (minute % step === 0)
        addTick(index, tickTime(time, interval === 15 && (!ticks.length || minute === 0)))
    })
  }
  return ticks
}

export function buildDayBoundaries(times: number[]) {
  const boundaries: number[] = []
  let previous: number | undefined
  times.forEach((time, index) => {
    const midnight = new Date(time).setHours(0, 0, 0, 0)
    if (previous !== undefined && previous !== midnight) {
      // In half-hour time zones local midnight can fall between two UTC buckets.
      boundaries.push(index - (time - midnight) / (time - times[index - 1]))
    }
    previous = midnight
  })
  return boundaries
}

export function buildHonestPath(
  values: (number | null)[],
  xAt: (index: number) => number,
  yAt: (value: number) => number
) {
  const isolated: { index: number; value: number; x: number; y: number }[] = []
  let path = ''
  values.forEach((value, index) => {
    if (value === null) return
    const x = xAt(index),
      y = yAt(value)
    const start = values[index - 1] == null
    if (start && values[index + 1] == null) isolated.push({ index, value, x, y })
    else path += `${start ? 'M' : 'L'}${x},${y}`
  })
  return { path, isolated }
}
