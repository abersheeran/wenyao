import { useCallback, useState } from 'react'
import { Plus, ShieldCheck } from 'lucide-react'
import type { AdminApi, Connection, ProviderType } from '~/apis'
import { getConnectionConfigDisplay, getProviderDisplayName } from '~/config/provider-config'
import { useResource } from '~/lib/use-resource'
import {
  Actions,
  LoadState,
  MiddleTruncate,
  ModelLink,
  ModelLinks,
  PageHeader,
  ProviderBadge,
  providers,
  SearchBox,
} from '../common'
import { Button } from '../../ui/button'
import { ConfirmDialog } from '../../ui/confirm-dialog'
import { DeleteConfirmationDialog } from '../backends/delete-confirmation-dialog'
import { ConnectionDialog } from './connection-dialog'

type Reference = { model: string; backendId: string }

export function ConnectionsPanel({ api }: { api: AdminApi }) {
  const [query, setQuery] = useState('')
  const [provider, setProvider] = useState<ProviderType | ''>('')
  const [editing, setEditing] = useState<Connection | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Connection | null>(null)
  const resource = useResource(
    useCallback(async () => {
      const [connections, models] = await Promise.all([api.listConnections(), api.listModels()])
      const references = new Map<string, Reference[]>()
      for (const model of models) {
        for (const backend of model.backends) {
          if (!backend.connectionId) continue
          const refs = references.get(backend.connectionId) ?? []
          refs.push({ model: model.model, backendId: backend.id })
          references.set(backend.connectionId, refs)
        }
      }
      return { connections, references }
    }, [api])
  )
  const refs = (id: string) => resource.data?.references.get(id) ?? []
  const keyword = query.trim().toLowerCase()
  const filtered = resource.data?.connections.filter(
    (c) =>
      (!provider || provider === c.provider) &&
      [
        c.id,
        c.name,
        getConnectionConfigDisplay(c),
        ...refs(c.id).map((r) => `${r.model}/${r.backendId}`),
      ].some((v) => v.toLowerCase().includes(keyword))
  )

  function fields(c: Connection, mobile = false) {
    const display = (value: string) => (mobile ? value : <MiddleTruncate text={value} />)
    return {
      identity: (
        <div className="min-w-0 break-all font-medium">
          {display(c.name || c.id)}
          {c.name && <div className="hint font-mono">{display(c.id)}</div>}
        </div>
      ),
      provider: <ProviderBadge provider={c.provider} />,
      config: (
        <div className="whitespace-normal break-all">
          {display(getConnectionConfigDisplay(c))}
          <div className="mt-1 flex items-center gap-1 text-xs text-success">
            <ShieldCheck className="size-3.5" />
            凭据已配置
          </div>
        </div>
      ),
      references: <ModelLinks references keyword={keyword} items={refs(c.id)} />,
      actions: (
        <Actions name={`连接 ${c.id}`} edit={() => setEditing(c)} remove={() => setDeleting(c)} />
      ),
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="共享连接" subtitle="统一管理上游地址和凭据，供同一 Provider 的后端复用。">
        <Button onClick={() => setEditing('new')}>
          <Plus />
          添加连接
        </Button>
      </PageHeader>
      <LoadState {...resource} />
      <section className="panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <SearchBox value={query} onChange={setQuery} placeholder="搜索名称、ID、地址或引用" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="筛选 Provider">
            <button
              className="chip lg:h-9"
              aria-pressed={!provider}
              onClick={() => setProvider('')}
            >
              全部
            </button>
            {providers.map((p) => (
              <button
                key={p}
                className="chip lg:h-9"
                aria-pressed={provider === p}
                onClick={() => setProvider(p)}
              >
                {getProviderDisplayName(p)}
              </button>
            ))}
          </div>
        </div>
        {filtered &&
          (filtered.length ? (
            <>
              <div className="hidden md:block">
                <table className="data-table" aria-label="共享连接">
                  <thead>
                    <tr>
                      <th className="w-[20%]">名称 / ID</th>
                      <th className="w-32">Provider</th>
                      <th className="w-[27%]">URL / Region</th>
                      <th>引用后端</th>
                      <th className="w-24 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => {
                      const row = fields(c)
                      return (
                        <tr key={c.id} className="[&>td]:align-top">
                          <td>{row.identity}</td>
                          <td>{row.provider}</td>
                          <td>{row.config}</td>
                          <td>{row.references}</td>
                          <td>{row.actions}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="divide-y md:hidden">
                {filtered.map((c) => {
                  const row = fields(c, true)
                  return (
                    <article key={c.id} className="mobile-row">
                      <div className="flex items-center justify-between gap-2">
                        {row.identity}
                        {row.actions}
                      </div>
                      {row.provider}
                      {row.config}
                      <div className="space-y-1">
                        <h3 className="hint">引用后端</h3>
                        {row.references}
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="p-8 text-center text-muted-foreground">
              {resource.data?.connections.length ? '没有匹配的连接' : '尚未添加共享连接'}
            </p>
          ))}
      </section>
      {editing && (
        <ConnectionDialog
          connection={editing === 'new' ? undefined : editing}
          references={editing === 'new' ? 0 : refs(editing.id).length}
          onClose={() => setEditing(null)}
          onSaved={resource.reload}
        />
      )}
      {deleting &&
        (refs(deleting.id).length ? (
          <ConfirmDialog
            title="无法删除连接"
            description={`连接 ${deleting.id} 仍被 ${refs(deleting.id).length} 个后端引用。`}
            onClose={() => setDeleting(null)}
            disabled
            onConfirm={async () => {}}
            successMessage=""
          >
            <div className="flex max-h-60 flex-wrap gap-1 overflow-y-auto">
              {refs(deleting.id).map(({ model, backendId }) => (
                <ModelLink key={JSON.stringify([model, backendId])} model={model}>
                  {model}/{backendId}
                </ModelLink>
              ))}
            </div>
            <p className="text-warning">请先在模型后端中解除以上引用后再删除</p>
          </ConfirmDialog>
        ) : (
          <DeleteConfirmationDialog
            title="删除连接"
            description="此连接目前未被引用。删除后将移除其上游地址和凭据。"
            expectedInput={deleting.id}
            onClose={() => setDeleting(null)}
            onConfirm={async () => {
              await api.deleteConnection(deleting.id)
              void resource.reload()
            }}
          />
        ))}
    </div>
  )
}
