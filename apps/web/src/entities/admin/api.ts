import type { Json } from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

/**
 * Доступ к админским RPC SaaS.
 *
 * Все операции выполняются от лица текущего пользователя: проверка прав живёт
 * в БД (`core.is_platform_admin()` по claim app_metadata), service_role на клиент
 * не попадает. Ошибка 42501 означает «не платформенный админ».
 */

export const ORG_ROLES = ['owner', 'admin', 'engineer', 'viewer'] as const
export type OrgRole = (typeof ORG_ROLES)[number]

export const ORG_ROLE_LABEL: Readonly<Record<OrgRole, string>> = {
  owner: 'Владелец',
  admin: 'Администратор',
  engineer: 'Инженер',
  viewer: 'Наблюдатель',
}

export interface AdminUserOrg {
  orgId: string
  name: string
  slug: string
  role: OrgRole
}

export interface AdminUser {
  userId: string
  email: string
  createdAt: string
  lastSignInAt: string | null
  isConfirmed: boolean
  isBlocked: boolean
  orgs: AdminUserOrg[]
}

export interface AdminOrg {
  orgId: string
  name: string
  slug: string
  plan: string
  seats: number
  members: number
}

let adminCache: Promise<PlatformAdminState> | null = null

/** Результат проверки прав: признак админа + причина отказа для диагностики */
export interface PlatformAdminState {
  isAdmin: boolean
  error: string | null
}

/**
 * Признак платформенного админа: кэшируем, чтобы не дёргать RPC на каждый переход.
 * Ошибку не глотаем — экран админки показывает её как причину отказа
 * (404 = миграция 0015 не применена в том проекте, куда смотрит фронт).
 */
export function fetchPlatformAdmin(): Promise<PlatformAdminState> {
  if (!isSupabaseConfigured) return Promise.resolve({ isAdmin: true, error: null })
  if (adminCache !== null) return adminCache

  const request = Promise.resolve(supabase.rpc('is_platform_admin')).then(({ data, error }) => {
    if (error !== null) {
      adminCache = null
      return { isAdmin: false, error: describeAdminError(error) }
    }
    return { isAdmin: data === true, error: null }
  })

  adminCache = request
  return request
}

/**
 * Сброс кэша прав. Вызывается при смене сессии (вход/выход), иначе после входа
 * другим пользователем в шапке остаются права предыдущего.
 */
export function resetPlatformAdminCache(): void {
  adminCache = null
}

function parseRole(value: Json | undefined): OrgRole {
  return typeof value === 'string' && (ORG_ROLES as ReadonlyArray<string>).includes(value)
    ? (value as OrgRole)
    : 'viewer'
}

/** orgs приходит из RPC как jsonb — разбираем по полям, без доверия к форме данных */
function parseUserOrgs(raw: Json): AdminUserOrg[] {
  if (!Array.isArray(raw)) return []
  const result: AdminUserOrg[] = []
  for (const item of raw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, Json | undefined>
    const orgId = typeof record.org_id === 'string' ? record.org_id : null
    if (orgId === null) continue
    result.push({
      orgId,
      name: typeof record.name === 'string' ? record.name : orgId,
      slug: typeof record.slug === 'string' ? record.slug : '',
      role: parseRole(record.role),
    })
  }
  return result
}

export async function fetchAdminUsers(search: string, limit: number, offset: number): Promise<AdminUser[]> {
  if (!isSupabaseConfigured) return []
  const term = search.trim()
  const { data, error } = await supabase.rpc('admin_list_users', {
    p_search: term === '' ? null : term,
    p_limit: limit,
    p_offset: offset,
  })
  if (error) throw error

  return (data ?? []).map((row) => ({
    userId: row.user_id,
    email: row.email,
    createdAt: row.created_at,
    lastSignInAt: row.last_sign_in_at,
    isConfirmed: row.is_confirmed,
    isBlocked: row.banned_until !== null,
    orgs: parseUserOrgs(row.orgs),
  }))
}

export async function fetchAdminOrgs(): Promise<AdminOrg[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('admin_list_orgs')
  if (error) throw error

  return (data ?? []).map((row) => ({
    orgId: row.org_id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    seats: row.seats,
    members: row.members,
  }))
}

export async function setMembershipRole(orgId: string, userId: string, role: OrgRole): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: управление пользователями недоступно.')
  const { error } = await supabase.rpc('admin_set_membership', {
    p_org: orgId,
    p_user: userId,
    p_role: role,
  })
  if (error) throw error
}

export async function removeMembership(orgId: string, userId: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: управление пользователями недоступно.')
  const { error } = await supabase.rpc('admin_remove_membership', { p_org: orgId, p_user: userId })
  if (error) throw error
}

export async function setUserBlocked(userId: string, blocked: boolean): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: управление пользователями недоступно.')
  const { error } = await supabase.rpc('admin_set_user_blocked', { p_user: userId, p_blocked: blocked })
  if (error) throw error
}

interface PostgrestLikeError {
  code?: string
  message?: string
}

/** Человекочитаемая ошибка админских операций (коды Postgres/PostgREST) */
export function describeAdminError(error: unknown): string {
  const source = (typeof error === 'object' && error !== null ? error : {}) as PostgrestLikeError
  switch (source.code) {
    case '42501':
      return 'Недостаточно прав: раздел доступен платформенному администратору (app_metadata.nocturne_role = "admin").'
    case 'P0002':
      return 'Запись не найдена — обновите список.'
    case '23514':
      return 'Действие нарушает правило: в организации должен остаться хотя бы один владелец.'
    case '23503':
      return 'Связанная запись не найдена — обновите список организаций.'
    case '22023':
      return 'Неизвестная роль пользователя.'
    case 'PGRST202':
    case '42883':
      return 'В базе нет функций админки — примените миграцию 0015.'
    default:
      break
  }
  if (typeof source.message === 'string' && source.message.length > 0) return source.message
  if (error instanceof Error && error.message.length > 0) return error.message
  return 'Не удалось выполнить операцию. Проверьте подключение и повторите.'
}
