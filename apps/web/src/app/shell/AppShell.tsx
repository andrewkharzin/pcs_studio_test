import { Logo, Pill, type PillTone } from '@nocturne/ui'
import { NavLink, Outlet } from 'react-router-dom'
import { usePlatformAdmin } from '@/features/admin/usePlatformAdmin'
import { useAuth, type AuthStatus } from '@/features/auth/authStore'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { ProfileMenu } from './ProfileMenu'

interface SessionBadge {
  tone: PillTone
  label: string
}

/** Честный индикатор сессии в шапке: авторизован / проверяем / требуется вход / локальный режим */
function sessionBadge(status: AuthStatus): SessionBadge {
  if (!isSupabaseConfigured) return { tone: 'warn', label: 'Локальный режим' }
  if (status === 'loading') return { tone: 'warn', label: 'Проверка сессии…' }
  if (status === 'authed') return { tone: 'ok', label: 'Сессия активна' }
  return { tone: 'err', label: 'Требуется вход' }
}

export function AppShell() {
  const { gate } = usePlatformAdmin()
  const status = useAuth((s) => s.status)
  const viewer = useAuth((s) => s.viewer)
  const session = sessionBadge(status)

  return (
    <>
      <div className="amb" aria-hidden="true" />
      <div className="bp" aria-hidden="true" />
      <header className="hd">
        <div className="wrap">
          <NavLink to="/" className="hd__brand" aria-label="NOCTURNE Panel CAD Studio">
            <Logo />
          </NavLink>
          <nav className="nav" aria-label="Основная навигация">
            <NavLink to="/app" end className={({ isActive }) => `tab${isActive ? ' on' : ''}`}>
              Проекты
            </NavLink>
            <NavLink to="/" className="tab">
              Лендинг
            </NavLink>
            {gate === 'admin' && (
              <NavLink to="/app/admin" className={({ isActive }) => `tab${isActive ? ' on' : ''}`}>
                Админка
              </NavLink>
            )}
          </nav>
          <div className="hact">
            <Pill tone={session.tone}>{session.label}</Pill>
            {status === 'authed' && viewer !== null && (
              <ProfileMenu viewer={viewer} isAdmin={gate === 'admin'} />
            )}
          </div>
        </div>
      </header>
      <div className="app-main">
        <Outlet />
      </div>
    </>
  )
}
