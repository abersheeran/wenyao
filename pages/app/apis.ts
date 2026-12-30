export type LoadBalancingStrategy = 'weighted' | 'lowest-ttft' | 'min-error-rate'

export type ProviderType = 'openai' | 'bedrock' | 'jev'

export type OpenAIConfig = {
  url: string
  apiKey: string
}

export type JevConfig = OpenAIConfig

export type BedrockConfig = {
  region: string
  accessKeyId: string
  secretAccessKey: string
}

export type Connection = { id: string; name: string } & (
  | { provider: 'openai'; openaiConfig: OpenAIConfig }
  | { provider: 'bedrock'; bedrockConfig: BedrockConfig }
  | { provider: 'jev'; jevConfig: JevConfig }
)

export type ConnectionConfig =
  | { openaiConfig: OpenAIConfig }
  | { bedrockConfig: BedrockConfig }
  | { jevConfig: JevConfig }

export type BackendConfig = {
  id: string
  provider: ProviderType
  weight: number
  enabled: boolean
  model?: string // Optional: Override the model name when forwarding to this backend
  streamingTTFTTimeout?: number // Optional: TTFT timeout in milliseconds for streaming requests
  nonStreamingTTFTTimeout?: number // Optional: TTFT timeout in milliseconds for non-streaming requests
  recordRequests?: boolean // Optional: Record all requests (URL, headers, body) to D1 and R2
  recordResponses?: boolean // Optional: Record responses when request recording is enabled
  maxConcurrentRequests?: number // Optional: Maximum concurrent requests (undefined/0 = no limit, >0 = specific limit)
  connectionId: string
}

export type MinErrorRateOptions = {
  minRequests?: number
  circuitBreakerThreshold?: number
  epsilon?: number
  timeWindowMinutes?: number
}

export type ModelConfig = {
  model: string
  group: string
  provider: ProviderType
  backends: BackendConfig[]
  loadBalancingStrategy: LoadBalancingStrategy
  minErrorRateOptions?: MinErrorRateOptions
  enableAffinity?: boolean
}

export type BackendStats = {
  model: string
  backendId: string
  totalRequests: number
  successfulRequests: number
  failedRequests: number
  successRate: number
  averageStreamingTTFT: number
  averageNonStreamingTTFT: number
  ttftSamples: number[]
}

export type StatsDataPoint = {
  model: string
  backendId: string
  timestamp: string | Date
  totalRequests: number
  successfulRequests: number
  failedRequests: number
  successRate: number
  averageStreamingTTFT: number
  averageNonStreamingTTFT: number
  requestsInPeriod: number
}

export type HistoricalStatsData = Record<string, Record<string, StatsDataPoint[]>>

export type HistoricalStatsResponse = {
  model: string
  backendId: string
  dataPoints: StatsDataPoint[]
  startTime?: string | Date
  endTime?: string | Date
  message?: string
}

export type ApiKey = {
  key: string
  description: string
  models: string[]
  createdAt: string | Date
  lastUsedAt?: string | Date
}

export type RecordedRequest = {
  _id?: string
  backendId: string
  model: string
  timestamp: string | Date
  url: string
  headers: Record<string, string>
  body: string
  response: {
    status: number | null
    headers: Record<string, string> | null
    body: string
    bodyEncoding: 'utf8' | 'base64'
    error: string | null
    truncated: boolean
    completedAt: string
  } | null
}

export type AffinityMapping = {
  model: string
  sessionId: string
  backendId: string
  createdAt: string | Date
  lastAccessedAt: string | Date
  accessCount: number
}

export class AdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message)
    this.name = 'AdminApiError'
  }
}

export function getAdminApiKey(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return localStorage.getItem('adminApiKey')
  } catch {
    return null
  }
}

const apiBase = import.meta.env.VITE_API_BASE
const base = apiBase ? `${String(apiBase).replace(/\/$/, '')}/admin` : '/admin'

async function parseErrorResponse(res: Response, fallback: string): Promise<AdminApiError> {
  const body = await res.json().catch(() => null)
  const message = typeof body?.error === 'string' && body.error.trim() ? body.error : fallback
  return new AdminApiError(message, res.status)
}

