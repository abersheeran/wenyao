import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ChartSpline, ListFilter, RefreshCw, Table2 } from 'lucide-react'
import type { AdminApi } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Button } from '../../ui/button'
import { Switch } from '../../ui/switch'
import { LoadState, MiddleTruncate, PageHeader } from '../common'
import { HistoricalCharts } from './historical-charts'
import { hasLatencySpike, isAnomaly, prepareSeries, tickTime, type Series } from './series'
import { Overview, SummaryTable } from './summary'
import { SeriesFilter } from './series-filter'
import { TIME_RANGES, type StatsTimeRange } from './time-ranges'

const rangeKeys = Object.keys(TIME_RANGES) as StatsTimeRange[]

export function StatsPanel({ api }: { api: AdminApi }) {
  const [params, setParams] = useSearchParams()
  const [timeRange, setTimeRange] = useState<StatsTimeRange>('1h')
  const [auto, setAuto] = useState(false)
  const [summary, setSummary] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const filterButton = useRef<HTMLButtonElement>(null)
  const [selectionMode, setSelectionMode] = useState<'all' | 'custom'>('all')
  const [selectedIds, setSelectedIds] = useState(new Set<string>())
  const [solo, setSolo] = useState<
    (Pick<Series, 'identity' | 'label' | 'model'> & { scopeModel: string | null }) | null
  >(null)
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
  const modelCount = new Set(all.map((item) => item.model)).size
  const activeModel = params.get('model')?.trim() || null
  const focused = solo && solo.scopeModel === activeModel ? solo : null
  useEffect(() => {
    setSolo((prev) => (prev && prev.scopeModel !== activeModel ? null : prev))
  }, [activeModel])
  const custom = !activeModel && selectionMode === 'custom'
  const selected = useMemo(() => {
    if (focused) return all.filter((item) => item.identity === focused.identity)
    if (activeModel) return all.filter((item) => item.model === activeModel)
    if (custom) return all.filter((item) => selectedIds.has(item.identity))
    return all
  }, [all, activeModel, custom, selectedIds, focused])
  const anomalies = selected.filter(isAnomaly)
  const spikes = selected.filter(hasLatencySpike)
  const scope = focused
    ? `聚焦 ${selected.length} 条`
    : activeModel
      ? `模型 · ${selected.length} 条`
      : custom
        ? `已选 ${selected.length} / ${all.length}`
        : `全部 ${modelCount} 模型 / ${all.length} 序列`
  const chip = focused?.label ?? activeModel ?? (custom ? `自定义 · ${selectedIds.size} 条` : null)
  useEffect(() => {
    if (!filterOpen) return
    function close(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setFilterOpen(false)
        filterButton.current?.focus()
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [filterOpen])

  let subtitle: ReactNode
  if (current) {
    const { start, end, range } = current
    const crossDay = start.toDateString() !== end.toDateString()
    const period = `${tickTime(start.getTime(), true)} 至 ${tickTime(end.getTime(), true)}`
    subtitle = error ? (
      `${range.label}刷新失败 · 下方仍为 ${period} 的上次快照`
    ) : (
      <span className="text-xs sm:text-sm">
        {range.label} ·{' '}
        <span className={crossDay ? 'max-[420px]:hidden' : undefined}>
          {range.granularityLabel} ·{' '}
        </span>
        <span className="whitespace-nowrap sm:hidden">
          {tickTime(start.getTime(), crossDay)}–{tickTime(end.getTime(), crossDay)} 本地
        </span>
        <span className="hidden sm:inline">{period}（本地时间）</span>
      </span>
    )
  } else {
    const requested = `${requestedRange.label}（${requestedRange.granularityLabel}）`
    subtitle = error ? `${requested}加载失败` : `正在加载${requested}…`
  }

  function setModelParam(name: string | null) {
    if (params.get('model') === name) return
    const next = new URLSearchParams(params)
    if (name) next.set('model', name)
    else next.delete('model')
    setParams(next, { preventScrollReset: true })
  }

  function select(ids: Set<string> | null, model: string | null = null) {
    setModelParam(model)
    setSolo(null)
    setSelectionMode(ids ? 'custom' : 'all')
    setSelectedIds(ids ?? new Set())
  }

  function focus(item: Series) {
    const nextModel = activeModel && activeModel !== item.model ? null : activeModel
    if (nextModel !== activeModel) setModelParam(nextModel)
    setSolo({
      identity: item.identity,
      model: item.model,
      label: item.label,
      scopeModel: nextModel,
    })
    setFilterOpen(false)
    setSummary(false)
  }

  return (
    <div className="space-y-2 max-[360px]:space-y-1">
      <PageHeader title="历史趋势" subtitle={subtitle} inline />
      <div className="panel">
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 sm:gap-2 sm:px-3 sm:py-2">
          <div className="flex w-full flex-wrap items-center gap-1.5 sm:contents">
            <div role="group" aria-label="时间范围" className="segments max-sm:[&>button]:px-2">
              {rangeKeys.map((key) => (
                <button
                  key={key}
                  title={TIME_RANGES[key].granularityLabel}
                  aria-pressed={timeRange === key}
                  onClick={() => setTimeRange(key)}
                >
                  {key}
                </button>
              ))}
            </div>
            <div role="group" aria-label="视图" className="segments max-sm:[&>button]:px-2">
              <button aria-pressed={!summary} onClick={() => setSummary(false)}>
                <ChartSpline className="size-4 max-[360px]:hidden" />
                <span>
                  <span className="hidden sm:inline">趋势</span>图表
                </span>
              </button>
              <button aria-pressed={summary} onClick={() => setSummary(true)}>
                <Table2 className="size-4 max-[360px]:hidden" />
                <span>
                  <span className="hidden sm:inline">汇总</span>数据表
                </span>
              </button>
            </div>
          </div>
          <Button
            ref={filterButton}
            variant="outline"
            size="sm"
            className="min-w-0 max-w-full scroll-mt-20 max-sm:flex-1"
            disabled={!current}
            aria-expanded={filterOpen && !!current}
            aria-controls={filterOpen && current ? 'series-filter' : undefined}
            onClick={() => setFilterOpen(!filterOpen)}
          >
            <ListFilter />
            <span className={chip ? 'max-sm:sr-only' : undefined}>筛选</span>
            <span
              className={`truncate text-xs text-muted-foreground ${chip ? 'max-sm:hidden' : ''}`}
            >
              {current ? scope : '—'}
            </span>
            {chip && <MiddleTruncate text={chip} className="text-xs sm:hidden" />}
          </Button>
          {chip && (
            <div className="flex min-w-0 max-w-full items-center gap-2">
              <span className="tag min-w-0 max-w-52 max-sm:hidden">
                <MiddleTruncate text={chip} />
              </span>
              {focused && (
                <button
                  className="text-link shrink-0 py-1 text-[13px]"
                  onClick={() => setSolo(null)}
                >
                  退出聚焦
                </button>
              )}
              {(!focused || activeModel || custom) && (
                <button
                  className="text-link shrink-0 py-1 text-[13px]"
                  onClick={() => select(null)}
                >
                  重置
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-2 sm:gap-3 lg:ml-auto">
            <Button
              size="sm"
              variant="outline"
              aria-label="刷新"
              disabled={loading}
              onClick={reload}
            >
              <RefreshCw className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">刷新</span>
            </Button>
            <label title="自动刷新 (30s)" className="flex min-h-8 items-center gap-2 text-[13px]">
              <Switch aria-label="自动刷新 (30s)" checked={auto} onCheckedChange={setAuto} />
              <span className="hidden sm:inline">自动刷新 (30s)</span>
              <span className="sm:hidden" aria-hidden="true">
                30s
              </span>
            </label>
          </div>
        </div>
        {filterOpen && current && (
          <SeriesFilter
            all={all}
            selectedIds={
              custom && !focused ? selectedIds : new Set(selected.map((item) => item.identity))
            }
            onSelect={select}
            onModel={(name) => {
              select(null, name)
              setFilterOpen(false)
            }}
            onSolo={focus}
          />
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
          className={`space-y-2 transition-opacity max-[360px]:space-y-1 ${loading ? 'opacity-60' : ''}`}
          aria-busy={loading}
        >
          {!selected.length ? (
            <div className="panel space-y-3 p-5 text-center">
              <p className="wrap-anywhere font-medium">
                {activeModel && !all.some((item) => item.model === activeModel)
                  ? `模型 ${activeModel} 在${current.range.label}内暂无历史数据`
                  : focused || (custom && selectedIds.size)
                    ? `所选序列在${current.range.label}内暂无历史数据`
                    : custom
                      ? '请在筛选中选择至少一条序列。'
                      : `${current.range.label}内暂无历史数据`}
              </p>
              {activeModel && !all.some((item) => item.model === activeModel) && (
                <p className="hint">
                  {all.length
                    ? `当前时段共有 ${all.length} 条其他模型序列，已保持隔离未混入此模型视图。`
                    : '当前时段所有模型均无历史记录，可切换更长时间范围查看。'}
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
                {focused && (
                  <Button variant="outline" size="sm" onClick={() => setSolo(null)}>
                    退出聚焦
                  </Button>
                )}
                {chip && (
                  <Button size="sm" onClick={() => select(null)}>
                    {activeModel ? '显示全部模型' : '恢复显示全部'}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <Overview
                series={selected}
                anomalyCount={anomalies.length}
                spikeCount={spikes.length}
                onSpikes={() => select(new Set(spikes.map((item) => item.identity)))}
                onAnomalies={() => select(new Set(anomalies.map((item) => item.identity)))}
              />
              {summary ? (
                <SummaryTable
                  series={selected}
                  range={current.range}
                  onFocus={(item) => {
                    focus(item)
                    filterButton.current?.scrollIntoView({ block: 'nearest' })
                  }}
                />
              ) : (
                <HistoricalCharts
                  series={selected}
                  range={current.range}
                  solo={!!focused}
                  onSolo={(item) => (focused ? setSolo(null) : focus(item))}
                  onSummary={() => setSummary(true)}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
