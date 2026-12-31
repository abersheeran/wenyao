import { useState } from 'react'
import { Button } from '../../ui/button'
import { MiddleTruncate, SearchBox } from '../common'
import {
  byVolume,
  exactPercent,
  formatDuration,
  hasLatencySpike,
  isAnomaly,
  percent,
  rateTone,
  type Series,
} from './series'
import { SeriesMark } from './summary'

export function SeriesFilter({
  all,
  selectedIds,
  onSelect,
  onModel,
  onSolo,
}: {
  all: Series[]
  selectedIds: Set<string>
  onSelect: (ids: Set<string> | null) => void
  onModel: (name: string) => void
  onSolo: (item: Series) => void
}) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const groups = new Map<string, Series[]>()
  for (const item of all) {
    if (!groups.has(item.model)) groups.set(item.model, [])
    groups.get(item.model)!.push(item)
  }
  const anomalies = all.filter(isAnomaly)
  const spikes = all.filter(hasLatencySpike)
  const hasMatch = (item: Series) => item.label.toLowerCase().includes(keyword)
  const selectOnly = (items: Series[]) => onSelect(new Set(items.map((item) => item.identity)))
  function toggle(items: Series[], checked: boolean) {
    const next = new Set(selectedIds)
    for (const item of items) {
      if (checked) next.add(item.identity)
      else next.delete(item.identity)
    }
    onSelect(next)
  }

  return (
    <div
      id="series-filter"
      className="max-h-[min(58dvh,400px)] overflow-y-auto overscroll-contain border-t"
    >
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b bg-card p-2 sm:flex-row sm:items-center sm:px-3">
        <SearchBox placeholder="搜索模型或后端 ID" value={query} onChange={setQuery} />
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => onSelect(null)}>
            全部
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="选中全部成功率低于 99% 的序列（含 95%–99% 关注与 <95% 异常）"
            disabled={!anomalies.length}
            onClick={() => selectOnly(anomalies)}
          >
            低于 99% ({anomalies.length})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!spikes.length}
            onClick={() => selectOnly(spikes)}
          >
            尖峰 ≥5s ({spikes.length})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!all.length}
            onClick={() => selectOnly([...all].sort(byVolume).slice(0, 5))}
          >
            Top 5 流量
          </Button>
          <Button size="sm" variant="ghost" onClick={() => selectOnly([])}>
            清空
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-2 p-2 sm:p-3 lg:grid-cols-2 2xl:grid-cols-3">
        {[...groups].map(([name, items]) => {
          const matches = items.filter(hasMatch)
          if (!matches.length) return null
          const count = items.filter((item) => selectedIds.has(item.identity)).length
          return (
            <section key={name} className="min-w-0 rounded-lg border">
              <div className="flex items-center gap-2 rounded-t-lg bg-muted/50 px-2 py-0.5">
                <label className="flex min-w-0 flex-1 items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    aria-label={`选择模型 ${name} 的全部序列`}
                    ref={(node) => {
                      if (node) node.indeterminate = count > 0 && count < items.length
                    }}
                    checked={count === items.length}
                    onChange={(e) => toggle(items, e.target.checked)}
                  />
                  <MiddleTruncate text={name} />
                  <span className="shrink-0 rounded border bg-card px-1 text-xs tabular-nums">
                    {count}/{items.length}
                  </span>
                </label>
                <button className="text-link shrink-0 py-2 text-xs" onClick={() => onModel(name)}>
                  仅看模型
                </button>
              </div>
              {matches.map((item) => (
                <div
                  key={item.identity}
                  className="flex flex-wrap items-center gap-x-2 border-t px-2 py-1"
                >
                  <label className="flex min-w-0 flex-auto items-center gap-1.5 text-[13px] max-sm:basis-full sm:flex-1">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.identity)}
                      aria-label={item.label}
                      onChange={(e) => toggle([item], e.target.checked)}
                    />
                    <SeriesMark item={item} />
                    <MiddleTruncate text={item.backendId} />
                  </label>
                  <span className="hint tabular-nums max-sm:ml-5">
                    {item.totals.requests.toLocaleString()} 次 ·{' '}
                    <span
                      className={rateTone(item.totals.rate)}
                      title={exactPercent(
                        item.totals.rate,
                        item.totals.success,
                        item.totals.requests
                      )}
                    >
                      {percent(item.totals.rate)}
                    </span>
                    {hasLatencySpike(item) && (
                      <span className="text-destructive">
                        {' '}
                        · 峰值 {formatDuration(item.totals.maxTtft)}
                      </span>
                    )}
                  </span>
                  <button
                    className="text-link py-1 text-xs max-sm:ml-auto"
                    onClick={() => onSolo(item)}
                  >
                    聚焦
                  </button>
                </div>
              ))}
            </section>
          )
        })}
        {!all.some(hasMatch) && <p className="hint">没有匹配的序列</p>}
      </div>
    </div>
  )
}
