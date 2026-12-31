import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { MiddleTruncate } from '../common'
import {
  bySeverity,
  byVolume,
  COMPARE_SLOTS,
  exactPercent,
  formatDuration,
  hasLatencySpike,
  isAnomaly,
  isSparseSeries,
  needsAttention,
  percent,
  prioritySeries,
  TTFT_SPIKE_MS,
  type Bucket,
  type CompareSlot,
  type Series,
} from './series'

const states = {
  healthy: { label: '正常', color: 'var(--viz-1)', opacity: 0.28, height: 4 },
  warning: { label: '<99%/慢', color: 'var(--warning)', opacity: 0.68, height: 6 },
  critical: { label: '<95%', color: 'var(--destructive)', opacity: 0.48, height: 6 },
  empty: { label: '无请求', color: 'var(--muted-foreground)', opacity: 0.14, height: 2.5 },
}
const below80 = { ...states.critical, opacity: 0.68, height: 8 }
const below50 = { ...states.critical, opacity: 0.88, height: 10 }

function status({ rate, streaming, nonStreaming }: Bucket) {
  if (rate === null) return states.empty
  if (rate < 50) return below50
  if (rate < 80) return below80
  if (rate < 95) return states.critical
  if (rate < 99 || Math.max(streaming ?? 0, nonStreaming ?? 0) >= TTFT_SPIKE_MS)
    return states.warning
  return states.healthy
}

// Only the cursor moves during scrubbing. Keep the bucket cells stable.
const RibbonCells = memo(function RibbonCells({ buckets }: { buckets: Bucket[] }) {
  const gap = buckets.length > 120 ? 0.18 : 0.24
  return (
    <g>
      {buckets.map((b, i) => {
        const { color, opacity, height } = status(b)
        return (
          <rect
            key={b.time}
            x={i + gap / 2}
            width={1 - gap}
            y={(10 - height) / 2}
            height={height}
            fill={color}
            fillOpacity={opacity}
          />
        )
      })}
    </g>
  )
})

function StatusPills({ item }: { item: Series }) {
  const { rate, activeBuckets, maxTtft } = item.totals
  const spike = hasLatencySpike(item)
  const sparse = !spike && !isAnomaly(item) && isSparseSeries(item)
  const tone =
    rate === null || rate >= 99
      ? 'bg-muted text-muted-foreground'
      : rate >= 95
        ? 'bg-warning/15 text-warning'
        : 'bg-destructive/10 text-destructive'
  return (
    <>
      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>
        {rate === null ? '无请求' : percent(rate)}
        {sparse && ` · 稀疏 ${activeBuckets}桶`}
      </span>
      {spike && (
        <span
          className="shrink-0 rounded-md bg-destructive/8 px-1.5 py-0.5 text-[11px] font-medium text-destructive"
          title={`单桶 TTFT 均值最高 ${formatDuration(maxTtft)}`}
        >
          峰 {formatDuration(maxTtft)}
        </span>
      )}
    </>
  )
}

export type InspectorTab = 'priority' | 'attention' | 'volume' | 'all'

