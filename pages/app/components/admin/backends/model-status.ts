import type {
  BackendConfig,
  Connection,
  LoadBalancingStrategy,
  ModelConfig,
  ProviderType,
} from '~/apis'

export const strategies: Record<LoadBalancingStrategy, string> = {
  weighted: '按权重分配',
  'lowest-ttft': '最低 TTFT',
  'min-error-rate': '最小错误率',
}
export const defaults = {
  minRequests: 20,
  circuitBreakerThreshold: 0.9,
  epsilon: 0.001,
  timeWindowMinutes: 15,
}

type ConnectionIssue = 'unset' | 'missing' | 'incompatible'

export const connectionIssueLabels = {
  unset: '未配置连接',
  missing: '连接不存在',
  incompatible: 'Provider 不匹配',
}

export function backendConnectionIssue(
  backend: BackendConfig,
  modelProvider: ProviderType,
  connections: Map<string, Connection>
): ConnectionIssue | null {
  const id = backend.connectionId
  if (!id) return 'unset'
  if (!connections.has(id)) return 'missing'
  if (connections.get(id)!.provider !== modelProvider || backend.provider !== modelProvider)
    return 'incompatible'
  return null
}

export function modelStatus(model: ModelConfig, connections: Map<string, Connection>) {
  let primaryEligible = 0
  let enabledValid = 0
  const connectionIssues: Record<ConnectionIssue, { label: string; ids: string[] }> = {
    unset: { label: connectionIssueLabels.unset, ids: [] },
    missing: { label: connectionIssueLabels.missing, ids: [] },
    incompatible: { label: connectionIssueLabels.incompatible, ids: [] },
  }
  for (const backend of model.backends) {
    const issue = backendConnectionIssue(backend, model.provider, connections)
    if (issue) connectionIssues[issue].ids.push(backend.id)
    else if (backend.enabled) {
      enabledValid++
      if (backend.weight > 0) primaryEligible++
    }
  }
  const issues = Object.values(connectionIssues).filter(({ ids }) => ids.length > 0)
  if (!primaryEligible) issues.unshift({ label: '无可自动首选后端', ids: [] })
  return { primaryEligible, enabledValid, issues }
}
