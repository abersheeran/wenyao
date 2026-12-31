import { useState } from 'react'
import { Link } from 'react-router'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChartSpline,
  ChevronDown,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import useMedia from 'react-use/lib/useMedia'
import type { AdminApi, BackendConfig, Connection } from '~/apis'
import { cn } from '~/lib/utils'
import { Button } from '../../ui/button'
import { Switch } from '../../ui/switch'
import { Actions, MiddleTruncate, ProviderBadge } from '../common'
import {
  backendConnectionIssue,
  connectionIssueLabels,
  defaults,
  modelStatus,
  strategies,
} from './model-status'

export type ListedModel = Awaited<ReturnType<AdminApi['listModels']>>[number]
const weightTitle = '已启用后端的配置权重与占比；动态策略下不代表实际流量分配'

type Props = {
  model: ListedModel
  connections: Map<string, Connection>
  busy: boolean
  onEditModel: () => void
  onEditBackend: (backend?: BackendConfig) => void
  onDelete: (backend?: BackendConfig) => void
  onToggle: (
    backend: BackendConfig,
    field: 'enabled' | 'recordRequests' | 'recordResponses',
    value: boolean
  ) => void
  onReorderBackends: (from: number, to: number) => void
}

function FallbackRules({ strategy }: { strategy: ListedModel['loadBalancingStrategy'] }) {
  return (
    <div className="space-y-1.5 px-4 pb-4 text-xs leading-5 text-muted-foreground sm:px-5">
      {strategy === 'min-error-rate' && (
        <p>
          当前为最小错误率策略，配置权重占比不代表实际流量；实际按配置权重与窗口内错误率动态加权，并受熔断影响。
        </p>
      )}
      {strategy === 'lowest-ttft' && (
        <p>
          当前为最低 TTFT 策略，配置权重占比不代表实际流量；已启用且权重 &gt; 0 的后端按近 15
          分钟平均 TTFT 自动首选。
        </p>
      )}
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          自动首选须已启用、权重 &gt; 0
          且连接有效。开启会话亲和时优先复用符合条件的绑定，否则按负载均衡策略选择。
        </li>
        <li>
          请求头 <code>X-Backend-ID</code> 可优先指定任意已启用后端（含权重为 0）。权重为 0
          的已启用后端不自动首选，仍参与失败回退。已停用后端不可指定，也不参与回退。
        </li>
        <li>
          连接缺失、上游非 2xx、网络错误、TTFT 超时、非流式响应不是合法 JSON
          或达到最大并发时，从下一行开始依次尝试已启用后端，到末尾后从头继续，每个最多尝试一次。
        </li>
        <li>流式响应开始返回后再中断，不会回退。全部后端失败时，返回最后一次尝试的错误。</li>
      </ol>
      <p>拖动手柄调整顺序。键盘聚焦手柄后按空格拿起，方向键移动，空格放下，Esc 取消。</p>
    </div>
  )
}

