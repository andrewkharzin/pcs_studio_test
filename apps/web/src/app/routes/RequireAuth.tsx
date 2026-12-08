import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/authStore'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

/**
 * Гейт приватных маршрутов.
 *
 * Статус берётся из общего стора сессии (initAuth подписан на onAuthStateChange),
 * поэтому выход в другой вкладке или истёкший токен сразу выкидывают на /login.
 * В локальном режиме без Supabase студия открыта, как и раньше.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status)
  const location = useLocation()

  if (!isSupabaseConfigured) return <>{children}</>

  if (status === 'loading') {
    return (
      <div className="auth-gate" role="status" aria-live="polite">
        <span className="auth-gate__ring" aria-hidden="true" />
        <p className="sm">Проверяем сессию…</p>
      </div>
    )
  }

  if (status === 'anon') {
    // Возвращаем пользователя на исходный адрес после успешного входа.
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  }

  return <>{children}</>
}
