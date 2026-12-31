import { Fragment, useState } from 'react'
import { ChevronDown, CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { MiddleTruncate } from '../common'
import { bucketTime, duration, percent, summarize, type Series } from './series'
import type { StatsRangeConfig } from './time-ranges'

export function SeriesMark({ item }: { item: Series }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5 shrink-0">
      <line
        x1="2"
        x2="18"
        y1="4"
        y2="4"
        strokeWidth="3"
        strokeLinecap="round"
        stroke={item.color}
        strokeDasharray={item.dash}
      />
    </svg>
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
  onAnomalies,
}: {
  series: Series[]
  anomalyCount: number
  onAnomalies: () => void
}) {
  const totals = summarize(series)
  const cards = [
    [
      '总请求量',
      totals.requests.toLocaleString(),
      `成功 ${totals.success.toLocaleString()} · 失败 ${totals.failed.toLocaleString()}`,
    ],
    [
      '加权成功率',
      percent(totals.rate),
      <div key="status" className="flex flex-wrap items-center gap-x-2">
        <Health rate={totals.rate} />
        {anomalyCount > 0 &&
          (anomalyCount < series.length ? (
            <button
              className="text-link"
              title="筛选成功率低于 99% 的序列（含 95%–99% 关注与 <95% 异常），并更新上方 KPI 汇总范围"
              onClick={onAnomalies}
            >
              {anomalyCount} 条 &lt;99% · 筛选
            </button>
          ) : (
            series.length > 1 && <span>全部 {anomalyCount} 条 &lt;99%</span>
          ))}
      </div>,
    ],
    ['平均流式 TTFT', duration(totals.streaming), `${totals.streamingCount} 个有效时间桶`],
    ['平均非流式 TTFT', duration(totals.nonStreaming), `${totals.nonStreamingCount} 个有效时间桶`],
  ] as const
  return (
    <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4 lg:gap-4">
      {cards.map(([title, value, note]) => (
        <div
          key={title}
          className="panel p-2.5 sm:p-4 xl:grid xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center xl:gap-x-2"
        >
          <dt className="text-xs font-medium text-muted-foreground sm:text-sm">{title}</dt>
          <dd className="mt-0.5 wrap-anywhere text-lg font-semibold tracking-tight sm:mt-1 sm:text-2xl xl:col-span-2 xl:row-start-2">
            {value}
          </dd>
          <dd className="hint mt-0.5 flex min-h-5 items-center sm:mt-1 xl:mt-0 xl:justify-end xl:text-right">
            {note}
          </dd>
        </div>
      ))}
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
                b.requests,
                b.success,
                b.failed,
                percent(b.rate),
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
              <div className="flex flex-wrap items-center gap-1">
                {percent(totals.rate)}
                <Health rate={totals.rate} />
              </div>,
              <div>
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
