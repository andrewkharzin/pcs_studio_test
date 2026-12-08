import type { Session } from '@supabase/supabase-js'
import { create } from 'zustand'
import { resetPlatformAdminCache, type OrgRole } from '@/entities/admin/api'
import { EMPTY_VIEWER_PROFILE, fetchViewerProfile, readIdentity, type ViewerProfile } from '@/entities/auth/api'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

/**
 * Единственный источник правды о сессии.
 *
 * Экран входа вызывает `syncSession` сразу после `signInWithPassword`, поэтому
 * RequireAuth не гоняется с событием `onAuthStateChange` и не отправляет
 * только что вошедшего пользователя обратно на /login.
 */
export type AuthStatus = 'loading' | 'authed' | 'anon'

export interface Viewer {
  id: string
  email: string
  name: string | null
  avatarUrl: string | null
  initials: string
  role: OrgRole | null
  orgName: string | null
}

interface AuthState {
  status: AuthStatus
  viewer: Viewer | null
  syncSession: (session: Session | null) => void
  signOut: () => Promise<void>
}

/** Инициалы для аватара: «Иван Петров» → ИП, «ivan.petrov@…» → IP */
function initialsOf(name: string | null, email: string): string {
  const source = (name ?? email.split('@')[0] ?? email).trim()
  const parts = source.split(/[\s._-]+/).filter((part) => part.length > 0)
  const first = parts[0]
  if (first === undefined) return '?'
  const second = parts[1]
  const letters = second === undefined ? first.slice(0, 2) : first.slice(0, 1) + second.slice(0, 1)
  return letters.toUpperCase()
}

function viewerFromSession(session: Session): Viewer {
  const user = session.user
  const email = user.email ?? 'Пользователь'
  const identity = readIdentity(user)
  return {
    id: user.id,
    email,
    name: identity.name,
    avatarUrl: identity.avatarUrl,
    initials: initialsOf(identity.name, email),
    ...EMPTY_VIEWER_PROFILE,
  }
}

export const useAuth = create<AuthState>((set, get) => ({
  status: isSupabaseConfigured ? 'loading' : 'anon',
  viewer: null,

  syncSession: (session) => {
    if (session === null) {
      set({ status: 'anon', viewer: null })
      return
    }

    const viewer = viewerFromSession(session)
    set({ status: 'authed', viewer })

    // Роль и организация — отдельный запрос под RLS: шапка не должна ждать БД.
    void fetchViewerProfile(viewer.id)
      .then((profile: ViewerProfile) => {
        const current = get().viewer
        if (current === null || current.id !== viewer.id) return
        set({ viewer: { ...current, ...profile } })
      })
      .catch(() => undefined)
  },

  signOut: async () => {
    try {
      if (isSupabaseConfigured) {
        const { error } = await supabase.auth.signOut()
        // Сеть недоступна: гасим локальную сессию, иначе пользователь «залипнет» в кабинете.
        if (error !== null) await supabase.auth.signOut({ scope: 'local' })
      }
    } finally {
      resetPlatformAdminCache()
      set({ status: 'anon', viewer: null })
    }
  },
}))

let initialized = false
let sessionResolved = false

/**
 * Единственная подписка на сессию: INITIAL_SESSION при загрузке, SIGNED_IN/SIGNED_OUT,
 * TOKEN_REFRESHED и USER_UPDATED. Вызывается один раз из main.tsx.
 */
export function initAuth(): void {
  if (initialized) return
  initialized = true

  if (!isSupabaseConfigured) {
    useAuth.setState({ status: 'anon', viewer: null })
    return
  }

  supabase.auth.onAuthStateChange((event, session) => {
    sessionResolved = true
    if (event === 'SIGNED_OUT') resetPlatformAdminCache()
    useAuth.getState().syncSession(session)
  })

  // Страховка: если INITIAL_SESSION ещё не пришёл (медленное чтение storage) — читаем сессию сами.
  void supabase.auth.getSession().then(({ data }) => {
    if (!sessionResolved) useAuth.getState().syncSession(data.session)
  })
}