function timeout(ms?: number) {
  return ms ? (ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`) : '不限'
}

function Identity({
  backend: b,
  modelName,
  connection,
  issue,
}: {
  backend: BackendConfig
  modelName: string
  connection?: Connection
  issue: ReturnType<typeof backendConnectionIssue>
}) {
  const name = connection?.name || b.connectionId
  const target = issue ? [connectionIssueLabels[issue], name].filter(Boolean).join(' · ') : name
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <MiddleTruncate text={b.id} className="font-mono text-[13px] leading-[18px] font-medium" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground sm:flex-nowrap">
        <Link
          to="/connections"
          title={target}
          className={cn(
            'flex min-w-0 max-w-full items-center gap-1 hover:underline',
            issue === 'unset' ? 'text-warning' : issue && 'text-destructive'
          )}
        >
          <Link2 className="size-3 shrink-0" />
          {issue ? <span className="truncate">{target}</span> : <MiddleTruncate text={name} />}
        </Link>
        {b.model && b.model !== modelName && (
          <span className="flex min-w-0 max-w-full items-center gap-1">
            <ArrowRight className="size-3 shrink-0" />
            <MiddleTruncate
              text={b.model}
              className="font-mono"
              title={`上游映射模型：${b.model}`}
            />
          </span>
        )}
      </div>
    </div>
  )
}

function Weight({
  backend: b,
  totalWeight,
  dynamic,
  invalid,
}: {
  backend: BackendConfig
  totalWeight: number
  dynamic: boolean
  invalid: boolean
}) {
  if (!b.enabled) return <span className="hint">已停用 · 权重 {b.weight}</span>
  const ratio = totalWeight ? (b.weight / totalWeight) * 100 : 0
  const share = `${ratio.toFixed(1)}%`
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px] tabular-nums">
      {b.weight}
      {b.weight === 0 ? (
        <span
          className="tag border-warning/20 bg-warning/10 text-warning"
          title="权重为 0：不参与自动首选，但仍参与失败回退，也可通过 X-Backend-ID 显式指定"
        >
          不自动首选
        </span>
      ) : invalid ? (
        <span className="tag border-destructive/20 bg-destructive/5 text-destructive">
          配置异常
        </span>
      ) : (
        <span
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          title={`配置权重占比 ${share}`}
        >
          <span aria-hidden className="h-1.5 w-9 overflow-hidden rounded-full bg-muted">
            <span
              className={cn(
                'block h-full rounded-full',
                dynamic ? 'bg-muted-foreground/45' : 'bg-info'
              )}
              style={{ width: share }}
            />
          </span>
          {share}
        </span>
      )}
    </div>
  )
}

function BackendRow({
  backend: b,
  totalWeight,
  index,
  mobile,
  details,
}: {
  backend: BackendConfig
  totalWeight: number
  index: number
  mobile: boolean
  details: Props
}) {
  const { model, busy, connections, onEditBackend, onDelete, onToggle, onReorderBackends } = details
  const [open, setOpen] = useState(false)
  const issue = backendConnectionIssue(b, model.provider, connections)
  const connection = connections.get(b.connectionId)
  const count = model.backends.length
  const disabled = busy || count < 2
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: b.id, disabled })
  const style = { transform: CSS.Translate.toString(transform), transition }
  const classes = cn(
    !b.enabled && 'bg-muted/30 text-muted-foreground',
    isDragging && 'relative z-10 bg-card shadow-lg outline outline-input'
  )
  const order = (
    <div className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
      <Button
        ref={setActivatorNodeRef}
        variant="ghost"
        size="icon-sm"
        className="touch-none cursor-grab active:cursor-grabbing aria-disabled:cursor-default aria-disabled:opacity-50 md:size-6"
        {...attributes}
        {...listeners}
        aria-disabled={disabled}
        aria-label={`调整后端 ${b.id} 顺序`}
        title="拖动调整顺序，空格拿起或放下"
      >
        <GripVertical />
      </Button>
      #{index + 1}
    </div>
  )
  const enabled = (
    <Switch
      aria-label={`启用后端 ${b.id}`}
      title={b.enabled ? '已启用（点击停用）' : '已停用（点击启用）'}
      disabled={busy}
      checked={b.enabled}
      onCheckedChange={(value) => onToggle(b, 'enabled', value)}
    />
  )
  const identity = (
    <Identity backend={b} modelName={model.model} connection={connection} issue={issue} />
  )
  const weight = (
    <Weight
      backend={b}
      totalWeight={totalWeight}
      dynamic={model.loadBalancingStrategy !== 'weighted'}
      invalid={!!issue}
    />
  )
  const limits = [
    b.maxConcurrentRequests && `并发 ${b.maxConcurrentRequests}`,
    b.streamingTTFTTimeout && `流 ${timeout(b.streamingTTFTTimeout)}`,
    b.nonStreamingTTFTTimeout && `非流 ${timeout(b.nonStreamingTTFTTimeout)}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const fields = [
    ['Backend ID', b.id],
    [
      '连接',
      connection?.name ? `${connection.name}（${connection.id}）` : b.connectionId || '未配置连接',
    ],
    ['上游模型映射', b.model || model.model],
    ['最大并发', b.maxConcurrentRequests || '不限'],
    ['流式 TTFT 超时', timeout(b.streamingTTFTTimeout)],
    ['非流式 TTFT 超时', timeout(b.nonStreamingTTFTTimeout)],
  ]
  const recording = (
    <button
      type="button"
      className={cn(
        'w-fit rounded px-1 text-xs leading-5 hover:underline',
        b.recordRequests ? 'bg-info/10 text-info' : 'text-muted-foreground'
      )}
      title="展开完整配置与录制开关"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      {!b.recordRequests ? '未录制' : b.recordResponses ? '录请求+响应' : '录请求'}
    </button>
  )
  const detail = open && (
    <div className="space-y-3 rounded-lg bg-muted/40 p-3 text-[13px] text-foreground">
      <dl className="grid gap-2 wrap-anywhere md:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="hint">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-2">
        {(['recordRequests', 'recordResponses'] as const).map((field) => {
          const label = field === 'recordRequests' ? '录制请求' : '录制响应'
          const locked = field === 'recordResponses' && !b.recordRequests
          return (
            <label
              key={field}
              className={cn('flex items-center gap-2', locked && 'text-muted-foreground')}
            >
              <Switch
                aria-label={`${b.id} ${label}`}
                checked={!!b[field]}
                disabled={busy || locked}
                onCheckedChange={(value) => onToggle(b, field, value)}
              />
              {label}
            </label>
          )
        })}
      </div>
    </div>
  )
  const actions = (
    <Actions
      name={`后端 ${b.id}`}
      disabled={busy}
      edit={() => onEditBackend(b)}
      remove={() => onDelete(b)}
    />
  )

  if (mobile)
    return (
      <article className={cn('mobile-row space-y-2 p-3', classes)} ref={setNodeRef} style={style}>
        <div className="flex flex-wrap items-center justify-between">
          {order}
          <Button
            variant="ghost"
            className="has-[>svg]:px-1"
            size="sm"
            disabled={busy || index === 0}
            onClick={() => onReorderBackends(index, index - 1)}
          >
            <ArrowUp />
            上移
          </Button>
          <Button
            variant="ghost"
            className="has-[>svg]:px-1"
            size="sm"
            disabled={busy || index === count - 1}
            onClick={() => onReorderBackends(index, index + 1)}
          >
            <ArrowDown />
            下移
          </Button>
          {actions}
        </div>
        <div className="flex items-center gap-2">
          {identity}
          {enabled}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hint" title={weightTitle}>
            配置权重
          </span>
          {weight}
          {limits && <span className="hint">{limits}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 border-t pt-2">
          {recording}
          <button
            type="button"
            className="text-link flex items-center gap-1 text-[13px]"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            完整信息与录制开关 <ChevronDown className={cn('size-4', open && 'rotate-180')} />
          </button>
        </div>
        {detail}
      </article>
    )
  return (
    <tbody ref={setNodeRef} style={style} className={classes}>
      <tr>
        <td className="first:pl-2">{order}</td>
        <td>
          <div className="flex justify-center">{enabled}</div>
        </td>
        <td>{identity}</td>
        <td>{weight}</td>
        <td>
          <div className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
            <span
              className={limits ? '' : 'text-muted-foreground'}
              title={fields
                .slice(3)
                .map(([name, value]) => `${name} ${value}`)
                .join(' · ')}
            >
              {limits || '默认不限'}
            </span>
            {recording}
          </div>
        </td>
        <td className="last:pr-2">
          <div className="flex items-center justify-end [&_button]:size-7">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-expanded={open}
              aria-label={`${open ? '收起' : '展开'}后端 ${b.id} 详情与录制开关`}
              title="展开完整配置与录制开关"
              onClick={() => setOpen(!open)}
            >
              <ChevronDown className={open ? 'rotate-180' : ''} />
            </Button>
            {actions}
          </div>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6}>{detail}</td>
        </tr>
      )}
    </tbody>
  )
}

