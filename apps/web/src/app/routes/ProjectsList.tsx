import { createObjectModel } from '@nocturne/core'
import type { ProjectRow } from '@nocturne/schema'
import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createProject, fetchProjects } from '@/entities/projects/api'
import { CreateProjectDialog, type CreateProjectSpec } from '@/features/project/CreateProjectDialog'
import { toSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

export function ProjectsList() {
  const navigate = useNavigate()
  const currentModel = useProject((s) => s.model)
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    fetchProjects()
      .then((rows) => {
        if (!cancelled) setProjects(rows)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(String(e))
      })
    return () => {
      cancelled = true
    }
  }, [])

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
    } catch (e: unknown) {
      setCreateError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function closeDialog() {
    setDialogOpen(false)
    setCreateError(null)
  }


  return (
    <div className="wrap pad">
      <div className="row-between" style={{ marginBottom: 18 }}>
        <div>
          <span className="eyeb">Проекты организации</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Мои объекты
          </h1>
        </div>
        <Button onClick={() => setDialogOpen(true)}>Новый объект</Button>
      </div>

      {error !== null && <Hint tone="warn">{error}</Hint>}

      <Panel title="Список проектов" subtitle={isSupabaseConfigured ? 'из Supabase' : 'локальный режим'}>
        {projects.length === 0 ? (
          <EmptyState
            title="Пока нет сохранённых проектов"
            description="Создайте новый объект — он откроется с демо-моделью до подключения БД."
            action={<Button onClick={() => setDialogOpen(true)}>Создать объект</Button>}
          />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Название</th>
                  <th>Статус</th>
                  <th>Ревизия</th>
                  <th>Обновлён</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} onClick={() => navigate(`/app/p/${p.id}/object`)} style={{ cursor: 'pointer' }}>
                    <td>{p.name}</td>
                    <td>
                      <Tag tone="info">{p.status}</Tag>
                    </td>
                    <td className="mono">r{p.revision}</td>
                    <td className="sm">{new Date(p.updated_at).toLocaleString('ru-RU')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="sm" style={{ marginTop: 14 }}>
        Открыт: «{currentModel.params.name}» · {currentModel.floors.length} этаж. · {currentModel.rooms.length} помещ. ·{' '}
        {currentModel.consumers.length} потребит.
      </p>

      {dialogOpen && (
        <CreateProjectDialog busy={busy} error={createError} onCancel={closeDialog} onCreate={handleCreate} />
      )}
    </div>
  )
}
