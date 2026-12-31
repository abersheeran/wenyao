import { useCallback, useState } from 'react'
import { Plus } from 'lucide-react'
import type { AdminApi, ApiKey } from '~/apis'
import { useResource } from '~/lib/use-resource'
import { Actions, dateTime, LoadState, ModelLinks, PageHeader, SearchBox } from '../common'
import { Button } from '../../ui/button'
import { ConfirmDialog } from '../../ui/confirm-dialog'
import { MaskedKey, maskKey } from '../../ui/secret'
import { ApiKeyDialog } from './api-key-dialog'

export function ApiKeysPanel({ api }: { api: AdminApi }) {
  const [editing, setEditing] = useState<ApiKey | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ApiKey | null>(null)
  const [query, setQuery] = useState('')
  const resource = useResource(
    useCallback(async () => {
      const [keys, models] = await Promise.all([api.listApiKeys(), api.listModels()])
      return { keys, models }
    }, [api])
  )
  const keyword = query.trim().toLowerCase()
  const filtered = resource.data?.keys.filter((item) =>
    [item.description, ...item.models, item.key.slice(-4)].some((text) =>
      text.toLowerCase().includes(keyword)
    )
  )
  const actions = (item: ApiKey) => (
    <Actions
      name={`密钥 ${item.description}`}
      edit={() => setEditing(item)}
      remove={() => setDeleting(item)}
    />
  )
  const lastUsed = (item: ApiKey) => (item.lastUsedAt ? dateTime(item.lastUsedAt) : '从未')
  return (
    <div className="space-y-5">
      <PageHeader
        title="代理 API Keys"
        subtitle={`共 ${resource.data?.keys.length ?? 0} 个密钥 · 按模型管理访问权限`}
      >
        <Button disabled={!resource.data} onClick={() => setEditing('new')}>
          <Plus />
          添加 API Key
        </Button>
      </PageHeader>
      <LoadState {...resource} />
      <section className="panel overflow-hidden">
        <div className="border-b p-4">
          <div className="max-w-lg">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="搜索描述、授权模型或密钥尾号"
            />
          </div>
        </div>
        {filtered &&
          (filtered.length ? (
            <>
              <div className="hidden md:block">
                <table className="data-table" aria-label="代理 API Keys">
                  <thead>
                    <tr>
                      <th className="w-[16%]">描述</th>
                      <th className="w-[23%]">密钥</th>
                      <th>已授权模型</th>
                      <th className="w-[15%]">创建时间</th>
                      <th className="w-[15%]">最后使用</th>
                      <th className="w-24 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => (
                      <tr key={item.key} className="[&>td]:align-top">
                        <td className="font-medium">{item.description}</td>
                        <td>
                          <MaskedKey value={item.key} />
                        </td>
                        <td>
                          <ModelLinks
                            items={item.models.map((model) => ({ model }))}
                            keyword={keyword}
                          />
                        </td>
                        <td className="hint tabular-nums">{dateTime(item.createdAt)}</td>
                        <td className="hint tabular-nums">{lastUsed(item)}</td>
                        <td>{actions(item)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y md:hidden">
                {filtered.map((item) => (
                  <article key={item.key} className="mobile-row">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-medium">{item.description}</h3>
                      {actions(item)}
                    </div>
                    <MaskedKey value={item.key} />
                    <div className="space-y-1">
                      <h4 className="hint">已授权模型</h4>
                      <ModelLinks
                        items={item.models.map((model) => ({ model }))}
                        keyword={keyword}
                      />
                    </div>
                    <div className="hint">
                      <p>创建时间　{dateTime(item.createdAt)}</p>
                      <p>最后使用　{lastUsed(item)}</p>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <p className="p-8 text-center text-muted-foreground">
              {keyword ? '没有匹配的密钥' : '尚未添加代理密钥'}
            </p>
          ))}
      </section>
      {editing && resource.data && (
        <ApiKeyDialog
          entry={editing === 'new' ? undefined : editing}
          availableModels={resource.data.models}
          onClose={() => setEditing(null)}
          onSaved={resource.reload}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="删除 API Key"
          description="使用该密钥的应用将失去访问权限，无法撤销。"
          onClose={() => setDeleting(null)}
          successMessage="已删除 API Key"
          onConfirm={async () => {
            await api.deleteApiKey(deleting.key)
            void resource.reload()
          }}
        >
          <div className="field-group wrap-anywhere">
            <strong>{deleting.description}</strong>
            <p>
              <code>{maskKey(deleting.key)}</code> · 已授权 {deleting.models.length} 个模型
            </p>
          </div>
        </ConfirmDialog>
      )}
    </div>
  )
}
