import type {
  Json,
  ProjectAccessRow,
  ProjectCommentRow,
  ProjectCollaboratorRow,
  ProjectEventRow,
  ProjectProposalRow,
  ProjectRole,
  ProposalStatus,
} from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export type { ProjectRole, ProjectEventSeverity, ProposalStatus } from '@nocturne/schema'

/**
 * Совместная работа над проектом: участники, предложенные правки, комментарии
 * монтажа и журнал работ.
 *
 * Все записи идут через SECURITY DEFINER RPC (миграция 0017): клиент не может
 * подделать автора, статус правки или организацию — правила живут в БД, а не в UI.
 * Чтение — представления public под RLS (`core.can_view_project`).
 */

export const PROJECT_ROLES = ['viewer', 'editor', 'installer'] as const

export const PROJECT_ROLE_LABEL: Readonly<Record<ProjectRole, string>> = {
  viewer: 'Просмотр',
  editor: 'Правки + инспекция',
  installer: 'Монтажник',
}

export const PROJECT_ROLE_HINT: Readonly<Record<ProjectRole, string>> = {
  viewer: 'Только чтение: схемы, щит и отчёты без изменений',
  editor: 'Готовит правки схем и подбор компонентов — применяются после утверждения',
  installer: 'Просмотр + комментарии, фото работ и диалог с инженером',
}

export const PROPOSAL_STATUS_LABEL: Readonly<Record<ProposalStatus, string>> = {
  pending: 'Ожидает утверждения',
  approved: 'Утверждена',
  rejected: 'Отклонена',
  rolled_back: 'Откачена',
}

/** Права текущего пользователя в проекте (RPC my_project_access) */
export interface ProjectAccess {
  canView: boolean
  canWrite: boolean
  canPropose: boolean
  canApprove: boolean
  canComment: boolean
  projectRole: string | null
  orgRole: string | null
  revision: number
  /** Причина работы без проектных ролей (не применена миграция 0017 и т.п.) */
  degraded: string | null
}

export const NO_PROJECT_ACCESS: ProjectAccess = {
  canView: false,
  canWrite: false,
  canPropose: false,
  canApprove: false,
  canComment: false,
  projectRole: null,
  orgRole: null,
  revision: 0,
  degraded: null,
}

/** Полный доступ — локальный режим без Supabase (маршруты и демо-модель) */
export const LOCAL_PROJECT_ACCESS: ProjectAccess = {
  canView: true,
  canWrite: true,
  canPropose: true,
  canApprove: true,
  canComment: true,
  projectRole: 'admin',
  orgRole: 'owner',
  revision: 1,
  degraded: null,
}

export interface ProjectCollaborator {
  id: string
  email: string
  userId: string | null
  role: ProjectRole
  status: 'invited' | 'active' | 'revoked'
  invitedAt: string
  acceptedAt: string | null
}

export interface ProjectProposal {
  id: string
  projectId: string
  title: string
  summary: string
  baseRevision: number
  status: ProposalStatus
  authorEmail: string | null
  author: string | null
  createdAt: string
  reviewedAt: string | null
  reviewNote: string | null
  appliedRevision: number | null
  params: Json | null
  layout: Json
}

export interface ProjectComment {
  id: string
  authorEmail: string | null
  authorRole: string | null
  body: string
  deviceTag: string | null
  photoPath: string | null
  resolved: boolean
  createdAt: string
}

export interface ProjectEvent {
  id: number
  kind: string
  severity: 'info' | 'ok' | 'warn' | 'err'
  message: string
  actorEmail: string | null
  payload: Json
  createdAt: string
}

function parseRole(value: string | null): ProjectRole | null {
  return value !== null && (PROJECT_ROLES as ReadonlyArray<string>).includes(value) ? (value as ProjectRole) : null
}

function toAccess(row: ProjectAccessRow | undefined): ProjectAccess {
  if (row === undefined) return NO_PROJECT_ACCESS
  return {
    canView: row.can_view === true,
    canWrite: row.can_write === true,
    canPropose: row.can_propose === true,
    canApprove: row.can_approve === true,
    canComment: row.can_comment === true,
    projectRole: parseRole(row.project_role),
    orgRole: row.org_role,
    revision: row.revision,
    degraded: null,
  }
}

/**
 * Приглашения «подхватываются» при входе: почта из JWT связывается с user_id.
 * Вызывается перед чтением прав — иначе приглашённый не увидит проект.
 */
