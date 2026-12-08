import { addFloor, addRoom, createDemoModel, createEmptyModel, type ProjectModel } from '@nocturne/core'
import { Button, Pill } from '@nocturne/ui'
import { useCallback, useEffect } from 'react'
import { Outlet, useNavigate, useParams } from 'react-router-dom'
import { fetchProject, saveProjectSnapshot } from '@/entities/projects/api'
import { modelFromRow, toSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { MenuBar, type Menu } from './MenuBar'
import { ProjectTabs } from './ProjectTabs'

export function ProjectLayout() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const dirty = useProject((s) => s.dirty)
  const load = useProject((s) => s.load)
  const mutate = useProject((s) => s.mutate)
  const markSaved = useProject((s) => s.markSaved)
  const undo = useProject((s) => s.undo)
  const redo = useProject((s) => s.redo)

  useEffect(() => {
    if (!projectId) return
    // Модель уже загружена (только что созданный объект) — не перетираем её демо-данными.
    if (useProject.getState().projectId === projectId) return
    let cancelled = false

    const openLocal = () => {
      if (!cancelled) load(createDemoModel(projectId))
    }

    if (!isSupabaseConfigured) {
      openLocal()
      return
    }

    void fetchProject(projectId)
      .then((row) => {
        if (cancelled) return
        load(row ? modelFromRow(row) : createDemoModel(projectId))
      })
      .catch(() => openLocal())

    return () => {
      cancelled = true
    }
  }, [projectId, load])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ revision: number }>).detail
      markSaved(detail?.revision)
    }
    window.addEventListener('nocturne:saved', handler)
    return () => window.removeEventListener('nocturne:saved', handler)
  }, [markSaved])

  const save = useCallback(async () => {
    const model: ProjectModel = useProject.getState().model
    if (!isSupabaseConfigured) {
      markSaved()
      return
    }
    try {
      const revision = await saveProjectSnapshot(model.id, toSnapshot(model))
      markSaved(revision)
    } catch (error) {
      console.warn('[project] сохранение не удалось', error)
    }
  }, [markSaved])

  const menus: Menu[] = [
    {
      label: 'Проект',
      items: [
        { label: 'Вернуться к списку', onSelect: () => navigate('/app') },
        { label: 'Демо-объект', onSelect: () => load(createDemoModel(projectId ?? 'demo')) },
        { label: 'Пустой проект', onSelect: () => load(createEmptyModel(projectId ?? 'draft')) },
      ],
    },
    {
      label: 'Объект',
      items: [
        {
          label: 'Добавить этаж',
          onSelect: () =>
            mutate((draft) => {
              addFloor(draft)
            }),
        },
        {
          label: 'Добавить помещение',
          onSelect: () =>
            mutate((draft) => {
              addRoom(draft, draft.floors[0]?.id ?? null)
            }),
        },
        {
          label: 'Сгенерировать группы из объекта',
          separatorBefore: true,
          onSelect: () =>
            mutate((draft) => {
              draft.circuits = draft.consumers.map((consumer, index) => ({
                id: `cr-${consumer.id}-${index}`,
                name: consumer.name,
                roomId: consumer.roomId,
                powerKw: +(consumer.powerKw * consumer.qty).toFixed(2),
                phases: consumer.phases,
                phase: ('L1' as const),
                category: consumer.category,
                isWet: consumer.category === 'wet',
                isOutdoor: false,
                hasMotor: consumer.inrush,
                lengthM: 20,
              }))
            }),
        },
      ],
    },
    {
      label: 'Щит',
      items: [
        { label: 'Авто-компоновка DIN', onSelect: () => navigate(`/app/p/${projectId ?? ''}/panel`) },
        { label: 'Добавить рейку' },
        { label: 'Сбросить аварии', separatorBefore: true },
      ],
    },
    {
      label: 'Номенклатура',
      items: [{ label: 'Каталог устройств' }, { label: 'Добавить своё устройство' }, { label: 'Умная замена производителя', separatorBefore: true }],
    },
    {
      label: 'Симуляция',
      items: [{ label: 'Открыть симулятор' }, { label: 'Тест всех УЗО / АВДТ' }],
    },
    {
      label: 'Вид',
      items: [{ label: 'Панель объекта', hint: 'Alt+1' }, { label: 'Инспектор', hint: 'Alt+2' }],
    },
  ]

  return (
    <>
      <header className="pbar">
        <div className="wrap">
          <ProjectTabs />
          <div className="hact">
            <Pill tone={dirty ? 'warn' : 'ok'}>{dirty ? 'Есть изменения' : 'Сохранено'}</Pill>
            <Button variant="ghost" size="sm" onClick={undo}>
              Отменить
            </Button>
            <Button variant="ghost" size="sm" onClick={redo}>
              Вернуть
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void save()}>
              Сохранить
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              Печать
            </Button>
          </div>
        </div>
      </header>
      <MenuBar menus={menus} />
      <main className="wrap pad">
        <Outlet />
      </main>
    </>
  )
}
