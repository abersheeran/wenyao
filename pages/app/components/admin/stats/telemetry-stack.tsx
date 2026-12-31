import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { X } from 'lucide-react'
import { MiddleTruncate } from '../common'
import {
  compareShortLabel,
  formatAxisCount,
  formatDuration,
  isSparseSeries,
  tickTime,
  type ComparedSeries,
  type ScopeBucket,
  type Series,
} from './series'
import {
  Crosshair,
  plotData,
  plotLayout,
  PlotBands,
  type Scale,
  type Stream,
} from './telemetry-plot'
import { BucketTooltip, LockedDetail, Readout } from './telemetry-readout'
import type { StatsRangeConfig } from './time-ranges'

export type Cursor = { time: number; pinned: boolean; touch: boolean }
type RateScale = 'auto' | 'full'

type Props = {
  series: Series[]
  scope: ScopeBucket[]
  compared: ComparedSeries[]
  preview?: Series
  range: StatsRangeConfig
  solo: boolean
  activeIndex: number | null
  cursor: Cursor | null
  onCursor: (cursor: Cursor | null) => void
  onToggle: (item: Series) => void
  onClear: () => void
  onSolo: (item: Series) => void
  onSummary: () => void
}

function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: [T, string][]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div
      className="segments pointer-events-auto shrink-0 flex-nowrap [&>button]:h-6 [&>button]:px-1.5 [&>button]:text-xs"
      role="group"
      aria-label={label}
      title={label}
    >
      {options.map(([key, text]) => (
        <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function ScopeTitle({
  series,
  compared,
  solo,
  onSolo,
  onToggle,
  onClear,
}: Pick<Props, 'series' | 'compared' | 'solo' | 'onSolo' | 'onToggle' | 'onClear'>) {
  const item = series[0]
  const single = series.length === 1
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
      <h2 className="shrink-0 text-sm font-semibold">
        {single ? '单序列同步趋势' : compared.length ? '对比同步趋势' : '筛选范围同步趋势'}
      </h2>
      {single ? (
        <>
          <MiddleTruncate text={item.model} className="max-w-64 font-medium sm:max-w-80" />
          <MiddleTruncate
            text={item.backendId}
            className="max-w-52 font-mono text-muted-foreground sm:max-w-64"
          />
          {isSparseSeries(item) && (
            <span className="tag">稀疏 · {item.totals.activeBuckets} 个活跃桶</span>
          )}
          {solo && (
            <button className="text-link" onClick={() => onSolo(item)}>
              退出聚焦
            </button>
          )}
        </>
      ) : compared.length ? (
        <>
          {compared.map(({ item, color }) => (
            <button
              key={item.identity}
              className="tag max-w-44 hover:bg-muted"
              style={{ borderColor: color }}
              title={item.label}
              aria-label={`移除对比 ${item.label}`}
              onClick={() => onToggle(item)}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <MiddleTruncate text={compareShortLabel(item, compared)} />
              <X className="size-3 shrink-0" />
            </button>
          ))}
          <button className="text-link" onClick={onClear}>
            清除对比
          </button>
        </>
      ) : null}
    </div>
  )
}

function BandHeaders({
  data,
  layout,
  single,
  stream,
  onStream,
  scale,
  onScale,
  rateScale,
  onRateScale,
}: {
  data: ReturnType<typeof plotData>
  layout: ReturnType<typeof plotLayout>
  single: boolean
  stream: Stream
  onStream: (stream: Stream) => void
  scale: Scale
  onScale: (scale: Scale) => void
  rateScale: RateScale
  onRateScale: (scale: RateScale) => void
}) {
  const comparing = !!data.compared.length
  const narrow = layout.width < 420
  const row =
    'pointer-events-none absolute inset-x-3 flex h-7 items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground'
  const heading = 'shrink-0 font-semibold text-foreground'
  const streamSuffix = single || narrow ? '' : '均值'
  const showTrajectory = !comparing && !single && data.sustainedSpikes
  const peakInHeader = layout.width >= 600
  const compactLegend = showTrajectory && layout.width < (peakInHeader ? 680 : 460)
  const peak =
    data.peakIndex === null ? null : (
      <span className="shrink-0 rounded-full bg-destructive/5 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-destructive">
        桶均最高 {formatDuration(data.maximum)} ·{' '}
        {tickTime(data.scope[data.peakIndex].time, layout.dated)}
      </span>
    )
  return (
    <>
      <div className={row} style={{ top: layout.requests.top - 33 }}>
        <h3 className={heading}>请求量与失败</h3>
        {!layout.mobile && (
          <span>{comparing ? '按后端连线 · 缺桶断开 · 红点失败' : '蓝柱总量 · 红段/顶标失败'}</span>
        )}
        <span className="ml-auto shrink-0">峰值 {formatAxisCount(data.requestPeak)}/桶</span>
      </div>
      <div className={row} style={{ top: layout.rate.top - 31 }}>
        <h3 className={heading}>加权成功率</h3>
        {comparing && !narrow && (
          <span>{layout.mobile ? '虚线为范围加权值' : '灰色虚线为筛选范围加权成功率'}</span>
        )}
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-warning">
          <span className="w-3.5 border-t border-dashed border-warning" />
          {narrow ? '99%' : '99% 阈值'}
        </span>
        {data.canZoom && (
          <Segments<RateScale>
            label="成功率轴"
            value={rateScale}
            onChange={onRateScale}
            options={[
              ['auto', '聚焦'],
              ['full', '0–100%'],
            ]}
          />
        )}
      </div>
      <div className={row} style={{ top: layout.latency.top - 31 }}>
        <h3 className={heading}>{narrow ? 'TTFT' : '首字延迟 TTFT'}</h3>
        {comparing ? (
          <Segments<Stream>
            label="TTFT 类型"
            value={stream}
            options={[
              ['streaming', '流式'],
              ['nonStreaming', '非流式'],
            ]}
            onChange={onStream}
          />
        ) : (
          <div className={`flex items-center ${compactLegend ? 'gap-1 text-[11px]' : 'gap-2'}`}>
            <span className="flex items-center gap-1">
              <span className="w-3 border-t-2 border-[var(--viz-1)]" />
              流式{streamSuffix}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 border-t-2 border-dashed border-[var(--viz-2)]" />
              非流式{streamSuffix}
            </span>
            {showTrajectory && (
              <span
                className="pointer-events-auto flex items-center gap-1"
                title="各后端同一时间桶 TTFT 均值的最大值轨迹"
              >
                <span className="w-3 border-t-[1.5px] border-destructive/70" />
                {narrow ? '峰值' : '单桶最高'}
              </span>
            )}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {peakInHeader && peak}
          <Segments<Scale>
            label="TTFT 刻度"
            value={scale}
            onChange={onScale}
            options={[
              ['linear', '线性'],
              ['log', '对数'],
            ]}
          />
        </div>
      </div>
      {!peakInHeader && peak && <div className="flex justify-end px-3 pb-2">{peak}</div>}
    </>
  )
}

export function TelemetryStack(props: Props) {
  const { scope, series, compared, range, activeIndex, cursor, onCursor, onSummary, preview } =
    props
  const [scaleChoice, setScaleChoice] = useState<Scale | null>(null)
  const [rateScale, setRateScale] = useState<RateScale>('auto')
  const [stream, setStream] = useState<Stream>('streaming')
  const [width, setWidth] = useState(0)
  const viewport = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const dragStart = useRef<{ cursor: Cursor | null; index: number; moved: boolean } | null>(null)
  useLayoutEffect(() => {
    const element = viewport.current!
    const resize = () => setWidth(element.getBoundingClientRect().width)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const data = useMemo(
    () => plotData(scope, compared, stream, preview),
    [scope, compared, stream, preview]
  )
  const scale = scaleChoice ?? data.autoScale
  const layout = useMemo(
    () => plotLayout(width, data, range, scale, rateScale === 'full'),
    [width, data, range, scale, rateScale]
  )
  const single = series.length === 1
  const pinned = cursor?.pinned ?? false
  const { incident } = data
  const located = pinned && activeIndex === incident
  const last = scope.length - 1

  function select(index: number, lock: boolean, touch = false) {
    const time = scope[Math.max(0, Math.min(last, index))].time
    if (cursor?.time !== time || cursor.pinned !== lock || cursor.touch !== touch) {
      onCursor({ time, pinned: lock, touch })
    }
  }

  function keydown(event: KeyboardEvent<SVGSVGElement>) {
    switch (event.key) {
      case 'ArrowLeft':
        select(activeIndex === null ? last : activeIndex - 1, pinned)
        break
      case 'ArrowRight':
        select(activeIndex === null ? 0 : activeIndex + 1, pinned)
        break
      case 'Home':
        select(0, pinned)
        break
      case 'End':
        select(last, pinned)
        break
      case 'Enter':
        select(activeIndex ?? last, !pinned)
        break
      case 'Escape':
        onCursor(null)
        break
      default:
        return
    }
    event.preventDefault()
  }

  function pointerIndex(event: PointerEvent<SVGRectElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    return Math.round(((event.clientX - bounds.left) / bounds.width) * last)
  }

  return (
    <section className="panel min-w-0 text-xs tabular-nums" aria-label="同步趋势">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 max-[360px]:py-1">
        <ScopeTitle {...props} />
        {incident !== null && (
          <button
            className="text-link ml-auto shrink-0 py-1 whitespace-nowrap aria-pressed:text-muted-foreground"
            aria-pressed={located}
            onClick={() => {
              select(incident, true)
              svg.current?.focus({ preventScroll: true })
            }}
          >
            <span className="inline-block w-[4em] text-right">
              {located ? '已定位' : '定位异常'}
            </span>{' '}
            {tickTime(scope[incident].time, layout.dated)}
          </button>
        )}
      </header>
      <Readout
        scope={scope}
        range={range}
        compared={compared}
        single={single}
        index={activeIndex}
        width={width}
        pinned={pinned}
        stream={stream}
        onCancel={() => onCursor(null)}
        onSummary={onSummary}
      />
      <div ref={viewport} className="relative">
        <svg
          ref={svg}
          className="block w-full select-none rounded-b-xl focus-visible:outline-2 focus-visible:-outline-offset-2"
          height={layout.height}
          tabIndex={0}
          role="group"
          aria-label="同步三联历史趋势图"
          aria-keyshortcuts="ArrowLeft ArrowRight Home End Enter Escape"
          onKeyDown={keydown}
          onBlur={() => {
            if (!pinned) onCursor(null)
          }}
        >
          <desc>
            左右方向键逐桶查看，Home 和 End 跳至首尾，Enter 锁定，再按一次解锁，Esc 取消。
          </desc>
          <PlotBands data={data} layout={layout} single={single} />
          {activeIndex !== null && (
            <Crosshair data={data} layout={layout} single={single} index={activeIndex} />
          )}
          <rect
            x={layout.left}
            width={layout.plotW}
            y={layout.requests.top}
            height={layout.latency.bottom - layout.requests.top}
            fill="transparent"
            className="cursor-crosshair touch-pan-y"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return
              svg.current?.focus({ preventScroll: true })
              const idx = pointerIndex(event)
              dragStart.current = { cursor, index: idx, moved: false }
              event.currentTarget.setPointerCapture(event.pointerId)
              select(idx, true, event.pointerType === 'touch')
            }}
            onPointerMove={(event) => {
              if (!event.isPrimary) return
              const dragging = event.currentTarget.hasPointerCapture(event.pointerId)
              if (dragging || (!pinned && event.pointerType !== 'touch')) {
                const idx = pointerIndex(event)
                if (dragging && dragStart.current && idx !== dragStart.current.index) {
                  dragStart.current.moved = true
                }
                select(idx, dragging, event.pointerType === 'touch')
              }
            }}
            onPointerUp={(event) => {
              if (!event.isPrimary || !dragStart.current) return
              const start = dragStart.current
              dragStart.current = null
              if (
                !start.moved &&
                start.cursor?.pinned &&
                start.cursor.time === scope[start.index]?.time
              ) {
                onCursor(null)
              }
            }}
            onPointerCancel={() => {
              if (dragStart.current) onCursor(dragStart.current.cursor)
              dragStart.current = null
            }}
            onPointerLeave={() => {
              if (!pinned) onCursor(null)
            }}
          />
        </svg>
        <BandHeaders
          data={data}
          layout={layout}
          single={single}
          stream={stream}
          onStream={setStream}
          scale={scale}
          onScale={setScaleChoice}
          rateScale={rateScale}
          onRateScale={setRateScale}
        />
        {!layout.mobile && activeIndex !== null && !pinned && !cursor?.touch && (
          <BucketTooltip
            scope={scope}
            index={activeIndex}
            range={range}
            compared={compared}
            single={single}
            width={width}
            x={layout.xAt(activeIndex)}
          />
        )}
      </div>
      {pinned && activeIndex !== null && (
        <LockedDetail
          key={scope[activeIndex].time}
          scope={scope}
          index={activeIndex}
          range={range}
          compared={compared}
          single={single}
          solo={props.solo}
          onCancel={() => onCursor(null)}
          onSolo={props.onSolo}
          onToggle={props.onToggle}
        />
      )}
    </section>
  )
}