function BackendOrder({ details }: { details: Props }) {
  const { model, busy, onReorderBackends } = details
  // Register each draggable only once, even with both responsive layouts.
  const mobile = !useMedia('(min-width: 48rem)', true)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const ids = model.backends.map((b) => b.id)
  const totalWeight = model.backends.reduce((sum, b) => sum + (b.enabled ? b.weight : 0), 0)
  const rows = model.backends.map((b, index) => (
    <BackendRow
      key={b.id}
      backend={b}
      totalWeight={totalWeight}
      index={index}
      mobile={mobile}
      details={details}
    />
  ))
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (busy || !over || over.id === active.id) return
        const from = ids.indexOf(String(active.id))
        const to = ids.indexOf(String(over.id))
        if (from >= 0 && to >= 0) onReorderBackends(from, to)
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {mobile ? (
          <div className="divide-y border-t md:hidden">{rows}</div>
        ) : (
          <div className="hidden md:block">
            <table className="data-table border-t" aria-label={`${model.model} 后端`}>
              <thead>
                <tr>
                  <th className="w-16">顺序</th>
                  <th className="w-14 text-center">状态</th>
                  <th>Backend 与目标</th>
                  <th className="w-[124px] xl:w-[138px]" title={weightTitle}>
                    配置权重
                  </th>
                  <th className="w-[152px] xl:w-[210px]">限制与录制</th>
                  <th className="w-[104px] text-right">操作</th>
                </tr>
              </thead>
              {rows}
            </table>
          </div>
        )}
      </SortableContext>
    </DndContext>
  )
}

