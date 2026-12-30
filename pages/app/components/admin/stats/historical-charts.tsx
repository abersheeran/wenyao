import { useMemo } from 'react'
import { Area, ComposedChart, CartesianGrid, XAxis, YAxis, Line } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../../ui/chart'
import { bucketTime, duration, percent, tickTime, type Series } from './series'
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

export function HistoricalCharts({ series, range }: { series: Series[]; range: StatsRangeConfig }) {
  const config = useMemo(
    () => Object.fromEntries(series.map((item) => [item.key, { label: item.label }])),
    [series]
  )
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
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
          <section key={key} className="panel p-4 sm:p-5" aria-label={title}>
            <h3 className="mb-4 font-semibold">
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
