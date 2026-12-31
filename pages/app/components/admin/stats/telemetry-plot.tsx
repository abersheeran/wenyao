import { memo } from 'react'
import {
  buildDayBoundaries,
  buildHonestPath,
  buildTimeTicks,
  formatAxisCount,
  formatAxisDuration,
  formatDuration,
  niceLinearTicks,
  tickTime,
  TTFT_SPIKE_MS,
  type ComparedSeries,
  type ScopeBucket,
  type Series,
} from './series'
import type { StatsRangeConfig } from './time-ranges'

export type Stream = 'streaming' | 'nonStreaming'
export type Scale = 'linear' | 'log'
type Trace = {
  values: (number | null)[]
  color: string
  dash?: string
  opacity?: number
  width?: number
}
type Band = {
  top: number
  bottom: number
  ticks: number[]
  yAt: (value: number) => number
}
const blue = 'var(--viz-1)'
const red = 'var(--destructive)'
const warning = 'var(--warning)'
const card = 'var(--card)'
const previewStyle = { color: 'var(--foreground)', opacity: 0.45, width: 1.5, dash: '5 4' }

function present(values: Trace['values']) {
  return values.filter((n) => n !== null)
}

export function plotData(
  scope: ScopeBucket[],
  compared: ComparedSeries[],
  stream: Stream,
  preview?: Series
) {
  const comparing = compared.length > 0
  const traces = (key: 'requests' | 'rate' | Stream): Trace[] =>
    compared.map(({ item, color }) => ({
      color,
      values: item.buckets.map((b) => (b.present ? b[key] : null)),
    }))
  const requests = comparing
    ? traces('requests')
    : [{ color: blue, values: scope.map((b) => (b.present ? b.requests : null)) }]
  const weighted = scope.map((b) => b.rate)
  const rates = comparing ? traces('rate') : [{ color: blue, values: weighted }]
  const latency: Trace[] = comparing
    ? traces(stream)
    : [
        { color: blue, values: scope.map((b) => b.streamingMean) },
        {
          color: 'var(--viz-2)',
          values: scope.map((b) => b.nonStreamingMean),
          dash: '4 3',
          width: 1.75,
        },
      ]
  const previewRates = preview?.buckets.map((b) => b.rate) ?? []
  const streams: Stream[] = comparing ? [stream] : ['streaming', 'nonStreaming']
  const previewLatency = preview
    ? streams.map((key) => ({
        ...previewStyle,
        values: preview.buckets.map((b) => b[key]),
      }))
    : []
  const requestPeak = Math.max(0, ...requests.flatMap((t) => present(t.values)))
  const minRate = Math.min(
    ...present(weighted),
    ...rates.flatMap((t) => present(t.values)),
    ...present(previewRates)
  )
  const canZoom = Number.isFinite(minRate) && minRate >= 80

  const samples = latency
    .flatMap((t) => present(t.values))
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
  const mid = Math.floor(samples.length / 2)
  const median = !samples.length
    ? 0
    : samples.length % 2
      ? samples[mid]
      : (samples[mid - 1] + samples[mid]) / 2
  const peaks = scope.map((b, i) =>
    comparing ? Math.max(0, ...latency.map((t) => t.values[i] ?? 0)) : (b.maxPeak ?? 0)
  )
  const maximum = Math.max(0, ...peaks)
  const peakIndex = maximum >= TTFT_SPIKE_MS ? peaks.indexOf(maximum) : null
  const autoScale: Scale =
    maximum >= TTFT_SPIKE_MS && median > 0 && maximum / median >= 6 ? 'log' : 'linear'
  const bounds = [
    ...samples,
    ...previewLatency.flatMap((t) => present(t.values)).filter((n) => n > 0),
  ]
  const minLatency = Math.min(...bounds)
  const maxLatency = Math.max(peakIndex === null ? 0 : maximum, ...bounds)
  let incident = peakIndex
  if (incident === null) {
    let worst = 99
    for (const { values } of rates) {
      values.forEach((rate, i) => {
        if (rate !== null && rate < worst) {
          worst = rate
          incident = i
        }
      })
    }
  }
  // Low-volume failures can disappear in the weighted rate.
  if (!comparing && incident === null) {
    let worst = 99
    scope.forEach(({ affected }, i) => {
      for (const item of affected) {
        const { rate } = item.buckets[i]
        if (rate !== null && rate < worst) {
          worst = rate
          incident = i
        }
      }
    })
  }
  return {
    scope,
    compared,
    requests,
    weighted,
    rates,
    latency,
    previewRates,
    previewLatency,
    requestPeak,
    minRate,
    canZoom,
    maxLatency,
    minLatency,
    autoScale,
    peakIndex,
    maximum,
    incident,
  }
}

