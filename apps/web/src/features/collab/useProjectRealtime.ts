import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { useEffect, useRef } from 'react'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export interface ProjectRealtimeHandlers {
  onProposals?: () => void
  onComments?: () => void
  onEvents?: () => void
  onCollaborators?: () => void
  onProjectRow?: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void
}

/**
 * Realtime проекта: предложенные правки, комментарии, журнал, участники и сам проект.
 *
 * Канал один на экран, обработчики вызываются с дебаунсом 250 мс: пачка изменений
 * (например, утверждение правки пишет проект, ревизию и событие) не даёт шторма запросов.
 * Таблицы в публикации `supabase_realtime` (миграция 0017), доступ ограничен RLS.
 */
export function useProjectRealtime(projectId: string | null, handlers: ProjectRealtimeHandlers): void {
  const ref = useRef(handlers)

  // Обработчики обновляем в эффекте: во время рендера ref трогать нельзя
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    if (!isSupabaseConfigured || projectId === null) return

    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    type NoArgHandler = 'onProposals' | 'onComments' | 'onEvents' | 'onCollaborators'
    const schedule = (key: NoArgHandler) => {
      const existing = timers.get(key)
      if (existing !== undefined) clearTimeout(existing)
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key)
          const handler = ref.current[key]
          if (handler !== undefined) handler()
        }, 250),
      )
    }

    const filter = `project_id=eq.${projectId}`
    const channel = supabase
      .channel(`collab:${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'core', table: 'project_proposals', filter }, () =>
        schedule('onProposals'),
      )
      .on('postgres_changes', { event: '*', schema: 'core', table: 'project_comments', filter }, () =>
        schedule('onComments'),
      )
      .on('postgres_changes', { event: '*', schema: 'core', table: 'project_events', filter }, () =>
        schedule('onEvents'),
      )
      .on('postgres_changes', { event: '*', schema: 'core', table: 'project_collaborators', filter }, () =>
        schedule('onCollaborators'),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'core', table: 'projects', filter: `id=eq.${projectId}` },
        (payload) => ref.current.onProjectRow?.(payload as RealtimePostgresChangesPayload<Record<string, unknown>>),
      )
      .subscribe()

    return () => {
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
      void supabase.removeChannel(channel)
    }
  }, [projectId])
}
