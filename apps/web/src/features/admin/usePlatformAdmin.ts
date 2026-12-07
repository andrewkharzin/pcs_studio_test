import { useEffect, useState } from 'react'
import { fetchIsPlatformAdmin } from '@/entities/admin/api'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

export type AdminGate = 'loading' | 'admin' | 'denied'

/**
 * Доступ в админку SaaS.
 *
 * В локальном режиме (Supabase не настроен) авторизации нет вовсе — раздел открыт,
 * но операции записи честно возвращают ошибку с подсказкой. В остальных случаях
 * решает БД: claim `app_metadata.nocturne_role = "admin"`.
 */
export function usePlatformAdmin(): AdminGate {
  const [gate, setGate] = useState<AdminGate>(isSupabaseConfigured ? 'loading' : 'admin')

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void fetchIsPlatformAdmin()
      .then((isAdmin) => {
        if (!cancelled) setGate(isAdmin ? 'admin' : 'denied')
      })
      .catch(() => {
        if (!cancelled) setGate('denied')
      })

    return () => {
      cancelled = true
    }
  }, [])

  return gate
}
