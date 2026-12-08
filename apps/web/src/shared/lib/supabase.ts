import { createClient } from '@supabase/supabase-js'
import type { Database } from '@nocturne/schema/database'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

/**
 * Хост проекта Supabase из VITE_SUPABASE_URL.
 * Виден в диагностике админки: чаще всего «доступ ограничен» — это фронт,
 * смотрящий в другой проект, где нет RPC/claim.
 */
export const supabaseProjectHost: string | null = (() => {
  if (!supabaseUrl) return null
  try {
    return new URL(supabaseUrl).host
  } catch {
    return null
  }
})()

if (!isSupabaseConfigured) {
  console.warn(
    '[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY не заданы — ' +
      'приложение работает в локальном режиме. Скопируйте .env.example в .env.',
  )
}

export const supabase = createClient<Database>(supabaseUrl || 'http://127.0.0.1:54321', supabaseAnonKey || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 20 } },
  global: { headers: { 'x-client-info': 'nocturne-web/3.0.0' } },
})
