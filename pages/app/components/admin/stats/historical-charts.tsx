import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Area, ComposedChart, CartesianGrid, XAxis, YAxis, Line } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../../ui/chart'
import { MiddleTruncate } from '../common'
import { SeriesMark } from './summary'
import {
  isAnomaly,
  prioritySeries,
  bucketTime,
  compactRequests,
  duration,
  percent,
  rateTone,
  tickTime,
  type Series,
} from './series'
import type { StatsRangeConfig } from './time-ranges'

const charts = [
  {
    key: 'requests',
    title: '请求量',
    unit: '次',
    format: (n: number) => `${n.toLocaleString()} 次`,
  },
  { key: 'rate', title: '成功率', unit: '%', format: percent },
  { key: 'streaming', title: '流式 TTFT', unit: 'ms', format: duration },
  { key: 'nonStreaming', title: '非流式 TTFT', unit: 'ms', format: duration },
] as const

export function HistoricalCharts({
  series: selected,
  range,
  solo,
  onSolo,
  onSummary,
}: {
  series: Series[]
  range: StatsRangeConfig
  solo: boolean
  onSolo: (item: Series) => void
  onSummary: () => void
}) {
  const [chartFocus, setChartFocus] = useState<'focus' | 'anomalies' | 'all'>('focus')
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false)
  const anomalies = selected.filter(isAnomaly)
  const mode = chartFocus === 'anomalies' && !anomalies.length ? 'focus' : chartFocus
  const chartSeries =
    selected.length <= 6 || mode === 'all'
      ? selected
      : mode === 'anomalies'
        ? anomalies
        : prioritySeries(selected)
  const subset = chartSeries.length < selected.length
  return (
    <div className="space-y-1.5">
      <div className="space-y-0.5 px-1">
        {selected.length > 6 && (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:gap-x-3">
            <p className="text-[13px]">
              {subset ? (
                <>
                  图表对比{mode === 'anomalies' ? '低于 99%' : '重点'} {chartSeries.length} /{' '}
                  {selected.length} 条
                  <span className="text-muted-foreground">
                    （KPI 为全部 {selected.length} 条汇总）
                  </span>
                </>
              ) : (
                `图表与 KPI 均为全部 ${selected.length} 条序列`
              )}
            </p>
            <div
              role="group"
              className="segments sm:ml-auto max-sm:[&>button]:px-1.5 [&>button]:sm:h-7"
              aria-label="图表对比范围"
            >
              <button
                type="button"
                aria-pressed={mode === 'focus'}
                title="优先展示成功率低于 99% 中最低的 3 条，其余按请求量补足至 6 条"
                onClick={() => setChartFocus('focus')}
              >
                重点 6 条
              </button>
              <button
                type="button"
                aria-pressed={mode === 'anomalies'}
                title="仅在图表中对比成功率低于 99% 的序列（含 95%–99% 关注与 <95% 异常）；上方 KPI 仍为当前筛选全部汇总"
                disabled={!anomalies.length}
                onClick={() => setChartFocus('anomalies')}
              >
                低于 99% ({anomalies.length})
              </button>
              <button
                type="button"
                aria-pressed={mode === 'all'}
                onClick={() => setChartFocus('all')}
              >
                全部 {selected.length} 条
              </button>
            </div>
            <button
              type="button"
              className="text-link min-h-8 py-1 text-[13px]"
              onClick={onSummary}
            >
              查看<span className="hidden sm:inline">全部</span>明细
            </button>
          </div>
        )}
        <button
          type="button"
          aria-expanded={mobileLegendOpen}
          aria-controls="stats-chart-legend"
          className="flex min-h-9 w-full items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-left text-xs hover:bg-muted/60 sm:hidden"
          onClick={() => setMobileLegendOpen((open) => !open)}
        >
          <span className="flex gap-0.5" aria-hidden="true">
            {chartSeries.slice(0, 6).map((item) => (
              <span
                key={item.identity}
                className="size-2 rounded-full"
                style={{ backgroundColor: item.color }}
              />
            ))}
          </span>
          {solo
            ? `已聚焦 1 条 · ${mobileLegendOpen ? '收起' : '展开'}图例`
            : `图例与聚焦（${chartSeries.length} 条）`}
          <ChevronDown
            className={`ml-auto size-4 shrink-0 text-muted-foreground transition-transform ${mobileLegendOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <div
          id="stats-chart-legend"
          role="group"
          aria-label="图例"
          className={`${mobileLegendOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 gap-x-2 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3 ${chartSeries.length > 6 ? 'max-h-44 overflow-y-auto overscroll-contain rounded-lg border bg-card/60 p-1' : ''}`}
        >
          {chartSeries.map((item) => {
            const hint = `${item.label} · ${solo ? '点击退出聚焦' : '点击聚焦此条'}`
            return (
              <button
                type="button"
                key={item.identity}
                aria-pressed={solo}
                onClick={() => onSolo(item)}
                title={hint}
                className="flex min-w-0 flex-col rounded-md px-1.5 py-1 text-left hover:bg-muted aria-pressed:bg-muted"
              >
                <span className="flex w-full min-w-0 items-center gap-1.5 text-xs">
                  <SeriesMark item={item} />
                  <MiddleTruncate text={item.model} title={hint} className="flex-1 font-medium" />
                  <span
                    className={`shrink-0 tabular-nums ${rateTone(item.totals.rate)} ${isAnomaly(item) ? 'font-medium' : ''}`}
                  >
                    {percent(item.totals.rate)}
                  </span>
                </span>
                <span className="flex w-full min-w-0 items-center gap-1.5 pl-6.5 text-[11px] leading-4 text-muted-foreground">
                  <MiddleTruncate text={item.backendId} title={hint} className="flex-1 font-mono" />
                  <span className="shrink-0 tabular-nums">
                    {compactRequests(item.totals.requests)}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <ChartGrid series={chartSeries} range={range} />
    </div>
  )
}

function ChartGrid({ series, range }: { series: Series[]; range: StatsRangeConfig }) {
  const config = useMemo(
    () => Object.fromEntries(series.map((item) => [item.key, { label: item.label }])),
    [series]
  )
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {charts.map(({ key, title, unit, format }) => {
        const rows = series[0].buckets.map(({ time }, i) => ({
          time,
          ...Object.fromEntries(series.map((item) => [item.key, item.buckets[i][key]])),
        }))
        const hasSamples = series.some((item) =>
          item.buckets.some((bucket) => bucket[key] !== null)
        )
        const dated = range.tickFormat === 'dateTime'
        return (
          <section key={key} className="panel p-3 sm:p-4" aria-label={title}>
            <h3 className="mb-2 font-semibold">
              {title} <span className="hint ml-1 font-normal">/ {unit}</span>
            </h3>
            {hasSamples ? (
              <ChartContainer config={config} className="h-60 w-full sm:h-68">
                <ComposedChart
                  data={rows}
                  margin={{ top: 8, left: 0, right: 8, bottom: 0 }}
                  accessibilityLayer
                >
                  <CartesianGrid stroke="var(--viz-grid)" strokeWidth={1} vertical={false} />
                  <XAxis
                    dataKey="time"
                    axisLine={{ stroke: 'var(--viz-axis)' }}
                    tickLine={false}
                    tickMargin={10}
                    minTickGap={dated ? 26 : 18}
                    tickFormatter={(time) => tickTime(Number(time), dated)}
                  />
                  <YAxis
                    width={46}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={key !== 'requests'}
                    domain={key === 'rate' ? [0, 100] : [0, 'auto']}
                    tickFormatter={(n) =>
                      key === 'rate'
                        ? `${n}%`
                        : Number(n).toLocaleString('zh-CN', { notation: 'compact' })
                    }
                  />
                  <ChartTooltip
                    cursor={{ stroke: 'var(--viz-axis)', strokeWidth: 1 }}
                    isAnimationActive={false}
                    content={
                      <ChartTooltipContent
                        labelFormatter={(time) => bucketTime(Number(time), range)}
                        valueFormatter={format}
                      />
                    }
                  />
                  {series.map((item) => {
                    const line = {
                      dataKey: item.key,
                      name: item.label,
                      stroke: item.color,
                      strokeWidth: 2,
                      strokeDasharray: item.dash,
                      strokeLinecap: 'round' as const,
                      strokeLinejoin: 'round' as const,
                      isAnimationActive: false,
                      activeDot: { r: 4, stroke: 'var(--card)', fill: item.color },
                    }
                    const single =
                      item.buckets.filter((bucket) => bucket[key] !== null).length === 1
                    return key === 'requests' ? (
                      <Area
                        key={item.identity}
                        {...line}
                        stackId="requests"
                        type="linear"
                        fill={item.color}
                        fillOpacity={0.18}
                        dot={false}
                      />
                    ) : (
                      <Line
                        key={item.identity}
                        {...line}
                        type="linear"
                        connectNulls
                        dot={single ? { r: 3, fill: item.color } : false}
                      />
                    )
                  })}
                </ComposedChart>
              </ChartContainer>
            ) : (
              <p className="grid h-60 place-items-center text-muted-foreground sm:h-68">
                本时段没有有效样本
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}
