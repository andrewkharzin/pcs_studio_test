import { Hint, Pill } from '@nocturne/ui'
import { NavLink, Outlet } from 'react-router-dom'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { usePlatformAdmin } from './usePlatformAdmin'
import './admin.css'

const TABS: ReadonlyArray<{ to: string; label: string }> = [
  { to: 'users', label: 'Пользователи' },
  { to: 'landing', label: 'Главная страница' },
]

export function Component() {
  const gate = usePlatformAdmin()

  if (gate === 'loading') {
    return (
      <div className="wrap pad">
        <p className="sm">Проверяем права администратора…</p>
      </div>
    )
  }

  if (gate === 'denied') {
    return (
      <div className="wrap pad stack">
        <span className="eyeb">Администрирование</span>
        <h1 className="dsp">Доступ ограничен</h1>
        <Hint tone="warn">
          Раздел доступен только платформенному администратору: claim <code>app_metadata.nocturne_role = "admin"</code>.
          Права выдаются на сервере, <code>service_role</code> в клиент не попадает. После выдачи прав перелогиньтесь и
          обновите страницу.
        </Hint>
      </div>
    )
  }

  return (
    <>
      <header className="pbar">
        <div className="wrap">
          <nav className="nav" aria-label="Разделы админки">
            {TABS.map((tab) => (
              <NavLink key={tab.to} to={tab.to} className={({ isActive }) => `tab${isActive ? ' on' : ''}`}>
                {tab.label}
              </NavLink>
            ))}
          </nav>
          <div className="hact">
            <Pill tone={isSupabaseConfigured ? 'ok' : 'warn'}>
              {isSupabaseConfigured ? 'SaaS admin' : 'Локальный режим'}
            </Pill>
          </div>
        </div>
      </header>
      <main className="wrap pad">
        <Outlet />
      </main>
    </>
  )
}