export function ModelDetails(props: Props) {
  const { model, connections, onEditModel, onEditBackend, onDelete, busy } = props
  const [rulesOpen, setRulesOpen] = useState(false)
  const { primaryEligible, issues } = modelStatus(model, connections)
  const options = { ...defaults, ...model.minErrorRateOptions }
  return (
    <section className="panel min-w-0" aria-label={`${model.model} 模型详情`}>
      <header className="space-y-2 border-b px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-1 sm:basis-72">
            <h2 className="min-w-0 text-base font-semibold wrap-anywhere sm:text-lg">
              {model.model}
            </h2>
            <span
              className={cn('tag tabular-nums', !primaryEligible && 'text-warning')}
              title="按当前配置统计，须已启用、权重 > 0 且连接有效，不代表上游线上可用"
            >
              {primaryEligible} / {model.backends.length} 可首选
            </span>
          </div>
          <div className="flex flex-wrap gap-1 [&_button]:max-sm:px-2">
            <Button asChild size="sm" variant="ghost">
              <Link to={`/stats?model=${encodeURIComponent(model.model)}`}>
                <ChartSpline />
                查看趋势
              </Link>
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={onEditModel}>
              <Pencil />
              编辑
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              className="hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onDelete()}
            >
              <Trash2 />
              删除
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] wrap-anywhere text-muted-foreground">
          <ProviderBadge provider={model.provider} />
          {model.group && <span>· 分组 {model.group}</span>}
          <span>
            · 策略：{strategies[model.loadBalancingStrategy]}
            {model.loadBalancingStrategy === 'min-error-rate' &&
              `　熔断 ${Number((options.circuitBreakerThreshold * 100).toFixed(2))}% · ${options.timeWindowMinutes}m · ≥${options.minRequests} 请求`}
          </span>
          <span>· 会话亲和：{model.enableAffinity ? '已开启' : '未开启'}</span>
        </div>
        {!!issues.length && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 text-xs leading-5 text-warning sm:text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <p className="wrap-anywhere">
              {issues
                .map(({ label, ids }) =>
                  ids.length
                    ? `${label}（${ids.slice(0, 2).join('、')}${ids.length > 2 ? ` 等 ${ids.length} 个` : ''}）`
                    : label
                )
                .join(' · ')}
              {!primaryEligible &&
                '。请启用权重 > 0 且连接有效的后端。权重为 0 的已启用后端仅参与失败回退或由 X-Backend-ID 指定。'}
              <Link
                to="/connections"
                className="ml-2 inline-flex items-center gap-1 font-medium underline underline-offset-4"
              >
                管理共享连接 <ArrowRight className="size-3" />
              </Link>
            </p>
          </div>
        )}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-semibold">
            后端 <span className="text-muted-foreground">{model.backends.length}</span>
          </h3>
          {model.loadBalancingStrategy !== 'weighted' && (
            <span className="hint max-sm:order-last max-sm:w-full">
              动态策略下配置权重占比不代表实际流量
            </span>
          )}
          <button
            type="button"
            className="flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
            aria-expanded={rulesOpen}
            onClick={() => setRulesOpen(!rulesOpen)}
          >
            回退规则 <ChevronDown className={cn('size-3.5', rulesOpen && 'rotate-180')} />
          </button>
        </div>
        <Button size="sm" disabled={busy} onClick={() => onEditBackend()}>
          <Plus />
          添加后端
        </Button>
      </div>
      {rulesOpen && <FallbackRules strategy={model.loadBalancingStrategy} />}
      {model.backends.length ? (
        <BackendOrder details={props} />
      ) : (
        <p className="px-5 pb-6 text-muted-foreground">
          添加后端并选择共享连接后，即可开始路由请求。
        </p>
      )}
    </section>
  )
}
