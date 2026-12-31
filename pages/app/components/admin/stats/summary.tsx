import { Fragment, useState } from 'react'
import { ChevronDown, CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { MiddleTruncate } from '../common'
import {
  bucketStatus,
  bucketTime,
  duration,
  exactPercent,
  formatDuration,
  hasLatencySpike,
  percent,
  summarize,
  TTFT_SPIKE_MS,
  type Series,
} from './series'
import type { StatsRangeConfig } from './time-ranges'

export function SeriesMark({ item }: { item: Series }) {
  const { rate } = item.totals
  const [label, color] = hasLatencySpike(item)
    ? ['延迟尖峰', 'bg-destructive']
    : rate === null
      ? ['无请求', 'bg-muted-foreground']
      : rate < 95
        ? ['异常', 'bg-destructive']
        : rate < 99
          ? ['关注', 'bg-warning']
          : ['正常', 'bg-success']
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`size-2 shrink-0 rounded-full ${color}`}
    />
  )
}

function Health({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="hint">无请求</span>
  const [Icon, label, color] =
    rate >= 99
      ? ([CircleCheck, '正常', 'text-success'] as const)
      : rate >= 95
        ? ([CircleAlert, '关注', 'text-warning'] as const)
        : ([CircleX, '异常', 'text-destructive'] as const)
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${color}`}>
      <Icon className="size-3.5" />
      {label}
    </span>
  )
}

export function Overview({
  series,
  anomalyCount,
  spikeCount,
  onAnomalies,
  onSpikes,
}: {
  series: Series[]
  anomalyCount: number
  spikeCount: number
  onAnomalies: () => void
  onSpikes: () => void
}) {
  const totals = summarize(series)
  const requests = totals.requests.toLocaleString('zh-CN')
  const cell =
    'min-w-0 border-border/70 px-2.5 py-1.5 sm:px-4 sm:py-2 max-lg:odd:border-r max-lg:nth-[-n+2]:border-b lg:not-last:border-r'
  const value =
    'flex flex-wrap items-center gap-x-1 text-base font-semibold tracking-tight text-foreground max-[360px]:leading-5 sm:gap-x-2 sm:text-[22px]'
  const note = 'flex flex-wrap items-center gap-x-1 leading-4 max-sm:text-[11px] sm:gap-x-2'
  return (
    <dl className="panel grid grid-cols-2 text-xs tabular-nums text-muted-foreground lg:grid-cols-4">
      <div className={cell}>
        <dt>总请求量</dt>
        <dd className={value} title={`${requests} 次`}>
          {totals.requests >= 10000 ? `${(totals.requests / 10000).toFixed(2)} 万` : requests}
        </dd>
        <dd className={note}>
          <span>成功 {totals.success.toLocaleString('zh-CN')}</span>
          <span className={totals.failed > 0 ? 'text-destructive' : undefined}>
            失败 {totals.failed.toLocaleString('zh-CN')}
          </span>
        </dd>
      </div>
      <div className={cell}>
        <dt>加权成功率</dt>
        <dd className={value} title={exactPercent(totals.rate, totals.success, totals.requests)}>
          {totals.rate === null ? '无请求' : percent(totals.rate)}
          {totals.rate !== null && <Health rate={totals.rate} />}
        </dd>
        <dd className={note}>
          {anomalyCount > 0 &&
            (anomalyCount < series.length ? (
              <button className="text-link" onClick={onAnomalies}>
                {anomalyCount} 条 &lt;99% · 筛选
              </button>
            ) : (
              series.length > 1 && <span>全部 {anomalyCount} 条 &lt;99%</span>
            ))}
          {spikeCount > 0 &&
            (spikeCount < series.length ? (
              <button className="text-link" onClick={onSpikes}>
                {spikeCount} 条尖峰
              </button>
            ) : (
              <span className="text-destructive">{spikeCount} 条尖峰</span>
            ))}
        </dd>
      </div>
      {(['streaming', 'nonStreaming'] as const).map((key) => {
        const mean = totals[key]
        const peak = totals[`${key}Max`]
        return (
          <div className={cell} key={key}>
            <dt>{key === 'streaming' ? '流式' : '非流式'} TTFT</dt>
            <dd className={value} title={mean === null ? undefined : duration(mean)}>
              {formatDuration(mean)}
            </dd>
            <dd className={note}>
              <span className="hidden sm:inline">
                有效桶均值（{totals[`${key}Count`].toLocaleString('zh-CN')} 桶）
              </span>
              <span className="sm:hidden">
                {totals[`${key}Count`].toLocaleString('zh-CN')} 有效桶
              </span>
              <span
                className={
                  (peak ?? 0) >= TTFT_SPIKE_MS ? 'font-medium text-destructive' : undefined
                }
                title={
                  peak === null
                    ? undefined
                    : `各后端单个时间桶 TTFT 均值的最大值：${duration(peak)}`
                }
              >
                单桶均峰 {formatDuration(peak)}
              </span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

const bucketHeaders = [
  '时间（本地）',
  '总请求',
  '成功',
  '失败',
  '成功率',
  '流式 TTFT',
  '非流式 TTFT',
]

function BucketTable({ item, range }: { item: Series; range: StatsRangeConfig }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`${item.label} 时间桶明细`}
      className="max-h-80 overflow-auto rounded-lg border bg-card"
    >
      <table className="data-table text-[13px] tabular-nums max-md:block">
        <caption className="p-3 text-left font-medium wrap-anywhere max-md:block">
          {item.label} 各时间桶，按本地时间倒序
        </caption>
        <thead className="sticky top-0 bg-card max-md:sr-only">
          <tr>
            {bucketHeaders.map((label, i) => (
              <th key={label} className={i === 0 ? 'w-45' : ''}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {[...item.buckets].reverse().map((b) => (
            <tr key={b.time} className="max-md:grid max-md:grid-cols-2">
              {[
                bucketTime(b.time, range),
                bucketStatus(b) ?? b.requests,
                b.present ? b.success : '-',
                b.present ? b.failed : '-',
                <span title={exactPercent(b.rate, b.success, b.requests)}>{percent(b.rate)}</span>,
                duration(b.streaming),
                duration(b.nonStreaming),
              ].map((value, i) => (
                <td key={bucketHeaders[i]} className={i === 0 ? 'col-span-2' : ''}>
                  <span className="hint block md:hidden">{bucketHeaders[i]}</span>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const sortLabels = { requests: '请求量', rate: '成功率', failed: '失败数', streaming: '流式 TTFT' }
type SortKey = keyof typeof sortLabels

export function SummaryTable({
  series,
  range,
  onFocus,
}: {
  series: Series[]
  range: StatsRangeConfig
  onFocus: (item: Series) => void
}) {
  const [sort, setSort] = useState<SortKey>('requests')
  const [ascending, setAscending] = useState(false)
  const sorted = [...series].sort((a, b) => {
    const x = a.totals[sort],
      y = b.totals[sort]
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return ascending ? x - y : y - x
  })
  const [expanded, setExpanded] = useState<string | null>(null)
  const headers = [
    ['model/backendId', 'w-[32%]'],
    ['总请求', 'w-[9%]'],
    ['成功', 'w-[9%]'],
    ['失败', 'w-[8%]'],
    ['成功率', 'w-[12%]'],
    ['最低桶成功率', 'w-[12%]'],
    ['平均流式 TTFT', 'w-[9%]'],
    ['平均非流式 TTFT', 'w-[9%]'],
  ] as const
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <div className="segments" role="group" aria-label="汇总排序">
          {(Object.keys(sortLabels) as SortKey[]).map((key) => (
            <button
              key={key}
              aria-pressed={sort === key}
              onClick={() => {
                setAscending(key === sort ? !ascending : key === 'rate')
                setSort(key)
              }}
            >
              {sortLabels[key]}
              {key === sort && (ascending ? ' ↑' : ' ↓')}
            </button>
          ))}
        </div>
        <p className="hint">
          选择一行展开全部时间桶，按本地时间倒序排列。TTFT 分别取有效桶均值的平均值。
        </p>
      </div>
      <table className="w-full table-fixed text-left text-sm tabular-nums max-lg:block">
        <caption className="sr-only">所选后端汇总数据</caption>
        <thead className="bg-muted/60 text-xs text-muted-foreground max-lg:sr-only">
          <tr>
            {headers.map(([label, width]) => (
              <th scope="col" key={label} className={`p-3 font-medium ${width}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-lg:block">
          {sorted.map((item) => {
            const totals = item.totals
            const open = expanded === item.identity
            const values = [
              totals.requests.toLocaleString(),
              totals.success.toLocaleString(),
              totals.failed.toLocaleString(),
              <div
                className="flex flex-wrap items-center gap-1"
                title={exactPercent(totals.rate, totals.success, totals.requests)}
              >
                {percent(totals.rate)}
                <Health rate={totals.rate} />
              </div>,
              <div
                title={exactPercent(
                  totals.worst?.rate,
                  totals.worst?.success,
                  totals.worst?.requests
                )}
              >
                {percent(totals.worst?.rate)}
                {totals.worst && <p className="hint">{bucketTime(totals.worst.time, range)}</p>}
              </div>,
              duration(totals.streaming),
              duration(totals.nonStreaming),
            ]
            return (
              <Fragment key={item.identity}>
                <tr
                  className="cursor-pointer border-t hover:bg-muted/40 max-lg:grid max-lg:grid-cols-2 max-lg:p-2"
                  onClick={() => setExpanded(open ? null : item.identity)}
                >
                  <th scope="row" className="col-span-2 min-w-0 px-3 py-2 text-left font-medium">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        aria-expanded={open}
                      >
                        <ChevronDown className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
                        <SeriesMark item={item} />
                        <span className="flex min-w-0 flex-col text-[13px]" title={item.label}>
                          <MiddleTruncate text={item.model} />
                          <MiddleTruncate
                            text={item.backendId}
                            className="font-mono text-xs text-muted-foreground"
                          />
                        </span>
                      </button>
                      <button
                        className="text-link shrink-0 py-1 text-[13px]"
                        onClick={(event) => {
                          event.stopPropagation()
                          onFocus(item)
                        }}
                      >
                        看图
                      </button>
                    </div>
                  </th>
                  {values.map((value, i) => (
                    <td key={headers[i + 1][0]} className="min-w-0 px-3 py-2 wrap-anywhere">
                      <span aria-hidden="true" className="hint block lg:hidden">
                        {headers[i + 1][0]}
                      </span>
                      {value}
                    </td>
                  ))}
                </tr>
                {open && (
                  <tr className="max-lg:block">
                    <td colSpan={8} className="bg-muted/30 p-3 max-lg:block">
                      <BucketTable item={item} range={range} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
