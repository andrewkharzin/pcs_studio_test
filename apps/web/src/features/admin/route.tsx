import { Button, Hint, Pill } from '@nocturne/ui'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/authStore'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { usePlatformAdmin } from './usePlatformAdmin'
import './admin.css'

const TABS: ReadonlyArray<{ to: string; label: string }> = [
  { to: 'users', label: 'Пользователи' },
  { to: 'catalog', label: 'Каталог' },
  { to: 'moderation', label: 'Модерация' },
  { to: 'landing', label: 'Главная страница' },
]

export function Component() {
  const { gate, error, claim, projectHost, retry } = usePlatformAdmin()
  const signOut = useAuth((s) => s.signOut)
  const navigate = useNavigate()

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
          Раздел доступен только платформенному администратору: claim{' '}
          <code>app_metadata.nocturne_role = "admin"</code>. Права выдаются на сервере, <code>service_role</code> в клиент
          не попадает.
        </Hint>

        <div className="adm-diag">
          <dl>
            <dt>Проект Supabase</dt>
            <dd className="mono">{projectHost ?? 'локальный режим (VITE_SUPABASE_URL не задан)'}</dd>
            <dt>claim в текущем JWT</dt>
            <dd>{claim ?? 'нет — после выдачи прав нужен повторный вход'}</dd>
            <dt>Ответ RPC is_platform_admin</dt>
            <dd>{error ?? 'RPC ответила: пользователь не администратор'}</dd>
          </dl>
        </div>

        <div className="acts">
          <Button onClick={retry}>Проверить снова</Button>
          <Button
            variant="ghost"
            onClick={() => {
              void signOut().then(() => navigate('/login', { replace: true }))
            }}
          >
            Выйти и войти заново
          </Button>
        </div>

        <p className="xs">
          Если claim в JWT равен «admin», а RPC отвечает «не администратор» — фронт смотрит не в тот проект: сверьте хост
          выше с Project URL в Dashboard → Settings → API. Если claim отсутствует — перелогиньтесь: claim попадает только
          в новый токен.
        </p>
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
