import { Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { Link } from 'react-router'
import type { ReactNode } from 'react'
import type { ProviderType } from '~/apis'
import { PROVIDER_UI_CONFIG, getProviderConfig } from '~/config/provider-config'
import { Button } from '../ui/button'
import Input from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Spinner } from '../ui/spinner'

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {subtitle}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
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
      className="tag whitespace-normal break-all hover:border-input hover:bg-muted hover:underline"
    >
      {children ?? model}
    </Link>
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
