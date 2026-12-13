/**
 * Типы БД для supabase-js.
 *
 * Домен живёт в схемах core / catalog / billing, а public — это API-слой
 * PostgREST: updatable views с теми же именами и колонками + RPC.
 * Контракт соответствует supabase/migrations/0001…0014.
 *
 * После применения миграций перегенерируйте полный файл командой `pnpm db:types`.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type DbTable<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type OrganizationRow = {
  id: string
  name: string
  slug: string
  plan: string
  seats: number
  brand_default: string
  settings: Json
  created_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type MembershipRow = {
  org_id: string
  user_id: string
  role: string
  invited_by: string | null
  joined_at: string
}

export type ProjectRow = {
  id: string
  org_id: string
  name: string
  object_type: string
  params: Json
  layout: Json
  core_version: string
  revision: number
  status: string
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type CircuitRow = {
  id: string
  project_id: string
  org_id: string
  room_id: string | null
  tag: string | null
  name: string
  power_kw: number
  phases: number
  phase_assign: string
  category: string
  is_wet: boolean
  is_outdoor: boolean
  has_motor: boolean
  length_m: number
  breaker_a: number | null
  cable_mm2: number | null
  curve: string | null
  computed: Json
}

export type ProjectDeviceRow = {
  id: string
  project_id: string
  org_id: string
  circuit_id: string | null
  sku_id: string | null
  kind: string
  tag: string
  name: string | null
  rating: string | null
  amps: number | null
  poles: string | null
  ka: number | null
  ma: number | null
  modules: number
  price: number
  parent_id: string | null
  rail_index: number
  slot_index: number
  state: string
  meta: Json
}

export type CatalogSkuRow = {
  id: string
  org_id: string | null
  brand_code: string | null
  article: string
  kind: string
  name: string
  rating: string | null
  modules: number
  amps: number | null
  poles: string | null
  breaking_ka: number | null
  diff_ma: number | null
  price: number
  currency: string
  color: string
  attrs: Json
  is_active: boolean
  updated_at: string
}

export type BrandRow = {
  code: string
  name: string
  price_mult: number
  breaking_ka: number
  quality_index: number
  lead_days: number
  country: string | null
}

export type SubscriptionRow = {
  org_id: string
  provider: string
  customer_id: string | null
  subscription_id: string | null
  status: string
  tier: string
  current_period_end: string | null
  trial_ends_at: string | null
  raw: Json | null
  updated_at: string
}

export type UsageCounterRow = {
  org_id: string
  period: string
  projects_created: number
  pdf_rendered: number
  ai_requests: number
  storage_bytes: number
}

export type PlanLimitRow = {
  tier: string
  projects: number | null
  pdf: number | null
  seats: number | null
  devices: number | null
  custom_sku: number | null
}

export type ProjectRevisionRow = {
  id: number
  project_id: string
  org_id: string
  revision: number
  snapshot: Json
  patch: Json | null
  author: string | null
  created_at: string
}

export type SiteBlockRow = {
  slug: string
  section: string
  label: string
  body: string
  accent: string | null
  position: number
  is_published: boolean
  updated_by: string | null
  updated_at: string
}

/** Проектная роль приглашённого участника (миграция 0017) */
export type ProjectRole = 'viewer' | 'editor' | 'installer'
export type ProjectCollaboratorStatus = 'invited' | 'active' | 'revoked'
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'rolled_back'
export type ProjectEventSeverity = 'info' | 'ok' | 'warn' | 'err'

export type ProjectCollaboratorRow = {
  id: string
  project_id: string
  org_id: string
  email: string
  user_id: string | null
  role: ProjectRole
  status: ProjectCollaboratorStatus
  invited_by: string | null
  invited_at: string
  accepted_at: string | null
}

export type ProjectProposalRow = {
  id: string
  project_id: string
  org_id: string
  title: string
  summary: string
  base_revision: number
  params: Json | null
  layout: Json
  status: ProposalStatus
  author: string | null
  author_email: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  review_note: string | null
  applied_revision: number | null
  snapshot_before: Json | null
  created_at: string
  updated_at: string
}

export type ProjectCommentRow = {
  id: string
  project_id: string
  org_id: string
  author: string | null
  author_email: string | null
  author_role: string | null
  body: string
  device_tag: string | null
  photo_path: string | null
  resolved: boolean
  created_at: string
}

