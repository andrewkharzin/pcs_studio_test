import { createDemoModel, type ProjectModel } from '@nocturne/core'
import { useEffect, useState } from 'react'
import { fetchProject } from '@/entities/projects/api'
import { modelFromRow } from '@/features/project/persist'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export interface SddvModelState {
  model: ProjectModel | null
  revision: number
  loading: boolean
  error: string | null
}

/**
 * Модель щита для отдельного окна SDVV (монитор, ТВ, проектор).
 *
 * Своя подписка Realtime на строку проекта: как только дизайнер сохраняет снапшот
 * (или правку утвердил администратор), лист перерисовывается без перезагрузки.
 * Окно не делит zustand-стор со студией — данные идут напрямую из БД под RLS.
 */
export function useSddvModel(projectId: string | undefined): SddvModelState {
  const [state, setState] = useState<SddvModelState>(() => {
    if (projectId === undefined) {
      return { model: null, revision: 0, loading: false, error: 'Проект не выбран.' }
    }
    if (!isSupabaseConfigured) {
      const demo = createDemoModel(projectId)
      return { model: demo, revision: demo.revision, loading: false, error: null }
    }
    return { model: null, revision: 0, loading: true, error: null }
  })

  useEffect(() => {
    if (projectId === undefined || !isSupabaseConfigured) return

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const load = () => {
      void fetchProject(projectId)
        .then((row) => {
          if (cancelled) return
          if (row === null) {
            setState({ model: null, revision: 0, loading: false, error: 'Проект не найден или нет доступа.' })
            return
          }
          setState({ model: modelFromRow(row), revision: row.revision, loading: false, error: null })
        })
        .catch((cause: unknown) => {
          if (cancelled) return
          const message = cause instanceof Error ? cause.message : 'Не удалось загрузить проект.'
          setState({ model: null, revision: 0, loading: false, error: message })
        })
    }

    load()

    const channel = supabase
      // Уникальный суффикс: supabase-js переиспользует канал с тем же именем,
      // а повторная подписка после размонтирования (StrictMode) должна быть новой
      .channel(`sddv:${projectId}:${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'core', table: 'projects', filter: `id=eq.${projectId}` },
        () => {
          if (timer !== undefined) clearTimeout(timer)
          timer = setTimeout(load, 320)
        },
      )
      .subscribe()

    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [projectId])

  return state
}