export async function claimProjectInvites(): Promise<number> {
  if (!isSupabaseConfigured) return 0
  const { data, error } = await supabase.rpc('claim_project_invites')
  if (error !== null) return 0
  return typeof data === 'number' ? data : 0
}

export async function fetchProjectAccess(projectId: string): Promise<ProjectAccess> {
  if (!isSupabaseConfigured) return LOCAL_PROJECT_ACCESS
  const { data, error } = await supabase.rpc('my_project_access', { p_project: projectId })
  if (error !== null) {
    // Недостаток прав — честный отказ. Всё остальное (нет миграции 0017, сеть,
    // PostgREST) не должно «кирпичить» студию: серверная RLS всё равно защищает
    // запись, поэтому даём разумные права участника организации.
    if (error.code === '42501') throw error
    console.warn('[collab] my_project_access недоступен — работаем без проектных ролей', error)
    return {
      ...LOCAL_PROJECT_ACCESS,
      projectRole: 'admin',
      degraded: 'RPC my_project_access недоступен — примените миграцию 0017 (supabase db push).',
    }
  }
  const rows: ProjectAccessRow[] = Array.isArray(data) ? data : []
  return toAccess(rows[0])
}

export async function fetchCollaborators(projectId: string): Promise<ProjectCollaborator[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('project_collaborators')
    .select('id, email, user_id, role, status, invited_at, accepted_at')
    .eq('project_id', projectId)
    .order('invited_at', { ascending: true })
    .limit(100)
  if (error) throw error

  type Row = Pick<ProjectCollaboratorRow, 'id' | 'email' | 'user_id' | 'role' | 'status' | 'invited_at' | 'accepted_at'>
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    email: row.email,
    userId: row.user_id,
    role: row.role,
    status: row.status,
    invitedAt: row.invited_at,
    acceptedAt: row.accepted_at,
  }))
}

