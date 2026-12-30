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
import { Actions, ProviderBadge } from '../common'
import { backendConnectionIssue, defaults, modelStatus, strategies } from './model-status'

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
        <p>当前为最小错误率策略，配置权重占比不代表实际流量；实际按配置权重与窗口内错误率动态加权，并受熔断影响。</p>
      )}
      {strategy === 'lowest-ttft' && (
        <p>当前为最低 TTFT 策略，配置权重占比不代表实际流量；已启用且权重 &gt; 0 的后端按近 15 分钟平均 TTFT 自动首选。</p>
      )}
      <p>首选后端失败后，从下一行起按顺序尝试已启用的后端，到末尾后从头继续，每个最多尝试一次。</p>
      <details>
        <summary className="w-fit font-medium text-foreground">详细规则</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>
            自动首选后端须已启用、权重大于 0 且连接配置有效。开启亲和时优先复用会话绑定的已启用后端，否则按负载均衡策略选择；请求头{' '}
            <code>X-Backend-ID</code> 可显式指定任意已启用后端（含权重为 0）。
          </li>
          <li>
            连接配置缺失、上游返回非 2xx、网络错误、TTFT 超时、非流式响应不是合法 JSON
            或达到最大并发均视为失败。失败后按上述顺序回退。
          </li>
          <li>
            权重为 0 的已启用后端不参与自动首选，但会参与失败回退，也可通过{' '}
            <code>X-Backend-ID</code> 显式指定；停用的后端既不可指定也不参与回退。
          </li>
          <li>流式响应开始返回后再中断，不会回退。全部后端失败时，返回最后一次尝试的错误。</li>
        </ol>
        <p className="mt-2">
          拖动手柄调整顺序。键盘聚焦手柄后按空格拿起，方向键移动，空格放下，Esc 取消。
        </p>
      </details>
    </div>
  )
}

