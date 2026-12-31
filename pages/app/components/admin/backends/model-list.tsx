import * as React from 'react'
import { Link, useSearchParams } from 'react-router'
import { Search, TriangleAlert, X } from 'lucide-react'
import type { Connection, ModelConfig } from '~/apis'
import { Button } from '../../ui/button'
import { MiddleTruncate } from '../common'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { modelStatus } from './model-status'
import { cn } from '~/lib/utils'
import Input from '../../ui/input'
import { getModelSections } from '../model-groups'

interface ModelListProps {
  models: ModelConfig[]
  currentGroup: string | null
  connections: Map<string, Connection>
  onlyIssues: boolean
  selectedModel?: string
  // The fallback selection is only shown beside the details pane on wide screens.
  selectedIsFallback: boolean
  query: string
  onQueryChange: (query: string) => void
  dialogOpen: boolean
}

function scrollRowIntoContainer(
  list: HTMLElement,
  item: HTMLElement,
  align: 'center' | 'nearest',
  topInset = 28
) {
  if (!list.clientHeight || list.scrollHeight <= list.clientHeight) return
  const listRect = list.getBoundingClientRect()
  const rowRect = item.getBoundingClientRect()
  const above = rowRect.top < listRect.top + topInset
  const below = rowRect.bottom > listRect.bottom
  if (!above && !below) return
  if (align === 'center' && (rowRect.bottom <= listRect.top || rowRect.top >= listRect.bottom)) {
    const centerDelta =
      rowRect.top +
      rowRect.height / 2 -
      (listRect.top + topInset + (listRect.height - topInset) / 2)
    list.scrollTop = Math.max(0, list.scrollTop + centerDelta)
  } else if (above) {
    list.scrollTop = Math.max(0, list.scrollTop - (listRect.top + topInset - rowRect.top))
  } else if (below) {
    list.scrollTop += rowRect.bottom - listRect.bottom + 6
  }
}

