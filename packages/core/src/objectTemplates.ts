import {
  createEmptyModel,
  type Circuit,
  type Consumer,
  type Floor,
  type ObjectType,
  type ProjectModel,
  type ProjectParams,
  type Room,
} from './model'

/**
 * Шаблоны объектов «ведения проектов»: дом по этажам, квартира по комнатам,
 * техпомещение (щитовая/ИТП/насосная) и коммерция.
 *
 * Шаблон создаёт только структуру (этажи, помещения) — потребители и группы
 * проектировщик добавляет сам, либо генерирует группы из объекта в меню.
 */
export type ObjectKind = 'house' | 'flat' | 'tech' | 'comm'

export interface ObjectTemplateOptions {
  /** Название объекта → params.name */
  name: string
  kind: ObjectKind
  /** Этажи для дома/коммерции (1…5) */
  floors?: number
  /** Комнаты для квартиры (1…12) */
  rooms?: number
  /** Помещений на этаж для дома/коммерции (1…8) */
  roomsPerFloor?: number
}

export interface ObjectTemplate {
  objectType: ObjectType
  floors: Floor[]
  rooms: Room[]
  consumers: Consumer[]
  circuits: Circuit[]
}

export interface CreateObjectOptions extends ObjectTemplateOptions {
  id: string
  /** Инженерные параметры паспорта: фазы, ввод, IP, мощность и т.д. */
  params?: Partial<ProjectParams>
}

const KIND_OBJECT_TYPE: Record<ObjectKind, ObjectType> = {
  house: 'house',
  flat: 'flat',
  tech: 'tech',
  comm: 'comm',
}

let localCounter = 0

