import * as React from 'react'
import { Link, useSearchParams } from 'react-router'
import { Search, TriangleAlert, X } from 'lucide-react'
import type { Connection, ModelConfig } from '~/apis'
import { Button } from '../../ui/button'
import { ProviderBadge } from '../common'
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
      itemRefs.current.get(displayedModels[nextIndex].model)?.scrollIntoView({ block: 'nearest' })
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
        {hasGroups && (
          <div
            role="group"
            aria-label="模型分组"
            className="flex max-h-[20dvh] flex-wrap gap-1 overflow-y-auto"
          >
            {[
              { group: null, count: models.length },
              ...sections.map((section) => ({
                group: section.group,
                count: section.models.length,
              })),
            ].map((option) => {
              const next = new URLSearchParams(searchParams)
              if (option.group === null) next.delete('group')
              else next.set('group', option.group)
              const selected = models.find((model) => model.model === searchParams.get('model'))
              if (!selected || (option.group !== null && selected.group !== option.group))
                next.delete('model')
              return (
                <Link
                  key={option.group === null ? 'all' : `group:${option.group}`}
                  to={{ search: next.size ? `?${next}` : '' }}
                  aria-current={currentGroup === option.group ? 'true' : undefined}
                  className="chip min-w-0"
                >
                  {option.group === null ? '全部' : option.group || '未分组'} · {option.count}
                </Link>
              )
            })}
          </div>
        )}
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
        <div className="hint flex justify-between gap-1">
          <span aria-live="polite">
            {visibleModels.length} / {groupModels.length} 个模型
          </span>
          <span id={helpId}>↑ ↓ 高亮 · Enter 选中</span>
        </div>
      </div>
      <div className="min-h-0 p-3 lg:flex-1 lg:overflow-y-auto">
        {visibleModels.length === 0 ? (
          <p className="px-2 py-4 text-sm text-muted-foreground">没有匹配的模型</p>
        ) : (
          <div className="space-y-3">
            {visibleSections.map((section) => (
              <section key={section.group}>
                {hasGroups && currentGroup === null && (
                  <h3 className="break-all px-3 py-2 text-xs font-semibold text-muted-foreground">
                    {section.group || '未分组'} ({section.models.length})
                  </h3>
                )}
                <ul className="space-y-1">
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
                          title={warning || undefined}
                          className={cn(
                            'block rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:bg-muted/60',
                            selected &&
                              (selectedIsFallback
                                ? 'lg:border-input lg:bg-muted'
                                : 'border-input bg-muted'),
                            searchFocused &&
                              displayedModels[highlightedIndex]?.model === model.model &&
                              'ring-2 ring-inset ring-ring'
                          )}
                        >
                          <div className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'mt-1.5 size-2 shrink-0 rounded-full',
                                !primaryEligible
                                  ? 'bg-destructive'
                                  : warning
                                    ? 'bg-warning'
                                    : 'bg-success'
                              )}
                            />
                            <span className="min-w-0 flex-1 break-all text-sm font-medium">
                              {model.model}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <ProviderBadge provider={model.provider} />
                            <span
                              className="hint tabular-nums"
                              title="按当前配置统计：已启用、权重 > 0 且连接有效的后端数 / 全部后端（不含上游探测）"
                            >
                              {primaryEligible} / {model.backends.length} 可首选
                            </span>
                          </div>
                          {warning && (
                            <p
                              className={cn(
                                'mt-1.5 flex items-center gap-1 text-xs',
                                !primaryEligible ? 'text-destructive' : 'text-warning'
                              )}
                            >
                              <TriangleAlert className="size-3.5 shrink-0" />
                              {warning}
                            </p>
                          )}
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
