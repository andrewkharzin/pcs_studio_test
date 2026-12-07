import type { SiteBlockRow } from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'
import { DEFAULT_SITE_BLOCKS, type SiteBlock } from './defaults'

export type SiteBlockFields = Pick<
  SiteBlockRow,
  'slug' | 'section' | 'label' | 'body' | 'accent' | 'position' | 'is_published'
>

export interface SiteBlockPatch {
  body?: string
  accent?: string | null
  isPublished?: boolean
}

function toBlock(row: SiteBlockFields): SiteBlock {
  return {
    slug: row.slug,
    section: row.section,
    label: row.label,
    body: row.body,
    accent: row.accent,
    position: row.position,
    isPublished: row.is_published,
  }
}

/**
 * Статические блоки главной: значения из БД поверх дефолтов из кода.
 * Без Supabase возвращаются дефолты — страница остаётся рабочей.
 */
export async function fetchSiteBlocks(): Promise<SiteBlock[]> {
  const merged = new Map(DEFAULT_SITE_BLOCKS.map((block) => [block.slug, block]))
  if (!isSupabaseConfigured) return [...merged.values()]

  const { data, error } = await supabase
    .from('site_blocks')
    .select('slug, section, label, body, accent, position, is_published')
    .order('position', { ascending: true })
  if (error) throw error

  for (const row of data ?? []) {
    if (merged.has(row.slug)) merged.set(row.slug, toBlock(row))
  }
  return [...merged.values()].sort((a, b) => a.position - b.position)
}

export async function updateSiteBlock(slug: string, patch: SiteBlockPatch): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase не настроен: правки главной не сохраняются.')
  }

  const payload: Partial<Pick<SiteBlockRow, 'body' | 'accent' | 'is_published'>> = {}
  if (patch.body !== undefined) payload.body = patch.body
  if (patch.accent !== undefined) payload.accent = patch.accent
  if (patch.isPublished !== undefined) payload.is_published = patch.isPublished
  if (Object.keys(payload).length === 0) return

  const { error } = await supabase.from('site_blocks').update(payload).eq('slug', slug)
  if (error) throw error
}
