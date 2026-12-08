import {
  CORE_VERSION,
  createDefaultPanelConfig,
  createEmptyModel,
  type ProjectModel,
  type ProjectParams,
} from '@nocturne/core'
import {
  projectDeviceSchema,
  projectLayoutSchema,
  projectStructureSchema,
  type ProjectLayoutInput,
  type ProjectRow,
} from '@nocturne/schema'

/** Снимок проекта для записи в public.projects */
export interface ProjectSnapshot {
  name: string
  objectType: string
  params: ProjectParams
  layout: ProjectLayoutInput
  revision: number
  coreVersion: string
}

/**
 * Модель → projects.layout (jsonb).
 *
 * Версия 2 добавляет структуру объекта (этажи, помещения, потребители, группы);
 * версия 1 (только щит) продолжает читаться — старые проекты не ломаются.
 */
export function toLayout(model: ProjectModel): ProjectLayoutInput {
  return {
    version: 2,
    panel: model.panel,
    devices: model.devices,
    structure: {
      floors: model.floors,
      rooms: model.rooms,
      consumers: model.consumers,
      circuits: model.circuits,
    },
  }
}

export function toSnapshot(model: ProjectModel): ProjectSnapshot {
  return {
    name: model.params.name,
    objectType: model.params.objectType,
    params: model.params,
    layout: toLayout(model),
    revision: model.revision,
    coreVersion: CORE_VERSION,
  }
}

function readParams(raw: unknown, fallback: ProjectParams): ProjectParams {
  if (typeof raw !== 'object' || raw === null) return fallback
  const source = raw as Record<string, unknown>
  const pick = <K extends keyof ProjectParams>(key: K): ProjectParams[K] => {
    const value = source[key as string]
    return (typeof value === typeof fallback[key] ? (value as ProjectParams[K]) : fallback[key]) as ProjectParams[K]
  }
  return {
    name: pick('name'),
    objectType: pick('objectType'),
    phases: fallback.phases,
    earth: pick('earth'),
    entry: pick('entry'),
    ip: pick('ip'),
    powerKw: pick('powerKw'),
    cos: pick('cos'),
    demandFactor: pick('demandFactor'),
  }
}

/** Строка projects → модель проекта (панель восстанавливается из layout) */
export function modelFromRow(row: ProjectRow): ProjectModel {
  return modelFromSnapshot({
    id: row.id,
    params: row.params,
    layout: row.layout,
    revision: row.revision,
    name: row.name,
  })
}

/**
 * Аппараты разбираем по одному: битая запись (старый снапшот, чужой kind)
 * не должна обнулять весь щит при чтении из БД — иначе «не все аппараты» на листе.
 */
function readDevices(raw: unknown): ProjectModel['devices'] {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as { devices?: unknown }
  if (!Array.isArray(source.devices)) return []
  const devices: ProjectModel['devices'] = []
  for (const item of source.devices) {
    const parsed = projectDeviceSchema.safeParse(item)
    if (parsed.success) devices.push(parsed.data as ProjectModel['devices'][number])
  }
  return devices
}

/**
 * Снапшот (params + layout) → модель. Используется и для проекта из БД,
 * и для предложенной правки: preview в студии строится тем же разбором.
 */
export function modelFromSnapshot(input: {
  id: string
  params: unknown
  layout: unknown
  revision: number
  name?: string
}): ProjectModel {
  const model = createEmptyModel(input.id)
  model.params = { ...readParams(input.params, model.params), name: input.name || model.params.name }
  model.revision = input.revision

  const layout = projectLayoutSchema.safeParse(input.layout)
  if (layout.success) {
    model.panel = { ...createDefaultPanelConfig(), ...layout.data.panel }

    // Структура разбирается отдельно: битые данные не должны обнулять щит.
    const structure = projectStructureSchema.safeParse(layout.data.structure)
    if (structure.success) {
      model.floors = structure.data.floors
      model.rooms = structure.data.rooms
      model.consumers = structure.data.consumers
      model.circuits = structure.data.circuits
    }
  } else {
    model.panel = createDefaultPanelConfig()
  }

  // Даже если layout не прошёл целиком, аппараты пробуем прочитать по одному
  model.devices = readDevices(input.layout)
  return model
}
