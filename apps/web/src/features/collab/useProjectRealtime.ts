import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { useEffect, useRef } from 'react'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export interface ProjectRealtimeHandlers {
  onProposals?: () => void
  onComments?: () => void
  onEvents?: () => void
  onCollaborators?: () => void
  onProjectRow?: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void
}

type NoArgHandler = 'onProposals' | 'onComments' | 'onEvents' | 'onCollaborators'

interface ProjectHub {
  /** Сколько хуков держат канал: последний выключает подписку */
  refCount: number
  channel: RealtimeChannel
  timers: Map<NoArgHandler, ReturnType<typeof setTimeout>>
  listeners: Set<ProjectRealtimeHandlers>
}

/**
 * Один канал Realtime на проект.
 *
 * `supabase.channel(topic)` переиспользует канал с тем же именем, поэтому несколько
 * независимых подписок на один проект ломались на `.on()` после `subscribe()`
 * («cannot add postgres_changes callbacks after subscribe»). Здесь канал создаётся
 * один раз на проект, а экраны добавляют/убирают свои обработчики через реестр.
 */
const hubs = new Map<string, ProjectHub>()

function acquireHub(projectId: string): ProjectHub {
  const existing = hubs.get(projectId)
  if (existing !== undefined) {
    existing.refCount += 1
    return existing
  }

  const timers = new Map<NoArgHandler, ReturnType<typeof setTimeout>>()
  const listeners = new Set<ProjectRealtimeHandlers>()

  // Пачка изменений (утверждение правки пишет проект, ревизию и событие) — один запрос
  const fire = (key: NoArgHandler): void => {
    const running = timers.get(key)
    if (running !== undefined) clearTimeout(running)
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key)
        listeners.forEach((listener) => listener[key]?.())
      }, 250),
    )
  }

  const filter = `project_id=eq.${projectId}`
  const channel = supabase.channel(`collab:${projectId}:${Math.random().toString(36).slice(2, 8)}`)

  channel
    .on('postgres_changes', { event: '*', schema: 'core', table: 'project_proposals', filter }, () =>
      fire('onProposals'),
    )
    .on('postgres_changes', { event: '*', schema: 'core', table: 'project_comments', filter }, () =>
      fire('onComments'),
    )
    .on('postgres_changes', { event: '*', schema: 'core', table: 'project_events', filter }, () => fire('onEvents'))
    .on('postgres_changes', { event: '*', schema: 'core', table: 'project_collaborators', filter }, () =>
      fire('onCollaborators'),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'core', table: 'projects', filter: `id=eq.${projectId}` },
      (payload) => {
        const event = payload as RealtimePostgresChangesPayload<Record<string, unknown>>
        listeners.forEach((listener) => listener.onProjectRow?.(event))
      },
    )
    .subscribe()

  const hub: ProjectHub = { refCount: 1, channel, timers, listeners }
  hubs.set(projectId, hub)
  return hub
}

function releaseHub(projectId: string, listener: ProjectRealtimeHandlers): void {
  const hub = hubs.get(projectId)
  if (hub === undefined) return

  hub.listeners.delete(listener)
  hub.refCount -= 1
  if (hub.refCount > 0) return

  hub.timers.forEach((timer) => clearTimeout(timer))
  hub.timers.clear()
  hubs.delete(projectId)
  void supabase.removeChannel(hub.channel)
}

/**
 * Realtime проекта: предложенные правки, комментарии, журнал, участники и сам проект.
 *
 * Канал на проект общий (см. `hubs`), обработчики вызываются с дебаунсом 250 мс.
 * Таблицы добавлены в публикацию `supabase_realtime` (миграция 0017), строки режет RLS.
 */
export function useProjectRealtime(projectId: string | null, handlers: ProjectRealtimeHandlers): void {
  const ref = useRef(handlers)

  // Обработчики обновляем в эффекте: во время рендера ref трогать нельзя
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    if (!isSupabaseConfigured || projectId === null) return

    // Прокси-слушатель живёт ровно столько, сколько смонтирован хук
    const listener: ProjectRealtimeHandlers = {
      onProposals: () => ref.current.onProposals?.(),
      onComments: () => ref.current.onComments?.(),
      onEvents: () => ref.current.onEvents?.(),
      onCollaborators: () => ref.current.onCollaborators?.(),
      onProjectRow: (payload) => ref.current.onProjectRow?.(payload),
    }

    acquireHub(projectId).listeners.add(listener)
    return () => releaseHub(projectId, listener)
  }, [projectId])
}

