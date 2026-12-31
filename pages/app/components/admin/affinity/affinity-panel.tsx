import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Check, ChevronsUpDown, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import type { AdminApi, AffinityMapping } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Actions, dateTime, LoadState, MiddleTruncate, ModelLink, PageHeader } from '../common'
import { Button } from '../../ui/button'
import { ConfirmDialog } from '../../ui/confirm-dialog'
import Input from '../../ui/input'
import { CopyButton } from '../../ui/secret'

const pageSize = 50

function LastAccess({ value, now }: { value: Date | string; now: number }) {
  const elapsed = Math.max(0, now - new Date(value).getTime())
  const minutes = Math.floor(elapsed / 60000)
  return (
    <div className="text-xs tabular-nums">
      {dateTime(value)}
      <p className="hint">
        {minutes ? `${minutes} 分钟前` : '刚刚'} ·{' '}
        {minutes < 60 ? `剩余 ${60 - minutes} 分钟` : '已过期'}
      </p>
    </div>
  )
}

function ModelFilter({
  models,
  value,
  onChange,
}: {
  models: string[]
  value: string
  onChange: (model: string) => void
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const keyword = query.trim().toLowerCase()
  const matches = models.filter((model) => model.toLowerCase().includes(keyword))
  const options = ['', ...matches]
  const active = Math.min(index, options.length - 1)

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  useEffect(() => {
    if (!open) return
    const list = listRef.current
    const option = document.getElementById(`${id}-${active}`)
    if (!list || !option || list.scrollHeight <= list.clientHeight) return
    const listRect = list.getBoundingClientRect()
    const optRect = option.getBoundingClientRect()
    if (optRect.top < listRect.top) list.scrollTop -= listRect.top - optRect.top
    else if (optRect.bottom > listRect.bottom) list.scrollTop += optRect.bottom - listRect.bottom
  }, [open, active, id, query])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  function choose(model: string) {
    onChange(model)
    close()
  }
  return (
    <div
      ref={container}
      className="relative min-w-0 flex-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <Button
        id="filter-model"
        variant="outline"
        ref={trigger}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="w-full justify-between font-normal"
        onClick={() => {
          setQuery('')
          setIndex(Math.max(0, models.indexOf(value) + 1))
          setOpen(!open)
        }}
      >
        <MiddleTruncate text={value || '全部模型'} />
        <ChevronsUpDown className="text-muted-foreground" />
      </Button>
      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border bg-popover p-1.5 shadow-lg">
          <Input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={id}
            aria-activedescendant={`${id}-${active}`}
            aria-autocomplete="list"
            aria-label="搜索模型"
            placeholder="搜索模型"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(event.target.value.trim() ? 1 : 0)
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Escape') close()
              else if (event.key === 'Enter') {
                event.preventDefault()
                if (!keyword || matches.length || index === 0) choose(options[active])
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex(
                  (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
                )
              }
            }}
          />
          <div
            ref={listRef}
            id={id}
            role="listbox"
            aria-label="模型"
            className="mt-1 max-h-[min(40dvh,18rem)] overflow-y-auto overscroll-contain"
          >
            {options.map((model, i) => (
              <div
                key={model}
                role="option"
                aria-selected={model === value}
                id={`${id}-${i}`}
                className={`flex items-center gap-1 rounded-md px-2 py-2 text-[13px] hover:bg-muted ${i === active ? 'bg-muted' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(model)}
              >
                <MiddleTruncate text={model || '全部模型'} className="flex-1" />
                {model === value && <Check className="size-4 shrink-0" />}
              </div>
            ))}
            {!matches.length && <p className="hint p-2">没有匹配的模型</p>}
          </div>
        </div>
      )}
    </div>
  )
}

function Session({ value }: { value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 break-all text-xs md:hidden">{value}</code>
      <MiddleTruncate text={value} className="font-mono text-[13px] max-md:hidden" />
      <CopyButton label="复制 Session ID" value={value} />
    </div>
  )
}

export function AffinityPanel({ api }: { api: AdminApi }) {
  const [params, setParams] = useSearchParams()
  const model = params.get('model') ?? ''
  function setModel(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('model', value)
    else next.delete('model')
    setParams(next, { preventScrollReset: true })
    setPage(0)
  }
  const [backend, setBackend] = useState('')
  const [page, setPage] = useState(0)
  const [target, setTarget] = useState<AffinityMapping | 'batch' | null>(null)
  const [now, setNow] = useState(Date.now)
  const models = useResource(api.listModels)
  const backendId = backend.trim()
  const filtered = !!(model || backendId)
  const filters = [model && `模型 ${model}`, backendId && `Backend ID ${backendId}`]
    .filter(Boolean)
    .join(' · ')
  const resource = useResource(
    useCallback(async () => {
      const result = await api.listAffinityMappings({
        model: model || undefined,
        backendId: backendId || undefined,
        limit: pageSize,
        offset: page * pageSize,
      })
      return { ...result, model, backendId, page }
    }, [api, model, backendId, page])
  )
  const { data, loading, error, reload } = resource
  const current =
    data?.model === model && data.backendId === backendId && data.page === page ? data : undefined
  const total = current?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))
  useEffect(() => {
    if (current && page >= pages) setPage(pages - 1)
  }, [current, page, pages])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const actions = (mapping: AffinityMapping) => (
    <Actions
      name={`映射 ${mapping.model}/${mapping.sessionId}`}
      remove={() => setTarget(mapping)}
      disabled={loading}
    />
  )
  const batchDisabled = !filtered || loading || !total || !!error
  return (
    <div className="space-y-5">
      <PageHeader
        title="会话亲和映射"
        subtitle="查看会话绑定的后端。最后一次成功访问后 1 小时过期。"
      >
        <Button
          variant="outline"
          disabled={loading}
          onClick={() => {
            setNow(Date.now())
            void reload()
          }}
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
          刷新
        </Button>
        <Button
          variant="outline"
          className="hover:text-destructive"
          aria-describedby="batch-hint"
          disabled={batchDisabled}
          onClick={() => setTarget('batch')}
        >
          <Trash2 />
          批量清除
        </Button>
      </PageHeader>
      {models.error && <LoadState {...models} />}
      <LoadState {...resource} data={current} />
      <section className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 lg:gap-3">
          <div className="flex w-full min-w-0 items-center gap-2 md:w-64 xl:w-80">
            <label htmlFor="filter-model" className="shrink-0">
              模型
            </label>
            <ModelFilter
              models={models.data?.map((item) => item.model) ?? []}
              value={model}
              onChange={setModel}
            />
          </div>
          <div className="flex min-w-0 flex-1 basis-52 items-center gap-2 md:max-w-80">
            <label htmlFor="filter-backend" className="shrink-0">
              Backend ID
            </label>
            <Input
              id="filter-backend"
              value={backend}
              placeholder="输入完整 ID"
              onChange={(e) => {
                setBackend(e.target.value)
                setPage(0)
              }}
            />
          </div>
          <Button
            variant="ghost"
            disabled={!backend && !model && !page}
            onClick={() => {
              setBackend('')
              setModel('')
            }}
          >
            <RotateCcw />
            重置
          </Button>
          <p
            id="batch-hint"
            className="hint ml-auto"
            aria-live="polite"
            title={filters || '请选择模型或输入 Backend ID 后再批量清除'}
          >
            {current ? `命中 ${total} 条` : error ? '查询失败' : '查询中…'}
            {!filtered && <span className="sr-only">请选择模型或输入 Backend ID 后再批量清除</span>}
          </p>
        </div>
        {current &&
          (total ? (
            <>
              <div className="hidden md:block">
                <table aria-label="会话亲和映射" className="data-table">
                  <thead>
                    <tr>
                      <th className="w-[17%]">模型</th>
                      <th>Session ID</th>
                      <th className="w-[15%]">Backend ID</th>
                      <th className="w-20">访问次数</th>
                      <th className="w-[15%]">创建时间</th>
                      <th className="w-[20%]">最后访问</th>
                      <th className="w-16 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.mappings.map((item) => (
                      <tr key={JSON.stringify([item.model, item.sessionId])}>
                        <td>
                          <Link
                            to={`/?model=${encodeURIComponent(item.model)}`}
                            className="text-link text-[13px]"
                          >
                            <MiddleTruncate text={item.model} />
                          </Link>
                        </td>
                        <td>
                          <Session value={item.sessionId} />
                        </td>
                        <td className="font-mono text-[13px]">
                          <MiddleTruncate text={item.backendId} />
                        </td>
                        <td className="tabular-nums">{item.accessCount}</td>
                        <td className="hint tabular-nums">{dateTime(item.createdAt)}</td>
                        <td>
                          <LastAccess value={item.lastAccessedAt} now={now} />
                        </td>
                        <td>{actions(item)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y md:hidden">
                {current.mappings.map((item) => (
                  <article
                    className="mobile-row"
                    key={JSON.stringify([item.model, item.sessionId])}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <ModelLink model={item.model} />
                      {actions(item)}
                    </div>
                    <div>
                      <p className="hint">Session ID</p>
                      <Session value={item.sessionId} />
                    </div>
                    <p>
                      Backend ID　<code>{item.backendId}</code>
                    </p>
                    <p className="hint tabular-nums">
                      访问 {item.accessCount} 次 · 创建于 {dateTime(item.createdAt)}
                    </p>
                    <div>
                      <p className="hint">最后访问</p>
                      <LastAccess value={item.lastAccessedAt} now={now} />
                    </div>
                  </article>
                ))}
              </div>
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                <span className="hint tabular-nums">
                  第 {page * pageSize + 1}–{page * pageSize + current.mappings.length} 条，共{' '}
                  {total} 条 · 第 {page + 1} / {pages} 页
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!page || loading}
                    onClick={() => setPage(page - 1)}
                  >
                    上一页
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page + 1 >= pages || loading}
                    onClick={() => setPage(page + 1)}
                  >
                    下一页
                  </Button>
                </div>
              </footer>
            </>
          ) : (
            <p className="p-8 text-center text-muted-foreground">暂无匹配的会话映射</p>
          ))}
      </section>
      <details className="panel p-4">
        <summary className="font-medium">使用说明</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>亲和映射记录模型下每个 Session ID 绑定的后端。</li>
          <li>最后一次成功访问 1 小时后映射自动过期，查看列表不会续期。</li>
          <li>在模型配置中开启会话亲和。</li>
          <li>
            客户端通过请求头 <code>X-Session-ID</code> 传递会话标识。
          </li>
          <li>
            路由优先级为 <code>X-Backend-ID</code> &gt; 会话亲和 &gt; 负载均衡。
          </li>
        </ul>
      </details>
      {target && (
        <ConfirmDialog
          title={target === 'batch' ? '批量清除映射' : '删除会话映射'}
          description={
            target === 'batch'
              ? `将清除筛选条件下所有页面的映射，当前命中 ${total} 条。`
              : '将删除 1 条映射。下次请求将重新选择后端。'
          }
          confirmLabel={target === 'batch' ? '确认清除' : '确认删除'}
          successMessage="已清除会话映射"
          onClose={() => setTarget(null)}
          disabled={target === 'batch' && batchDisabled}
          onConfirm={async () => {
            if (target === 'batch') {
              if (!filtered) throw new Error('请先设置筛选条件。')
              await api.clearAffinityMappings({
                model: model || undefined,
                backendId: backendId || undefined,
              })
            } else await api.deleteAffinityMapping(target.model, target.sessionId)
            void reload()
          }}
        >
          <div className="field-group break-all">
            {target === 'batch' ? (
              filters
            ) : (
              <>
                <p>模型　{target.model}</p>
                <p>Session ID　{target.sessionId}</p>
                <p>Backend ID　{target.backendId}</p>
              </>
            )}
          </div>
        </ConfirmDialog>
      )}
    </div>
  )
}
