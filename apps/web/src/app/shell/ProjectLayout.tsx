import { addFloor, addRoom, createDemoModel, createEmptyModel, type ProjectModel } from '@nocturne/core'
import { Button, Hint, Pill } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
import { Outlet, useNavigate, useParams } from 'react-router-dom'
import { fetchProject, saveProjectSnapshot } from '@/entities/projects/api'
import { ProposalBanner } from '@/features/collab/ProposalBanner'
import { SubmitProposalDialog } from '@/features/collab/SubmitProposalDialog'
import { useProjectAccess } from '@/features/collab/useProjectAccess'
import { useRemoteProjectSync } from '@/features/collab/useRemoteProjectSync'
import { modelFromRow, toSnapshot } from '@/features/project/persist'
import { flushProjectSnapshot } from '@/features/project/sync'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { MenuBar, type Menu } from './MenuBar'
import { ProjectTabs } from './ProjectTabs'

export function ProjectLayout() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const dirty = useProject((s) => s.dirty)
  const writeMode = useProject((s) => s.writeMode)
  const load = useProject((s) => s.load)
  const mutate = useProject((s) => s.mutate)
  const markSaved = useProject((s) => s.markSaved)
  const undo = useProject((s) => s.undo)
  const redo = useProject((s) => s.redo)

  const { access, loading: accessLoading } = useProjectAccess(projectId ?? null)
  useRemoteProjectSync(projectId ?? null)

  const [proposalOpen, setProposalOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  // Попытка править в режиме «только просмотр» — объясняем, почему ничего не произошло
  useEffect(() => {
    const handler = () => {
      setNotice('Только просмотр: у вашей роли нет прав на изменение конфигурации')
      window.setTimeout(() => setNotice(null), 3200)
    }
    window.addEventListener('nocturne:readonly-block', handler)
    return () => window.removeEventListener('nocturne:readonly-block', handler)
  }, [])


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

  const openSddv = useCallback(() => {
    if (projectId === undefined) return
    // Окну нужен актуальный снапшот в БД: иначе оно покажет старую конфигурацию
    void flushProjectSnapshot()
      .catch((error: unknown) => console.warn('[sddv] снапшот перед окном не сохранён', error))
      .finally(() => window.open(`/sddv/${projectId}`, '_blank', 'noopener,noreferrer'))
  }, [projectId])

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
            {writeMode === 'direct' ? (
              <Pill tone={dirty ? 'warn' : 'ok'}>{dirty ? 'Есть изменения' : 'Сохранено'}</Pill>
            ) : writeMode === 'proposal' ? (
              <Pill tone="warn">Правки на утверждение</Pill>
            ) : (
              <Pill tone={access.canView ? 'warn' : 'err'}>{access.canView ? 'Только просмотр' : 'Нет доступа'}</Pill>
            )}

            {writeMode !== 'readonly' && (
              <>
                <Button variant="ghost" size="sm" onClick={undo}>
                  Отменить
                </Button>
                <Button variant="ghost" size="sm" onClick={redo}>
                  Вернуть
                </Button>
              </>
            )}

            {writeMode === 'direct' && (
              <Button variant="ghost" size="sm" onClick={() => void save()}>
                Сохранить
              </Button>
            )}

            {writeMode === 'proposal' && projectId !== undefined && (
              <Button size="sm" onClick={() => setProposalOpen(true)}>
                Предложить правку
              </Button>
            )}

            <Button variant="ghost" size="sm" onClick={openSddv}>
              SDVV ↗
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              Печать
            </Button>
          </div>
        </div>
      </header>
      <MenuBar menus={menus} />
      <main className="wrap pad">
        {notice !== null && <Hint tone="warn">{notice}</Hint>}
        {!accessLoading && !access.canView && isSupabaseConfigured && (
          <Hint tone="warn">
            Проект недоступен вашей учётной записи. Попросите администратора пригласить вас на нужную почту — приглашение
            подхватится при следующем входе.
          </Hint>
        )}
        <ProposalBanner projectId={projectId ?? null} access={access} />
        <Outlet />
      </main>

      {proposalOpen && projectId !== undefined && (
        <SubmitProposalDialog
          projectId={projectId}
          onClose={() => setProposalOpen(false)}
          onSubmitted={() => setNotice('Правка отправлена администратору проекта')}
        />
      )}
    </>
  )
}