async function request(
  url: string,
  fallback: string,
  init: RequestInit = {},
  key = getAdminApiKey(),
  notifyUnauthorized = true
) {
  const headers = new Headers(init.headers)
  if (key) headers.set('Authorization', `Bearer ${key}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  const storedKey = getAdminApiKey()
  const res = await fetch(url, { ...init, headers })
  if (!res.ok) {
    const error = await parseErrorResponse(res, fallback)
    // Late responses from the previous session must not invalidate a new key.
    if (
      notifyUnauthorized &&
      res.status === 401 &&
      typeof window !== 'undefined' &&
      storedKey === getAdminApiKey()
    ) {
      window.dispatchEvent(
        new CustomEvent('wenyao:unauthorized', { detail: { message: error.message } })
      )
    }
    throw error
  }
  return res
}

export async function validateAdminKey(key: string) {
  const response = await request(`${base}/models`, '无法验证管理密钥', {}, key, false)
  if (!Array.isArray((await response.json().catch(() => null))?.models)) {
    throw new Error('管理接口返回的模型列表无效，请检查服务地址。')
  }
}

function createAdminApi() {
  return {
    // Shared connection operations
    async listConnections(): Promise<Connection[]> {
      const res = await request(`${base}/connections`, '读取共享连接列表失败')
      const data = await res.json()
      return data.connections ?? []
    },
    async getConnection(id: string): Promise<Connection> {
      const res = await request(`${base}/connections/${encodeURIComponent(id)}`, '读取共享连接失败')
      const data = await res.json()
      return data.connection
    },
    async createConnection(
      payload: { id: string; name?: string } & (
        | { provider: 'openai'; openaiConfig: OpenAIConfig }
        | { provider: 'bedrock'; bedrockConfig: BedrockConfig }
        | { provider: 'jev'; jevConfig: JevConfig }
      )
    ): Promise<Connection> {
      const res = await request(`${base}/connections`, '创建连接失败', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      return data.connection
    },
    async updateConnection(
      id: string,
      updates: { name: string } | ({ name?: string } & ConnectionConfig)
    ): Promise<Connection> {
      const res = await request(`${base}/connections/${encodeURIComponent(id)}`, '保存连接失败', {
        method: 'PUT',
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      return data.connection
    },
    async deleteConnection(id: string): Promise<void> {
      await request(`${base}/connections/${encodeURIComponent(id)}`, '删除连接失败', {
        method: 'DELETE',
      })
    },

    // Model-level operations
    async listModels(): Promise<
      (ModelConfig & { backends: (BackendConfig & { trafficRatio: number })[] })[]
    > {
      const res = await request(`${base}/models`, '读取模型列表失败')
      const data = await res.json()
      return data.models ?? []
    },
    async getModel(
      model: string
    ): Promise<ModelConfig & { backends: (BackendConfig & { trafficRatio: number })[] }> {
      const res = await request(`${base}/models/${encodeURIComponent(model)}`, '读取模型失败')
      const data = await res.json()
      return data.model
    },
    async addModel(
      payload: Omit<ModelConfig, 'backends' | 'group'> & {
        backends?: BackendConfig[]
        group?: string
      }
    ): Promise<ModelConfig> {
      const res = await request(`${base}/models`, '添加模型失败', {
        method: 'POST',
        body: JSON.stringify({ ...payload, backends: payload.backends ?? [] }),
      })
      const data = await res.json()
      return data.model
    },
    async updateModel(
      model: string,
      updates: {
        group?: string
        loadBalancingStrategy?: LoadBalancingStrategy
        backends?: BackendConfig[]
        minErrorRateOptions?: MinErrorRateOptions
        enableAffinity?: boolean
      }
    ): Promise<ModelConfig> {
      const res = await request(`${base}/models/${encodeURIComponent(model)}`, '保存模型失败', {
        method: 'PUT',
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      return data.model
    },
    async deleteModel(model: string): Promise<void> {
      await request(`${base}/models/${encodeURIComponent(model)}`, '删除模型失败', {
        method: 'DELETE',
      })
    },

    // Backend operations within models
    async reorderBackends(model: string, backendIds: string[]): Promise<ModelConfig> {
      const res = await request(
        `${base}/models/${encodeURIComponent(model)}/backend-order`,
        '调整后端顺序失败',
        {
          method: 'PUT',
          body: JSON.stringify({ backendIds }),
        }
      )
      const data = await res.json()
      return data.model
    },
    async listBackends(model: string): Promise<(BackendConfig & { trafficRatio: number })[]> {
      const res = await request(
        `${base}/models/${encodeURIComponent(model)}/backends`,
        '读取后端列表失败'
      )
      const data = await res.json()
      return data.backends ?? []
    },
    async addBackend(model: string, payload: BackendConfig): Promise<ModelConfig> {
      const res = await request(
        `${base}/models/${encodeURIComponent(model)}/backends`,
        '添加后端失败',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      )
      const data = await res.json()
      return data.model
    },
    async updateBackend(
      model: string,
      backendId: string,
      updates: Partial<Omit<BackendConfig, 'id'>>
    ): Promise<ModelConfig> {
      const res = await request(
        `${base}/models/${encodeURIComponent(model)}/backends/${encodeURIComponent(backendId)}`,
        '保存后端失败',
        {
          method: 'PUT',
          body: JSON.stringify(updates),
        }
      )
      const data = await res.json()
      return data.model
    },
    async deleteBackend(model: string, backendId: string): Promise<void> {
      await request(
        `${base}/models/${encodeURIComponent(model)}/backends/${encodeURIComponent(backendId)}`,
        '删除后端失败',
        {
          method: 'DELETE',
        }
      )
    },

    // Prometheus Metrics
    async getPrometheusMetrics(): Promise<string> {
      const res = await request(`${base}/metrics`, '读取 Prometheus 指标失败')
      return await res.text()
    },

    // Historical stats operations (near-realtime aggregated from D1)
    async getHistoricalStats(
      model: string,
      backendId: string,
      startTime?: Date,
      endTime?: Date,
      intervalMinutes?: number
    ): Promise<HistoricalStatsResponse> {
      const params = new URLSearchParams()
      if (startTime) params.append('startTime', startTime.toISOString())
      if (endTime) params.append('endTime', endTime.toISOString())
      if (intervalMinutes !== undefined) params.append('intervalMinutes', String(intervalMinutes))

      const queryString = params.toString()
      const url = `${base}/stats/history/${encodeURIComponent(model)}/${encodeURIComponent(backendId)}${queryString ? `?${queryString}` : ''}`

      const res = await request(url, '读取历史统计失败')
      return await res.json()
    },
    async getAllHistoricalStats(
      startTime?: Date,
      endTime?: Date,
      intervalMinutes?: number
    ): Promise<HistoricalStatsData> {
      const params = new URLSearchParams()
      if (startTime) params.append('startTime', startTime.toISOString())
      if (endTime) params.append('endTime', endTime.toISOString())
      if (intervalMinutes !== undefined) params.append('intervalMinutes', String(intervalMinutes))

      const queryString = params.toString()
      const url = `${base}/stats/history${queryString ? `?${queryString}` : ''}`

      const res = await request(url, '读取历史统计失败')
      const data = await res.json()
      return data.history ?? {}
    },

    // API Key operations
    async listApiKeys(): Promise<ApiKey[]> {
      const res = await request(`${base}/apikeys`, '读取代理密钥列表失败')
      const data = await res.json()
      return data.apiKeys ?? []
    },
    async getApiKey(key: string): Promise<ApiKey> {
      const res = await request(`${base}/apikeys/${encodeURIComponent(key)}`, '读取代理密钥失败')
      const data = await res.json()
      return data.apiKey
    },
    async createApiKey(payload: {
      key: string
      description: string
      models: string[]
    }): Promise<ApiKey> {
      const res = await request(`${base}/apikeys`, '添加代理密钥失败', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      return data.apiKey
    },
    async updateApiKey(
      key: string,
      updates: { description?: string; models?: string[] }
    ): Promise<ApiKey> {
      const res = await request(`${base}/apikeys/${encodeURIComponent(key)}`, '保存代理密钥失败', {
        method: 'PUT',
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      return data.apiKey
    },
    async deleteApiKey(key: string): Promise<void> {
      await request(`${base}/apikeys/${encodeURIComponent(key)}`, '删除代理密钥失败', {
        method: 'DELETE',
      })
    },

    // Recorded requests operations
    async listRecordedRequests(params?: {
      backendId?: string
      model?: string
      startTime?: Date
      endTime?: Date
      limit?: number
      offset?: number
    }): Promise<{ requests: RecordedRequest[]; total: number; limit: number; offset: number }> {
      const queryParams = new URLSearchParams()
      if (params?.backendId) queryParams.append('backendId', params.backendId)
      if (params?.model) queryParams.append('model', params.model)
      if (params?.startTime) queryParams.append('startTime', params.startTime.toISOString())
      if (params?.endTime) queryParams.append('endTime', params.endTime.toISOString())
      if (params?.limit) queryParams.append('limit', params.limit.toString())
      if (params?.offset) queryParams.append('offset', params.offset.toString())

      const url = `${base}/recorded-requests${queryParams.toString() ? `?${queryParams.toString()}` : ''}`
      const res = await request(url, '读取录制列表失败')
      return await res.json()
    },

    async getRecordedRequest(id: string): Promise<RecordedRequest> {
      const res = await request(
        `${base}/recorded-requests/${encodeURIComponent(id)}`,
        '读取录制内容失败'
      )
      const data = await res.json()
      return data.request
    },

    async deleteRecordedRequests(params?: {
      backendId?: string
      model?: string
      startTime?: Date
      endTime?: Date
    }): Promise<{ deletedCount: number }> {
      const queryParams = new URLSearchParams()
      if (params?.backendId) queryParams.append('backendId', params.backendId)
      if (params?.model) queryParams.append('model', params.model)
      if (params?.startTime) queryParams.append('startTime', params.startTime.toISOString())
      if (params?.endTime) queryParams.append('endTime', params.endTime.toISOString())

      const url = `${base}/recorded-requests${queryParams.toString() ? `?${queryParams.toString()}` : ''}`
      const res = await request(url, '删除录制内容失败', {
        method: 'DELETE',
      })
      return await res.json()
    },

    // ===== Affinity Management APIs =====

    async listAffinityMappings(params?: {
      model?: string
      backendId?: string
      limit?: number
      offset?: number
    }): Promise<{ mappings: AffinityMapping[]; total: number; limit: number; offset: number }> {
      const queryParams = new URLSearchParams()
      if (params?.model) queryParams.append('model', params.model)
      if (params?.backendId) queryParams.append('backendId', params.backendId)
      if (params?.limit !== undefined) queryParams.append('limit', params.limit.toString())
      if (params?.offset !== undefined) queryParams.append('offset', params.offset.toString())

      const url = `${base}/affinity${queryParams.toString() ? `?${queryParams.toString()}` : ''}`
      const res = await request(url, '读取亲和映射列表失败')
      return await res.json()
    },

    async getAffinityMapping(
      model: string,
      sessionId: string
    ): Promise<{ model: string; sessionId: string; backendId: string }> {
      const url = `${base}/affinity/${encodeURIComponent(model)}/${encodeURIComponent(sessionId)}`
      const res = await request(url, '读取亲和映射失败')
      return await res.json()
    },

    async deleteAffinityMapping(model: string, sessionId: string): Promise<{ message: string }> {
      const url = `${base}/affinity/${encodeURIComponent(model)}/${encodeURIComponent(sessionId)}`
      const res = await request(url, '删除亲和映射失败', {
        method: 'DELETE',
      })
      return await res.json()
    },

    async clearAffinityMappings(filter: {
      model?: string
      sessionId?: string
      backendId?: string
    }): Promise<{ message: string; deletedCount: number }> {
      const queryParams = new URLSearchParams()
      if (filter.model) queryParams.append('model', filter.model)
      if (filter.sessionId) queryParams.append('sessionId', filter.sessionId)
      if (filter.backendId) queryParams.append('backendId', filter.backendId)

      const url = `${base}/affinity${queryParams.toString() ? `?${queryParams.toString()}` : ''}`
      const res = await request(url, '批量清除亲和映射失败', {
        method: 'DELETE',
      })
      return await res.json()
    },
  }
}

// Methods read the current key per request. Keep their identities stable for effects.
const adminApi = createAdminApi()
export function useAdminApi() {
  return adminApi
}
export type AdminApi = ReturnType<typeof useAdminApi>
