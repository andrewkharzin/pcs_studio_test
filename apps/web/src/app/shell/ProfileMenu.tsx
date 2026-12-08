import { ORG_ROLE_LABEL } from '@/entities/admin/api'
import { useAuth, type Viewer } from '@/features/auth/authStore'
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface ProfileMenuProps {
  viewer: Viewer
  isAdmin?: boolean
}

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

/**
 * Профильное меню в шапке: аватар (инициалы или фото из метаданных), имя, роль
 * в организации и выход. Закрывается по Esc и клику вне панели.
 */
export function ProfileMenu({ viewer, isAdmin = false }: ProfileMenuProps) {
  const navigate = useNavigate()
  const signOut = useAuth((s) => s.signOut)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current
      if (root !== null && event.target instanceof Node && !root.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const displayName = viewer.name ?? viewer.email.split('@')[0] ?? viewer.email
  const roleLabel = viewer.role !== null ? ORG_ROLE_LABEL[viewer.role] : null

  function go(to: string) {
    setOpen(false)
    navigate(to)
  }

  async function handleSignOut() {
    if (busy) return
    setBusy(true)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pm" ref={rootRef}>
      <button
        type="button"
        className={open ? 'pm-btn open' : 'pm-btn'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Профиль: ${displayName}`}
        title={viewer.email}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="pm-avwrap" aria-hidden="true">
          <span className="pm-av">
            {viewer.avatarUrl !== null ? <img src={viewer.avatarUrl} alt="" /> : viewer.initials}
          </span>
          <i className="pm-dot" />
        </span>
        <span className="pm-meta">
          <b>{displayName}</b>
          <small>{roleLabel ?? viewer.email}</small>
        </span>
        <svg className="pm-chev" {...ICON_PROPS}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div id={menuId} className="pm-drop" role="menu" aria-label="Меню профиля">
          <div className="pm-head">
            <span className="pm-av pm-av--lg" aria-hidden="true">
              {viewer.avatarUrl !== null ? <img src={viewer.avatarUrl} alt="" /> : viewer.initials}
            </span>
            <span className="pm-head__txt">
              <b>{displayName}</b>
              <small>{viewer.email}</small>
            </span>
          </div>

          <div className="pm-chips">
            <span className="pm-chip pm-chip--role">{roleLabel ?? 'Сессия активна'}</span>
            {viewer.orgName !== null && (
              <span className="pm-chip" title={viewer.orgName}>
                {viewer.orgName}
              </span>
            )}
          </div>

          <hr />

          <button type="button" role="menuitem" onClick={() => go('/app')}>
            <svg {...ICON_PROPS}>
              <path d="M3 7h6l2 2h10v10H3z" />
            </svg>
            Проекты
          </button>
          {isAdmin && (
            <button type="button" role="menuitem" onClick={() => go('/app/admin')}>
              <svg {...ICON_PROPS}>
                <path d="M12 3l7 3v6c0 4.2-2.9 7.4-7 9-4.1-1.6-7-4.8-7-9V6z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              Админка
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => go('/')}>
            <svg {...ICON_PROPS}>
              <path d="M4 11 12 4l8 7" />
              <path d="M6 10v10h12V10" />
            </svg>
            На главную
          </button>

          <hr />

          <button
            type="button"
            role="menuitem"
            className="pm-exit"
            disabled={busy}
            onClick={() => void handleSignOut()}
          >
            <svg {...ICON_PROPS}>
              <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" />
              <path d="M15 8l4 4-4 4M19 12H9" />
            </svg>
            {busy ? 'Выходим…' : 'Выйти из аккаунта'}
          </button>
        </div>
      )}
    </div>
  )
}
