import { useState } from 'react'
import { Check, Shuffle } from 'lucide-react'
import { useAdminApi, type ApiKey, type ModelConfig } from '~/apis'
import { getModelSections } from '../model-groups'
import { Button } from '../../ui/button'
import { FormDialog } from '../../ui/confirm-dialog'
import Input from '../../ui/input'
import { CopyButton, MaskedKey, SecretInput } from '../../ui/secret'

function generateKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return 'sk-' + Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

export function ApiKeyDialog({
  entry,
  availableModels,
  onSaved,
  onClose,
}: {
  entry?: ApiKey
  availableModels: ModelConfig[]
  onSaved: () => void
  onClose: () => void
}) {
  const api = useAdminApi()
  const [draft, setDraft] = useState('')
  const [selected, setSelected] = useState(() => new Set(entry?.models))
  const sections = getModelSections(availableModels)
  const grouped = sections.some((section) => section.group)
  const missing =
    entry?.models.filter((name) => !availableModels.some((item) => item.model === name)) ?? []
  const toggle = (names: string[], checked: boolean) => {
    const next = new Set(selected)
    names.forEach((name) => (checked ? next.add(name) : next.delete(name)))
    setSelected(next)
  }
  return (
    <FormDialog
      title={entry ? '编辑 API Key' : '添加 API Key'}
      description="仅授权所需的模型。变更最多 10 秒后生效。"
      onClose={onClose}
      confirmLabel={entry ? '保存' : '添加 API Key'}
      successMessage={entry ? '授权已更新' : '已添加 API Key'}
      disabled={!selected.size}
      onConfirm={async (form) => {
        const description = String(form.get('description')).trim()
        const models = [...selected]
        if (!description) throw new Error('请填写密钥描述。')
        if (entry) await api.updateApiKey(entry.key, { description, models })
        else {
          if (!draft.trim()) throw new Error('请填写或生成密钥。')
          await api.createApiKey({ key: draft.trim(), description, models })
        }
        onSaved()
      }}
    >
      {entry ? (
        <div className="field-group">
          <MaskedKey value={entry.key} />
        </div>
      ) : (
        <div className="field">
          <div className="flex items-center justify-between">
            <label htmlFor="new-key" className="font-medium">
              API Key
            </label>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(generateKey())}>
              <Shuffle />
              生成随机密钥
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <SecretInput
              id="new-key"
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="sk-…"
            />
            <CopyButton value={draft} />
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="key-description">描述</label>
        <Input
          id="key-description"
          name="description"
          defaultValue={entry?.description}
          required
          placeholder="应用名称或用途"
        />
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">授权模型</h3>
        <div className="max-h-[38dvh] divide-y overflow-y-auto rounded-lg border">
          {sections.map((section) => {
            const names = section.models.map((m) => m.model)
            const all = names.every((name) => selected.has(name))
            return (
              <section key={section.group} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="hint break-all">
                    {grouped ? section.group || '未分组' : '全部模型'} · {names.length}
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => toggle(names, !all)}
                  >
                    {all ? '取消' : '全选'}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {names.map((name) => (
                    <button
                      type="button"
                      className="chip"
                      key={name}
                      aria-pressed={selected.has(name)}
                      onClick={() => toggle([name], !selected.has(name))}
                    >
                      {selected.has(name) && <Check className="size-3 shrink-0" />}
                      {name}
                    </button>
                  ))}
                </div>
              </section>
            )
          })}
          {!sections.length && (
            <p className="p-3 text-muted-foreground">暂无可选模型，请先添加模型。</p>
          )}
          {!!missing.length && (
            <section className="space-y-2 p-3">
              <h4 className="hint">已移除的模型</h4>
              <div className="flex flex-wrap gap-1.5">
                {missing.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="chip"
                    aria-pressed={selected.has(name)}
                    onClick={() => toggle([name], !selected.has(name))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
        <p className="hint" aria-live="polite">
          已选 {selected.size} 个模型 · 至少选择一个模型
        </p>
      </div>
    </FormDialog>
  )
}
