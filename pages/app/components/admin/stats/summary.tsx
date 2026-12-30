import { Fragment, useState } from 'react'
import { ChevronDown, CircleAlert, CircleCheck, CircleX } from 'lucide-react'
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

export function Overview({ series }: { series: Series[] }) {
  const totals = summarize(series)
  const cards = [
    [
      '总请求量',
      totals.requests.toLocaleString(),
      `成功 ${totals.success.toLocaleString()} · 失败 ${totals.failed.toLocaleString()}`,
    ],
    ['加权成功率', percent(totals.rate), <Health key="status" rate={totals.rate} />],
    ['平均流式 TTFT', duration(totals.streaming), `${totals.streamingCount} 个有效时间桶`],
    ['平均非流式 TTFT', duration(totals.nonStreaming), `${totals.nonStreamingCount} 个有效时间桶`],
  ] as const
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {cards.map(([title, value, note]) => (
        <div key={title} className="panel p-3 sm:p-5">
          <dt className="text-xs font-medium text-muted-foreground sm:text-sm">{title}</dt>
          <dd className="mt-2 break-all text-xl font-semibold tracking-tight sm:text-3xl">
            {value}
          </dd>
          <dd className="hint mt-2 flex min-h-5 items-center">{note}</dd>
        </div>
      ))}
    </dl>
  )
}

function BucketTable({ item, range }: { item: Series; range: StatsRangeConfig }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`${item.label} 时间桶明细`}
      className="max-h-80 overflow-auto rounded-lg border bg-card"
    >
      <table className="data-table min-w-[680px] text-xs tabular-nums">
        <caption className="sr-only">{item.label} 各时间桶，按本地时间倒序</caption>
        <thead className="sticky top-0 bg-card">
          <tr>
            <th className="w-45">时间（本地）</th>
            <th>总请求</th>
            <th>成功</th>
            <th>失败</th>
            <th>成功率</th>
            <th>流式 TTFT</th>
            <th>非流式 TTFT</th>
          </tr>
        </thead>
        <tbody>
          {[...item.buckets].reverse().map((b) => (
            <tr key={b.time}>
              <td>{bucketTime(b.time, range)}</td>
              <td>{b.requests}</td>
              <td>{b.success}</td>
              <td>{b.failed}</td>
              <td>{percent(b.rate)}</td>
              <td>{duration(b.streaming)}</td>
              <td>{duration(b.nonStreaming)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function SummaryTable({ series, range }: { series: Series[]; range: StatsRangeConfig }) {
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
      <p className="hint p-4">
        选择一行展开全部时间桶，按本地时间倒序排列。TTFT 分别取有效桶均值的平均值。
      </p>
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
          {series.map((item) => {
            const totals = summarize([item])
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
                  <th scope="row" className="col-span-2 px-3 py-3 text-left font-medium">
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 text-left wrap-anywhere"
                      aria-expanded={open}
                    >
                      <ChevronDown className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
                      <SeriesMark item={item} />
                      <span>{item.label}</span>
                    </button>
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