type Plot = ReturnType<typeof plotData>

function logTicks(min: number, max: number) {
  // Include the bounding decades even for sub-10 ms or >100 s observations.
  const steps = [10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000]
  while (steps[0] > min && min > 0) steps.unshift(steps[0] / 10)
  while (steps[steps.length - 1] < max) steps.push(steps[steps.length - 1] * 10)
  const first = Math.max(0, steps.filter((n) => n <= min).length - 1)
  const last = Math.max(
    first,
    steps.findIndex((n) => n >= max)
  )
  const ticks = steps.slice(first, last + 1)
  if (ticks.length < 2) return first > 0 ? [steps[first - 1], steps[first]] : steps.slice(0, 2)
  if (ticks.length <= 5) return ticks
  // Prefer powers of 10 (e.g. 100 ms, 1 s, 10 s) plus the exact upper bound so key baselines stay labeled.
  const decades = ticks.filter((n) => Math.abs(Math.log10(n) - Math.round(Math.log10(n))) < 1e-6)
  const picked = new Set<number>([ticks[0], ...decades, ticks[ticks.length - 1]])
  const sorted = [...picked].sort((a, b) => a - b)
  if (sorted.length <= 5) return sorted
  return Array.from({ length: 5 }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / 4)])
}

function band(top: number, height: number, ticks: number[], inset = 0, log = false): Band {
  const transform = log ? Math.log : (n: number) => n
  const min = transform(ticks[0])
  const span = transform(ticks[ticks.length - 1]) - min
  const bottom = top + height
  return {
    top,
    bottom,
    ticks,
    yAt: (value) => bottom - inset - ((height - 2 * inset) * (transform(value) - min)) / span,
  }
}

export function plotLayout(
  width: number,
  data: Plot,
  range: StatsRangeConfig,
  scale: Scale,
  full: boolean
) {
  const mobile = width < 640
  const dated = range.durationMs >= 24 * 60 * 60 * 1000
  const left = mobile ? 46 : 56
  const plotW = Math.max(180, width - left - (mobile ? 18 : 22))
  const times = data.scope.map((b) => b.time)
  const xAt = (i: number) => left + plotW * (times.length === 1 ? 0.5 : i / (times.length - 1))
  const { ticks } = niceLinearTicks(Math.max(2, data.requestPeak), 2, true)
  const requests = band(38, mobile ? 76 : 94, ticks)
  const floor =
    !full && data.canZoom ? Math.min(90, Math.max(0, Math.floor((data.minRate - 4) / 10) * 10)) : 0
  const rate = band(requests.bottom + 38, mobile ? 86 : 106, [floor, (100 + floor) / 2, 100], 10)
  const log = scale === 'log' && data.maxLatency > 0
  const latency = band(
    rate.bottom + 38,
    mobile ? 104 : 130,
    log
      ? logTicks(data.minLatency, data.maxLatency)
      : niceLinearTicks(Math.max(3, data.maxLatency), 3).ticks,
    8,
    log
  )
  const timeTicks = buildTimeTicks(times, range, plotW)
  const boundaries = buildDayBoundaries(times)
  const slotStep = times.length > 1 ? plotW / (times.length - 1) : plotW
  const normalW =
    slotStep < 3 ? Math.max(1, slotStep * 0.78) : Math.min(18, Math.max(2, slotStep * 0.68))
  const active = data.scope.flatMap((b, i) => (b.requests > 0 ? [xAt(i)] : []))
  let barWidth = normalW
  if (active.length <= 5) {
    const minActivePx = Math.min(...active.slice(1).map((x, i) => x - active[i]))
    barWidth = Math.min(Math.max(4, normalW), Math.max(1, minActivePx * 0.85))
  }
  return {
    width,
    mobile,
    dated,
    left,
    right: left + plotW,
    plotW,
    xAt,
    requests,
    rate,
    latency,
    slotStep,
    barWidth,
    height: latency.bottom + 22,
    timeTicks,
    boundaries,
  }
}
type Layout = ReturnType<typeof plotLayout>

function Grid({
  layout,
  band,
  format,
}: {
  layout: Layout
  band: Band
  format: (n: number) => string
}) {
  return band.ticks.map((value) => {
    const y = band.yAt(value)
    return (
      <g key={value}>
        <line x1={layout.left} x2={layout.right} y1={y} y2={y} stroke="var(--viz-grid)" />
        <text x={layout.left - 7} y={y} dy="0.34em" textAnchor="end">
          {format(value)}
        </text>
      </g>
    )
  })
}

