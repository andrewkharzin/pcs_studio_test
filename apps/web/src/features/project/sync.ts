import type { ProjectModel } from '@nocturne/core'
import type { Patch } from 'immer'
import { saveProjectSnapshot } from '@/entities/projects/api'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { toSnapshot } from './persist'

let buffer: Patch[] = []
let pending: ProjectModel | null = null
let projectId: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let inFlight = false
let paused = false

const DEBOUNCE_MS = 600

/** Привязывает автосохранение к конкретному проекту в БД */
export function bindProject(id: string | null): void {
  projectId = id
  buffer = []
  pending = null
}

/**
 * Пауза записи в БД.
 *
 * Нужна для режимов, где правки не должны попадать в проект напрямую:
 *  - «правки с утверждением» (роль editor) — снапшот уходит в
 *    `submit_project_proposal`, а не в `save_project_snapshot`;
 *  - «только просмотр» и просмотр предложенной правки (preview) — запись запрещена.
 */
export function setPersistPaused(value: boolean): void {
  paused = value
  if (!value) return
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  pending = null
  buffer = []
}


/** Патчи immer — очередь для RPC save_project_patch (когда включим realtime-мерж) */
export function queueSync(patches: Patch[]): void {
  buffer.push(...patches)
}

/** Дебаунс-сохранение снапшота модели в projects (params + layout) */
export function queuePersist(model: ProjectModel): void {
  pending = model
  schedule()
}

function schedule(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    void flush()
  }, DEBOUNCE_MS)
}

async function flush(): Promise<void> {
  const patches = buffer
  buffer = []
  const model = pending
  pending = null

  if (paused) return

  if (!isSupabaseConfigured || projectId === null) {
    if (!isSupabaseConfigured && import.meta.env.DEV && patches.length > 0) {
      console.info('[sync] локальный режим, %d патчей в очереди', patches.length)
    }
    return
  }

  if (model === null) return
  if (inFlight) {
    pending = model
    schedule()
    return
  }

  inFlight = true
  try {
    const revision = await saveProjectSnapshot(projectId, toSnapshot(model))
    window.dispatchEvent(new CustomEvent<{ revision: number }>('nocturne:saved', { detail: { revision } }))
  } catch (error) {
    console.warn('[sync] не удалось сохранить проект', error)
  } finally {
    inFlight = false
    if (pending !== null) schedule()
  }
}
