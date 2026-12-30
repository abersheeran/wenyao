import { useCallback, useMemo, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import type { AdminApi } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Button } from '../../ui/button'
import { CopyButton } from '../../ui/secret'
import { dateTime, LoadState, PageHeader, SearchBox } from '../common'
import { useToast } from '../../ui/toast'

function parseMetrics(text: string) {
  const families = new Set<string>()
  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    const type = line.match(/^#\s+TYPE\s+(\S+)/)
    if (type) families.add(type[1])
  }
  const rows = lines.map((line) => {
    const comment = line.match(/^#\s+(?:HELP|TYPE)\s+(\S+)/)
    const sample = line.match(/^([a-zA-Z_:][\w:]*)(\{.*\})?(\s+\S+)(.*)$/)
    const name = comment?.[1] ?? sample?.[1] ?? ''
    // Histogram samples share one family with their HELP and TYPE comments.
    const base = name.replace(/_(?:bucket|count|sum|created|total)$/, '')
    const family = families.has(name) || !families.has(base) ? name : base
    return { line, family, sample, comment }
  })
  return { families: [...families], rows }
}

type MetricRow = ReturnType<typeof parseMetrics>['rows'][number]

function filterMetrics(rows: MetricRow[], family: string, keyword: string) {
  if (!family && !keyword) return rows
  const matches = (row: MetricRow) =>
    (!family || row.family === family) && (!keyword || row.line.toLowerCase().includes(keyword))
  const selected = new Set(
    rows.filter((row) => row.sample && matches(row)).map((row) => row.family)
  )
  return rows.filter((row) =>
    row.sample
      ? matches(row)
      : row.comment &&
        (selected.has(row.family) ||
          ((!family || row.family === family) && row.family.toLowerCase().includes(keyword)))
  )
}

function MetricLine({ row }: { row: MetricRow }) {
  if (!row.sample) return <span className="text-muted-foreground">{row.line}</span>
  const [, name, labels, value, rest] = row.sample
  return (
    <>
      <span className="font-medium text-foreground">{name}</span>
      <span className="text-info">{labels}</span>
      <span className="font-semibold text-success">{value}</span>
      {rest}
    </>
  )
}

export function MetricsPanel({ api }: { api: AdminApi }) {
  const [query, setQuery] = useState('')
  const [family, setFamily] = useState('')
  const toast = useToast()
  const resource = useResource(
    useCallback(async () => {
      const raw = await api.getPrometheusMetrics()
      return { ...parseMetrics(raw), raw, updated: new Date() }
    }, [api])
  )
  const { loading, data, reload } = resource
  const keyword = query.trim().toLowerCase()
  const activeFamily = data?.families.includes(family) ? family : ''
  const rows = useMemo(
    () => filterMetrics(data?.rows ?? [], activeFamily, keyword),
    [data, activeFamily, keyword]
  )
  const output =
    !keyword && !activeFamily
      ? (data?.raw ?? '')
      : rows.length
        ? rows.map((r) => r.line).join('\n') + '\n'
        : ''

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([output], { type: 'text/plain;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'wenyao-metrics.prom'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast('info', '已开始下载 .prom 文件')
    } catch {
      toast('error', '下载失败，请检查浏览器设置。')
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prometheus Metrics"
        subtitle={data ? `最近刷新于 ${dateTime(data.updated)}` : 'Prometheus 指标快照'}
      >
        <CopyButton label="复制" value={output} showLabel />
        <Button size="sm" variant="outline" disabled={!output} onClick={download}>
          <Download />
          下载 .prom
        </Button>
        <Button size="sm" variant="outline" disabled={loading} onClick={reload}>
          <RefreshCw className={loading ? 'animate-spin' : ''} />
          刷新
        </Button>
      </PageHeader>
      <LoadState {...resource} />
      <section className="panel overflow-hidden">
        <div className="space-y-3 border-b p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchBox
              placeholder="搜索指标名、model、backend_id"
              value={query}
              onChange={setQuery}
            />
            <span className="hint">
              {rows.filter((row) => row.sample).length} 条样本 · 复制与下载仅包含当前结果
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="指标族">
            <button className="chip" aria-pressed={!activeFamily} onClick={() => setFamily('')}>
              全部
            </button>
            {data?.families.map((name) => (
              <button
                key={name}
                className="chip font-mono"
                aria-pressed={activeFamily === name}
                onClick={() => setFamily(name)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {data &&
          (output.trim() ? (
            <pre
              tabIndex={0}
              aria-label="Prometheus 指标文本"
              className="max-h-[65dvh] overflow-auto p-4 font-mono text-xs leading-6 sm:text-[13px]"
            >
              <code>
                {rows.map((row, index) => (
                  <span key={index}>
                    <MetricLine row={row} />
                    {index < rows.length - 1 && '\n'}
                  </span>
                ))}
              </code>
            </pre>
          ) : (
            <p className="p-8 text-center text-muted-foreground">
              {keyword || activeFamily ? '没有匹配的指标' : '当前暂无 Prometheus 指标数据'}
            </p>
          ))}
      </section>
    </div>
  )
}
