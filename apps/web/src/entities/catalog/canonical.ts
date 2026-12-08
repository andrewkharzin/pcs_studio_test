import type {
  CatalogCategoryRow,
  CatalogIssueRow,
  CanonicalComponentRow,
  ComponentStatus,
  EffectiveComponentRow,
  ImportBatchRow,
  Json,
  ManufacturerMappingRow,
  UserComponentRow,
} from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export type {
  CatalogCategoryRow,
  CatalogIssueRow,
  CanonicalComponentRow,
  ComponentStatus,
  EffectiveComponentRow,
  ImportBatchRow,
  ManufacturerMappingRow,
  UserComponentRow,
}

/**
 * Канонический каталог (feat02): справочник категорий, нормализованные компоненты,
 * маппинги производителей, импорт и пользовательские компоненты организации.
 *
 * Запись — только через SECURITY DEFINER RPC: платформенный админ ведёт эталон
 * и маппинги, организация правит свои компоненты, модератор одобряет их.
 */

const NOT_CONFIGURED = 'Supabase не настроен: каталог доступен только в облачном режиме.'

export interface CanonicalFilter {
  category?: string | null
  search?: string
  onlyActive?: boolean
  limit?: number
}

export interface SubmitComponentInput {
  orgId: string
  componentId?: string | null
  baseId?: string | null
  sku?: string
  name?: string
  category?: string
  manufacturer?: string | null
  ratedCurrentA?: number | null
  ratedVoltageV?: number | null
  breakingCapacityKa?: number | null
  widthModules?: number | null
  poles?: number | null
  diffMa?: number | null
  price?: number
  currency?: string
  customData?: Record<string, unknown>
  shareRequested?: boolean
}

export interface ImportOutcome {
  batchId: string
  imported: number
  invalid: number
  report: Json
}

/** Счётчики эталона для дашборда админки */
export async function countCanonical(): Promise<{ total: number; active: number }> {
  if (!isSupabaseConfigured) return { total: 0, active: 0 }

  const [all, published] = await Promise.all([
    supabase.from('canonical_components').select('id', { count: 'exact', head: true }),
    supabase.from('canonical_components').select('id', { count: 'exact', head: true }).eq('is_active', true),
  ])

  return { total: all.count ?? 0, active: published.count ?? 0 }
}

export async function fetchCategories(): Promise<CatalogCategoryRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('catalog_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort')
  if (error) throw error
  return data ?? []
}

/** Профили брендов (таблица catalog.brands) — нужны для маппингов и импорта */
export async function fetchBrands(): Promise<Array<{ code: string; name: string }>> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.from('brands').select('code, name').order('name')
  if (error) throw error
  return (data ?? []) as Array<{ code: string; name: string }>
}

export async function fetchCanonical(filter: CanonicalFilter = {}): Promise<CanonicalComponentRow[]> {
  if (!isSupabaseConfigured) return []
  let query = supabase.from('canonical_components').select('*')
  if (filter.onlyActive !== false) query = query.eq('is_active', true)
  if (filter.category !== undefined && filter.category !== null && filter.category !== '') {
    query = query.eq('category', filter.category)
  }
  const term = (filter.search ?? '').trim()
  if (term !== '') query = query.or(`name.ilike.%${term}%,sku.ilike.%${term}%`)

  const { data, error } = await query.order('category').order('name').limit(filter.limit ?? 200)
  if (error) throw error
  return data ?? []
}

export async function fetchMappings(): Promise<ManufacturerMappingRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('catalog_mappings')
    .select('*')
    .order('brand_code')
    .order('version', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchBatches(limit = 20): Promise<ImportBatchRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('catalog_import_batches')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

export async function fetchIssues(limit = 100): Promise<CatalogIssueRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('catalog_issues', { p_limit: limit })
  if (error) throw error
  return (data ?? []) as CatalogIssueRow[]
}

export async function fetchEffective(
  orgId: string,
  filter: { category?: string | null; search?: string; limit?: number } = {},
): Promise<EffectiveComponentRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('catalog_effective_components', {
    p_org: orgId,
    p_category: filter.category ?? null,
    p_search: (filter.search ?? '').trim() === '' ? null : (filter.search ?? '').trim(),
    p_limit: filter.limit ?? 200,
    p_offset: 0,
  })
  if (error) throw error
  return (data ?? []) as EffectiveComponentRow[]
}

export async function fetchUserComponents(orgId: string, status?: ComponentStatus): Promise<UserComponentRow[]> {
  if (!isSupabaseConfigured) return []
  let query = supabase.from('catalog_user_components').select('*').eq('org_id', orgId)
  if (status !== undefined) query = query.eq('status', status)
  const { data, error } = await query.order('updated_at', { ascending: false }).limit(200)
  if (error) throw error
  return data ?? []
}

/** Очередь модерации контура Б: все компоненты со статусом pending */
export async function fetchModerationQueue(limit = 100): Promise<UserComponentRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('catalog_user_components')
    .select('*')
    .in('status', ['pending', 'draft'])
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

/* ------------------------------ Запись (RPC) ------------------------------- */

export async function submitUserComponent(input: SubmitComponentInput): Promise<string> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_submit_user_component', {
    p_org: input.orgId,
    p_component: input.componentId ?? null,
    p_sku: input.sku ?? null,
    p_name: input.name ?? null,
    p_category: input.category ?? null,
    p_manufacturer: input.manufacturer ?? null,
    p_base: input.baseId ?? null,
    p_current: input.ratedCurrentA ?? null,
    p_voltage: input.ratedVoltageV ?? null,
    p_ka: input.breakingCapacityKa ?? null,
    p_width: input.widthModules ?? null,
    p_poles: input.poles ?? null,
    p_diff: input.diffMa ?? null,
    p_price: input.price ?? 0,
    p_currency: input.currency ?? 'RUB',
    p_custom: (input.customData ?? {}) as Json,
    p_share: input.shareRequested ?? false,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function deleteUserComponent(componentId: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.rpc('catalog_delete_user_component', { p_component: componentId })
  if (error) throw error
}

