import type { HistoricalStatsData } from '~/apis'
import type { StatsRangeConfig } from './time-ranges'

export type HistoryWindow = {
  history: HistoricalStatsData
  start: Date
  end: Date
  range: StatsRangeConfig
}

export type Bucket = {
  time: number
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
        requests: point?.requestsInPeriod ?? 0,
        success: point?.successfulRequests ?? 0,
        failed: point?.failedRequests ?? 0,
        rate: point?.totalRequests ? point.successRate * 100 : null,
        streaming: point?.averageStreamingTTFT || null,
        nonStreaming: point?.averageNonStreamingTTFT || null,
      }
    })
    return {
      model,
      backendId,
      buckets,
      totals: summarize([{ buckets }]),
      // API identifiers may contain slashes, dots and brackets. Only synthetic keys enter Recharts.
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
  let worst: Bucket | undefined
  for (const { buckets } of series) {
    for (const bucket of buckets) {
      requests += bucket.requests
      success += bucket.success
      failed += bucket.failed
      if (bucket.rate !== null && bucket.rate < (worst?.rate ?? Infinity)) worst = bucket
      // History exposes one average per stream type, without sample counts.
      if (bucket.streaming !== null) {
        streaming += bucket.streaming
        streamingCount++
      }
      if (bucket.nonStreaming !== null) {
        nonStreaming += bucket.nonStreaming
        nonStreamingCount++
      }
    }
  }
  return {
    requests,
    success,
    failed,
    worst,
    rate: requests ? (success / requests) * 100 : null,
    streaming: streamingCount ? streaming / streamingCount : null,
    nonStreaming: nonStreamingCount ? nonStreaming / nonStreamingCount : null,
    streamingCount,
    nonStreamingCount,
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

export const percent = (value?: number | null) => (value == null ? '-' : `${value.toFixed(1)}%`)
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
  const worst = selected
    .filter(isAnomaly)
    .sort((a, b) => a.totals.rate! - b.totals.rate!)
    .slice(0, 3)
  const busiest = selected.filter((item) => !worst.includes(item)).sort(byVolume)
  return [...worst, ...busiest.slice(0, 6 - worst.length)]
}
