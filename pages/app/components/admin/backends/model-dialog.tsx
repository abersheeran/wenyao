import { useState } from 'react'
import {
  useAdminApi,
  type ModelConfig,
  type LoadBalancingStrategy,
  type ProviderType,
} from '~/apis'
import { FormDialog } from '../../ui/confirm-dialog'
import Input from '../../ui/input'
import { Switch } from '../../ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { ProviderField } from '../common'
import { defaults, strategies } from './model-status'

const parameters = [
  { name: 'minRequests', label: '最小请求数', min: 1, max: undefined, step: 1 },
  { name: 'circuitBreakerThreshold', label: '熔断阈值（0–1）', min: 0, max: 1, step: 'any' },
  { name: 'epsilon', label: '平滑参数 ε', min: 0, max: undefined, step: 'any' },
  { name: 'timeWindowMinutes', label: '统计窗口（分钟）', min: 1, max: 43200, step: 1 },
] as const

export function ModelDialog({
  model,
  initialGroup,
  groupNames,
  onSaved,
  onClose,
}: {
  model?: ModelConfig
  initialGroup: string
  groupNames: string[]
  onSaved: (model: ModelConfig) => void
  onClose: () => void
}) {
  const api = useAdminApi()
  const [provider, setProvider] = useState<ProviderType>(model?.provider ?? 'openai')
  const [strategy, setStrategy] = useState<LoadBalancingStrategy>(
    model?.loadBalancingStrategy ?? 'weighted'
  )
  const [affinity, setAffinity] = useState(model?.enableAffinity ?? false)
  const options = { ...defaults, ...model?.minErrorRateOptions }

  return (
    <FormDialog
      title={model ? '编辑模型' : '添加模型'}
      description="模型名称全局唯一。后端只能使用同一 Provider 的连接。"
      onClose={onClose}
      confirmLabel={model ? '保存' : '添加模型'}
      successMessage={model ? '模型已更新' : '模型已添加'}
      onConfirm={async (form) => {
        const group = String(form.get('group')).trim()
        const name = model?.model ?? String(form.get('model')).trim()
        if (!name) throw new Error('请输入模型名称。')
        if (group.length > 64) throw new Error('分组名去除首尾空白后不能超过 64 个字符。')
        const minErrorRateOptions =
          strategy === 'min-error-rate'
            ? {
                minRequests: Number(form.get('minRequests')),
                circuitBreakerThreshold: Number(form.get('circuitBreakerThreshold')),
                epsilon: Number(form.get('epsilon')),
                timeWindowMinutes: Number(form.get('timeWindowMinutes')),
              }
            : undefined
        if (minErrorRateOptions && minErrorRateOptions.epsilon <= 0)
          throw new Error('平滑参数 ε 必须大于 0。')
        const payload = {
          group,
          loadBalancingStrategy: strategy,
          enableAffinity: affinity,
          minErrorRateOptions,
        }
        const saved = model
          ? await api.updateModel(model.model, payload)
          : await api.addModel({ ...payload, model: name, provider })
        onSaved(saved)
      }}
    >
      <div className="field">
        <label htmlFor="model-name">模型名称</label>
        <Input
          id="model-name"
          required
          name="model"
          defaultValue={model?.model}
          disabled={!!model}
          placeholder="客户端请求的模型名"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ProviderField value={provider} onChange={setProvider} disabled={!!model} />
        <div className="field">
          <label htmlFor="model-group">分组（可选）</label>
          <Input
            id="model-group"
            list="group-names"
            name="group"
            defaultValue={model?.group ?? initialGroup}
            placeholder="留空表示未分组"
            aria-describedby="group-help"
          />
          <datalist id="group-names">
            {groupNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <p id="group-help" className="hint">
            自由填写，最多 64 个字符，仅用于筛选。
          </p>
        </div>
      </div>
      <div className="field-group">
        <div className="field">
          <label htmlFor="strategy">负载均衡策略</label>
          <Select
            value={strategy}
            onValueChange={(value) => setStrategy(value as LoadBalancingStrategy)}
          >
            <SelectTrigger id="strategy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(strategies).map(([value, label]) => (
                <SelectItem key={value} value={value} description={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <fieldset
          disabled={strategy !== 'min-error-rate'}
          hidden={strategy !== 'min-error-rate'}
          className="grid min-w-0 grid-cols-2 gap-3"
        >
          {parameters.map(({ name, label, min, max, step }) => (
            <div key={name} className="field">
              <label htmlFor={name}>{label}</label>
              <Input
                id={name}
                name={name}
                type="number"
                required
                step={step}
                min={min}
                max={max}
                defaultValue={options[name]}
              />
            </div>
          ))}
        </fieldset>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="field">
          <label htmlFor="affinity">会话亲和</label>
          <p className="hint">相同 X-Session-ID 的请求优先使用已绑定的后端。</p>
        </div>
        <Switch id="affinity" checked={affinity} onCheckedChange={setAffinity} />
      </div>
    </FormDialog>
  )
}
