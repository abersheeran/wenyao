import { useCallback, useMemo, useState } from 'react'
import { Download, RefreshCw, TriangleAlert } from 'lucide-react'
import type { AdminApi } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Button } from '../../ui/button'
import { CopyButton } from '../../ui/secret'
import { dateTime, LoadState, MiddleTruncate, PageHeader, SearchBox } from '../common'
import { useToast } from '../../ui/toast'
import {
  familyLabel,
  filterMetrics,
  parseMetrics,
  type MetricLine,
  type Sample,
} from './prometheus'
import { MetricTables } from './metric-tables'

function RawLine({ line }: { line: MetricLine }) {
  if (line.kind !== 'sample')
    return (
      <span className={line.kind === 'malformed' ? 'text-warning' : 'text-muted-foreground'}>
        {line.rawLine}
        {line.ending}
      </span>
    )
  const { rawLine, name, valueStart, value, valueKind } = line
  const nameEnd = rawLine.indexOf(name) + name.length
  return (
    <>
      <span className="font-medium">{rawLine.slice(0, nameEnd)}</span>
      <span className="text-info">{rawLine.slice(nameEnd, valueStart)}</span>
      <span
        className={
          valueKind === 'number' ? 'font-semibold text-success' : 'font-semibold text-warning'
        }
      >
        {value}
      </span>
      {rawLine.slice(valueStart + value.length)}
      {line.ending}
    </>
  )
}

export function MetricsPanel({ api }: { api: AdminApi }) {
  const [rawView, setRawView] = useState(false)
  const [nonZeroOnly, setNonZeroOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [family, setFamily] = useState('')
  const toast = useToast()
  const resource = useResource(
    useCallback(async () => {
      const raw = await api.getPrometheusMetrics()
      return { ...parseMetrics(raw), updated: new Date() }
    }, [api])
  )
  const { loading, data, reload } = resource
  const keyword = query.trim().toLowerCase()
  const activeFamily = data?.families.has(family) ? family : ''
  const allSamples = useMemo(
    () => data?.lines.filter((line): line is Sample => line.kind === 'sample') ?? [],
    [data]
  )
  const result = useMemo(
    () => data && filterMetrics(data, activeFamily, keyword, nonZeroOnly),
    [data, activeFamily, keyword, nonZeroOnly]
  )
  const output = result?.output ?? ''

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
    <div className="space-y-3">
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
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="segments" role="group" aria-label="指标视图">
            <button aria-pressed={!rawView} onClick={() => setRawView(false)}>
              结构化对比
            </button>
            <button aria-pressed={rawView} onClick={() => setRawView(true)}>
              Prometheus 原文
            </button>
          </div>
          <div className="min-w-0 flex-1 basis-64">
            <SearchBox
              placeholder="搜索指标名、model、backend_id 或标签"
              value={query}
              onChange={setQuery}
            />
          </div>
          <Button
            variant="outline"
            aria-pressed={nonZeroOnly}
            className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => setNonZeroOnly(!nonZeroOnly)}
          >
            仅看非零
          </Button>
          <span className="hint rounded-md bg-muted/50 px-2 py-1 tabular-nums" aria-live="polite">
            显示 {result?.samples.length ?? 0} / {data?.total ?? 0} 条样本 ·
            复制与下载仅包含当前结果
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 px-3 pb-3" role="group" aria-label="指标族">
          <button className="chip" aria-pressed={!activeFamily} onClick={() => setFamily('')}>
            全部 · {data?.total ?? 0}
          </button>
          {data &&
            [...data.families.values()].map(({ name, help, type, count }) => {
              const title = [
                name,
                type && `# TYPE ${name} ${type}`,
                help && `# HELP ${name} ${help}`,
              ]
                .filter(Boolean)
                .join('\n')
              return (
                <button
                  key={name}
                  className="chip max-w-full sm:max-w-60"
                  title={title}
                  aria-pressed={activeFamily === name}
                  onClick={() => setFamily(name)}
                >
                  <MiddleTruncate text={familyLabel(name)} title={title} />
                  <span className="shrink-0 tabular-nums">· {count}</span>
                </button>
              )
            })}
        </div>
        {result && (result.malformed > 0 || result.special > 0) && (
          <div
            role="alert"
            className="flex items-start gap-2 border-t border-warning/25 bg-warning/5 px-4 py-2 text-[13px] text-warning"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              当前结果含{' '}
              {[
                result.special > 0 && `${result.special} 条特殊或无效数值`,
                result.malformed > 0 && `${result.malformed} 行格式异常`,
              ]
                .filter(Boolean)
                .join('、')}
              ，均不参与计算。
              {result.malformed > 0 && !rawView && (
                <button type="button" className="ml-1 underline" onClick={() => setRawView(true)}>
                  查看原文
                </button>
              )}
            </span>
          </div>
        )}
        {result &&
          (rawView && output ? (
            <pre
              tabIndex={0}
              aria-label="Prometheus 指标文本"
              className="max-h-[65dvh] overflow-y-auto border-t p-4 font-mono text-[13px] leading-6 whitespace-pre-wrap wrap-anywhere"
            >
              <code>
                {result.lines.map((line) => (
                  <RawLine key={line.index} line={line} />
                ))}
              </code>
            </pre>
          ) : result.samples.length ? (
            <MetricTables samples={result.samples} allSamples={allSamples} family={activeFamily} />
          ) : (
            <p className="border-t p-8 text-center text-muted-foreground">
              {keyword || activeFamily || nonZeroOnly
                ? '没有匹配的指标'
                : '当前暂无可对比的指标样本'}
            </p>
          ))}
      </section>
    </div>
  )
}
