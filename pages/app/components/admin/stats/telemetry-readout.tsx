import { useState } from 'react'
import { MiddleTruncate } from '../common'
import {
  bucketStatus,
  bucketTime,
  compareShortLabel,
  duration,
  exactPercent,
  formatDuration,
  percent,
  rateTone,
  tickTime,
  TTFT_SPIKE_MS,
  type Bucket,
  type ComparedSeries,
  type ScopeBucket,
  type Series,
} from './series'
import type { StatsRangeConfig } from './time-ranges'
import type { Stream } from './telemetry-plot'

type Details = {
  scope: ScopeBucket[]
  range: StatsRangeConfig
  compared: ComparedSeries[]
  single: boolean
}

function exactDuration(value: number | null) {
  return value !== null && value >= 1000
    ? `${formatDuration(value)} (${duration(value)})`
    : duration(value)
}

function count(value: number) {
  return value.toLocaleString('zh-CN')
}

function brief(b: Bucket | ScopeBucket) {
  return bucketStatus(b) ?? `${count(b.requests)} 次 · 失败 ${count(b.failed)} · ${percent(b.rate)}`
}

function Dot({ color }: { color: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
}

export function Readout({
  scope,
  range,
  compared,
  single,
  index,
  width,
  pinned,
  stream,
  onCancel,
  onSummary,
}: Details & {
  index: number | null
  width: number
  pinned: boolean
  stream: Stream
  onCancel: () => void
  onSummary: () => void
}) {
  const b = index === null ? null : scope[index]
  const compact = width < 640
  const perItem = (width - (compact ? 96 : 280)) / Math.max(1, compared.length)
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="flex h-8 items-center gap-1.5 overflow-hidden border-y bg-muted/35 px-3 text-xs whitespace-nowrap tabular-nums sm:gap-3"
    >
      {b && index !== null ? (
        <>
          <span className="shrink-0 font-medium">
            {compact ? tickTime(b.time, false) : bucketTime(b.time, range)}
          </span>
          {compared.length ? (
            compared.map(({ item, color }) => {
              const sample = item.buckets[index]
              return (
                <span
                  key={item.identity}
                  className={`flex min-w-0 items-center overflow-hidden ${perItem < 90 ? 'gap-0.5 text-[10px] tracking-tight' : 'gap-1'}`}
                  title={item.label}
                >
                  <Dot color={color} />
                  {perItem > 190 && (
                    <MiddleTruncate text={compareShortLabel(item, compared)} className="max-w-28" />
                  )}
                  <span className="shrink-0">
                    {bucketStatus(sample) ?? (
                      <>
                        {perItem > 120 && `${count(sample.requests)} 次 · `}
                        {percent(sample.rate)}
                        {perItem > 190 && ` · ${formatDuration(sample[stream])}`}
                      </>
                    )}
                  </span>
                </span>
              )
            })
          ) : (
            <span className="truncate">
              <span className={rateTone(b.rate)}>{brief(b)}</span>
              {!compact && b.requests > 0 && (
                <>
                  {' · '}流式均 {formatDuration(b.streamingMean)} · 非流式均{' '}
                  {formatDuration(b.nonStreamingMean)}
                  {!single && (b.maxPeak ?? 0) >= TTFT_SPIKE_MS && (
                    <span className="text-destructive">
                      {' '}
                      · 桶均最高 {formatDuration(b.maxPeak)}
                    </span>
                  )}
                </>
              )}
            </span>
          )}
          {pinned && (!compact || compared.length < 2) && (
            <button
              className="text-link ml-auto min-h-7 shrink-0"
              onClick={onCancel}
              title="取消锁定 (Esc)"
            >
              {compact ? '取消' : '已锁定 · 取消'}
            </button>
          )}
        </>
      ) : (
        <>
          <span className="truncate text-muted-foreground">
            {compact ? '点按或横向拖动查看时间桶' : '悬停、拖动或按 ←/→ 逐桶查看 · 点击锁定明细'}
          </span>
          <button className="text-link ml-auto shrink-0" onClick={onSummary}>
            汇总数据表
          </button>
        </>
      )}
    </div>
  )
}