function timeout(ms?: number) {
  if (!ms) return '∞'
  return ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`
}

function Identity({
  backend,
  connections,
  modelName,
  modelProvider,
}: {
  backend: BackendConfig
  connections: Map<string, Connection>
  modelName: string
  modelProvider: ListedModel['provider']
}) {
  const issue = backendConnectionIssue(backend, modelProvider, connections)
  const connection = connections.get(backend.connectionId)
  const name = connection?.name || backend.connectionId
  return (
    <div className="space-y-1 break-all">
      <div className="font-mono text-sm font-medium">{backend.id}</div>
      <Link
        to="/connections"
        className={cn(
          'flex items-start gap-1 text-xs hover:underline',
          issue === 'unset' ? 'text-warning' : issue ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        <Link2 className="mt-0.5 size-3 shrink-0" />
        {issue === 'unset' && '未配置连接'}
        {issue === 'missing' && `连接不存在 · ${backend.connectionId}`}
        {issue === 'incompatible' && `Provider 不匹配 · ${name}`}
        {!issue && name}
      </Link>
      {backend.model && backend.model !== modelName && (
        <span className="tag" title="上游模型">
          <ArrowRight className="size-3 shrink-0" />
          {backend.model}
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
    <label className="flex items-center gap-1.5 text-xs text-foreground md:flex-col md:items-start">
      <Switch
        aria-label={`启用后端 ${b.id}`}
        disabled={busy}
        checked={b.enabled}
        onCheckedChange={(value) => onToggle(b, 'enabled', value)}
      />
      {b.enabled ? '启用' : '停用'}
    </label>
  )
  const identity = (
    <Identity
      backend={b}
      connections={connections}
      modelName={model.model}
      modelProvider={model.provider}
    />
  )
  const ratio = b.enabled && totalWeight > 0 ? (b.weight / totalWeight) * 100 : 0
  const share = `${ratio.toFixed(1)}%`
  const shareLabel = `配置权重占比 ${share}`
  const weight = (
    <div className="space-y-1 tabular-nums">
      <div>{b.weight}</div>
      {b.enabled && b.weight === 0 ? (
        <span
          className="tag border-warning/20 bg-warning/10 text-warning"
          title="权重为 0：不参与自动首选，但仍参与失败回退，也可通过 X-Backend-ID 显式指定"
        >
          不自动首选
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <div
            className="h-1 w-9 overflow-hidden rounded-full bg-input"
            role="img"
            title={shareLabel}
            aria-label={shareLabel}
          >
            <div
              className={cn(
                'h-full rounded-full',
                model.loadBalancingStrategy === 'weighted' ? 'bg-info' : 'bg-muted-foreground/45'
              )}
              style={{ width: `${ratio}%` }}
            />
          </div>
          {share}
        </div>
      )}
    </div>
  )
  const limits = (
    <div className="space-y-0.5 text-xs tabular-nums">
      <p>并发 {b.maxConcurrentRequests || '∞'}</p>
      <p className="text-muted-foreground">流式 TTFT {timeout(b.streamingTTFTTimeout)}</p>
      <p className="text-muted-foreground">非流式 TTFT {timeout(b.nonStreamingTTFTTimeout)}</p>
    </div>
  )
  const recording = (
    <div className="flex flex-wrap gap-3 text-xs text-foreground md:flex-col md:gap-1">
      <label className="inline-flex min-h-6 items-center gap-1.5">
        <Switch
          size="sm"
          aria-label={`${b.id} 录制请求`}
          checked={!!b.recordRequests}
          disabled={busy}
          onCheckedChange={(value) => onToggle(b, 'recordRequests', value)}
        />
        请求
      </label>
      <label
        className={cn(
          'inline-flex min-h-6 items-center gap-1.5',
          !b.recordRequests && 'text-muted-foreground'
        )}
      >
        <Switch
          size="sm"
          aria-label={`${b.id} 录制响应`}
          checked={!!b.recordResponses}
          disabled={busy || !b.recordRequests}
          onCheckedChange={(value) => onToggle(b, 'recordResponses', value)}
        />
        响应
      </label>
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
      <article className={cn('mobile-row', classes)} ref={setNodeRef} style={style}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-2">
            {order}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || index === 0}
              onClick={() => onReorderBackends(index, index - 1)}
            >
              <ArrowUp />
              上移
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || index === count - 1}
              onClick={() => onReorderBackends(index, index + 1)}
            >
              <ArrowDown />
              下移
            </Button>
          </div>
          {actions}
        </div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">{identity}</div>
          <div className="shrink-0">{enabled}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <h4 className="hint mb-1" title={weightTitle}>配置权重</h4>
            {weight}
          </div>
          <div>
            <h4 className="hint mb-1">限制</h4>
            {limits}
          </div>
        </div>
        <div className="flex items-center justify-between border-t pt-2">
          <span className="hint">录制</span>
          {recording}
        </div>
      </article>
    )
  return (
    <tr ref={setNodeRef} style={style} className={classes}>
      <td>{order}</td>
      <td>{enabled}</td>
      <td>{identity}</td>
      <td>{weight}</td>
      <td>{limits}</td>
      <td>{recording}</td>
      <td>{actions}</td>
    </tr>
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
                  <th className="w-[76px]">顺序</th>
                  <th className="w-14">状态</th>
                  <th>Backend</th>
                  <th className="w-[116px]" title={weightTitle}>配置权重</th>
                  <th className="w-[146px]">限制</th>
                  <th className="w-20">录制</th>
                  <th className="w-[90px] text-right">操作</th>
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
        )}
      </SortableContext>
    </DndContext>
  )
}

export function ModelDetails(props: Props) {
  const { model, connections, onEditModel, onEditBackend, onDelete, busy } = props
  const { primaryEligible, enabledValid, issues } = modelStatus(model, connections)
  const options = { ...defaults, ...model.minErrorRateOptions }
  return (
    <section className="panel min-w-0" aria-label={`${model.model} 模型详情`}>
      <header className="space-y-3 border-b p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="min-w-0 break-all text-lg font-semibold">{model.model}</h2>
          <div className="flex flex-wrap gap-1.5">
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
        <div className="flex flex-wrap items-center gap-1.5">
          {model.group && <span className="tag">分组 · {model.group}</span>}
          <ProviderBadge provider={model.provider} />
          <span className="tag">
            {strategies[model.loadBalancingStrategy]}
            {model.loadBalancingStrategy === 'min-error-rate' &&
              ` · 熔断 ${Number((options.circuitBreakerThreshold * 100).toFixed(2))}% · 窗口 ${options.timeWindowMinutes}m · ≥${options.minRequests} 请求`}
          </span>
          <span
            className={cn('tag', model.enableAffinity ? 'text-success' : 'text-muted-foreground')}
          >
            会话亲和{model.enableAffinity ? '已开启' : '未开启'}
          </span>
        </div>
        {!!issues.length && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 p-3 text-sm text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 space-y-1 break-all">
              {issues.map(({ label, ids }) => (
                <p key={label}>
                  <strong>{label}</strong>
                  {ids.length > 0 && ` · ${ids.join('、')}`}
                </p>
              ))}
              {!primaryEligible && (
                <p>
                  {enabledValid > 0 &&
                    '当前没有可自动首选的后端（已有已启用但权重为 0 的后端，仅支持失败回退或 X-Backend-ID 显式指定）。'}
                  请至少启用一个权重 &gt; 0 且连接有效的后端。
                </p>
              )}
              <Link
                to="/connections"
                className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
              >
                管理共享连接
                <ArrowRight className="size-3" />
              </Link>
            </div>
          </div>
        )}
      </header>
      <div className="flex items-center justify-between gap-2 p-4 sm:px-5">
        <h3 className="font-semibold">
          后端 <span className="ml-1 text-muted-foreground">{model.backends.length}</span>
        </h3>
        <Button size="sm" disabled={busy} onClick={() => onEditBackend()}>
          <Plus />
          添加后端
        </Button>
      </div>
      {model.backends.length ? (
        <>
          <FallbackRules strategy={model.loadBalancingStrategy} />
          <BackendOrder details={props} />
        </>
      ) : (
        <p className="px-5 pb-6 text-muted-foreground">
          添加后端并选择共享连接后，即可开始路由请求。
        </p>
      )}
    </section>
  )
}
