import { createObjectModel } from '@nocturne/core'
import type { ProjectRow } from '@nocturne/schema'
import { Button, EmptyState, Hint, Kpi, KpiRow, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  createProject,
  deleteProject,
  duplicateProject,
  fetchProjects,
  renameProject,
  updateProjectStatus,
  type ProjectStatus,
} from '@/entities/projects/api'
import { CreateProjectDialog, type CreateProjectSpec } from '@/features/project/CreateProjectDialog'
import { ManageProjectDialog } from '@/features/project/ManageProjectDialog'
import { toSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

const STATUS_META: Record<string, { label: string; tone: 'default' | 'or' | 'ok' | 'warn' | 'info' }> = {
  draft: { label: 'Черновик', tone: 'default' },
  review: { label: 'На проверке', tone: 'warn' },
  approved: { label: 'Согласован', tone: 'ok' },
  archived: { label: 'Архив', tone: 'info' },
}

const OBJECT_TYPE_LABEL: Record<string, string> = {
  house: 'Дом',
  flat: 'Квартира',
  tech: 'Техпомещение',
  comm: 'Коммерция',
  ind: 'Промышленность',
}

interface ProjectFacts {
  floors: number | null
  rooms: number | null
  circuits: number | null
  devices: number | null
  powerKw: number | null
}

function readProjectFacts(row: ProjectRow): ProjectFacts {
  const params = typeof row.params === 'object' && row.params !== null ? (row.params as Record<string, unknown>) : {}
  const layout = typeof row.layout === 'object' && row.layout !== null ? (row.layout as Record<string, unknown>) : {}
  const structure =
    typeof layout.structure === 'object' && layout.structure !== null
      ? (layout.structure as Record<string, unknown>)
      : {}
  const count = (value: unknown): number | null => (Array.isArray(value) ? value.length : null)
  return {
    floors: count(structure.floors),
    rooms: count(structure.rooms),
    circuits: count(structure.circuits),
    devices: count(layout.devices),
    powerKw: typeof params.powerKw === 'number' ? params.powerKw : null,
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function plural(value: number | null, forms: [string, string, string]): string {
  if (value === null) return '—'
  const abs = Math.abs(value) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return `${value} ${forms[2]}`
  if (last > 1 && last < 5) return `${value} ${forms[1]}`
  if (last === 1) return `${value} ${forms[0]}`
  return `${value} ${forms[2]}`
}

type StatusFilter = 'all' | ProjectStatus
type SortKey = 'updated' | 'name' | 'revision'
type ViewMode = 'grid' | 'table'

export function ProjectsList() {
  const navigate = useNavigate()
  const currentModel = useProject((s) => s.model)
  const openProjectId = useProject((s) => s.projectId)
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('updated')
  const [view, setView] = useState<ViewMode>('grid')

  const [manageId, setManageId] = useState<string | null>(null)
  const [manageBusy, setManageBusy] = useState(false)
  const [manageError, setManageError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return
    setLoading(true)
    setError(null)
    try {
      setProjects(await fetchProjects())
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    fetchProjects()
      .then((rows) => {
        if (!cancelled) setProjects(rows)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), 3600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const factsById = useMemo(() => {
    const map = new Map<string, ProjectFacts>()
    for (const project of projects) map.set(project.id, readProjectFacts(project))
    return map
  }, [projects])

  const stats = useMemo(() => {
    const active = projects.filter((project) => project.status !== 'archived')
    return {
      total: active.length,
      draft: active.filter((project) => project.status === 'draft').length,
      review: active.filter((project) => project.status === 'review').length,
      approved: active.filter((project) => project.status === 'approved').length,
      archived: projects.filter((project) => project.status === 'archived').length,
    }
  }, [projects])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const rows = projects.filter((project) => {
      if (statusFilter !== 'all' && project.status !== statusFilter) return false
      if (typeFilter !== 'all' && project.object_type !== typeFilter) return false
      if (needle.length > 0 && !project.name.toLowerCase().includes(needle)) return false
      return true
    })
    return rows.sort((left, right) => {
      if (sortKey === 'name') return left.name.localeCompare(right.name, 'ru')
      if (sortKey === 'revision') return right.revision - left.revision
      return new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime()
    })
  }, [projects, query, statusFilter, typeFilter, sortKey])

  const manageProject = manageId === null ? null : (projects.find((project) => project.id === manageId) ?? null)
  const filtersActive = query.trim().length > 0 || statusFilter !== 'all' || typeFilter !== 'all'

  function resetFilters() {
    setQuery('')
    setStatusFilter('all')
    setTypeFilter('all')
  }

  /**
   * Создание объекта по шаблону (дом/квартира/техпомещение/коммерция).
   * В БД уходит полный снапшот: паспорт + структура этажей и помещений (layout v2).
   */
  async function handleCreate(spec: CreateProjectSpec) {
    if (busy) return
    setBusy(true)
    setCreateError(null)

    const model = createObjectModel({
      id: crypto.randomUUID(),
      name: spec.name,
      kind: spec.kind,
      floors: spec.floors,
      rooms: spec.rooms,
      roomsPerFloor: spec.roomsPerFloor,
      params: {
        phases: spec.phases,
        earth: spec.earth,
        entry: spec.entry,
        ip: spec.ip,
        powerKw: spec.powerKw,
        cos: spec.cos,
        demandFactor: spec.demandFactor,
      },
    })

    try {
      if (isSupabaseConfigured) {
        const row = await createProject(spec.name, toSnapshot(model))
        if (row === null) {
          setCreateError(
            'Не удалось создать проект: организация недоступна и не создалась. Проверьте политики organizations_insert / projects_insert и квоту тарифа.',
          )
          return
        }
        model.id = row.id
        useProject.getState().load(model)
        setDialogOpen(false)
        navigate(`/app/p/${row.id}/object`)
        return
      }

      // Локальный режим: объект живёт в сторе до перезагрузки страницы.
      useProject.getState().load(model)
      setDialogOpen(false)
      navigate(`/app/p/${model.id}/object`)
    } catch (cause: unknown) {
      setCreateError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  function closeDialog() {
    setDialogOpen(false)
    setCreateError(null)
  }

  async function runManage(action: () => Promise<void>, success: string | null, close: boolean) {
    if (manageProject === null) return
    setManageBusy(true)
    setManageError(null)
    try {
      await action()
      await refresh()
      if (success !== null) setNotice(success)
      if (close) setManageId(null)
    } catch (cause: unknown) {
      setManageError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setManageBusy(false)
    }
  }

  function openProject(project: ProjectRow) {
    if (project.status === 'archived') {
      setNotice('Проект в архиве. Верните его в работу, чтобы открыть студии.')
      return
    }
    navigate(`/app/p/${project.id}/object`)
  }

  return (
    <div className="proj-page">
      <div className="proj-head">
        <div>
          <span className="eyeb">Портфель организации</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Проекты
          </h1>
          <p className="lead proj-lead">
            Создавайте объекты по шаблонам, ведите статусы и открывайте студию одним кликом. Все изменения сохраняются в
            общей истории ревизий.
          </p>
        </div>
        <div className="acts">
          <Button variant="ghost" onClick={() => void refresh()} disabled={loading}>
            {loading ? 'Обновляем…' : 'Обновить'}
          </Button>
          <Button onClick={() => setDialogOpen(true)}>Новый объект</Button>
        </div>
      </div>

      <KpiRow>
        <Kpi label="Активные проекты" value={stats.total} hint={`${stats.archived} в архиве`} />
        <Kpi label="Черновики" value={stats.draft} hint="в работе у проектировщика" />
        <Kpi label="На проверке" value={stats.review} hint="ожидают согласования" />
        <Kpi label="Согласовано" value={stats.approved} hint="готовы к монтажу" />
      </KpiRow>

      {notice !== null && <Hint>{notice}</Hint>}
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: список проектов не синхронизируется. Созданный объект доступен до перезагрузки страницы.
        </Hint>
      )}

      <Panel
        title="Портфель"
        subtitle={isSupabaseConfigured ? `${filtered.length} из ${projects.length}` : 'локальный режим'}
        actions={
          <div className="proj-view" role="group" aria-label="Вид списка">
            <button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
              Карточки
            </button>
            <button type="button" className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}>
              Таблица
            </button>
          </div>
        }
      >
        <div className="proj-toolbar">
          <input
            type="search"
            className="proj-search"
            placeholder="Поиск по названию объекта…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Поиск проектов"
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            aria-label="Фильтр по статусу"
          >
            <option value="all">Все статусы</option>
            <option value="draft">Черновики ({stats.draft})</option>
            <option value="review">На проверке ({stats.review})</option>
            <option value="approved">Согласовано ({stats.approved})</option>
            <option value="archived">Архив ({stats.archived})</option>
          </select>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Фильтр по типу объекта">
            <option value="all">Все типы</option>
            {Object.entries(OBJECT_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)} aria-label="Сортировка">
            <option value="updated">Сначала обновлённые</option>
            <option value="name">По названию</option>
            <option value="revision">По ревизии</option>
          </select>
          {filtersActive && (
            <button type="button" className="proj-reset" onClick={resetFilters}>
              Сбросить
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={projects.length === 0 ? 'Портфель пока пуст' : 'Ничего не найдено'}
            description={
              projects.length === 0
                ? 'Создайте первый объект: мастер соберёт структуру, паспорт и откроет студию.'
                : 'Измените поисковый запрос или сбросьте фильтры.'
            }
            action={
              projects.length === 0 ? (
                <Button onClick={() => setDialogOpen(true)}>Создать объект</Button>
              ) : (
                <Button variant="ghost" onClick={resetFilters}>
                  Сбросить фильтры
                </Button>
              )
            }
          />
        ) : view === 'grid' ? (
          <div className="proj-grid">
            {filtered.map((project) => {
              const facts = factsById.get(project.id)
              const status = STATUS_META[project.status] ?? { label: project.status, tone: 'default' as const }
              return (
                <article
                  key={project.id}
                  className={`proj-card${project.status === 'archived' ? ' is-archived' : ''}`}
                  onClick={() => openProject(project)}
                >
                  <header className="proj-card__head">
                    <div>
                      <h3>{project.name}</h3>
                      <span className="sm">
                        {OBJECT_TYPE_LABEL[project.object_type] ?? project.object_type} · ревизия r{project.revision}
                      </span>
                    </div>
                    <Tag tone={status.tone}>{status.label}</Tag>
                  </header>

                  <div className="proj-card__facts">
                    <span>
                      <small>Мощность</small>
                      <b>{facts?.powerKw != null ? `${facts.powerKw} кВт` : '—'}</b>
                    </span>
                    <span>
                      <small>Помещения</small>
                      <b>{plural(facts?.rooms ?? null, ['помещение', 'помещения', 'помещений'])}</b>
                    </span>
                    <span>
                      <small>Группы</small>
                      <b>{facts?.circuits ?? 0}</b>
                    </span>
                    <span>
                      <small>Аппараты</small>
                      <b>{facts?.devices ?? 0}</b>
                    </span>
                  </div>

                  <footer className="proj-card__foot">
                    <span className="xs">Обновлён {formatDate(project.updated_at)}</span>
                    {isSupabaseConfigured && (
                      <button
                        type="button"
                        className="proj-kebab"
                        aria-label={`Управление проектом ${project.name}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          setManageError(null)
                          setManageId(project.id)
                        }}
                      >
                        ⋯
                      </button>
                    )}
                  </footer>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="tw proj-table">
            <table>
              <thead>
                <tr>
                  <th>Название</th>
                  <th>Тип</th>
                  <th>Статус</th>
                  <th>Помещения</th>
                  <th>Аппараты</th>
                  <th>Ревизия</th>
                  <th>Обновлён</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((project) => {
                  const facts = factsById.get(project.id)
                  const status = STATUS_META[project.status] ?? { label: project.status, tone: 'default' as const }
                  return (
                    <tr
                      key={project.id}
                      onClick={() => openProject(project)}
                      style={{ cursor: 'pointer' }}
                      className={project.status === 'archived' ? 'is-archived' : undefined}
                    >
                      <td>
                        <b>{project.name}</b>
                        {facts?.powerKw != null && <div className="xs">{facts.powerKw} кВт</div>}
                      </td>
                      <td>{OBJECT_TYPE_LABEL[project.object_type] ?? project.object_type}</td>
                      <td>
                        <Tag tone={status.tone}>{status.label}</Tag>
                      </td>
                      <td className="mono">{facts?.rooms ?? '—'}</td>
                      <td className="mono">{facts?.devices ?? '—'}</td>
                      <td className="mono">r{project.revision}</td>
                      <td className="sm">{formatDate(project.updated_at)}</td>
                      <td>
                        {isSupabaseConfigured && (
                          <button
                            type="button"
                            className="proj-kebab"
                            aria-label={`Управление проектом ${project.name}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              setManageError(null)
                              setManageId(project.id)
                            }}
                          >
                            ⋯
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {openProjectId !== null && !projects.some((project) => project.id === openProjectId) && (
        <p className="sm proj-open-hint">
          Открыт: «{currentModel.params.name}» · {currentModel.floors.length} этаж. · {currentModel.rooms.length} помещ. ·{' '}
          {currentModel.devices.length} аппаратов.{' '}
          <button type="button" className="proj-link" onClick={() => navigate(`/app/p/${openProjectId}/object`)}>
            Вернуться в студию
          </button>
        </p>
      )}

      {dialogOpen && (
        <CreateProjectDialog busy={busy} error={createError} onCancel={closeDialog} onCreate={handleCreate} />
      )}

      {manageProject !== null && (
        <ManageProjectDialog
          key={manageProject.id}
          project={manageProject}
          busy={manageBusy}
          error={manageError}
          onClose={() => {
            setManageId(null)
            setManageError(null)
          }}
          onRename={(name) =>
            void runManage(async () => {
              await renameProject(manageProject.id, name)
            }, 'Название обновлено', false)
          }
          onStatus={(status) =>
            void runManage(async () => {
              await updateProjectStatus(manageProject.id, status)
            }, `Статус: ${STATUS_META[status]?.label ?? status}`, false)
          }
          onDuplicate={(name) =>
            void runManage(async () => {
              await duplicateProject(manageProject.id, name)
            }, 'Копия проекта создана', true)
          }
          onDelete={() =>
            void runManage(async () => {
              await deleteProject(manageProject.id)
            }, 'Проект удалён из портфеля', true)
          }
        />
      )}
    </div>
  )
}