export type ProjectEventRow = {
  id: number
  project_id: string
  org_id: string
  kind: string
  severity: ProjectEventSeverity
  message: string
  actor: string | null
  actor_email: string | null
  payload: Json
  created_at: string
}

/** Состояние монтажа аппарата (миграция 0020, «монтажный обход») */
export type DeviceInstallStatus = 'pending' | 'installed' | 'verified' | 'issue'

export type DeviceInstallationRow = {
  id: string
  project_id: string
  org_id: string
  device_tag: string
  device_id: string | null
  status: DeviceInstallStatus
  note: string | null
  photo_path: string | null
  checked_by: string | null
  checked_at: string
  created_at: string
  updated_at: string
}

/** Строка RPC my_project_access: права текущего пользователя в проекте */
export type ProjectAccessRow = {
  can_view: boolean
  can_write: boolean
  can_propose: boolean
  can_approve: boolean
  can_comment: boolean
  project_role: string | null
  org_role: string | null
  revision: number
}

/** Канонический каталог (feat02): справочник категорий и нормализованные компоненты */
export type ComponentStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'archived'
export type ComponentSource = 'canonical' | 'user'
export type ImportBatchStatus = 'queued' | 'running' | 'imported' | 'published' | 'failed'

export type CatalogCategoryRow = {
  code: string
  title: string
  kind: string
  sort: number
  is_active: boolean
}

export type CanonicalComponentRow = {
  id: string
  sku: string
  manufacturer: string | null
  brand_code: string | null
  category: string
  name: string
  rated_current_a: number | null
  rated_voltage_v: number | null
  breaking_capacity_ka: number | null
  width_modules: number | null
  poles: number | null
  diff_ma: number | null
  curve: string | null
  price: number
  currency: string
  is_active: boolean
  source_batch: string | null
  raw_data: Json
  attrs: Json
  created_by: string | null
  created_at: string
  updated_at: string
  /** Базовая цена без НДС — цена клиента считается на лету */
  price_base: number | null
  vat_rate: number
}

