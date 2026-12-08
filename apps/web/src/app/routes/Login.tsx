import { Button, Hint, Logo } from '@nocturne/ui'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/authStore'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'
import { LoginBackdrop } from './LoginBackdrop'
import './login.css'

const AUTH_ERRORS: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'Неверный email или пароль.'],
  [/email not confirmed/i, 'Email не подтверждён — проверьте письмо от студии.'],
  [/too many requests|rate limit/i, 'Слишком много попыток. Подождите минуту и повторите.'],
  [/network|failed to fetch/i, 'Нет связи с сервером. Проверьте подключение и повторите.'],
]

function describeAuthError(message: string): string {
  for (const [pattern, text] of AUTH_ERRORS) {
    if (pattern.test(message)) return text
  }
  return message
}

/**
 * Адрес возврата после входа передаёт RequireAuth в state.from.
 * Принимаем только внутренние пути — внешние редиректы и `//host` отбрасываем.
 */
function readRedirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const from = (state as { from?: unknown }).from
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login')) {
      return from
    }
  }
  return '/app'
}

export function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const authenticate = useAuth((s) => s.syncSession)
  const status = useAuth((s) => s.status)
  const errorId = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const redirectTo = readRedirectTarget(location.state)

  // Уже авторизованного пользователя не держим на форме входа.
  useEffect(() => {
    if (status === 'authed') navigate(redirectTo, { replace: true })
  }, [status, redirectTo, navigate])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setMessage(null)
    const mail = email.trim()
    if (!mail || password.length === 0) {
      setMessage('Введите email и пароль.')
      return
    }
    if (!isSupabaseConfigured) {
      setMessage('Supabase не настроен: скопируйте .env.example в .env и укажите ключи проекта.')
      return
    }
    setBusy(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: mail, password })
      if (error !== null) {
        setMessage(describeAuthError(error.message))
        return
      }
      if (data.session === null) {
        setMessage('Вход выполнен, но сессия не создана — подтвердите email и повторите.')
        return
      }
      // Синхронизируем стор синхронно: RequireAuth увидит 'authed' без гонки с onAuthStateChange.
      authenticate(data.session)
      navigate(redirectTo, { replace: true })
    } catch {
      setMessage('Не удалось выполнить вход. Проверьте подключение и повторите.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-bg" aria-hidden="true">
        <img src="/background_wepb.webp" alt="" fetchPriority="high" decoding="async" />
        <span className="auth-bg__veil" />
        <span className="auth-bg__grid" />
        <LoginBackdrop />
      </div>

      <header className="auth-top">
        <Link to="/" className="auth-top__brand" aria-label="NOCTURNE — на главную">
          <Logo />
        </Link>
        <Link to="/" className="auth-top__skip">
          На главную
        </Link>
      </header>

      <main className="auth-main wrap">
        <section className="auth-hero">
          <span className="eyeb">Panel CAD studio · v3</span>
          <h1 className="auth-wordmark">
            <span className="auth-wordmark__accent">PHASA</span>
            <span className="auth-wordmark__alt">MAZO</span>
          </h1>
          <p className="auth-hero__lead">
            Объект, щит и проводники в одном контуре: нагрузки, аппараты, кабель и защиты считаются автоматически,
            монтаж на DIN-рейке виден до последнего НШВИ.
          </p>
          <ul className="auth-points">
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m4 12.5 5 5 11-11" />
              </svg>
              <span>Подбор аппаратов, ΔU и баланс фаз — по нормам</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m4 12.5 5 5 11-11" />
              </svg>
              <span>Однолинейка, кабельный журнал и отчёты из одной модели</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m4 12.5 5 5 11-11" />
              </svg>
              <span>Совместная работа команды и публичные ссылки на проект</span>
            </li>
          </ul>
        </section>

        <section className="auth-card" aria-labelledby="login-title">
          <header className="auth-card__head">
            <span className="auth-card__eyeb">Рабочее пространство</span>
            <h2 id="login-title" className="dsp">
              Вход в студию
            </h2>
            <p className="xs">Учётная запись организации: email и пароль.</p>
          </header>

          {!isSupabaseConfigured && (
            <div className="auth-alert" style={{ marginBottom: 14 }}>
              <Hint>Supabase не настроен — доступен только локальный режим студии.</Hint>
            </div>
          )}

          <form className="auth-form" onSubmit={onSubmit}>
            <div>
              <label className="fl" htmlFor="login-email">
                Email
              </label>
              <div className="auth-control">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="m4 7.5 8 6 8-6" />
                </svg>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  autoComplete="email"
                  inputMode="email"
                  autoFocus
                  placeholder="name@company.ru"
                  disabled={busy}
                  aria-invalid={message !== null}
                  aria-describedby={message !== null ? errorId : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (message !== null) setMessage(null)
                  }}
                  required
                />
              </div>
            </div>

            <div>
              <label className="fl" htmlFor="login-password">
                Пароль
              </label>
              <div className="auth-control auth-control--password">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="4" y="10" width="16" height="10" rx="2.5" />
                  <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
                </svg>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  disabled={busy}
                  aria-invalid={message !== null}
                  aria-describedby={message !== null ? errorId : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (message !== null) setMessage(null)
                  }}
                  required
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                >
                  {showPassword ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 3l18 18" />
                      <path d="M10.6 5.7A9.9 9.9 0 0 1 12 5.5c5.9 0 9.5 6.5 9.5 6.5a17.4 17.4 0 0 1-3.2 4.2M6.4 7.6A16.9 16.9 0 0 0 2.5 12S6.1 18.5 12 18.5c1.2 0 2.3-.2 3.3-.7" />
                      <path d="M9.9 10.1a2.9 2.9 0 0 0 4.1 4.1" />
                    </svg>
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2.5 12S6.1 5.5 12 5.5 21.5 12 21.5 12 17.9 18.5 12 18.5 2.5 12 2.5 12Z" />
                      <circle cx="12" cy="12" r="2.9" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" className="auth-submit" disabled={busy} aria-busy={busy}>
              {busy ? (
                <>
                  <span className="auth-spin" aria-hidden="true" />
                  Проверяем…
                </>
              ) : (
                'Войти'
              )}
            </Button>

            <div id={errorId} className="auth-alert" role="status" aria-live="polite">
              {message !== null && <Hint tone="warn">{message}</Hint>}
            </div>
          </form>

          <footer className="auth-card__foot">
            <span className="xs">Забыли пароль или нет доступа — обратитесь к администратору организации.</span>
            {isSupabaseConfigured ? (
              <span className="xs">Сессия хранится в этом браузере до выхода из аккаунта.</span>
            ) : (
              <Link to="/app" className="sm">
                Продолжить в локальном режиме →
              </Link>
            )}
          </footer>
        </section>
      </main>
    </div>
  )
}
