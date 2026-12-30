import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useAdminApi, type Connection, type ProviderType } from '~/apis'
import { createDefaultProviderConfig } from '~/config/provider-config'
import { ProviderField } from '../common'
import { Button } from '../../ui/button'
import { FormDialog } from '../../ui/confirm-dialog'
import { CopyButton, SecretInput } from '../../ui/secret'
import Input from '../../ui/input'

function savedConfig(connection: Connection) {
  switch (connection.provider) {
    case 'bedrock':
      return connection.bedrockConfig
    case 'jev':
      return connection.jevConfig
    case 'openai':
      return connection.openaiConfig
  }
}

export function ConnectionDialog({
  connection,
  references,
  onClose,
  onSaved,
}: {
  connection?: Connection
  references: number
  onClose: () => void
  onSaved: () => void
}) {
  const api = useAdminApi()
  const [provider, setProvider] = useState<ProviderType>(connection?.provider ?? 'openai')
  const [showSaved, setShowSaved] = useState(false)
  const [secret, setSecret] = useState('')
  const config = connection ? savedConfig(connection) : createDefaultProviderConfig(provider)
  const current = 'url' in config ? config.apiKey : config.secretAccessKey

  async function save(form: FormData) {
    const id = connection?.id ?? String(form.get('id'))
    const name = String(form.get('name')).trim()
    const replacement = secret.trim()
    const key = replacement || current
    if (!key) throw new Error('请输入有效密钥。')
    if ('region' in config) {
      const region = String(form.get('region')).trim()
      const accessKeyId = String(form.get('accessKeyId')).trim()
      const bedrockConfig = { region, accessKeyId, secretAccessKey: key }
      if (!connection) await api.createConnection({ id, name, provider: 'bedrock', bedrockConfig })
      else if (!replacement && region === config.region && accessKeyId === config.accessKeyId)
        await api.updateConnection(id, { name })
      else await api.updateConnection(id, { name, bedrockConfig })
    } else {
      const url = String(form.get('url')).trim()
      const value = { url, apiKey: key }
      if (!connection) {
        await api.createConnection(
          provider === 'jev'
            ? { id, name, provider, jevConfig: value }
            : { id, name, provider: 'openai', openaiConfig: value }
        )
      } else if (!replacement && url === config.url) await api.updateConnection(id, { name })
      else
        await api.updateConnection(
          id,
          provider === 'jev' ? { name, jevConfig: value } : { name, openaiConfig: value }
        )
    }
    onSaved()
  }

  return (
    <FormDialog
      title={connection ? '编辑连接' : '添加连接'}
      description={
        references
          ? `此连接正被 ${references} 个后端引用，修改后最多 10 秒内对所有引用后端生效`
          : '同一 Provider 的多个后端可共用此连接。'
      }
      confirmLabel={connection ? '保存' : '添加连接'}
      onConfirm={save}
      successMessage={connection ? '连接已更新' : '已添加连接'}
      onClose={onClose}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field">
          <label htmlFor="connection-id">连接 ID</label>
          <Input
            id="connection-id"
            name="id"
            required
            pattern={'[A-Za-z0-9._\\-]+'}
            defaultValue={connection?.id}
            disabled={!!connection}
            className="font-mono"
          />
          {!connection && <p className="hint">仅限字母、数字、点、下划线和连字符</p>}
        </div>
        <ProviderField
          value={provider}
          onChange={(value) => {
            setProvider(value)
            setSecret('')
          }}
          disabled={!!connection}
        />
      </div>
      <div className="field">
        <label htmlFor="connection-name">名称（可选）</label>
        <Input
          id="connection-name"
          name="name"
          defaultValue={connection?.name}
          placeholder="留空时显示连接 ID"
        />
      </div>
      <div className="field-group" key={provider}>
        {'region' in config ? (
          <>
            <div className="field">
              <label htmlFor="connection-region">AWS Region</label>
              <Input required name="region" id="connection-region" defaultValue={config.region} />
            </div>
            <div className="field">
              <label htmlFor="connection-access-key">Access Key ID</label>
              <Input
                required
                name="accessKeyId"
                id="connection-access-key"
                defaultValue={config.accessKeyId}
                autoComplete="off"
              />
            </div>
          </>
        ) : (
          <div className="field">
            <label htmlFor="connection-url">URL</label>
            <Input
              required
              name="url"
              id="connection-url"
              type="url"
              defaultValue={config.url}
              placeholder="https://api.openai.com/v1"
            />
            {provider === 'jev' && (
              <p className="hint">
                使用 OpenRouter 时请填写 https://openrouter.ai/api/，末尾的 / 不可省略。
              </p>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="connection-secret">
            {provider === 'bedrock' ? 'Secret Access Key' : 'API Key'}
          </label>
          <SecretInput
            id="connection-secret"
            required={!connection}
            placeholder={connection ? '留空保持当前密钥不变，输入新值可轮换' : '请输入密钥'}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
          {connection && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="hint">
                  {secret.trim() ? '保存后将轮换密钥' : '当前密钥已保存（未修改）'}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={showSaved}
                  onClick={() => setShowSaved(!showSaved)}
                >
                  {showSaved ? (
                    <>
                      <EyeOff />
                      隐藏当前密钥
                    </>
                  ) : (
                    <>
                      <Eye />
                      查看当前密钥
                    </>
                  )}
                </Button>
              </div>
              {showSaved && (
                <div className="flex items-center gap-2 rounded-md border bg-card p-2">
                  <code className="min-w-0 flex-1 break-all text-xs">{current}</code>
                  <CopyButton value={current} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </FormDialog>
  )
}
