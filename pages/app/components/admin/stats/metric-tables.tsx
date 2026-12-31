import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown, ChevronDown } from 'lucide-react'
import { MiddleTruncate } from '../common'
import {
  compareMetrics,
  extraLabelsNote,
  familyLabel,
  reading,
  zeroRequestPairs,
  type Comparison,
  type Reading,
  type Sample,
} from './prometheus'

function Value({ cell, danger }: { cell: Reading; danger?: boolean }) {
  return (
    <span
      title={cell.title}
      className={
        danger ? 'font-medium text-destructive' : cell.muted ? 'text-muted-foreground' : ''
      }
    >
      {cell.warning ? (
        <span className="tag border-warning/20 bg-warning/10 text-warning">{cell.text}</span>
      ) : cell.shared ? (
        <span className="tag">{cell.text}</span>
      ) : (
        cell.text
      )}
      {cell.note && <span className="hint block">{cell.note}</span>}
    </span>
  )
}

type Column<T> = {
  label: string
  title?: string
  width?: string
  sort: (item: T) => string | number | null
  render: (item: T) => ReactNode
}

function ExpandableTable<T>({
  caption,
  columns,
  items,
  identify,
  samples,
}: {
  caption: string
  columns: Column<T>[]
  items: T[]
  identify: (item: T) => string
  samples: (item: T) => Sample[]
}) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [sort, setSort] = useState({ label: '', ascending: true })
  const column = columns.find((col) => col.label === sort.label)
  const sorted = column
    ? [...items].sort((a, b) => {
        const x = column.sort(a),
          y = column.sort(b)
        if (x === null || y === null) return Number(x === null) - Number(y === null)
        const delta =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y))
        return sort.ascending ? delta : -delta
      })
    : items
  return (
    <table className="w-full table-fixed text-left text-[13px] tabular-nums max-md:block">
      <caption className="border-t px-4 py-2 text-left text-sm font-medium wrap-anywhere max-md:block">
        {caption}
      </caption>
      <thead className="bg-muted/55 text-xs text-muted-foreground max-md:block">
        <tr className="max-md:flex max-md:flex-wrap max-md:gap-1 max-md:p-2">
          {columns.map((col) => {
            const current = col === column
            const Icon = current ? (sort.ascending ? ArrowUp : ArrowDown) : ChevronsUpDown
            return (
              <th
                key={col.label}
                title={col.title}
                scope="col"
                aria-sort={current ? (sort.ascending ? 'ascending' : 'descending') : 'none'}
                className={`px-2 font-medium md:first:pl-4 ${col.width ?? ''}`}
              >
                <button
                  type="button"
                  title={col.title}
                  className={`flex items-center gap-1 py-1.5 hover:text-foreground ${current ? 'text-foreground' : ''}`}
                  onClick={() =>
                    setSort({
                      label: col.label,
                      ascending: current ? !sort.ascending : typeof col.sort(items[0]) === 'string',
                    })
                  }
                >
                  {col.label}
                  <Icon className="size-3 shrink-0" />
                </button>
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody className="max-md:block">
        {sorted.map((item) => {
          const id = identify(item)
          const open = expanded === id
          return (
            <Fragment key={id}>
              <tr
                onClick={() => setExpanded(open ? null : id)}
                className="cursor-pointer border-t hover:bg-muted/35 max-md:grid max-md:grid-cols-2 max-md:p-2"
              >
                <th
                  scope="row"
                  className="col-span-2 min-w-0 px-2 py-2 text-left font-medium md:pl-4"
                >
                  <button
                    type="button"
                    className="flex w-full items-center gap-1.5 text-left"
                    aria-expanded={open}
                    title="查看原始样本"
                  >
                    <ChevronDown className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
                    {columns[0].render(item)}
                  </button>
                </th>
                {columns.slice(1).map((col) => (
                  <td key={col.label} className="min-w-0 px-2 py-1.5 wrap-anywhere">
                    <span className="hint block md:hidden">{col.label}</span>
                    {col.render(item)}
                  </td>
                ))}
              </tr>
              {open && (
                <tr className="max-md:block">
                  <td colSpan={columns.length} className="max-md:block">
                    <pre
                      tabIndex={0}
                      className="max-h-64 overflow-y-auto border-t bg-muted/40 px-4 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"
                    >
                      {samples(item)
                        .map((line) => line.rawLine + line.ending)
                        .join('')}
                    </pre>
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

function ComparisonTable({ items }: { items: Comparison[] }) {
  function metric(
    key: keyof Comparison['cells'],
    label: string,
    title?: string
  ): Column<Comparison> {
    return {
      label,
      title,
      sort: (item) => item.cells[key].number,
      render: (item) => {
        const cell = item.cells[key]
        const danger =
          cell.number !== null &&
          ((key === 'failure' && cell.number > 0) || (key === 'rate' && cell.number < 0.99))
        return <Value cell={cell} danger={danger} />
      },
    }
  }
  const columns: Column<Comparison>[] = [
    {
      label: '模型 / Backend',
      width: 'md:w-[27%]',
      sort: (item) => item.id,
      render: (item) => (
        <span className="flex min-w-0 flex-col">
          <MiddleTruncate text={item.model} />
          <MiddleTruncate text={item.backend} className="font-mono text-xs text-muted-foreground" />
        </span>
      ),
    },
    metric('success', '成功'),
    metric('failure', '失败'),
    metric(
      'rate',
      '成功率',
      '零请求时 Prometheus 默认输出 1，结构化视图对确认无请求的模型+后端显示「无请求」'
    ),
    metric('streaming', '流式 TTFT'),
    metric('nonStreaming', '非流式 TTFT'),
    metric(
      'active',
      '后端并发',
      'llm_proxy_active_requests 仅按 backend_id 统计，不含 model 维度；多模型复用同一 backend_id 时为共享总并发'
    ),
  ]
  if (items.some((item) => item.cells.duration.text !== '-'))
    columns.push(metric('duration', '耗时计数'))
  return (
    <ExpandableTable
      caption="后端对比 · 后端并发按 backend_id 统计（多模型复用同一 backend_id 时为共享总并发，勿按模型叠加） · 点击行查看原始样本"
      items={items}
      columns={columns}
      identify={(item) => item.id}
      samples={(item) => item.lines}
    />
  )
}

function SampleTable({
  items,
  family,
  zeroRequests,
}: {
  items: Sample[]
  family: string
  zeroRequests: ReadonlySet<string>
}) {
  const extraLabels = (item: Sample) => extraLabelsNote(item, ['model', 'backend_id'])
  const columns: Column<Sample>[] = [
    {
      label: '指标',
      width: 'md:w-[22%]',
      sort: (item) => item.name,
      render: (item) => {
        const suffix = item.name.slice(item.family.length)
        const label = family && suffix ? suffix : familyLabel(item.family) + suffix
        return <MiddleTruncate text={label} title={item.name} />
      },
    },
    ...['model', 'backend_id'].map((key) => ({
      label: key,
      sort: (item: Sample) => item.labels[key] ?? null,
      render: (item: Sample) => (
        <MiddleTruncate
          text={item.labels[key] ?? '-'}
          className={key === 'backend_id' ? 'font-mono' : ''}
        />
      ),
    })),
    {
      label: '其他标签',
      width: 'md:w-[24%]',
      sort: extraLabels,
      render: (item) => (
        <MiddleTruncate text={extraLabels(item) || '-'} className="font-mono text-xs" />
      ),
    },
    {
      label: '数值',
      sort: (item) => reading(item, zeroRequests).number,
      render: (item) => {
        const cell = reading(item, zeroRequests)
        return (
          <span title={cell.title ? undefined : item.value}>
            <Value cell={cell} />
          </span>
        )
      },
    },
  ]
  if (items.some((item) => item.timestamp !== undefined)) {
    columns.push({
      label: '时间戳',
      sort: (item) => item.timestamp ?? null,
      render: (item) => item.timestamp ?? '-',
    })
  }
  return (
    <ExpandableTable
      caption={family || '其他指标样本'}
      items={items}
      columns={columns}
      identify={(item) => String(item.index)}
      samples={(item) => [item]}
    />
  )
}

export function MetricTables({
  samples,
  allSamples,
  family,
}: {
  samples: Sample[]
  allSamples: Sample[]
  family: string
}) {
  const zeroRequests = useMemo(() => zeroRequestPairs(allSamples), [allSamples])
  const { comparisons, other } = useMemo(
    () => (family ? { comparisons: [], other: samples } : compareMetrics(samples, allSamples)),
    [family, samples, allSamples]
  )
  return (
    <>
      {!!comparisons.length && <ComparisonTable items={comparisons} />}
      {!!other.length && (
        <SampleTable key={family} items={other} family={family} zeroRequests={zeroRequests} />
      )}
    </>
  )
}
