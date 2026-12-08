import { useCallback, useEffect, useState } from 'react'
import {
  claimProjectInvites,
  describeCollabError,
  fetchProjectAccess,
  LOCAL_PROJECT_ACCESS,
  NO_PROJECT_ACCESS,
  type ProjectAccess,
} from '@/entities/collab/api'
import { useProject, type WriteMode } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

/**
 * Режим записи стора по правам пользователя.
 *
 * owner/admin/engineer организации пишут напрямую; приглашённый редактор копит
 * правки и отправляет их на утверждение; наблюдатель и монтажник — только чтение
 * (монтажник дополнительно работает с комментариями, это отдельный флаг canComment).
 */
export function writeModeFor(access: ProjectAccess): WriteMode {
  if (access.canWrite) return 'direct'
  if (access.canPropose) return 'proposal'
  return 'readonly'
}

export interface ProjectAccessState {
  access: ProjectAccess
  loading: boolean
  error: string | null
  reload: () => void
}

/** Кэш прав по проекту: шапка и вкладки не дёргают RPC повторно */
const accessCache = new Map<string, ProjectAccess>()
let claimOnce: Promise<number> | null = null

/** Сброс кэша прав (после смены ролей или утверждения правки) */
export function invalidateProjectAccess(projectId?: string): void {
  if (projectId === undefined) accessCache.clear()
  else accessCache.delete(projectId)
}

function claimInvitesOnce(): Promise<number> {
  if (claimOnce === null) claimOnce = claimProjectInvites().catch(() => 0)
  return claimOnce
}

interface ResolvedAccess {
  projectId: string
  access: ProjectAccess
  error: string | null
}

/**
 * Права в проекте (RPC my_project_access под RLS) и их проекция на режим записи стора.
 * Перед чтением «подхватываем» приглашения по email — иначе приглашённый не увидит проект.
 */
export function useProjectAccess(projectId: string | null): ProjectAccessState {
  const setWriteMode = useProject((s) => s.setWriteMode)
  const [resolved, setResolved] = useState<ResolvedAccess | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const reload = useCallback(() => {
    if (projectId !== null) accessCache.delete(projectId)
    setReloadKey((value) => value + 1)
  }, [projectId])

  // Значение выводится во время рендера: кэш переживает переключение вкладок проекта
  const cached = projectId === null ? undefined : accessCache.get(projectId)
  const own = resolved !== null && resolved.projectId === projectId ? resolved : null
  const access: ProjectAccess =
    own !== null
      ? own.access
      : (cached ?? (isSupabaseConfigured ? NO_PROJECT_ACCESS : LOCAL_PROJECT_ACCESS))
  const loading = isSupabaseConfigured && projectId !== null && own === null && cached === undefined

  useEffect(() => {
    if (projectId === null || !isSupabaseConfigured) return
    if (reloadKey === 0 && accessCache.has(projectId)) return

    let cancelled = false

    void claimInvitesOnce()
      .then(() => fetchProjectAccess(projectId))
      .then((next) => {
        accessCache.set(projectId, next)
        if (!cancelled) setResolved({ projectId, access: next, error: null })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setResolved({ projectId, access: NO_PROJECT_ACCESS, error: describeCollabError(cause) })
      })

    return () => {
      cancelled = true
    }
  }, [projectId, reloadKey])

  useEffect(() => {
    setWriteMode(writeModeFor(access))
  }, [access, setWriteMode])

  // Ушли с проекта — возвращаем режим по умолчанию, чтобы права не «протекали» дальше.
  useEffect(() => {
    return () => setWriteMode('direct')
  }, [projectId, setWriteMode])

  return { access, loading, error: own?.error ?? null, reload }
}


