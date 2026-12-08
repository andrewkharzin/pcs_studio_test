import type { ProjectModel } from '@nocturne/core'
import type { Patch } from 'immer'
import { fetchProject, saveProjectSnapshot } from '@/entities/projects/api'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { toSnapshot } from './persist'

let buffer: Patch[] = []
let pending: ProjectModel | null = null
/** Последняя модель, которую просили сохранить (даже если дебаунс уже отработал) */
let latest: ProjectModel | null = null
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
  latest = null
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
  latest = model
  schedule()
}

function schedule(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    void flush()
  }, DEBOUNCE_MS)
}

/**
 * Немедленное сохранение последнего снапшота.
 *
 * Нужно там, где второй экран читает проект прямо из БД (окно SDVV, печать):
 * дебаунс 600 мс мог ещё не сработать, и окно показывало бы старую конфигурацию.
 * При конфликте ревизии (40001) берём актуальную ревизию из БД и повторяем один раз —
 * иначе правки молча терялись, а окно открывалось с «не всеми аппаратами».
 */
export async function flushProjectSnapshot(): Promise<number | null> {
  if (!isSupabaseConfigured || projectId === null) return null

  if (timer !== undefined) clearTimeout(timer)
  timer = undefined

  const model = pending ?? latest
  pending = null
  if (model === null) return null

  const target = projectId
  const save = async (baseRevision: number): Promise<number> =>
    saveProjectSnapshot(target, toSnapshot({ ...model, revision: baseRevision }))

  let revision: number
  try {
    revision = await save(model.revision)
  } catch (error) {
    if ((error as { code?: string }).code !== '40001') throw error
    const row = await fetchProject(target)
    if (row === null) throw error
    revision = await save(row.revision)
  }

  window.dispatchEvent(new CustomEvent<{ revision: number }>('nocturne:saved', { detail: { revision } }))
  return revision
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
    // Модель не теряем: явный flush (окно SDVV, печать) сможет повторить сохранение
    if (pending === null) pending = model
  } finally {
    inFlight = false
    if (pending !== null) schedule()
  }
}