function Dot({ x, y, color, r = 4 }: { x: number; y: number; color: string; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill={color} stroke={card} strokeWidth={r < 3 ? 1 : 2} />
}

function rateMarker(value: number) {
  return value < 95 ? red : value < 99 ? warning : undefined
}

function Curve({
  trace,
  layout,
  band,
  mark,
}: {
  trace: Trace
  layout: Layout
  band: Band
  mark?: (n: number) => string | undefined
}) {
  const { values, color, dash, width, opacity } = trace
  const { path, isolated } = buildHonestPath(values, layout.xAt, band.yAt)
  const markR = layout.slotStep < 3 ? 2 : layout.slotStep < 6 ? 3 : 4
  return (
    <g opacity={opacity}>
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={width ?? 2}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {isolated.map(
        ({ index, x, y, value }) =>
          !mark?.(value) && <Dot key={index} x={x} y={y} color={color} r={markR} />
      )}
      {mark &&
        values.map((v, i) => {
          const tone = v === null ? undefined : mark(v)
          return (
            tone &&
            v !== null && <Dot key={i} x={layout.xAt(i)} y={band.yAt(v)} color={tone} r={markR} />
          )
        })}
    </g>
  )
}

function Requests({ data, layout }: { data: Plot; layout: Layout }) {
  const { requests: axis, xAt, barWidth } = layout
  if (data.compared.length)
    return data.requests.map((trace, k) => (
      <g key={trace.color}>
        <Curve trace={trace} layout={layout} band={axis} />
        {data.compared[k].item.buckets.map(
          (b, i) =>
            b.present &&
            b.failed > 0 && (
              <Dot
                key={b.time}
                x={xAt(i)}
                y={Math.max(axis.top + 3, axis.yAt(b.requests) - 5)}
                color={red}
                r={3}
              />
            )
        )}
      </g>
    ))
  return data.scope.map((b, i) => {
    if (!b.requests) return null
    const height = Math.max(1.5, axis.bottom - axis.yAt(b.requests))
    const x = xAt(i) - barWidth / 2
    const y = axis.bottom - height
    const propCap = (height * b.failed) / b.requests
    return (
      <g key={b.time}>
        <rect
          x={x}
          y={y}
          rx={barWidth >= 2.5 ? 2 : 0.5}
          width={barWidth}
          height={height}
          fill={blue}
          fillOpacity={0.82}
        />
        {b.failed > 0 &&
          (propCap >= 1.5 ? (
            <rect
              x={x}
              y={y}
              rx={barWidth >= 2.5 ? 1 : 0.5}
              width={barWidth}
              height={propCap}
              fill={red}
            />
          ) : (
            <circle
              cx={xAt(i)}
              cy={Math.max(axis.top + 2.5, y - 3.5)}
              r={
                layout.slotStep < 3
                  ? Math.max(0.75, Math.min(1.1, barWidth * 0.52))
                  : barWidth < 4
                    ? 1.4
                    : 1.8
              }
              fill={red}
            />
          ))}
      </g>
    )
  })
}

function Spikes({ data, layout }: { data: Plot; layout: Layout }) {
  const { xAt, latency, left, right, plotW } = layout
  const spikeXs = data.scope
    .map((entry, idx) =>
      entry.maxPeak !== null && entry.maxPeak >= TTFT_SPIKE_MS ? xAt(idx) : null
    )
    .filter((v): v is number => v !== null)
  return data.scope.map((b, i) => {
    if (b.maxPeak === null || b.maxPeak < TTFT_SPIKE_MS) return null
    const x = xAt(i),
      y = latency.yAt(b.maxPeak)
    const mean = b.maxPeak === b.streamingPeak ? b.streamingMean : b.nonStreamingMean
    const label = `桶均最高 ${formatDuration(b.maxPeak)} · ${tickTime(b.time, layout.dated)}`
    const w = Math.max(138, Math.ceil(label.length * 7.6) + 20)
    const rightStart = x + 17
    const rightBlocked =
      rightStart + w > right ||
      spikeXs.some(
        (sx) => Math.abs(sx - x) > 1 && sx >= rightStart - 10 && sx <= rightStart + w + 10
      )
    const leftStart = x - 17 - w
    const pillX = rightBlocked && leftStart >= left ? leftStart : Math.min(right - w, rightStart)
    return (
      <g key={b.time}>
        <line
          x1={x}
          x2={x}
          y1={latency.yAt(mean!)}
          y2={y}
          stroke={red}
          strokeOpacity={0.55}
          strokeWidth={1.5}
        />
        <circle cx={x} cy={y} r={4} fill={card} stroke={red} strokeWidth={2} />
        {plotW >= 460 && data.peakIndex === i && (
          <g transform={`translate(${Math.max(left, pillX)},${Math.max(latency.top, y - 11)})`}>
            <rect width={w} height={22} rx={11} fill={card} stroke={red} strokeOpacity={0.45} />
            <text x={w / 2} y={15} fill={red} textAnchor="middle" fontWeight={500} fontSize={12}>
              {label}
            </text>
          </g>
        )}
      </g>
    )
  })
}

export const PlotBands = memo(function PlotBands({
  data,
  layout,
  single,
}: {
  data: Plot
  layout: Layout
  single: boolean
}) {
  const { left, right, xAt, requests, rate, latency, height, timeTicks, boundaries } = layout
  const comparing = !!data.compared.length
  const threshold = rate.yAt(99)
  return (
    <g fill="var(--muted-foreground)" fontSize={11}>
      <Grid layout={layout} band={requests} format={formatAxisCount} />
      <Grid layout={layout} band={rate} format={(n) => `${n}%`} />
      <Grid layout={layout} band={latency} format={formatAxisDuration} />
      {[requests, rate].map(({ bottom }) => (
        <line
          key={bottom}
          x1={12}
          x2={layout.width - 12}
          y1={bottom + 6}
          y2={bottom + 6}
          stroke="var(--border)"
          strokeOpacity="0.45"
        />
      ))}
      {boundaries.map((index) => (
        <g key={index}>
          {[requests, rate, latency].map((axis) => (
            <line
              key={axis.top}
              x1={xAt(index)}
              x2={xAt(index)}
              y1={axis.top}
              y2={axis.bottom}
              stroke="var(--viz-axis)"
              strokeDasharray="3 4"
              strokeOpacity={0.75}
            />
          ))}
        </g>
      ))}
      <Requests data={data} layout={layout} />
      <line
        x1={left}
        x2={right}
        y1={threshold}
        y2={threshold}
        stroke={warning}
        strokeDasharray="4 4"
        strokeOpacity={0.7}
      />
      {comparing && (
        <Curve
          trace={{
            values: data.weighted,
            color: 'var(--viz-axis)',
            width: 1,
            dash: '4 3',
            opacity: 0.55,
          }}
          layout={layout}
          band={rate}
        />
      )}
      {data.rates.map((t) => (
        <Curve
          key={t.color}
          trace={t}
          layout={layout}
          band={rate}
          mark={comparing ? undefined : rateMarker}
        />
      ))}
      {data.previewRates.length > 0 && (
        <Curve trace={{ ...previewStyle, values: data.previewRates }} layout={layout} band={rate} />
      )}
      {[...data.latency, ...data.previewLatency].map((t, i) => (
        <Curve
          key={i}
          trace={t}
          layout={layout}
          band={latency}
          mark={single ? (n) => (n >= TTFT_SPIKE_MS ? red : undefined) : undefined}
        />
      ))}
      {!comparing && !single && <Spikes data={data} layout={layout} />}
      {!data.maxLatency && (
        <text
          x={(left + right) / 2}
          y={(latency.top + latency.bottom) / 2}
          fontSize={12}
          textAnchor="middle"
        >
          该时段暂无有效 TTFT 桶
        </text>
      )}
      {timeTicks.map(({ index, label }) => {
        const half = label.length > 5 ? 36 : 18
        const x = Math.min(layout.width - half - 4, Math.max(half + 4, xAt(index)))
        return (
          <text key={index} textAnchor="middle" x={x} y={height - 6}>
            {label}
          </text>
        )
      })}
    </g>
  )
})

export function Crosshair({ data, layout, index }: { data: Plot; layout: Layout; index: number }) {
  const { requests, rate, latency } = layout
  const x = layout.xAt(index)
  const bands = [
    [requests, data.requests],
    [rate, data.rates],
    [latency, data.latency],
  ] as const
  return (
    <g>
      {bands.map(([axis]) => (
        <line
          key={axis.top}
          x1={x}
          x2={x}
          y1={axis.top}
          y2={axis.bottom}
          stroke={blue}
          strokeDasharray="3 3"
          strokeOpacity={0.75}
        />
      ))}
      {bands.map(([axis, traces]) =>
        traces.map(({ color, values }) => {
          const v = values[index]
          if (v === null || (axis === requests && !data.compared.length && v === 0)) return null
          return (
            <circle
              key={`${axis.top}-${color}`}
              cx={x}
              cy={axis.yAt(v)}
              r={4.5}
              fill={card}
              stroke={axis === rate && !data.compared.length ? (rateMarker(v) ?? color) : color}
              strokeWidth={2.5}
            />
          )
        })
      )}
    </g>
  )
}