export function BackendInspector({
  className = '',
  tab,
  onTab,
  series,
  slots,
  activeIndex,
  onPreview,
  onToggle,
  onClear,
  onSolo,
  onSummary,
}: {
  className?: string
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  series: Series[]
  slots: CompareSlot[]
  activeIndex: number | null
  onPreview: (identity: string | null) => void
  onToggle: (item: Series) => void
  onClear: () => void
  onSolo: (item: Series) => void
  onSummary: () => void
}) {
  const ranked = useMemo(() => [...series].sort(bySeverity), [series])
  const attention = useMemo(() => ranked.filter(needsAttention), [ranked])
  const volume = useMemo(() => [...series].sort(byVolume), [series])
  const priority = useMemo(() => prioritySeries(series), [series])
  const active =
    series.length <= 1 ? 'all' : tab === 'attention' && !attention.length ? 'priority' : tab
  const rows = { priority, attention, volume, all: ranked }[active]
  const tabs = {
    priority: '重点',
    attention: `异常 (${attention.length})`,
    volume: '流量',
    all: `全部 (${series.length})`,
  }
  const list = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  function updateScroll() {
    const element = list.current
    if (!element) return
    const { scrollHeight, clientHeight, scrollTop } = element
    setMore(scrollHeight > clientHeight && scrollHeight - clientHeight - scrollTop > 1)
  }
  useLayoutEffect(() => {
    const element = list.current!
    updateScroll()
    const observer = new ResizeObserver(updateScroll)
    observer.observe(element)
    observer.observe(element.firstElementChild!)
    return () => observer.disconnect()
  }, [active])

  return (
    <section
      aria-label="后端排行"
      className={`panel flex flex-col overflow-hidden text-xs tabular-nums ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2">
        <h2 className="text-sm font-semibold">后端排行</h2>
        <div
          role="group"
          aria-label="后端排行方式"
          className="segments [&>button]:h-7 [&>button]:px-1.5 [&>button]:text-xs"
        >
          {(Object.keys(tabs) as InspectorTab[]).map((key) => (
            <button
              key={key}
              disabled={key === 'attention' && !attention.length}
              aria-pressed={active === key}
              onClick={() => {
                onTab(key)
                onPreview(null)
              }}
            >
              {tabs[key]}
            </button>
          ))}
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-y bg-muted/35 px-3 py-1.5 text-muted-foreground">
        {Object.values(states).map(({ label, color, opacity, height }) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span
              className="w-2.5 rounded-sm"
              style={{ backgroundColor: color, opacity, height }}
            />
            {label}
          </span>
        ))}
        <span>点行聚焦</span>
        <span className="ml-auto flex gap-1.5">
          对比 {slots.length}/3
          {!!slots.length && (
            <button className="text-link" onClick={onClear}>
              清除
            </button>
          )}
        </span>
      </div>
      <div
        key={active}
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto max-xl:max-h-[420px]"
        onScroll={updateScroll}
      >
        <div className="divide-y divide-border/60">
          {rows.map((item) => {
            const slotIndex = slots.find(({ identity }) => identity === item.identity)?.slot ?? -1
            const color = slotIndex === -1 ? undefined : COMPARE_SLOTS[slotIndex]
            const disabled = !color && slots.length >= COMPARE_SLOTS.length
            const { streaming, nonStreaming, requests, rate, success } = item.totals
            const ttftLabel =
              streaming !== null
                ? `流式 ${formatDuration(streaming)}`
                : nonStreaming !== null
                  ? `非流式 ${formatDuration(nonStreaming)}`
                  : '无 TTFT'
            const ttftTitle = `流式均值 ${formatDuration(streaming)} · 非流式均值 ${formatDuration(nonStreaming)}`
            return (
              <div
                key={item.identity}
                className="flex items-center gap-2 px-3 hover:bg-muted/35 focus-within:bg-muted/35"
              >
                <button
                  className="group flex min-w-0 flex-1 flex-col gap-0.5 py-[7px] text-left"
                  aria-label={`聚焦 ${item.label}`}
                  title={`聚焦 ${item.label} · 成功率 ${exactPercent(rate, success, requests)}`}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') onPreview(item.identity)
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') onPreview(null)
                  }}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible')) onPreview(item.identity)
                  }}
                  onBlur={() => onPreview(null)}
                  onClick={() => {
                    onPreview(null)
                    onSolo(item)
                  }}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <MiddleTruncate text={item.model} className="text-[13px] font-medium" />
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                      <StatusPills item={item} />
                      <ChevronRight className="size-3.5 text-muted-foreground/45 group-hover:text-foreground" />
                    </span>
                  </span>
                  <span className="flex w-full items-center justify-between gap-1 text-muted-foreground">
                    <MiddleTruncate
                      text={item.backendId}
                      className="font-mono text-[11px] text-muted-foreground"
                    />
                    <span className="shrink-0" title={ttftTitle}>
                      {requests.toLocaleString('zh-CN')} 次 · {ttftLabel}
                    </span>
                  </span>
                  <svg
                    aria-hidden="true"
                    className="mt-1 h-2.5 w-full"
                    viewBox={`0 0 ${item.buckets.length} 10`}
                    preserveAspectRatio="none"
                  >
                    <RibbonCells buckets={item.buckets} />
                    {activeIndex !== null && (
                      <line
                        x1={activeIndex + 0.5}
                        x2={activeIndex + 0.5}
                        y1={0}
                        y2={10}
                        stroke="var(--foreground)"
                        strokeWidth={1.2}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                </button>
                <button
                  className="inline-flex h-7 min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-md border border-transparent px-2 text-muted-foreground hover:border-border hover:bg-muted/70 disabled:opacity-45 aria-pressed:text-foreground"
                  style={{ borderColor: color }}
                  aria-pressed={slotIndex !== -1}
                  aria-label={`对比 ${item.label}`}
                  disabled={disabled}
                  title={disabled ? '最多同时对比 3 条序列，取消一条后可替换' : undefined}
                  onClick={() => {
                    onPreview(null)
                    onToggle(item)
                  }}
                >
                  {color && (
                    <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
                  )}
                  {color ? '已选' : '对比'}
                </button>
              </div>
            )
          })}
        </div>
      </div>
      <div className="relative border-t px-3 py-2">
        {more && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-full h-4 bg-linear-to-t from-card to-transparent"
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>{more ? `向下滚动查看更多 · 共 ${rows.length} 条` : `共 ${rows.length} 条`}</span>
          <button className="text-link py-0.5 text-xs" onClick={onSummary}>
            完整汇总数据表
          </button>
        </div>
      </div>
    </section>
  )
}
