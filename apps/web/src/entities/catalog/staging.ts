import type { BaseSuggestionRow, ImportStagingRow, Json } from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

/**
 * Двухэтапный импорт прайса (feat02 / SUBPART02).
 *
 * Этап 1 — `stageRows`: сырые строки уходят в `catalog.import_staging` чанками,
 *   поэтому большие прайсы не блокируют интерфейс и ничего не теряют.
 * Этап 2 — `transformStaging`: в БД работают regex-парсер, маппинг, валидатор
 *   и pg_trgm-сопоставление; спорные строки попадают в очередь валидации.
 */

const NOT_CONFIGURED = 'Supabase не настроен: импорт доступен только в облачном режиме.'

/** Размер чанка при загрузке в staging: короткие RPC, отзывчивый интерфейс */
export const STAGING_CHUNK = 200

export interface TransformResult {
  parsed: number
  review: number
}

export interface AcceptResult {
  imported: number
  skipped: number
}

export interface SuggestInput {
  name: string
  sku?: string | null
  category?: string | null
  current?: number | null
  poles?: number | null
  ka?: number | null
  limit?: number
}

export async function stageRows(
  batchId: string,
  rows: Json[],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)

  let staged = 0
  for (let start = 0; start < rows.length; start += STAGING_CHUNK) {
    const chunk = rows.slice(start, start + STAGING_CHUNK)
    const { data, error } = await supabase.rpc('catalog_stage_rows', {
      p_batch: batchId,
      p_rows: chunk as Json,
    })
    if (error) throw error
    staged += typeof data === 'number' ? data : chunk.length
    onProgress?.(Math.min(start + chunk.length, rows.length), rows.length)
  }

  return staged
}

export async function transformStaging(batchId: string): Promise<TransformResult> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_transform_staging', { p_batch: batchId })
  if (error) throw error
  const result = (data ?? {}) as { parsed?: number; review?: number }
  return { parsed: result.parsed ?? 0, review: result.review ?? 0 }
}

export async function fetchStaging(
  batchId: string,
  status?: string | null,
  limit = 200,
): Promise<ImportStagingRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('catalog_staging_list', {
    p_batch: batchId,
    p_status: status ?? null,
    p_limit: limit,
    p_offset: 0,
  })
  if (error) throw error
  return (data ?? []) as ImportStagingRow[]
}

/** Ручная правка строки: пересчёт проблем и статуса делает БД */
export async function updateStagingRow(id: string, edited: Record<string, unknown>): Promise<string> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_update_staging', {
    p_id: id,
    p_edited: edited as Json,
  })
  if (error) throw error
  return typeof data === 'string' ? data : ''
}

export async function rejectStagingRow(id: string, note?: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.rpc('catalog_reject_staging', { p_id: id, p_note: note ?? null })
  if (error) throw error
}

/** Привязка строки к эталону (или снятие привязки при null) */
export async function attachStagingRow(id: string, componentId: string | null): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.rpc('catalog_attach_staging', { p_id: id, p_component: componentId })
  if (error) throw error
}

export async function acceptStaging(batchId: string): Promise<AcceptResult> {
  if (!isSupabaseConfigured) throw new Error(NOT_CONFIGURED)
  const { data, error } = await supabase.rpc('catalog_accept_staging', { p_batch: batchId })
  if (error) throw error
  const result = (data ?? {}) as { imported?: number; skipped?: number }
  return { imported: result.imported ?? 0, skipped: result.skipped ?? 0 }
}

/** Подсказки «на что похоже» для ручной привязки к эталону */
export async function suggestBase(input: SuggestInput): Promise<BaseSuggestionRow[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('catalog_suggest_base', {
    p_name: input.name,
    p_sku: input.sku ?? null,
    p_limit: input.limit ?? 3,
    p_category: input.category ?? null,
    p_current: input.current ?? null,
    p_poles: input.poles ?? null,
    p_ka: input.ka ?? null,
  })
  if (error) throw error
  return (data ?? []) as BaseSuggestionRow[]
}