export type ModerationDecision = 'approve' | 'reject' | 'archive'

export async function moderateComponent(input: {
  componentId: string
  decision: ModerationDecision
  note?: string | null
  publish?: boolean
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_moderate_user_component', {
    p_component: input.componentId,
    p_decision: input.decision,
    p_note: input.note ?? null,
    p_publish: input.publish ?? false,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function saveMapping(input: {
  id?: string | null
  brand: string
  name: string
  fields: Record<string, string>
  units?: Record<string, string>
  options?: Record<string, unknown>
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_save_mapping', {
    p_brand: input.brand,
    p_name: input.name,
    p_fields: input.fields as Json,
    p_units: (input.units ?? {}) as Json,
    p_options: (input.options ?? {}) as Json,
    p_id: input.id ?? null,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function deleteMapping(id: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.rpc('catalog_delete_mapping', { p_id: id })
  if (error) throw error
}

export async function setComponentActive(id: string, active: boolean): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.rpc('catalog_set_component_active', { p_id: id, p_active: active })
  if (error) throw error
}

export async function publishComponents(input: { batchId?: string | null; ids?: string[] | null }): Promise<number> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_publish_components', {
    p_batch: input.batchId ?? null,
    p_ids: input.ids ?? null,
  })
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

/** Создаёт черновик импорта (батч) для двухэтапного пайплайна staging */
export async function createImportBatch(input: {
  brand: string
  mapping: string
  file?: string
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_create_import_batch', {
    p_brand: input.brand,
    p_mapping: input.mapping,
    p_file: input.file ?? 'manual.json',
  })
  if (error) throw error
  return String(data ?? '')
}

/** Импорт: создаём батч под маппинг и сразу заливаем строки (ETL-движок в БД) */
export async function runImport(input: {
  brand: string
  mappingId: string
  fileName?: string
  rows: Json[]
}): Promise<ImportOutcome> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)

  const { data: batchId, error: batchError } = await supabase.rpc('catalog_create_import_batch', {
    p_brand: input.brand,
    p_mapping: input.mappingId,
    p_file: input.fileName ?? 'manual.json',
  })
  if (batchError) throw batchError

  const { data, error } = await supabase.rpc('catalog_import_rows', {
    p_batch: String(batchId),
    p_rows: input.rows as Json,
  })
  if (error) throw error

  const result = (data ?? {}) as { imported?: number; invalid?: number; report?: Json }
  return {
    batchId: String(batchId),
    imported: result.imported ?? 0,
    invalid: result.invalid ?? 0,
    report: result.report ?? [],
  }
}


/* --------------------------- Разбор файла и ошибки -------------------------- */

/**
 * Строки прайса из буфера обмена: JSON-массив объектов или CSV с заголовком
 * (разделитель `;`, `,` или таб). CSV-парсер намеренно простой — файл грузится
 * в админке вручную, а нормализацию делает маппинг в БД.
 */
export function parseRowsInput(text: string): Json[] {
  const source = text.trim()
  if (source === '') return []

  if (source.startsWith('[') || source.startsWith('{')) {
    const parsed: unknown = JSON.parse(source)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows.filter((row): row is Json => typeof row === 'object' && row !== null)
  }

  const lines = source.split(/\r?\n/).filter((line) => line.trim() !== '')
  if (lines.length < 2) return []

  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ','
  const header = lines[0].split(delimiter).map((cell) => cell.trim())
  const rows: Json[] = []

  for (const line of lines.slice(1)) {
    const cells = line.split(delimiter)
    const row: Record<string, Json> = {}
    header.forEach((key, index) => {
      row[key] = (cells[index] ?? '').trim()
    })
    rows.push(row)
  }

  return rows
}

export const STATUS_LABEL: Readonly<Record<string, string>> = {
  draft: 'Черновик (есть замечания)',
  pending: 'На модерации',
  approved: 'Одобрен',
  rejected: 'Отклонён',
  archived: 'В архиве',
}

export const STATUS_TONE: Readonly<Record<string, 'ok' | 'warn' | 'err' | 'default'>> = {
  draft: 'warn',
  pending: 'warn',
  approved: 'ok',
  rejected: 'err',
  archived: 'default',
}

interface PostgrestLikeError {
  code?: string
  message?: string
}

/** Человекочитаемая ошибка каталога по кодам Postgres/PostgREST */
export function describeCatalogError(error: unknown): string {
  const source = (typeof error === 'object' && error !== null ? error : {}) as PostgrestLikeError
  switch (source.code) {
    case '42501':
      return 'Недостаточно прав: эталон и маппинги ведёт платформенный администратор, компоненты организации — owner/admin/engineer.'
    case 'P0002':
      return 'Запись не найдена — обновите список.'
    case '22023':
      return 'Неизвестная категория или решение модерации.'
    case '23505':
      return 'Такой артикул уже есть — измените SKU.'
    case '23503':
      return 'Связанная запись не найдена (категория, бренд или организация).'
    case 'PGRST202':
    case '42883':
      return 'В базе нет функций каталога — примените миграцию 0018.'
    default:
      break
  }
  if (typeof source.message === 'string' && source.message.length > 0) return source.message
  if (error instanceof Error && error.message.length > 0) return error.message
  return 'Не удалось выполнить операцию каталога. Проверьте подключение и повторите.'
}

/** Проблемы из jsonb-массива в строки (для списков и карточек) */
export function problemsOf(value: Json): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