export function BucketTooltip({
  scope,
  range,
  compared,
  single,
  index,
  width,
  x,
}: Details & {
  index: number
  width: number
  x: number
}) {
  const b = scope[index]
  const cardWidth = 264
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute top-6 z-10 max-w-[264px] space-y-1 rounded-lg border bg-popover/95 p-2 text-[11px] leading-tight tabular-nums shadow-md backdrop-blur-xs"
      style={{ left: x < width / 2 ? x + 14 : x - 14 - cardWidth, width: cardWidth }}
    >
      <div className="font-semibold">{bucketTime(b.time, range)}</div>
      {compared.length ? (
        compared.map(({ item, color }) => {
          const sample = item.buckets[index]
          return (
            <div key={item.identity} className="flex items-baseline gap-1">
              <Dot color={color} />
              <MiddleTruncate
                text={compareShortLabel(item, compared)}
                className="min-w-10 max-w-24 font-medium"
              />
              <span className="wrap-anywhere">
                · {brief(sample)}
                {sample.requests > 0 &&
                  ` · ${formatDuration(sample.streaming)}/${formatDuration(sample.nonStreaming)}`}
              </span>
            </div>
          )
        })
      ) : (
        <>
          <p>{brief(b)}</p>
          {b.requests > 0 && (
            <p>
              流式均 {formatDuration(b.streamingMean)} · 非流式均{' '}
              {formatDuration(b.nonStreamingMean)}
            </p>
          )}
          {!single && (b.maxPeak ?? 0) >= TTFT_SPIKE_MS && (
            <p className="text-destructive">同桶单后端均值最高 {formatDuration(b.maxPeak)}</p>
          )}
        </>
      )}
      <p className="text-muted-foreground">点击锁定查看完整明细</p>
    </div>
  )
}

function BucketNumbers({ b }: { b: ScopeBucket | Bucket }) {
  const status = bucketStatus(b)
  if (status) return <p className="text-muted-foreground">{status}</p>
  const streaming = 'streaming' in b ? b.streaming : b.streamingMean
  const nonStreaming = 'nonStreaming' in b ? b.nonStreaming : b.nonStreamingMean
  return (
    <>
      <div className="flex flex-wrap gap-x-3">
        <span>请求 {count(b.requests)} 次</span>
        <span>成功 {count(b.success)}</span>
        <span className={b.failed ? 'text-destructive' : undefined}>失败 {count(b.failed)}</span>
        <span className={rateTone(b.rate)}>成功率 {exactPercent(b.rate)}</span>
      </div>
      <div className="flex flex-wrap gap-x-3 text-muted-foreground">
        <span>流式均 {exactDuration(streaming)}</span>
        <span>非流式均 {exactDuration(nonStreaming)}</span>
      </div>
    </>
  )
}

export function LockedDetail({
  scope,
  index,
  range,
  compared,
  single,
  solo,
  onCancel,
  onSolo,
  onToggle,
}: Details & {
  index: number
  solo: boolean
  onCancel: () => void
  onSolo: (item: Series) => void
  onToggle: (item: Series) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const b = scope[index]
  const comparing = compared.length > 0
  const rows = comparing
    ? compared
    : single
      ? []
      : b.affected.map((item) => ({ item, color: 'var(--destructive)' }))
  const action = 'text-link min-h-7 px-2'
  return (
    <section
      className="space-y-1.5 border-t bg-muted/20 px-3 py-2.5 leading-5 wrap-anywhere"
      aria-label="锁定时间桶明细"
    >
      <header className="flex flex-wrap items-center gap-x-2">
        <h3 className="font-semibold">{bucketTime(b.time, range)}</h3>
        <span className="rounded border bg-card px-1 text-muted-foreground">已锁定</span>
        <button className={`${action} ml-auto`} onClick={onCancel}>
          取消锁定
        </button>
      </header>
      {!comparing && (
        <div>
          <BucketNumbers b={b} />
          {!single && b.requests > 0 && (
            <>
              <p>
                同桶单后端均值最高 · 流式 {exactDuration(b.streamingPeak)} · 非流式{' '}
                {exactDuration(b.nonStreamingPeak)}
              </p>
              <p className="text-muted-foreground">峰值口径：各后端同一时间桶均值的最大值</p>
            </>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <h4 className="font-medium">
            {comparing ? '对比后端' : '本桶失败或 TTFT ≥ 5 s 的后端'}（{rows.length}）
          </h4>
          <ul className="divide-y border-t">
            {(expanded ? rows : rows.slice(0, 5)).map(({ item, color }) => (
              <li key={item.identity} className="py-1.5">
                <div className="flex items-start justify-between gap-1">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <Dot color={color} />
                    <div className="min-w-0 break-all">
                      <p className="font-medium">{item.model}</p>
                      <p className="font-mono text-muted-foreground">{item.backendId}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <button className={action} onClick={() => onSolo(item)}>
                      {solo ? '退出聚焦' : '聚焦'}
                    </button>
                    {!single && !comparing && (
                      <button className={action} onClick={() => onToggle(item)}>
                        对比
                      </button>
                    )}
                  </div>
                </div>
                <BucketNumbers b={item.buckets[index]} />
              </li>
            ))}
          </ul>
          {rows.length > 5 && (
            <button
              className={action}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? '收起' : `展开全部 ${rows.length} 条`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