/** Локальный id: не требует crypto (ядро изоморфно) и стабилен внутри сессии */
export function localId(prefix: string): string {
  localCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${localCounter.toString(36)}`
}

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function makeRoom(floorId: string | null, name: string, overrides: Partial<Room> = {}): Room {
  return {
    id: localId('room'),
    floorId,
    name,
    area: 18,
    perimeter: 17,
    height: 3,
    distance: 12,
    wiringMethod: 'hidden',
    wetness: 0,
    demandFactor: 0.7,
    ...overrides,
  }
}

export function createEmptyStructure(): ObjectTemplate {
  return { objectType: 'house', floors: [], rooms: [], consumers: [], circuits: [] }
}

export function createObjectTemplate(options: ObjectTemplateOptions): ObjectTemplate {
  const objectType = KIND_OBJECT_TYPE[options.kind]

  // Техпомещение: одна комната без этажа — щитовая, ИТП, насосная.
  if (options.kind === 'tech') {
    const room = makeRoom(null, 'Техпомещение', {
      area: 12,
      perimeter: 14,
      height: 3,
      distance: 6,
      wiringMethod: 'conduit',
      wetness: 1,
      demandFactor: 0.8,
    })
    return { objectType, floors: [], rooms: [room], consumers: [], circuits: [] }
  }

  // Квартира: один «этаж»-контейнер и комнаты 1…N.
  if (options.kind === 'flat') {
    const floor: Floor = { id: localId('floor'), name: 'Квартира', level: 0 }
    const count = clampInt(options.rooms, 1, 12, 3)
    const rooms = Array.from({ length: count }, (_, index) =>
      makeRoom(floor.id, `Комната ${index + 1}`, { area: 18, perimeter: 17, distance: 12 }),
    )
    return { objectType, floors: [floor], rooms, consumers: [], circuits: [] }
  }

  // Дом / коммерция: этажи 1…N, на каждом — помещения.
  const floorCount = clampInt(options.floors, 1, 5, options.kind === 'house' ? 2 : 1)
  const perFloor = clampInt(options.roomsPerFloor, 1, 8, 1)
  const floors: Floor[] = []
  const rooms: Room[] = []

  for (let level = 1; level <= floorCount; level += 1) {
    const floor: Floor = { id: localId('floor'), name: `Этаж ${level}`, level }
    floors.push(floor)
    for (let index = 1; index <= perFloor; index += 1) {
      const name =
        options.kind === 'house'
          ? perFloor === 1
            ? `Помещения этажа ${level}`
            : `Этаж ${level} · помещение ${index}`
          : `Зал ${level}.${index}`
      rooms.push(
        makeRoom(floor.id, name, {
          area: options.kind === 'house' ? 42 : 60,
          perimeter: options.kind === 'house' ? 26 : 32,
          // Чем выше этаж — тем длиннее трасса до щита (влияет на ΔU)
          distance: 8 + level * 4,
        }),
      )
    }
  }

  return { objectType, floors, rooms, consumers: [], circuits: [] }
}


/** Новый проект из шаблона: паспорт + структура, без демо-данных */
export function createObjectModel(options: CreateObjectOptions): ProjectModel {
  const model = createEmptyModel(options.id)
  const template = createObjectTemplate(options)

  model.params.name = options.name
  model.params.objectType = template.objectType
  if (options.kind === 'flat') {
    model.params.phases = 1
    model.params.powerKw = 10
  }
  if (options.kind === 'tech') {
    model.params.ip = 'IP54'
    model.params.entry = 'cable'
  }

  // Параметры из мастера создания перекрывают шаблонные умолчания
  if (options.params !== undefined) {
    model.params = { ...model.params, ...options.params, name: options.name }
  }

  model.floors = template.floors
  model.rooms = template.rooms
  model.consumers = template.consumers
  model.circuits = template.circuits
  return model
}

/**
 * Заменяет структуру существующего проекта шаблоном (мутация для immer-патча).
 * Аппараты и рейки сбрасываются: они были собраны под старые группы.
 */
export function applyObjectTemplate(model: ProjectModel, options: ObjectTemplateOptions): void {
  const template = createObjectTemplate(options)
  model.params.objectType = template.objectType
  model.floors = template.floors
  model.rooms = template.rooms
  model.consumers = template.consumers
  model.circuits = template.circuits
  model.devices = []
  model.panel.rails = []
}

/** Добавляет этаж с уровнем на единицу выше последнего */
export function addFloor(model: ProjectModel): Floor {
  const level = model.floors.reduce((max, floor) => Math.max(max, floor.level), 0) + 1
  const floor: Floor = { id: localId('floor'), name: `Этаж ${level}`, level }
  model.floors.push(floor)
  return floor
}

/** Добавляет помещение на этаж (null — «без этажа») */
export function addRoom(model: ProjectModel, floorId: string | null): Room {
  const index = model.rooms.filter((room) => room.floorId === floorId).length + 1
  const room = makeRoom(floorId, `Помещение ${index}`)
  model.rooms.push(room)
  return room
}

/** Удаляет этаж вместе с его помещениями, потребителями и группами */
export function removeFloor(model: ProjectModel, floorId: string): void {
  const roomIds = new Set(model.rooms.filter((room) => room.floorId === floorId).map((room) => room.id))
  model.floors = model.floors.filter((floor) => floor.id !== floorId)
  model.rooms = model.rooms.filter((room) => !roomIds.has(room.id))
  model.consumers = model.consumers.filter((consumer) => !roomIds.has(consumer.roomId))
  model.circuits = model.circuits.filter((circuit) => circuit.roomId === null || !roomIds.has(circuit.roomId))
}

/** Удаляет помещение, его потребителей и группы */
export function removeRoom(model: ProjectModel, roomId: string): void {
  model.rooms = model.rooms.filter((room) => room.id !== roomId)
  model.consumers = model.consumers.filter((consumer) => consumer.roomId !== roomId)
  model.circuits = model.circuits.filter((circuit) => circuit.roomId !== roomId)
}

export function addConsumer(model: ProjectModel, roomId: string): Consumer {
  const consumer: Consumer = {
    id: localId('consumer'),
    roomId,
    name: 'Розеточная группа',
    powerKw: 2.2,
    qty: 1,
    phases: 1,
    category: 'socket',
    inrush: false,
  }
  model.consumers.push(consumer)
  return consumer
}

export function removeConsumer(model: ProjectModel, consumerId: string): void {
  model.consumers = model.consumers.filter((consumer) => consumer.id !== consumerId)
}
