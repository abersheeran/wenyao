import { ChevronDown, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { Link } from 'react-router'
import { useState, type ReactNode } from 'react'
import { cn } from '~/lib/utils'
import type { ProviderType } from '~/apis'
import { PROVIDER_UI_CONFIG, getProviderConfig } from '~/config/provider-config'
import { Button } from '../ui/button'
import Input from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Spinner } from '../ui/spinner'

export function MiddleTruncate({
  text,
  title,
  className,
}: {
  text: string
  title?: string
  className?: string
}) {
  if (text.length <= 24)
    return (
      <span
        title={title ?? text}
        className={cn('inline-block min-w-0 max-w-full truncate align-bottom', className)}
      >
        {text}
      </span>
    )

  const target = text.length - 16
  let split = text.length - 14
  for (let distance = 0; distance <= 6; distance++) {
    const index = [target - distance, target + distance].find(
      (i) => i > 0 && i < text.length && '-/_:. '.includes(text[i])
    )
    if (index !== undefined) {
      split = index
      break
    }
  }
  // Keep whitespace on the tail so flex layout never collapses a trailing space on the head.
  while (split > 1 && /\s/.test(text[split - 1])) split--
  // Keep a surrogate pair together if the fallback lands inside it.
  if (split > 0 && /[\uDC00-\uDFFF]/.test(text[split])) split--
  return (
    <span
      title={title ?? text}
      className={cn('inline-flex min-w-0 max-w-full items-baseline align-bottom', className)}
    >
      <span className="min-w-0 truncate">{text.slice(0, split)}</span>
      <span className="inline-flex max-w-full shrink-0 justify-end overflow-clip whitespace-pre">
        {text.slice(split)}
      </span>
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  inline,
  children,
}: {
  title: string
  inline?: boolean
  subtitle: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5">
      <div
        className={cn(
          'min-w-0 space-y-1',
          inline && 'md:flex md:items-baseline md:gap-3 md:space-y-0'
        )}
      >
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {subtitle}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">{children}</div>
    </header>
  )
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        className="px-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <Button
          type="button"
          aria-label="清空搜索"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          variant="ghost"
          size="icon-sm"
          onClick={() => onChange('')}
        >
          <X />
        </Button>
      )}
    </div>
  )
}

export function LoadState({
  error,
  loading,
  reload,
  data,
}: {
  error: string
  loading: boolean
  reload: () => void
  data: unknown
}) {
  if (error)
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-destructive"
      >
        <span className="wrap-anywhere">{error}</span>
        <Button variant="outline" size="sm" className="text-foreground" onClick={reload}>
          <RefreshCw />
          重试
        </Button>
      </div>
    )
  if (data === undefined && loading)
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 p-10 text-muted-foreground"
      >
        <Spinner />
        加载中…
      </div>
    )
  return null
}

export function ProviderBadge({ provider }: { provider: ProviderType }) {
  const { displayName, badgeClass } = getProviderConfig(provider)
  return <span className={`tag whitespace-nowrap ${badgeClass}`}>{displayName}</span>
}

export const providers = Object.keys(PROVIDER_UI_CONFIG) as ProviderType[]

export function ProviderField({
  value,
  onChange,
  disabled,
}: {
  value: ProviderType
  onChange: (value: ProviderType) => void
  disabled?: boolean
}) {
  return (
    <div className="field">
      <label htmlFor="provider">Provider</label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id="provider">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {providers.map((p) => (
            <SelectItem value={p} key={p}>
              {getProviderConfig(p).displayName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function ModelLink({ model, children }: { model: string; children?: ReactNode }) {
  return (
    <Link
      to={`/?model=${encodeURIComponent(model)}`}
      className="tag min-w-0 whitespace-normal break-all hover:border-input hover:bg-muted hover:underline"
    >
      {children ?? model}
    </Link>
  )
}

export function ModelLinks({
  items,
  keyword,
  references = false,
}: {
  items: { model: string; backendId?: string }[]
  keyword: string
  references?: boolean
}) {
  const [open, setOpen] = useState(false)
  if (!items.length) return <span className="hint">{references ? '未引用' : '未授权'}</span>

  const expandable = items.length > (references ? 2 : 3)
  const links = items.map(({ model, backendId }) => ({
    model,
    backendId,
    label: backendId === undefined ? model : `${model}/${backendId}`,
  }))
  if (keyword) {
    const match = (text: string) => Number(text.toLowerCase().includes(keyword))
    links.sort((a, b) => match(b.label) - match(a.label))
  }
  const expanded = open && expandable
  const visible = expandable && !expanded ? links.slice(0, 2) : links
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      {expandable && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpen(!expanded)}
          className={cn(
            'text-link flex items-center gap-1 py-0.5 text-[13px]',
            references && !expanded && 'order-last'
          )}
        >
          {references
            ? `${expanded ? '收起' : '+ 展开全部'} ${items.length} 个引用`
            : `已授权 ${items.length} 个模型`}
          <ChevronDown className={cn('size-3.5', expanded && 'rotate-180')} />
        </button>
      )}
      <div
        className={cn(
          'flex w-full flex-wrap gap-1',
          expanded && 'overflow-y-auto overscroll-contain rounded-md bg-muted/30 p-1',
          expanded && (references ? 'max-h-52' : 'max-h-56')
        )}
      >
        {visible.map(({ model, backendId, label }) => (
          <ModelLink key={JSON.stringify([model, backendId])} model={model}>
            <MiddleTruncate text={label} />
          </ModelLink>
        ))}
      </div>
    </div>
  )
}

export function Actions({
  name,
  edit,
  remove,
  disabled,
}: {
  name: string
  edit?: () => void
  remove: () => void
  disabled?: boolean
}) {
  return (
    <div className="flex shrink-0 items-center justify-end">
      {edit && (
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={disabled}
          aria-label={`编辑${name}`}
          title="编辑"
          onClick={edit}
        >
          <Pencil />
        </Button>
      )}
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        disabled={disabled}
        aria-label={`删除${name}`}
        title="删除"
        onClick={remove}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

export const dateTime = (date: Date | string) =>
  new Date(date).toLocaleString('zh-CN', { hour12: false })
