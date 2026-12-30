import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ChartSpline, Check, RefreshCw, Table2 } from 'lucide-react'
import type { AdminApi } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Button } from '../../ui/button'
import { Switch } from '../../ui/switch'
import { LoadState, PageHeader } from '../common'
import { HistoricalCharts } from './historical-charts'
import { prepareSeries, tickTime } from './series'
import { Overview, SeriesMark, SummaryTable } from './summary'
import { TIME_RANGES, type StatsTimeRange } from './time-ranges'

const rangeKeys = Object.keys(TIME_RANGES) as StatsTimeRange[]

export function StatsPanel({ api }: { api: AdminApi }) {
  const [params, setParams] = useSearchParams()
  const [timeRange, setTimeRange] = useState<StatsTimeRange>('1h')
  const [auto, setAuto] = useState(false)
  const [summary, setSummary] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const resource = useResource(
    useCallback(async () => {
      const range = TIME_RANGES[timeRange]
      const end = new Date()
      const start = new Date(end.getTime() - range.durationMs)
      const history = await api.getAllHistoricalStats(start, end, range.intervalMinutes)
      return { history, start, end, range, rangeKey: timeRange }
    }, [api, timeRange])
  )
  const { data, loading, error, reload } = resource
  const current = data?.rangeKey === timeRange ? data : undefined
  const requestedRange = TIME_RANGES[timeRange]
  useEffect(() => {
    if (!auto) return
    const timer = setInterval(() => void reload(), 30000)
    return () => clearInterval(timer)
  }, [auto, reload])

  const all = useMemo(() => (current ? prepareSeries(current) : []), [current])
  const models = [...new Set(all.map((item) => item.model))]
  const activeModel = params.get('model')?.trim() || null
  const modelChips =
    activeModel && !models.includes(activeModel) ? [activeModel, ...models] : models
  const selected = useMemo(
    () =>
      activeModel
        ? all.filter((item) => item.model === activeModel)
        : all.filter((item) => !hidden.has(item.identity)),
    [all, activeModel, hidden]
  )
  const selectedIds = new Set(selected.map((item) => item.identity))
  let subtitle: string
  if (current) {
    const period = `${tickTime(current.start.getTime(), true)} 至 ${tickTime(current.end.getTime(), true)}`
    subtitle = error
      ? `${current.range.label}刷新失败 · 下方仍为 ${period} 的上次快照`
      : `${current.range.label} · ${current.range.granularityLabel} · ${period}（本地时间）`
  } else {
    const requested = `${requestedRange.label}（${requestedRange.granularityLabel}）`
    subtitle = error ? `${requested}加载失败` : `正在加载${requested}…`
  }

  function chooseModel(name: string | null) {
    const next = new URLSearchParams(params)
    if (name) next.set('model', name)
    else next.delete('model')
    if (params.get('model') !== name) setParams(next, { preventScrollReset: true })
    setHidden(new Set())
  }

  function select(excluded: Set<string>) {
    if (activeModel) chooseModel(null)
    setHidden(excluded)
  }

  return (
    <div className="space-y-5">
      <PageHeader title="历史趋势" subtitle={subtitle} />
      <div className="panel">
        <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
          <div role="group" aria-label="时间范围" className="flex gap-0.5 rounded-lg bg-muted p-1">
            {rangeKeys.map((key) => (
              <button
                className="h-8 rounded-md px-3 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
                key={key}
                title={TIME_RANGES[key].granularityLabel}
                aria-pressed={timeRange === key}
                onClick={() => setTimeRange(key)}
              >
                {key}
              </button>
            ))}
          </div>
          <div role="group" aria-label="视图" className="flex gap-0.5 rounded-lg bg-muted p-1">
            <button
              className="flex h-8 items-center gap-1.5 rounded-md px-2 text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
              aria-pressed={!summary}
              onClick={() => setSummary(false)}
            >
              <ChartSpline className="size-4" />
              趋势图表
            </button>
            <button
              className="flex h-8 items-center gap-1.5 rounded-md px-2 text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
              aria-pressed={summary}
              onClick={() => setSummary(true)}
            >
              <Table2 className="size-4" />
              汇总数据表
            </button>
          </div>
          <div className="flex items-center gap-4 lg:ml-auto">
            <Button variant="outline" disabled={loading} onClick={reload}>
              <RefreshCw className={loading ? 'animate-spin' : ''} />
              刷新
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={auto} onCheckedChange={setAuto} />
              自动刷新 (30s)
            </label>
          </div>
        </div>
        {modelChips.length > 0 && (
          <div className="space-y-3 border-t p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                <h2 className="font-medium">模型与后端</h2>
                {all.length > 0 && (
                  <span className="hint">
                    已选 {selected.length} / {all.length}
                  </span>
                )}
                {activeModel && (
                  <>
                    <span className="tag">仅看模型 · {activeModel}</span>
                    <button className="text-link text-xs" onClick={() => chooseModel(null)}>
                      显示全部
                    </button>
                  </>
                )}
              </div>
              {all.length > 0 && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => select(new Set())}>
                    全选
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => select(new Set(all.map((item) => item.identity)))}
                  >
                    取消全选
                  </Button>
                </div>
              )}
            </div>
            <div
              className="-mx-1 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto px-1 py-0.5"
              role="group"
              aria-label="按模型筛选"
            >
              {modelChips.map((name) => (
                <button
                  className="chip"
                  key={name}
                  aria-pressed={name === activeModel}
                  onClick={() => chooseModel(name === activeModel ? null : name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div
              role="group"
              aria-label="筛选 model/backendId"
              className="-mx-1 flex max-h-64 flex-wrap gap-1.5 overflow-y-auto px-1 py-0.5 empty:hidden"
            >
              {all.map((item) => (
                <button
                  key={item.identity}
                  aria-pressed={selectedIds.has(item.identity)}
                  className="flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted/60 aria-pressed:border-input aria-pressed:bg-muted/60 aria-pressed:text-foreground"
                  onClick={() => {
                    const next = new Set(
                      all.filter((i) => !selectedIds.has(i.identity)).map((i) => i.identity)
                    )
                    if (next.has(item.identity)) next.delete(item.identity)
                    else next.add(item.identity)
                    select(next)
                  }}
                >
                  <SeriesMark item={item} />
                  <span className="min-w-0 break-all">{item.label}</span>
                  {selectedIds.has(item.identity) && <Check className="size-3 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <LoadState {...resource} data={current} />
      {error && data && data.rangeKey !== timeRange && (
        <Button variant="outline" onClick={() => setTimeRange(data.rangeKey)}>
          返回上次已加载范围（{data.range.label}）
        </Button>
      )}
      {current && (
        <div
          className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}
          aria-busy={loading}
        >
          {!all.length || (activeModel && !selected.length) ? (
            <div className="panel space-y-3 p-8 text-center">
              <p className="break-all font-medium">
                {activeModel
                  ? `模型 ${activeModel} 在${current.range.label}内暂无历史数据`
                  : `${current.range.label}内暂无历史数据`}
              </p>
              {activeModel && (
                <p className="text-sm text-muted-foreground">
                  {models.length
                    ? `当前范围内另有 ${models.length} 个模型有记录；已保持按该模型筛选，不混入其他模型数据`
                    : '当前时间范围内所有模型均无历史记录'}
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                {rangeKeys
                  .filter((key) => key !== timeRange)
                  .map((key) => (
                    <Button key={key} variant="outline" size="sm" onClick={() => setTimeRange(key)}>
                      {TIME_RANGES[key].label}
                    </Button>
                  ))}
                {activeModel && (
                  <Button size="sm" onClick={() => chooseModel(null)}>
                    显示全部模型
                  </Button>
                )}
              </div>
            </div>
          ) : !selected.length ? (
            <div className="panel space-y-4 p-8 text-center">
              <p>请选择至少一个后端以查看统计数据。</p>
              <Button onClick={() => select(new Set())}>恢复全选</Button>
            </div>
          ) : (
            <>
              <Overview series={selected} />
              {summary ? (
                <SummaryTable series={selected} range={current.range} />
              ) : (
                <HistoricalCharts series={selected} range={current.range} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