export async function inviteCollaborator(projectId: string, email: string, role: ProjectRole): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: приглашения недоступны.')
  const { data, error } = await supabase.rpc('invite_project_collaborator', {
    p_project: projectId,
    p_email: email,
    p_role: role,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function setCollaboratorRole(collaboratorId: string, role: ProjectRole): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: управление ролями недоступно.')
  const { error } = await supabase.rpc('set_project_collaborator_role', {
    p_collaborator: collaboratorId,
    p_role: role,
  })
  if (error) throw error
}

export async function revokeCollaborator(collaboratorId: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: управление доступом недоступно.')
  const { error } = await supabase.rpc('revoke_project_collaborator', { p_collaborator: collaboratorId })
  if (error) throw error
}

/* ---------------------------- Предложенные правки --------------------------- */

export async function fetchProposals(projectId: string): Promise<ProjectProposal[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('project_proposals')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error

  return (data ?? []).map((row: ProjectProposalRow) => ({
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    summary: row.summary,
    baseRevision: row.base_revision,
    status: row.status,
    authorEmail: row.author_email,
    author: row.author,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    appliedRevision: row.applied_revision,
    params: row.params,
    layout: row.layout,
  }))
}

export async function submitProposal(input: {
  projectId: string
  title: string
  summary: string
  layout: Json
  params?: Json
  baseRevision: number
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: предложения правок недоступны.')
  const { data, error } = await supabase.rpc('submit_project_proposal', {
    p_project: input.projectId,
    p_title: input.title,
    p_layout: input.layout,
    p_summary: input.summary,
    p_params: input.params ?? null,
    p_base_revision: input.baseRevision,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function approveProposal(proposalId: string): Promise<number> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: утверждение правок недоступно.')
  const { data, error } = await supabase.rpc('approve_project_proposal', { p_proposal: proposalId })
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

export async function rejectProposal(proposalId: string, note: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: отклонение правок недоступно.')
  const { error } = await supabase.rpc('reject_project_proposal', { p_proposal: proposalId, p_note: note })
  if (error) throw error
}

/** Откат утверждённой правки к состоянию до утверждения */
export async function rollbackProposal(proposalId: string): Promise<number> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: откат правок недоступен.')
  const { data, error } = await supabase.rpc('rollback_project_proposal', { p_proposal: proposalId })
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

/* ------------------------- Комментарии монтажа и фото ----------------------- */

export async function fetchComments(projectId: string): Promise<ProjectComment[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('project_comments')
    .select('id, author_email, author_role, body, device_tag, photo_path, resolved, created_at')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error

  type Row = Pick<
    ProjectCommentRow,
    'id' | 'author_email' | 'author_role' | 'body' | 'device_tag' | 'photo_path' | 'resolved' | 'created_at'
  >
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    authorEmail: row.author_email,
    authorRole: row.author_role,
    body: row.body,
    deviceTag: row.device_tag,
    photoPath: row.photo_path,
    resolved: row.resolved,
    createdAt: row.created_at,
  }))
}

export async function addComment(input: {
  projectId: string
  body: string
  deviceTag?: string | null
  photoPath?: string | null
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: комментарии недоступны.')
  const { data, error } = await supabase.rpc('add_project_comment', {
    p_project: input.projectId,
    p_body: input.body,
    p_device_tag: input.deviceTag ?? null,
    p_photo_path: input.photoPath ?? null,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function setCommentResolved(commentId: string, resolved: boolean): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: комментарии недоступны.')
  const { error } = await supabase.rpc('set_project_comment_resolved', {
    p_comment: commentId,
    p_resolved: resolved,
  })
  if (error) throw error
}

/* --------------------------------- Журнал ---------------------------------- */

export async function fetchEvents(projectId: string, limit = 150): Promise<ProjectEvent[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('project_events_list', {
    p_project: projectId,
    p_limit: limit,
    p_offset: 0,
  })
  if (error) throw error
  return (data ?? []).map((row: ProjectEventRow) => ({
    id: row.id,
    kind: row.kind,
    severity: row.severity,
    message: row.message,
    actorEmail: row.actor_email,
    payload: row.payload,
    createdAt: row.created_at,
  }))
}



/* ---------------------------------- Фото ----------------------------------- */

export const PROJECT_PHOTO_BUCKET = 'project-photos'

/** Имя объекта в бакете: <projectId>/<uuid>-<безопасное имя> */
export function photoObjectPath(projectId: string, fileName: string): string {
  const safe = fileName.replace(/[^\w.-]+/g, '_').slice(-60)
  return `${projectId}/${crypto.randomUUID()}-${safe}`
}

export async function uploadCommentPhoto(projectId: string, file: File): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase не настроен: загрузка фото недоступна.')
  if (!file.type.startsWith('image/')) throw new Error('Можно приложить только изображение.')
  if (file.size > 8 * 1024 * 1024) throw new Error('Фото больше 8 МБ — уменьшите снимок.')

  const path = photoObjectPath(projectId, file.name)
  const { error } = await supabase.storage.from(PROJECT_PHOTO_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  })
  if (error) throw error
  return path
}

const photoUrlCache = new Map<string, string>()

/** Подписанная ссылка на фото: бакет закрытый, доступ проверяет политика Storage */
export async function resolvePhotoUrl(path: string): Promise<string | null> {
  if (!isSupabaseConfigured) return null
  const cached = photoUrlCache.get(path)
  if (cached !== undefined) return cached

  const { data, error } = await supabase.storage.from(PROJECT_PHOTO_BUCKET).createSignedUrl(path, 3600)
  if (error !== null || data === null) return null
  photoUrlCache.set(path, data.signedUrl)
  return data.signedUrl
}

/* --------------------------------- Ошибки ---------------------------------- */

interface PostgrestLikeError {
  code?: string
  message?: string
}

/** Человекочитаемая ошибка коллаборации по кодам Postgres/PostgREST */
export function describeCollabError(error: unknown): string {
  const source = (typeof error === 'object' && error !== null ? error : {}) as PostgrestLikeError
  switch (source.code) {
    case '42501':
      return 'Недостаточно прав: действие доступно администратору проекта (owner/admin организации).'
    case 'P0002':
      return 'Запись не найдена — обновите страницу проекта.'
    case '23514':
      return 'Действие недоступно в текущем статусе правки (возможно, её уже рассмотрели).'
    case '22023':
      return 'Проверьте введённые данные: почта или роль указаны неверно.'
    case '23505':
      return 'Этот участник уже приглашён в проект.'
    case 'PGRST202':
    case '42883':
      return 'В базе нет функций совместной работы — примените миграцию 0017.'
    default:
      break
  }
  if (typeof source.message === 'string' && source.message.length > 0) return source.message
  if (error instanceof Error && error.message.length > 0) return error.message
  return 'Не удалось выполнить операцию. Проверьте подключение и повторите.'
}



