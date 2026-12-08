import { useCallback, useEffect, useState } from 'react'
import { fetchPlatformAdmin, resetPlatformAdminCache, type PlatformAdminState } from '@/entities/admin/api'
import { useAuth } from '@/features/auth/authStore'
import { isSupabaseConfigured, supabase, supabaseProjectHost } from '@/shared/lib/supabase'

export type AdminGate = 'loading' | 'admin' | 'denied'

export interface AdminGateState {
  gate: AdminGate
  /** Причина отказа: текст ошибки RPC (404 функции, 42501, сеть) */
  error: string | null
  /** claim app_metadata.nocturne_role из текущего JWT (может быть устаревшим) */
  claim: string | null
  /** Хост проекта Supabase — видно, в какой проект реально ходит фронт */
  projectHost: string | null
  retry: () => void
}

/**
 * Доступ в админку SaaS.
 *
 * Решает БД: RPC `is_platform_admin()` смотрит claim `app_metadata.nocturne_role`.
 * Хук возвращает не только «пускать/нет», но и причину отказа (ошибка RPC + claim
 * из текущего JWT + хост проекта): без этого «Доступ ограничен» невозможно
 * отличить от устаревшего токена или фронта, смотрящего в другой проект.
 */
export function usePlatformAdmin(): AdminGateState {
  const status = useAuth((s) => s.status)
  const [attempt, setAttempt] = useState(0)
  const [claim, setClaim] = useState<string | null>(null)
  const [result, setResult] = useState<{ key: string; value: PlatformAdminState } | null>(null)

  // Ключ «сессия + попытка»: результат устаревает при смене пользователя или retry(),
  // а «загрузка» выводится из несовпадения ключа — без setState внутри эффекта.
  const key = `${status}:${attempt}`
  const state: PlatformAdminState | null = !isSupabaseConfigured
    ? { isAdmin: true, error: null }
    : result !== null && result.key === key
      ? result.value
      : null

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      const raw: unknown = data.session?.user.app_metadata?.nocturne_role
      setClaim(typeof raw === 'string' ? raw : null)
    })

    void fetchPlatformAdmin().then((value) => {
      if (!cancelled) setResult({ key, value })
    })

    return () => {
      cancelled = true
    }
  }, [key])

  const retry = useCallback(() => {
    resetPlatformAdminCache()
    setAttempt((value) => value + 1)
  }, [])

  const gate: AdminGate = state === null ? 'loading' : state.isAdmin ? 'admin' : 'denied'

  return { gate, error: state?.error ?? null, claim, projectHost: supabaseProjectHost, retry }
}