export function ModelList({
  models,
  currentGroup,
  connections,
  onlyIssues,
  selectedModel,
  selectedIsFallback,
  query,
  onQueryChange,
  dialogOpen,
}: ModelListProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchRef = React.useRef<HTMLInputElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const itemRefs = React.useRef(new Map<string, HTMLAnchorElement>())
  const [highlightedIndex, setHighlightedIndex] = React.useState(0)
  const [searchFocused, setSearchFocused] = React.useState(false)
  const helpId = React.useId()
  const sections = React.useMemo(() => getModelSections(models), [models])
  const hasGroups = models.some((model) => model.group !== '')
  const groupModels =
    currentGroup === null ? models : models.filter((model) => model.group === currentGroup)
  const keyword = query.trim().toLowerCase()
  const visibleModels = React.useMemo(
    () =>
      groupModels.filter(
        (model) =>
          (!onlyIssues || modelStatus(model, connections).issues.length > 0) &&
          (!keyword ||
            model.model.toLowerCase().includes(keyword) ||
            model.group.toLowerCase().includes(keyword) ||
            model.backends.some((backend) => {
              const connection = connections.get(backend.connectionId)
              return (
                backend.id.toLowerCase().includes(keyword) ||
                backend.connectionId?.toLowerCase().includes(keyword) ||
                connection?.name?.toLowerCase().includes(keyword)
              )
            }))
      ),
    [groupModels, connections, keyword, onlyIssues]
  )
  const visibleSections =
    hasGroups && currentGroup === null
      ? getModelSections(visibleModels)
      : [{ group: '', models: visibleModels }]
  const displayedModels = visibleSections.flatMap((section) => section.models)

  const mixedProviders = new Set(displayedModels.map((model) => model.provider)).size > 1

  React.useEffect(() => {
    const item = selectedModel && itemRefs.current.get(selectedModel)
    const list = listRef.current
    if (!item || !list) return
    scrollRowIntoContainer(list, item, 'center', hasGroups && currentGroup === null ? 28 : 6)
  }, [selectedModel, displayedModels.length, currentGroup, hasGroups])

  React.useEffect(() => {
    setHighlightedIndex(0)
  }, [query, currentGroup, onlyIssues])

  React.useEffect(() => {
    setHighlightedIndex((index) => Math.min(index, Math.max(visibleModels.length - 1, 0)))
  }, [visibleModels.length])

  React.useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing ||
        dialogOpen ||
        document.querySelector('[role="dialog"][data-state="open"]')
      ) {
        return
      }
      const target = event.target
      const activeElement = document.activeElement
      if (
        (target instanceof Element && target.closest('input, textarea, select')) ||
        (target instanceof HTMLElement && target.isContentEditable) ||
        (activeElement instanceof HTMLElement && activeElement.isContentEditable) ||
        !searchRef.current?.getClientRects().length
      ) {
        return
      }
      event.preventDefault()
      searchRef.current.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [dialogOpen])

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      displayedModels.length === 0
    ) {
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const nextIndex = Math.max(
        0,
        Math.min(
          displayedModels.length - 1,
          highlightedIndex + (event.key === 'ArrowDown' ? 1 : -1)
        )
      )
      setHighlightedIndex(nextIndex)
      const list = listRef.current
      const item = itemRefs.current.get(displayedModels[nextIndex].model)
      if (list && item) {
        scrollRowIntoContainer(list, item, 'nearest', hasGroups && currentGroup === null ? 28 : 6)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const model = displayedModels[highlightedIndex] ?? displayedModels[0]
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous)
        next.set('model', model.model)
        return next
      })
    }
  }

  return (
    <nav aria-label="模型列表" className="panel flex min-h-0 flex-col lg:h-full">
      <div className="shrink-0 space-y-2 border-b p-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            type="search"
            aria-label="搜索模型、分组、后端 ID 或连接"
            aria-describedby={helpId}
            placeholder="搜索模型、分组、后端或连接"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onSearchKeyDown}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            className="px-9"
          />
          {query ? (
            <Button
              className="absolute top-1/2 right-1 -translate-y-1/2"
              variant="ghost"
              size="icon-sm"
              aria-label="清空搜索"
              onClick={() => {
                onQueryChange('')
                searchRef.current?.focus()
              }}
            >
              <X />
            </Button>
          ) : (
            <kbd className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded border bg-card px-1.5 text-xs text-muted-foreground">
              /
            </kbd>
          )}
        </div>
        {hasGroups && (
          <Select
            value={currentGroup === null ? 'all' : `group:${currentGroup}`}
            onValueChange={(value) => {
              const group = value === 'all' ? null : value.slice(6)
              const next = new URLSearchParams(searchParams)
              if (group === null) next.delete('group')
              else next.set('group', group)
              const selected = models.find((model) => model.model === next.get('model'))
              if (!selected || (group !== null && group !== selected.group)) next.delete('model')
              setSearchParams(next)
            }}
          >
            <SelectTrigger size="sm" aria-label="模型分组">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部 · {models.length}</SelectItem>
              {sections.map((section) => (
                <SelectItem key={section.group} value={`group:${section.group}`}>
                  {section.group || '未分组'} · {section.models.length}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="hint flex flex-wrap justify-between gap-1">
          <span aria-live="polite">
            {visibleModels.length} / {groupModels.length} 个模型
          </span>
          <span id={helpId}>↑ ↓ 高亮 · Enter 选中</span>
        </div>
      </div>
      <div
        ref={listRef}
        className={cn(
          'min-h-0 px-1.5 pb-1.5 lg:flex-1 lg:overflow-y-auto',
          !(hasGroups && currentGroup === null) && 'pt-1.5'
        )}
      >
        {visibleModels.length === 0 ? (
          <p className="px-2 py-4 text-sm text-muted-foreground">没有匹配的模型</p>
        ) : (
          <div className="space-y-1">
            {visibleSections.map((section) => (
              <section key={section.group}>
                {hasGroups && currentGroup === null && (
                  <h3 className="sticky top-0 z-10 truncate bg-card px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {section.group || '未分组'} ({section.models.length})
                  </h3>
                )}
                <ul>
                  {section.models.map((model) => {
                    const { primaryEligible, issues } = modelStatus(model, connections)
                    const warning = issues.map((issue) => issue.label).join(' · ')
                    const nextParams = new URLSearchParams(searchParams)
                    nextParams.set('model', model.model)
                    const selected = model.model === selectedModel

                    return (
                      <li key={model.model}>
                        <Link
                          ref={(element) => {
                            if (element) itemRefs.current.set(model.model, element)
                            else itemRefs.current.delete(model.model)
                          }}
                          to={`?${nextParams.toString()}`}
                          aria-current={selected ? 'page' : undefined}
                          title={warning ? `${model.model} · ${warning}` : model.model}
                          className={cn(
                            'relative flex min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2.5 py-1.5 leading-[22px] transition-colors hover:bg-muted/60',
                            selected &&
                              'border-primary/25 bg-primary/[0.08] font-semibold text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary dark:bg-primary/[0.14]',
                            selected &&
                              selectedIsFallback &&
                              'max-lg:border-transparent max-lg:bg-transparent max-lg:font-normal max-lg:before:hidden',
                            searchFocused &&
                              displayedModels[highlightedIndex]?.model === model.model &&
                              'ring-2 ring-inset ring-ring'
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              'size-2 shrink-0 rounded-full',
                              !primaryEligible
                                ? 'bg-destructive'
                                : warning
                                  ? 'bg-warning'
                                  : 'bg-success'
                            )}
                          />
                          <MiddleTruncate text={model.model} className="flex-1 text-[13px]" />
                          {mixedProviders && (
                            <span className="text-[11px] font-normal text-muted-foreground">
                              {{ openai: 'OAI', bedrock: 'AWS', jev: 'JEV' }[model.provider]}
                            </span>
                          )}
                          {warning && (
                            <TriangleAlert
                              aria-label={warning}
                              className="size-3.5 shrink-0 text-warning"
                            />
                          )}
                          <span
                            className="shrink-0 text-xs tabular-nums text-muted-foreground"
                            title="按当前配置统计：已启用、权重 > 0 且连接有效的后端数 / 全部后端（不含上游测活）"
                          >
                            {primaryEligible}/{model.backends.length}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </nav>
  )
}
