import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { isSupabaseConfigured, supabaseProjectHost } from '@/shared/lib/supabase'
import { useAuth } from '@/features/auth/authStore'
import { usePlatformAdmin } from '../usePlatformAdmin'
import { SHORTCUTS } from '../shell/useAdminShortcuts'
import { useAdminSidebar, useAdminTheme, type AdminTheme } from '../shell/useAdminTheme'
import { PageHeader } from '../ui/PageHeader'
import '../shell/admin-shell.css'

type Tab = 'profile' | 'appearance' | 'shortcuts' | 'diagnostics'

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'profile', label: 'Профиль' },
  { id: 'appearance', label: 'Внешний вид' },
  { id: 'shortcuts', label: 'Горячие клавиши' },
  { id: 'diagnostics', label: 'Диагностика' },
]

const THEMES: ReadonlyArray<{ id: AdminTheme; label: string; hint: string }> = [
  { id: 'dark', label: 'Тёмная', hint: 'как студия и лендинг' },
  { id: 'light', label: 'Светлая', hint: 'как Stripe Dashboard' },
]

/** Настройки админки: профиль, тема, шорткаты и диагностика подключения */
export function Component() {
  const [tab, setTab] = useState<Tab>('profile')
  const viewer = useAuth((s) => s.viewer)
  const signOut = useAuth((s) => s.signOut)
  const navigate = useNavigate()
  const { theme, setTheme } = useAdminTheme()
  const { collapsed, toggle } = useAdminSidebar()
  const { claim, error, projectHost, retry } = usePlatformAdmin()

  return (
    <div className="adm-page">
      <PageHeader
        eyebrow="Система"
        title="Настройки"
        description="Профиль администратора, тема интерфейса, горячие клавиши и диагностика подключения к Supabase."
      />

      <div className="adm-tabs" role="tablist" aria-label="Разделы настроек">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? 'on' : ''}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <Panel title="Профиль" subtitle="данные из сессии Supabase">
          <dl className="adm-kv">
            <dt>Email</dt>
            <dd>{viewer?.email ?? '—'}</dd>
            <dt>Идентификатор</dt>
            <dd className="mono">{viewer?.id ?? '—'}</dd>
            <dt>Организация</dt>
            <dd>{viewer?.orgName ?? '—'}</dd>
            <dt>Роль</dt>
            <dd>{viewer?.role === null || viewer?.role === undefined ? '—' : <Tag tone="info">{viewer.role}</Tag>}</dd>
            <dt>Платформенный админ</dt>
            <dd>
              <Tag tone={claim === 'admin' ? 'ok' : 'warn'}>{claim ?? 'claim не найден'}</Tag>
            </dd>
          </dl>

          <div className="acts" style={{ marginTop: 16 }}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void signOut().then(() => navigate('/login', { replace: true }))
              }}
            >
              Выйти из аккаунта
            </Button>
          </div>
        </Panel>
      )}

      {tab === 'appearance' && (
        <Panel title="Внешний вид" subtitle="сохраняется в localStorage">
          <div className="stack">
            <div>
              <span className="xs">Тема админки</span>
              <div className="adm-tabs" style={{ marginTop: 8 }}>
                {THEMES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={theme === item.id ? 'on' : ''}
                    aria-pressed={theme === item.id}
                    onClick={() => setTheme(item.id)}
                    title={item.hint}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="xs" style={{ marginTop: 8 }}>
                Тема применяется только к панели управления: студия и лендинг остаются в тёмной палитре NOCTURNE.
              </p>
            </div>

            <hr style={{ border: 0, borderTop: '1px solid var(--line2)' }} />

            <div className="row-between">
              <div>
                <b style={{ fontSize: 13 }}>Компактный сайдбар</b>
                <p className="xs">Оставить только иконки — больше места для таблиц.</p>
              </div>
              <Button variant="ghost" size="sm" aria-pressed={collapsed} onClick={toggle}>
                {collapsed ? 'Развернуть меню' : 'Свернуть меню'}
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {tab === 'shortcuts' && (
        <Panel title="Горячие клавиши" subtitle="keyboard-first навигация">
          <div className="adm-hotkeys">
            {SHORTCUTS.map((item) => (
              <div key={item.label}>
                {item.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
                {item.label}
              </div>
            ))}
          </div>
          <p className="xs" style={{ marginTop: 12 }}>
            Шорткаты не срабатывают в полях ввода. Палитра ⌘K ищет по разделам, действиям и подсказкам.
          </p>
        </Panel>
      )}

      {tab === 'diagnostics' && (
        <Panel
          title="Диагностика"
          subtitle="куда смотрит фронт и что отвечает БД"
          actions={
            <Button variant="ghost" size="sm" onClick={retry}>
              Проверить снова
            </Button>
          }
        >
          <dl className="adm-kv">
            <dt>Проект Supabase</dt>
            <dd className="mono">{supabaseProjectHost ?? 'локальный режим'}</dd>
            <dt>claim в JWT</dt>
            <dd>{claim ?? 'нет'}</dd>
            <dt>Ответ is_platform_admin</dt>
            <dd>{error ?? (isSupabaseConfigured ? 'RPC не вернула ошибку' : 'Supabase не настроен')}</dd>
          </dl>

          {projectHost !== supabaseProjectHost && (
            <Hint tone="warn">Хосты различаются: фронт и админ-RPC могут смотреть в разные проекты.</Hint>
          )}
        </Panel>
      )}
    </div>
  )
}

