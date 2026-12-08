import type { User } from '@supabase/supabase-js'
import { ORG_ROLES, type OrgRole } from '@/entities/admin/api'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

/**
 * Профиль текущего пользователя для меню в шапке.
 *
 * Источники данных:
 *  - метаданные сессии Supabase (имя и аватар, если их задал провайдер входа);
 *  - public.memberships под RLS: политика memberships_select отдаёт только свои строки
 *    (`user_id = auth.uid()`), чужие роли клиент прочитать не может;
 *  - public.organizations — название организации (тоже под RLS по членству).
 *
 * Ошибки чтения не блокируют шапку: профиль деградирует до email из сессии.
 */

export interface ViewerIdentity {
  name: string | null
  avatarUrl: string | null
}

export interface ViewerProfile {
  role: OrgRole | null
  orgName: string | null
}

export const EMPTY_VIEWER_PROFILE: ViewerProfile = { role: null, orgName: null }

function readMetaString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key]
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** Имя и аватар из user_metadata: значения считаем доверенными только после проверки типа */
export function readIdentity(user: User): ViewerIdentity {
  const meta: Record<string, unknown> = user.user_metadata
  return {
    name: readMetaString(meta, 'display_name') ?? readMetaString(meta, 'full_name') ?? readMetaString(meta, 'name'),
    avatarUrl: readMetaString(meta, 'avatar_url') ?? readMetaString(meta, 'picture'),
  }
}

function parseRole(value: string): OrgRole | null {
  return (ORG_ROLES as ReadonlyArray<string>).includes(value) ? (value as OrgRole) : null
}

/** Роль в организации и её название для текущего пользователя (один членcтвенный контекст) */
export async function fetchViewerProfile(userId: string): Promise<ViewerProfile> {
  if (!isSupabaseConfigured) return EMPTY_VIEWER_PROFILE

  const { data: membership, error } = await supabase
    .from('memberships')
    .select('org_id, role')
    .eq('user_id', userId)
    .order('joined_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (error !== null || membership === null) return EMPTY_VIEWER_PROFILE

  const { data: org } = await supabase
    .from('organizations')
    .select('name')
    .eq('id', membership.org_id)
    .maybeSingle()

  return { role: parseRole(membership.role), orgName: org?.name ?? null }
}
