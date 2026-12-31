import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowLeft, Plus, TriangleAlert } from 'lucide-react'
import { arrayMove } from '@dnd-kit/sortable'
import type { AdminApi, BackendConfig, Connection, ModelConfig } from '~/apis'
import { useResource, errorMessage } from '~/lib/use-resource'
import { Button } from '../../ui/button'
import { useToast } from '../../ui/toast'
import { LoadState, PageHeader } from '../common'
import { getModelSections } from '../model-groups'
import { ModelDialog } from './model-dialog'
import { BackendDialog } from './backend-dialog'
import { DeleteConfirmationDialog } from './delete-confirmation-dialog'
import { ModelList } from './model-list'
import { ModelDetails, type ListedModel } from './model-details'
import { modelStatus } from './model-status'

type Editor =
  | { kind: 'model'; model?: ModelConfig }
  | { kind: 'backend'; model: ModelConfig; backend?: BackendConfig }
  | { kind: 'delete'; model: ModelConfig; backend?: BackendConfig }

export function BackendsPanel({ api }: { api: AdminApi }) {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const resource = useResource(
    useCallback(async () => {
      const [models, connections] = await Promise.all([api.listModels(), api.listConnections()])
      return {
        models: models
          .map((item) => ({ ...item, group: item.group ?? '' }))
          .sort((a, b) => a.model.localeCompare(b.model)),
        connections: new Map(connections.map((c) => [c.id, c])),
      }
    }, [api])
  )
  const { data, reload, loading } = resource
  const models = data?.models ?? []
  const connections = data?.connections ?? new Map<string, Connection>()
  const sections = getModelSections(models)
  const requested = params.get('group')
  const currentGroup = sections.some((section) => section.group === requested) ? requested : null
  const groupModels = sections
    .filter((section) => currentGroup === null || section.group === currentGroup)
    .flatMap((section) => section.models)
  const issues = models.filter((m) => modelStatus(m, connections).issues.length)
  const explicit = groupModels.find((m) => m.model === params.get('model'))
  const selected = explicit ?? groupModels.find((m) => !onlyIssues || issues.includes(m))
  const listParams = new URLSearchParams(params)
  listParams.delete('model')
  const close = () => setEditor(null)

  function toggleIssues() {
    setOnlyIssues(!onlyIssues)
    if (!onlyIssues) {
      setQuery('')
      if (!groupModels.some((m) => issues.includes(m))) listParams.delete('group')
      setParams(listParams)
    }
  }

  function selectSavedModel(model: ModelConfig) {
    const next = new URLSearchParams(params)
    next.set('model', model.model)
    if (currentGroup !== null && currentGroup !== model.group) next.set('group', model.group)
    setOnlyIssues(false)
    setParams(next)
    void reload()
  }

  async function changeBackend(
    model: ListedModel,
    action: () => Promise<unknown>,
    message: string,
    order?: [number, number]
  ) {
    if (!data || saving || loading) return
    setSaving(true)
    if (order) {
      const backends = arrayMove(model.backends, ...order)
      resource.setData({
        ...data,
        models: models.map((m) => (m.model === model.model ? { ...m, backends } : m)),
      })
    }
    try {
      await action()
      toast('success', message)
    } catch (err) {
      if (order) resource.setData(data)
      toast('error', errorMessage(err))
    } finally {
      // Reconcile with the server even on 409, including concurrent additions and deletions.
      await reload()
      setSaving(false)
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="模型与后端"
        subtitle={
          <>
            <span>
              {models.length} 个模型 · {models.reduce((n, m) => n + m.backends.length, 0)} 个后端
            </span>
            {(issues.length > 0 || onlyIssues) && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-warning/25 bg-warning/10 px-2 py-1 text-xs font-medium text-warning hover:bg-warning/15 aria-pressed:ring-1"
                aria-pressed={onlyIssues}
                onClick={toggleIssues}
              >
                <TriangleAlert className="size-3.5" />
                {issues.length} 个异常模型 · {onlyIssues ? '显示全部' : '仅看异常'}
              </button>
            )}
          </>
        }
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => setEditor({ kind: 'model' })}
          disabled={saving}
        >
          <Plus />
          添加模型
        </Button>
      </PageHeader>
      <LoadState {...resource} />
      {data &&
        (models.length ? (
          <div className="flex min-w-0 items-start gap-4 xl:gap-5">
            <aside
              className={`${explicit ? 'hidden lg:block' : 'block'} min-w-0 w-full shrink-0 lg:sticky lg:top-18 lg:h-[calc(100dvh-5.5rem)] lg:w-72 xl:w-80 2xl:w-84`}
            >
              <ModelList
                models={models}
                connections={connections}
                currentGroup={currentGroup}
                selectedModel={selected?.model}
                selectedIsFallback={!explicit}
                query={query}
                onQueryChange={setQuery}
                dialogOpen={!!editor}
                onlyIssues={onlyIssues}
              />
            </aside>
            {selected && (
              <div className={`${explicit ? 'block' : 'hidden lg:block'} min-w-0 flex-1 space-y-3`}>
                <Link
                  to={{ search: listParams.toString() }}
                  className="inline-flex items-center gap-2 py-1 text-muted-foreground hover:text-foreground lg:hidden"
                >
                  <ArrowLeft className="size-4" />
                  返回模型列表
                </Link>
                <ModelDetails
                  key={selected.model}
                  model={selected}
                  connections={connections}
                  busy={saving || loading}
                  onEditModel={() => setEditor({ kind: 'model', model: selected })}
                  onEditBackend={(backend) =>
                    setEditor({ kind: 'backend', model: selected, backend })
                  }
                  onDelete={(backend) => setEditor({ kind: 'delete', model: selected, backend })}
                  onToggle={(backend, field, value) =>
                    changeBackend(
                      selected,
                      () => api.updateBackend(selected.model, backend.id, { [field]: value }),
                      `${backend.id} · ${{ enabled: '后端', recordRequests: '请求录制', recordResponses: '响应录制' }[field]}${value ? '已开启' : '已关闭'}`
                    )
                  }
                  onReorderBackends={(from, to) =>
                    changeBackend(
                      selected,
                      () =>
                        api.reorderBackends(
                          selected.model,
                          arrayMove(
                            selected.backends.map((b) => b.id),
                            from,
                            to
                          )
                        ),
                      '回退顺序已保存',
                      [from, to]
                    )
                  }
                />
              </div>
            )}
          </div>
        ) : (
          <div className="panel p-10 text-center text-muted-foreground">
            暂无模型，请先添加模型并为其配置后端。
          </div>
        ))}
      {editor?.kind === 'model' && (
        <ModelDialog
          model={editor.model}
          groupNames={sections.map((s) => s.group).filter(Boolean)}
          initialGroup={currentGroup ?? ''}
          onSaved={selectSavedModel}
          onClose={close}
        />
      )}
      {editor?.kind === 'backend' && (
        <BackendDialog
          model={editor.model}
          backend={editor.backend}
          connections={[...connections.values()].filter(
            (c) => c.provider === editor.model.provider
          )}
          onSaved={reload}
          onClose={close}
        />
      )}
      {editor?.kind === 'delete' && (
        <DeleteConfirmationDialog
          title={editor.backend ? '删除后端' : '删除模型'}
          description={
            editor.backend
              ? '该后端将退出流量分配和失败回退。共享连接会保留。'
              : `模型和它的 ${editor.model.backends.length} 个后端将一并移除。共享连接会保留。`
          }
          expectedInput={
            editor.backend ? `${editor.model.model}/${editor.backend.id}` : editor.model.model
          }
          onClose={close}
          onConfirm={async () => {
            if (editor.backend) await api.deleteBackend(editor.model.model, editor.backend.id)
            else {
              await api.deleteModel(editor.model.model)
              setParams(listParams)
            }
            void reload()
          }}
        />
      )}
    </div>
  )
}
