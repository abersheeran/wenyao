import { useEffect, useMemo, useState } from 'react'
import { BackendInspector, type InspectorTab } from './backend-inspector'
import { buildScopeBuckets, COMPARE_SLOTS, type CompareSlot, type Series } from './series'
import { TelemetryStack, type Cursor } from './telemetry-stack'
import type { StatsRangeConfig } from './time-ranges'

type Props = {
  series: Series[]
  range: StatsRangeConfig
  solo: boolean
  onSolo: (item: Series) => void
  onSummary: () => void
}

export function HistoricalCharts(props: Props) {
  const { series } = props
  const [compareSlots, setCompareSlots] = useState<CompareSlot[]>([])
  const identities = useMemo(() => series.map((item) => item.identity), [series])
  const visible = useMemo(
    () => compareSlots.filter(({ identity }) => identities.includes(identity)),
    [compareSlots, identities]
  )
  useEffect(() => {
    if (visible.length !== compareSlots.length) setCompareSlots(visible)
  }, [visible, compareSlots.length])

  function toggle(item: Series) {
    setCompareSlots((slots) => {
      if (slots.some(({ identity }) => identity === item.identity)) {
        return slots.filter(({ identity }) => identity !== item.identity)
      }
      const slot = ([0, 1, 2] as const).find((n) => !slots.some((s) => s.slot === n))
      return slot === undefined ? slots : [...slots, { identity: item.identity, slot }]
    })
  }

  return (
    <Trends
      key={props.range.intervalMinutes}
      {...props}
      slots={visible}
      onToggle={toggle}
      onClear={() => setCompareSlots([])}
    />
  )
}

function Trends({
  series,
  range,
  solo,
  onSolo,
  onSummary,
  slots,
  onToggle,
  onClear,
}: Props & { slots: CompareSlot[]; onToggle: (item: Series) => void; onClear: () => void }) {
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null)
  const [tab, setTab] = useState<InspectorTab>('priority')
  const [cursor, setCursor] = useState<Cursor | null>(null)
  const scope = useMemo(() => buildScopeBuckets(series), [series])
  const multiple = !solo && series.length > 1
  const compared = useMemo(
    () =>
      multiple
        ? slots.flatMap(({ identity, slot }) => {
            const item = series.find((entry) => entry.identity === identity)
            return item ? [{ item, color: COMPARE_SLOTS[slot] }] : []
          })
        : [],
    [series, slots, multiple]
  )
  const preview = compared.some(({ item }) => item.identity === hoveredSeriesId)
    ? undefined
    : series.find((item) => item.identity === hoveredSeriesId)
  // A refresh can advance the window by one bucket. A lock follows time, not index.
  const index = cursor ? scope.findIndex((b) => b.time === cursor.time) : -1
  const activeIndex = index === -1 ? null : index
  useEffect(() => {
    if (cursor && activeIndex === null) setCursor(null)
  }, [cursor, activeIndex])

  return (
    <div className={multiple ? 'grid gap-3 xl:grid-cols-[minmax(0,1.85fr)_minmax(350px,1fr)]' : ''}>
      <TelemetryStack
        series={series}
        scope={scope}
        range={range}
        solo={solo}
        compared={compared}
        preview={preview}
        onSolo={onSolo}
        onSummary={onSummary}
        onToggle={onToggle}
        onClear={onClear}
        cursor={activeIndex === null ? null : cursor}
        activeIndex={activeIndex}
        onCursor={setCursor}
      />
      {multiple && (
        <div className="min-w-0 xl:relative">
          <BackendInspector
            className="xl:absolute xl:inset-0"
            tab={tab}
            onTab={setTab}
            series={series}
            slots={slots}
            activeIndex={activeIndex}
            onPreview={setHoveredSeriesId}
            onToggle={onToggle}
            onClear={onClear}
            onSolo={onSolo}
            onSummary={onSummary}
          />
        </div>
      )}
    </div>
  )
}
