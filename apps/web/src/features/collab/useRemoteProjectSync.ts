import { useCallback, useRef } from 'react'
import { fetchProject } from '@/entities/projects/api'
import { modelFromRow } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { useProjectRealtime } from './useProjectRealtime'

/**
 * Живая синхронизация открытого проекта с БД.
 *
 * Приходит UPDATE `core.projects` от коллеги (или из другого окна SDVV) — и модель
 * перезагружается, если у нас нет несохранённых правок и не открыто превью правки.
 * Свои сохранения отсекаются сравнением ревизии: `markSaved` уже поднял её в сторе.
 */
export function useRemoteProjectSync(projectId: string | null): void {
  const inFlight = useRef(false)
  const load = useProject((s) => s.load)

  const sync = useCallback(async () => {
    if (!isSupabaseConfigured || projectId === null || inFlight.current) return
    const state = useProject.getState()
    if (state.dirty || state.preview !== null) return

    inFlight.current = true
    try {
      const row = await fetchProject(projectId)
      if (row === null) return
      const current = useProject.getState()
      if (current.model.id !== projectId) return
      if (current.dirty || current.preview !== null) return
      if (row.revision === current.revision) return
      load(modelFromRow(row))
    } catch (error) {
      console.warn('[collab] не удалось обновить проект по realtime', error)
    } finally {
      inFlight.current = false
    }
  }, [load, projectId])

  useProjectRealtime(projectId, { onProjectRow: () => void sync() })
}
