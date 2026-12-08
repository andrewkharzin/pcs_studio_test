import { useAuth } from '@/features/auth/authStore'
import { Button, Hint, Pill } from '@nocturne/ui'
import { useCallback, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ADMIN_ACTIONS, ADMIN_NAV, ADMIN_ROUTE_TITLES, navGroups } from './admin-nav'
import { CommandPalette, type PaletteItem } from './CommandPalette'
import { AdminIcon } from './icons'
import { SHORTCUTS, useAdminShortcuts } from './useAdminShortcuts'
import { useAdminSidebar, useAdminTheme } from './useAdminTheme'
import { usePlatformAdmin } from '../usePlatformAdmin'
import '../admin.css'
import './admin-shell.css'

function Breadcrumbs({ pathname }: { pathname: string }) {
  const current = ADMIN_ROUTE_TITLES[pathname] ?? 'Раздел'
  const isRoot = pathname === '/app/admin' || pathname === '/app/admin/dashboard'

  return (
    <nav className="adm-crumbs" aria-label="Хлебные крошки">
      <NavLink to="/app/admin/dashboard">Админка</NavLink>
      {!isRoot && (
        <>
          <span aria-hidden="true">/</span>
          <b aria-current="page">{current}</b>
        </>
      )}
      {isRoot && (
        <>
          <span aria-hidden="true">/</span>
          <b aria-current="page">Дашборд</b>
        </>
      )}
    </nav>
  )
}

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return (
    <div className="adm-palette" role="dialog" aria-modal="true" aria-label="Горячие клавиши" onClick={onClose}>
      <div className="adm-palette__panel" onClick={(event) => event.stopPropagation()}>
        <div className="adm-palette__foot" style={{ borderTop: 0, borderBottom: '1px solid var(--line2)' }}>
          Горячие клавиши админки
        </div>
        <div className="adm-palette__list">
          <div className="adm-hotkeys" style={{ padding: 10 }}>
            {SHORTCUTS.map((item) => (
              <div key={item.label}>
                {item.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
                {item.label}
              </div>
            ))}
          </div>
        </div>
        <div className="adm-palette__foot">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Shell админки SaaS: collapsible-сайдбар с группами, хлебные крошки, палитра ⌘K,
 * быстрые действия, тема и профиль. Гейт платформенного админа остаётся как был.
 */
export function AdminLayout() {
  const { gate, error, claim, projectHost, retry } = usePlatformAdmin()
  const viewer = useAuth((s) => s.viewer)
  const signOut = useAuth((s) => s.signOut)
  const navigate = useNavigate()
  const location = useLocation()

  const { collapsed, toggle } = useAdminSidebar()
  const { theme, toggle: toggleTheme } = useAdminTheme()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const go = useCallback(
    (to: string) => {
      setMobileOpen(false)
      navigate(to)
    },
    [navigate],
  )

  useAdminShortcuts({
    onNavigate: go,
    onPalette: () => setPaletteOpen(true),
    onHelp: () => setHelpOpen(true),
  })

  const paletteItems = useMemo<PaletteItem[]>(
    () => [
      ...ADMIN_NAV.map((item) => ({
        id: `nav-${item.to}`,
        label: item.label,
        group: item.group,
        icon: item.icon,
        hint: item.hint,
        keywords: item.shortcut,
        onSelect: () => go(item.to),
      })),
      ...ADMIN_ACTIONS.map((action) => ({
        id: `act-${action.id}`,
        label: action.label,
        group: 'Действия',
        icon: action.icon,
        hint: action.hint,
        onSelect: () => go(action.to),
      })),
    ],
    [go],
  )

  const groups = useMemo(() => navGroups(), [])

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
      </div>
    )
  }

  const currentTitle = ADMIN_ROUTE_TITLES[location.pathname] ?? 'Раздел'

  return (
    <div
      className={`adm-shell${collapsed ? ' adm-shell--collapsed' : ''}${mobileOpen ? ' adm-shell--mobile-open' : ''}`}
    >
      <aside className="adm-side" aria-label="Навигация админки">
        <div className="adm-side__head">
          {!collapsed && (
            <div className="adm-side__ws">
              <b>{viewer?.orgName ?? 'NOCTURNE SaaS'}</b>
              <span>platform admin</span>
            </div>
          )}
          <button
            type="button"
            className="adm-side__toggle"
            aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            <AdminIcon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} />
          </button>
        </div>

        {groups.map((group) => (
          <div key={group.group} style={{ display: 'grid', gap: 2 }}>
            <span className="adm-side__group">{group.group}</span>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `adm-side__link${isActive ? ' on' : ''}`}
                title={collapsed ? item.label : item.hint}
                onClick={() => setMobileOpen(false)}
              >
                <AdminIcon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}

        <div style={{ marginTop: 'auto', paddingTop: 14 }}>
          {!collapsed && viewer !== null && (
            <div className="adm-side__ws" style={{ marginBottom: 8 }}>
              <b>{viewer.email}</b>
              <span>{viewer.role ?? 'admin'}</span>
            </div>
          )}
          <button
            type="button"
            className="adm-side__link"
            style={{ width: '100%' }}
            onClick={() => {
              void signOut().then(() => navigate('/login', { replace: true }))
            }}
          >
            <AdminIcon name="logout" />
            <span>Выйти</span>
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <div className="adm-top">
          <button
            type="button"
            className="adm-top__menu"
            aria-label="Открыть меню"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((value) => !value)}
          >
            <AdminIcon name="menu" size={16} />
          </button>

          <Breadcrumbs pathname={location.pathname} />

          <button
            type="button"
            className="adm-top__search"
            onClick={() => setPaletteOpen(true)}
            aria-label="Открыть палитру команд"
          >
            <AdminIcon name="search" size={14} />
            <span>Поиск и переходы</span>
            <kbd>⌘K</kbd>
          </button>

          <div className="adm-top__acts">
            <details style={{ position: 'relative' }}>
              <summary className="adm-icon-btn" style={{ listStyle: 'none', cursor: 'pointer' }} title="Создать">
                <AdminIcon name="plus" size={16} />
              </summary>
              <div
                className="adm-side__ws"
                style={{ position: 'absolute', right: 0, top: 38, width: 260, zIndex: 60, gap: 4 }}
              >
                {ADMIN_ACTIONS.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className="adm-side__link"
                    style={{ width: '100%' }}
                    onClick={(event) => {
                      const details = event.currentTarget.closest('details')
                      if (details !== null) details.removeAttribute('open')
                      go(action.to)
                    }}
                  >
                    <AdminIcon name={action.icon} />
                    <span>{action.label}</span>
                  </button>
                ))}
              </div>
            </details>

            <button
              type="button"
              className="adm-icon-btn"
              aria-label={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
              title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
              onClick={toggleTheme}
            >
              <AdminIcon name={theme === 'light' ? 'moon' : 'sun'} size={16} />
            </button>

            <button
              type="button"
              className="adm-icon-btn"
              aria-label="Горячие клавиши"
              title="Горячие клавиши (?)"
              onClick={() => setHelpOpen(true)}
            >
              <AdminIcon name="help" size={16} />
            </button>

            <Pill tone="ok">{currentTitle}</Pill>
          </div>
        </div>

        <div className="adm-content">
          <Outlet />
        </div>
      </div>

      <CommandPalette open={paletteOpen} items={paletteItems} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}


