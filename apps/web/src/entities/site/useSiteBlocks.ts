import { useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { fetchSiteBlocks } from './api'
import { DEFAULT_SITE_BLOCKS, type SiteBlock } from './defaults'

/**
 * Тексты главной страницы: дефолты рендерятся сразу, затем подменяются данными БД.
 * Ошибка загрузки не ломает лендинг — остаются дефолты.
 */
export function useSiteBlocks(): ReadonlyMap<string, SiteBlock> {
  const [blocks, setBlocks] = useState<SiteBlock[]>(() => DEFAULT_SITE_BLOCKS.map((block) => ({ ...block })))

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void fetchSiteBlocks()
      .then((rows) => {
        if (!cancelled) setBlocks(rows)
      })
      .catch((error: unknown) => {
        console.warn('[site] не удалось загрузить тексты главной', error)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return useMemo(() => new Map(blocks.map((block) => [block.slug, block])), [blocks])
}
