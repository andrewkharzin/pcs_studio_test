import { Logo, Pill } from '@nocturne/ui'
import { NavLink, Outlet } from 'react-router-dom'
import { usePlatformAdmin } from '@/features/admin/usePlatformAdmin'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

export function AppShell() {
  const gate = usePlatformAdmin()

  return (
    <>
      <div className="amb" aria-hidden="true" />
      <div className="bp" aria-hidden="true" />
      <header className="hd">
        <div className="wrap">
          <NavLink to="/" aria-label="NOCTURNE Panel CAD Studio">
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
            <Pill tone={isSupabaseConfigured ? 'ok' : 'warn'}>
              {isSupabaseConfigured ? 'Supabase подключён' : 'Локальный режим'}
            </Pill>
          </div>
        </div>
      </header>
      <div className="app-main">
        <Outlet />
      </div>
    </>
  )
}