export type ManufacturerMappingRow = {
  id: string
  brand_code: string
  name: string
  fields: Json
  units: Json
  options: Json
  is_active: boolean
  version: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export type ImportBatchRow = {
  id: string
  brand_code: string | null
  mapping_id: string | null
  file_name: string | null
  status: ImportBatchStatus
  rows_total: number
  rows_imported: number
  rows_skipped: number
  rows_invalid: number
  report: Json
  requested_by: string | null
  created_at: string
  finished_at: string | null
}

export type UserComponentRow = {
  id: string
  org_id: string
  base_component_id: string | null
  sku: string
  name: string
  category: string
  manufacturer: string | null
  rated_current_a: number | null
  rated_voltage_v: number | null
  breaking_capacity_ka: number | null
  width_modules: number | null
  poles: number | null
  diff_ma: number | null
  price: number
  currency: string
  custom_data: Json
  status: ComponentStatus
  problems: Json
  share_requested: boolean
  moderated_by: string | null
  moderated_at: string | null
  moderation_note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  price_base: number | null
  vat_rate: number
}

/** Строка RPC catalog_effective_components: эталон + оверрайды организации */
export type EffectiveComponentRow = {
  id: string
  source: ComponentSource
  base_id: string | null
  sku: string
  name: string
  manufacturer: string | null
  category: string
  rated_current_a: number | null
  rated_voltage_v: number | null
  breaking_capacity_ka: number | null
  width_modules: number | null
  poles: number | null
  diff_ma: number | null
  price: number
  price_base: number | null
  vat_rate: number
  currency: string
  status: string
  is_verified: boolean
  problems: Json
  updated_at: string
}

/** Строка staging-слоя импорта (SUBPART02) */
export type ImportStagingRow = {
  id: string
  batch_id: string
  row_index: number
  raw: Json
  parsed: Json
  match_score: number | null
  matched_component_id: string | null
  problems: Json
  status: string
  edited: Json | null
  note: string | null
  created_at: string
  updated_at: string
}

/** Строка RPC catalog_suggest_base: подсказка привязки к эталону */
export type BaseSuggestionRow = {
  id: string
  sku: string
  name: string
  category: string
  score: number
}

/** Строка RPC catalog_issues: компонент эталона, не прошедший валидацию */
export type CatalogIssueRow = {
  id: string
  sku: string
  name: string
  category: string
  problems: Json
}



/** Строка RPC admin_list_users: пользователь SaaS и его организации */
export type AdminUserRow = {
  user_id: string
  email: string
  created_at: string
  last_sign_in_at: string | null
  is_confirmed: boolean
  banned_until: string | null
  orgs: Json
}

/** Строка RPC admin_list_orgs */
export type AdminOrgRow = {
  org_id: string
  name: string
  slug: string
  plan: string
  seats: number
  members: number
  created_at: string
}

export type Database = {
  public: {
    Tables: {
      organizations: DbTable<OrganizationRow>
      memberships: DbTable<MembershipRow>
      projects: DbTable<ProjectRow>
      circuits: DbTable<CircuitRow>
      project_devices: DbTable<ProjectDeviceRow>
      catalog_skus: DbTable<CatalogSkuRow>
      brands: DbTable<BrandRow>
      project_revisions: DbTable<ProjectRevisionRow>
      subscriptions: DbTable<SubscriptionRow>
      usage_counters: DbTable<UsageCounterRow>
      plan_limits: DbTable<PlanLimitRow>
      site_blocks: DbTable<SiteBlockRow>
      project_collaborators: DbTable<ProjectCollaboratorRow>
      project_proposals: DbTable<ProjectProposalRow>
      project_comments: DbTable<ProjectCommentRow>
      project_events: DbTable<ProjectEventRow>
      device_installations: DbTable<DeviceInstallationRow>
      catalog_categories: DbTable<CatalogCategoryRow>
      canonical_components: DbTable<CanonicalComponentRow>
      catalog_user_components: DbTable<UserComponentRow>
      catalog_mappings: DbTable<ManufacturerMappingRow>
      catalog_import_batches: DbTable<ImportBatchRow>
      catalog_staging: DbTable<ImportStagingRow>
    }
    Views: { [key in never]: never }
    Functions: {
      create_project: {
        Args: {
          p_org: string
          p_name: string
          p_params?: Json
          p_layout?: Json
        }
        Returns: string
      }
      save_project_snapshot: {
        Args: {
          p_project: string
          p_base_revision: number
          p_params?: Json
          p_layout?: Json
        }
        Returns: number
      }
      save_project_patch: {
        Args: {
          p_project: string
          p_base_revision: number
          p_patches: Json
        }
        Returns: number
      }
      is_platform_admin: {
        Args: Record<string, never>
        Returns: boolean
      }
      admin_list_users: {
        Args: {
          p_search?: string | null
          p_limit?: number
          p_offset?: number
        }
        Returns: AdminUserRow[]
      }
      admin_list_orgs: {
        Args: Record<string, never>
        Returns: AdminOrgRow[]
      }
      admin_set_membership: {
        Args: {
          p_org: string
          p_user: string
          p_role: string
        }
        Returns: undefined
      }
      admin_remove_membership: {
        Args: {
          p_org: string
          p_user: string
        }
        Returns: undefined
      }
      admin_set_user_blocked: {
        Args: {
          p_user: string
          p_blocked: boolean
        }
        Returns: undefined
      }
      my_project_access: {
        Args: { p_project: string }
        Returns: ProjectAccessRow[]
      }
      claim_project_invites: {
        Args: Record<string, never>
        Returns: number
      }
      invite_project_collaborator: {
        Args: { p_project: string; p_email: string; p_role: string }
        Returns: string
      }
      set_project_collaborator_role: {
        Args: { p_collaborator: string; p_role: string }
        Returns: undefined
      }
      revoke_project_collaborator: {
        Args: { p_collaborator: string }
        Returns: undefined
      }
      submit_project_proposal: {
        Args: {
          p_project: string
          p_title: string
          p_layout: Json
          p_summary?: string
          p_params?: Json | null
          p_base_revision?: number | null
        }
        Returns: string
      }
      approve_project_proposal: {
        Args: { p_proposal: string }
        Returns: number
      }
      reject_project_proposal: {
        Args: { p_proposal: string; p_note?: string | null }
        Returns: undefined
      }
      rollback_project_proposal: {
        Args: { p_proposal: string }
        Returns: number
      }
      add_project_comment: {
        Args: {
          p_project: string
          p_body: string
          p_device_tag?: string | null
          p_photo_path?: string | null
        }
        Returns: string
      }
      set_project_comment_resolved: {
        Args: { p_comment: string; p_resolved?: boolean }
        Returns: undefined
      }
      project_events_list: {
        Args: { p_project: string; p_limit?: number; p_offset?: number }
        Returns: ProjectEventRow[]
      }
      log_device_installation: {
        Args: {
          p_project: string
          p_device_tag: string
          p_status?: string
          p_note?: string | null
          p_photo_path?: string | null
          p_device_id?: string | null
        }
        Returns: DeviceInstallationRow
      }
      device_installations_list: {
        Args: { p_project: string }
        Returns: DeviceInstallationRow[]
      }
      reset_device_installation: {
        Args: { p_project: string; p_device_tag: string }
        Returns: undefined
      }
      catalog_effective_components: {
        Args: {
          p_org: string
          p_category?: string | null
          p_search?: string | null
          p_limit?: number
          p_offset?: number
        }
        Returns: EffectiveComponentRow[]
      }
      catalog_submit_user_component: {
        Args: {
          p_org: string
          p_component?: string | null
          p_sku?: string | null
          p_name?: string | null
          p_category?: string | null
          p_manufacturer?: string | null
          p_base?: string | null
          p_current?: number | null
          p_voltage?: number | null
          p_ka?: number | null
          p_width?: number | null
          p_poles?: number | null
          p_diff?: number | null
          p_price?: number
          p_currency?: string
          p_custom?: Json
          p_share?: boolean
        }
        Returns: string
      }
      catalog_delete_user_component: {
        Args: { p_component: string }
        Returns: undefined
      }
      catalog_moderate_user_component: {
        Args: { p_component: string; p_decision: string; p_note?: string | null; p_publish?: boolean }
        Returns: string
      }
      catalog_save_mapping: {
        Args: {
          p_brand: string
          p_name: string
          p_fields: Json
          p_units?: Json
          p_options?: Json
          p_id?: string | null
        }
        Returns: string
      }
      catalog_delete_mapping: {
        Args: { p_id: string }
        Returns: undefined
      }
      catalog_create_import_batch: {
        Args: { p_brand: string; p_mapping: string; p_file?: string | null }
        Returns: string
      }
      catalog_import_rows: {
        Args: { p_batch: string; p_rows: Json }
        Returns: Json
      }
      catalog_publish_components: {
        Args: { p_batch?: string | null; p_ids?: string[] | null }
        Returns: number
      }
      catalog_set_component_active: {
        Args: { p_id: string; p_active: boolean }
        Returns: undefined
      }
      catalog_issues: {
        Args: { p_limit?: number }
        Returns: CatalogIssueRow[]
      }
      catalog_stage_rows: {
        Args: { p_batch: string; p_rows: Json }
        Returns: number
      }
      catalog_transform_staging: {
        Args: { p_batch: string }
        Returns: Json
      }
      catalog_staging_list: {
        Args: { p_batch: string; p_status?: string | null; p_limit?: number; p_offset?: number }
        Returns: ImportStagingRow[]
      }
      catalog_update_staging: {
        Args: { p_id: string; p_edited: Json }
        Returns: string
      }
      catalog_reject_staging: {
        Args: { p_id: string; p_note?: string | null }
        Returns: undefined
      }
      catalog_attach_staging: {
        Args: { p_id: string; p_component: string | null }
        Returns: undefined
      }
      catalog_accept_staging: {
        Args: { p_batch: string }
        Returns: Json
      }
      catalog_suggest_base: {
        Args: {
          p_name: string
          p_sku?: string | null
          p_limit?: number
          p_category?: string | null
          p_current?: number | null
          p_poles?: number | null
          p_ka?: number | null
        }
        Returns: BaseSuggestionRow[]
      }
      catalog_parse_name: {
        Args: { p_name: string }
        Returns: Json
      }
    }
    Enums: { [key in never]: never }
    CompositeTypes: { [key in never]: never }
  }
}
