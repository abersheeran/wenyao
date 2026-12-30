import { useState } from 'react'
import { Link } from 'react-router'
import { useAdminApi, type Connection, type BackendConfig, type ModelConfig } from '~/apis'
import { getConnectionConfigDisplay, getProviderDisplayName } from '~/config/provider-config'
import { FormDialog } from '../../ui/confirm-dialog'
import Input from '../../ui/input'
import { Switch } from '../../ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'

export function BackendDialog({
  model,
  backend,
  connections,
  onClose,
  onSaved,
}: {
  model: ModelConfig
  backend?: BackendConfig
  connections: Connection[]
  onClose: () => void
  onSaved: () => void
}) {
  const api = useAdminApi()
  const [connectionId, setConnectionId] = useState(backend?.connectionId ?? '')
  const [enabled, setEnabled] = useState(backend?.enabled ?? true)
  const [recordRequests, setRequests] = useState(backend?.recordRequests ?? false)
  const [recordResponses, setResponses] = useState(backend?.recordResponses ?? false)
  const valid = connections.some((c) => c.id === connectionId)
  return (
    <FormDialog
      title={backend ? '编辑后端' : '添加后端'}
      description={`${model.model} · ${getProviderDisplayName(model.provider)}`}
      confirmLabel={backend ? '保存' : '添加后端'}
      successMessage={backend ? '后端已更新' : '已添加后端'}
      disabled={!valid}
      onClose={onClose}
      onConfirm={async (form) => {
        const id = backend?.id ?? String(form.get('id')).trim()
        if (!id) throw new Error('请输入 Backend ID。')
        const override = String(form.get('override')).trim()
        const settings = {
          connectionId,
          provider: model.provider,
          enabled,
          recordRequests,
          recordResponses,
          weight: Number(form.get('weight')),
          // The partial update ignores an omitted mapping. Explicitly forward the original name when clearing it.
          model: override || (backend?.model ? model.model : undefined),
          maxConcurrentRequests: Number(form.get('concurrency')),
          streamingTTFTTimeout: Number(form.get('streaming')),
          nonStreamingTTFTTimeout: Number(form.get('nonStreaming')),
        }
        if (backend) await api.updateBackend(model.model, backend.id, settings)
        else await api.addBackend(model.model, { id, ...settings })
        onSaved()
      }}
    >
      <div className="flex items-end gap-4">
        <div className="field flex-1">
          <label htmlFor="backend-id">Backend ID</label>
          <Input
            id="backend-id"
            required
            name="id"
            defaultValue={backend?.id}
            disabled={!!backend}
          />
        </div>
        <div className="flex h-9 items-center gap-2">
          <label htmlFor="enabled">启用</label>
          <Switch id="enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </div>
      <div className="field-group">
        <div className="field">
          <label htmlFor="backend-connection">共享连接</label>
          {connections.length ? (
            <Select required value={valid ? connectionId : ''} onValueChange={setConnectionId}>
              <SelectTrigger id="backend-connection">
                <SelectValue placeholder="选择同一 Provider 的连接" />
              </SelectTrigger>
              <SelectContent>
                {connections.map((c) => (
                  <SelectItem
                    key={c.id}
                    value={c.id}
                    description={`${c.id} · ${getConnectionConfigDisplay(c)}`}
                  >
                    {c.name || c.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="hint">
              暂无可用连接，请先
              <Link className="text-link" to="/connections">
                添加连接
              </Link>
              。
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="override">上游模型（可选）</label>
          <Input
            id="override"
            name="override"
            defaultValue={backend?.model}
            placeholder="留空沿用客户端请求的模型名"
          />
        </div>
      </div>
      <div className="field-group">
        <div className="grid grid-cols-2 gap-3">
          <div className="field">
            <label htmlFor="weight">权重</label>
            <Input
              required
              id="weight"
              name="weight"
              type="number"
              step="any"
              min={0}
              defaultValue={backend?.weight ?? 1}
            />
          </div>
          <div className="field">
            <label htmlFor="concurrency">最大并发数</label>
            <Input
              id="concurrency"
              name="concurrency"
              type="number"
              step={1}
              min={0}
              defaultValue={backend?.maxConcurrentRequests ?? 0}
            />
          </div>
          <div className="field">
            <label htmlFor="streaming">流式 TTFT（ms）</label>
            <Input
              id="streaming"
              name="streaming"
              type="number"
              min={0}
              step="any"
              defaultValue={backend?.streamingTTFTTimeout ?? 0}
            />
          </div>
          <div className="field">
            <label htmlFor="nonStreaming">非流式 TTFT（ms）</label>
            <Input
              id="nonStreaming"
              name="nonStreaming"
              type="number"
              min={0}
              step="any"
              defaultValue={backend?.nonStreamingTTFTTimeout ?? 0}
            />
          </div>
        </div>
        <p className="hint">
          权重为 0 时不参与自动首选，但仍参与失败回退，且可通过 <code>X-Backend-ID</code>{' '}
          显式指定。并发与超时填 0 或留空表示不限制。
        </p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-5">
          <div className="flex items-center gap-2">
            <label htmlFor="requests">录制请求</label>
            <Switch id="requests" checked={recordRequests} onCheckedChange={setRequests} />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="responses">录制响应</label>
            <Switch
              id="responses"
              disabled={!recordRequests}
              checked={recordResponses}
              onCheckedChange={setResponses}
            />
          </div>
        </div>
        <p className="hint">
          请求录制包含地址、请求头与正文。响应录制依赖请求录制，每条响应体最多保留 10 MiB。
        </p>
      </div>
    </FormDialog>
  )
}
