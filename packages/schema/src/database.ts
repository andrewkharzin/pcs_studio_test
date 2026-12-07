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
    }
    Enums: { [key in never]: never }
    CompositeTypes: { [key in never]: never }
  }
}
