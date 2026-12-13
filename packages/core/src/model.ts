import {
  BREAKERS,
  CABLES,
  CABLE_AMPACITY,
  lineCurrent,
  nextStd,
  phaseImbalance,
  routeLength,
  selectProtection,
  type PhaseCount,
  type ProtectionResult,
} from './calc'
import { BRANDS } from './catalog'

export type ObjectType = 'house' | 'flat' | 'comm' | 'ind' | 'tech'
export type ConsumerCategory = 'light' | 'socket' | 'wet' | 'ev' | 'motor' | 'hvac' | 'other'
export type WiringMethod = 'hidden' | 'conduit' | 'tray'
export type DeviceKind =
  | 'main'
  | 'rcd'
  | 'rcbo'
  | 'mcb'
  | 'contactor'
  | 'relay'
  | 'meter'
  | 'terminal'
  | 'spd'
  | 'lamp'
  | 'timer'
  | 'switch'
  | 'blank'
  | 'other'
export type DeviceState = 'on' | 'off' | 'tripped'
export type PhaseLabel = 'L1' | 'L2' | 'L3'

/** Жилы и шины, которыми рисуется монтаж щита (палитра VoltGrid) */
export type WireNet = 'L1' | 'L2' | 'L3' | 'N' | 'PE' | 'BUS' | 'CTRL'

export type StickerCategory = 'brand' | 'consumer' | 'special' | 'label' | 'code'

export type StickerIconId =
  | 'lamp'
  | 'plug'
  | 'flame'
  | 'snowflake'
  | 'droplets'
  | 'car'
  | 'wifi'
  | 'shield'
  | 'zap'
  | 'fan'
  | 'lock'
  | 'award'
  | 'earth'
  | 'kitchen'
  | 'gate'
  | 'cpu'

export type StickerShape = 'badge' | 'hazard' | 'plaque' | 'round' | 'code'

export interface StickerTemplate {
  id: string
  category: StickerCategory
  title: string
  subtitle?: string
  icon: StickerIconId
  color: string
  bg: string
  brandKey?: string
  shape?: StickerShape
  custom?: boolean
  /** Привязка к аппарату: используется в этикетках с кодом */
  deviceTag?: string
  /** Машиночитаемый код аппарата (NCT-…) */
  code?: string
}

export interface PlacedSticker extends StickerTemplate {
  templateId: string
  x: number
  y: number
  scale: number
  onCover: boolean
  /** Поворот этикетки на листе, градусы */
  rotation?: number
  /** Зафиксирована: не двигается перетаскиванием */
  locked?: boolean
  /** Порядок отрисовки поверх/под другими стикерами */
  z?: number
}

/** Пользовательский провод, проложенный вручную в редакторе щита */
export interface PanelCustomWire {
  id: string
  fromDev: string
  fromPin: string
  toDev: string
  toPin: string
  color: WireNet
  sectionMm2: number
  label?: string
}

/** Компоновка щита: рейки, стикеры, ручные провода — уходит в projects.layout */
export interface PanelConfig {
  railModules: 12 | 18 | 24
  brand: string
  reservePct: number
  options: { main: boolean; spd: boolean; relay: boolean; meter: boolean }
  rails: string[][]
  stickers: PlacedSticker[]
  templates: StickerTemplate[]
  customWires: PanelCustomWire[]
  hiddenWires: string[]
}

export interface ProjectParams {
  name: string
  objectType: ObjectType
  phases: PhaseCount
  earth: 'TN-S' | 'TN-C-S' | 'TT'
  entry: 'cable' | 'air'
  ip: 'IP31' | 'IP54' | 'IP65'
  powerKw: number
  cos: number
  demandFactor: number
}

export interface Floor {
  id: string
  name: string
  level: number
}

export interface Room {
  id: string
  floorId: string | null
  name: string
  area: number
  perimeter: number
  height: number
  distance: number
  wiringMethod: WiringMethod
  wetness: 0 | 1 | 2
  demandFactor: number
}

export interface Consumer {
  id: string
  roomId: string
  name: string
  powerKw: number
  qty: number
  phases: PhaseCount
  category: ConsumerCategory
  inrush: boolean
}

export interface Circuit {
  id: string
  name: string
  roomId: string | null
  powerKw: number
  phases: PhaseCount
  phase: PhaseLabel
  category: ConsumerCategory
  isWet: boolean
  isOutdoor: boolean
  hasMotor: boolean
  lengthM: number
  breakerOverride?: number
  cableOverride?: number
}

export interface ProjectDevice {
  id: string
  circuitId: string | null
  kind: DeviceKind
  tag: string
  modules: number
  rail: number
  slot: number
  state: DeviceState
  price: number
  /** Поля ниже приходят из каталога / авто-компоновки (VoltGrid) */
  name?: string
  rating?: string
  amps?: number
  poles?: string
  ka?: number
  diffMa?: number
  parentId?: string | null
  phase?: PhaseLabel | '3ф'
  testable?: boolean
  article?: string
  info?: string
  custom?: boolean
}

/** Модель проекта — единый иммутабельный объект, мутации через immer-патчи */
export interface ProjectModel {
  id: string
  params: ProjectParams
  floors: Floor[]
  rooms: Room[]
  consumers: Consumer[]
  circuits: Circuit[]
  devices: ProjectDevice[]
  panel: PanelConfig
  revision: number
}

export interface CircuitComputed extends ProtectionResult {
  id: string
  name: string
  phase: PhaseLabel
}

/** Производные значения — считаются синхронно за ~1–3 мс */
export interface ModelDerived {
  areaM2: number
  floors: number
  rooms: number
  consumers: number
  installedKw: number
  calculatedKw: number
  cableLengthM: number
  circuits: CircuitComputed[]
  phaseLoadKw: Record<PhaseLabel, number>
  imbalancePct: number
  warnings: string[]
}

export function buildModel(model: ProjectModel): ModelDerived {
  const areaM2 = model.rooms.reduce((a, r) => a + r.area, 0)
  const installedKw = model.consumers.reduce((a, c) => a + c.powerKw * c.qty, 0)
  const calculatedKw = installedKw * model.params.demandFactor

  const circuits = model.circuits.map(
    (c): CircuitComputed => ({
      id: c.id,
      name: c.name,
      phase: c.phase,
      ...selectProtection({
        powerKw: c.powerKw,
        phases: c.phases,
        cos: model.params.cos,
        lengthM: c.lengthM,
        category: c.category,
        isWet: c.isWet,
        isOutdoor: c.isOutdoor,
        hasMotor: c.hasMotor,
        breakerOverride: c.breakerOverride,
        cableOverride: c.cableOverride,
      }),
    }),
  )

  const phaseLoadKw: Record<PhaseLabel, number> = { L1: 0, L2: 0, L3: 0 }
  for (const c of model.circuits) phaseLoadKw[c.phase] += c.powerKw
  const imbalancePct = model.params.phases === 3 ? phaseImbalance(phaseLoadKw) : 0
  const cableLengthM = Math.round(model.circuits.reduce((a, c) => a + c.lengthM, 0))

  const warnings: string[] = []
  for (const c of circuits) {
    if (c.drop > c.dropLimit) warnings.push(`${c.name}: падение ${c.drop}% > ${c.dropLimit}%`)
  }
  if (imbalancePct > 15) warnings.push(`Перекос фаз ${imbalancePct}% > 15%`)

  return {
    areaM2: +areaM2.toFixed(1),
    floors: model.floors.length,
    rooms: model.rooms.length,
    consumers: model.consumers.length,
    installedKw: +installedKw.toFixed(2),
    calculatedKw: +calculatedKw.toFixed(2),
    cableLengthM,
    circuits,
    phaseLoadKw,
    imbalancePct,
    warnings,
  }
}

export function estimateRouteLength(
  room: Pick<Room, 'distance' | 'perimeter' | 'height'>,
  category: ConsumerCategory,
): number {
  return routeLength(room, category)
}

export const PANEL_RAIL_SIZES = [12, 18, 24] as const

export function createDefaultPanelConfig(): PanelConfig {
  return {
    railModules: 18,
    brand: 'se',
    reservePct: 20,
    options: { main: true, spd: true, relay: true, meter: true },
    rails: [],
    stickers: [],
    templates: [],
    customWires: [],
    hiddenWires: [],
  }
}

/** Вводной аппарат и питающий кабель по разрешённой мощности */
export function mainProtection(params: ProjectParams): {
  inputCurrentA: number
  breakerA: number
  cableMm2: number
} {
  const inputCurrentA = lineCurrent(params.powerKw, params.phases, params.cos)
  const breakerA = nextStd(Math.ceil(inputCurrentA * 1.1), BREAKERS)
  const cableMm2 = CABLES.find((s) => CABLE_AMPACITY[s] >= breakerA) ?? 35
  return { inputCurrentA: +inputCurrentA.toFixed(1), breakerA, cableMm2 }
}

/** Раскладывает аппараты по DIN-рейкам, проставляя rail/slot */
export function autoArrangeDevices(devices: ProjectDevice[], railModules: number): ProjectDevice[] {
  let rail = 0
  let used = 0
  return devices.map((device) => {
    const mod = Math.max(1, device.modules)
    if (used + mod > railModules && used > 0) {
      rail += 1
      used = 0
    }
    const placed: ProjectDevice = { ...device, rail, slot: used + 1 }
    used += mod
    return placed
  })
}

/** Порядок аппаратов на рейках по текущим rail/slot */
export function railsFromDevices(devices: readonly ProjectDevice[]): string[][] {
  const rails: string[][] = []
  for (const device of [...devices].sort((a, b) => a.rail - b.rail || a.slot - b.slot)) {
    while (rails.length <= device.rail) rails.push([])
    rails[device.rail].push(device.id)
  }
  return rails.length > 0 ? rails : [[]]
}

/**
 * Авто-компоновка щита из групп проекта — аналог VoltGrid `computeModel`.
 * Возвращает аппараты: ввод, УЗИП, реле, счётчик, УЗО-группы, АВ/АВДТ.
 */
export function composePanelDevices(model: ProjectModel): ProjectDevice[] {
  const params = model.params
  const panel = model.panel
  const brand = BRANDS.find((b) => b.code === panel.brand) ?? BRANDS[0]
  const is3ph = params.phases === 3
  const main = mainProtection(params)
  const derived = buildModel(model)
  const circuitById = new Map(model.circuits.map((c) => [c.id, c]))

  const devices: ProjectDevice[] = []
  const push = (device: ProjectDevice): void => {
    devices.push(device)
  }

  if (panel.options.main) {
    push({
      id: 'dev-main',
      circuitId: null,
      kind: 'main',
      tag: 'QF0',
      modules: is3ph ? 4 : 2,
      rail: 0,
      slot: 1,
      state: 'on',
      price: main.breakerA * 260 + 1400,
      name: 'Вводной автомат',
      rating: `${main.breakerA} А`,
      amps: main.breakerA,
      poles: is3ph ? '4P' : '2P',
      ka: brand.breakingKa,
      article: `${brand.code.toUpperCase()}-${main.breakerA}-${is3ph ? '4P' : '2P'}`,
      info: `Характеристика C, ${brand.breakingKa} кА`,
    })
  }

  if (panel.options.spd || params.entry === 'air') {
    push({
      id: 'dev-spd',
      circuitId: null,
      kind: 'spd',
      tag: 'FV1',
      modules: is3ph ? 4 : 2,
      rail: 0,
      slot: 1,
      state: 'on',
      price: 9800,
      name: 'УЗИП класс II',
      rating: '40 кА',
      amps: 40,
      poles: is3ph ? '4P' : '2P',
      info: 'Тип 2, In 20 / Imax 40 кА',
    })
  }

  if (panel.options.relay) {
    push({
      id: 'dev-relay',
      circuitId: null,
      kind: 'relay',
      tag: 'KV1',
      modules: 2,
      rail: 0,
      slot: 1,
      state: 'on',
      price: 5400,
      name: 'Реле напряжения',
      rating: '63 А',
      amps: 63,
      poles: '2P',
      info: 'Отсечка 170–250 В, авто-АПВ',
    })
  }

  if (panel.options.meter) {
    push({
      id: 'dev-meter',
      circuitId: null,
      kind: 'meter',
      tag: 'PI1',
      modules: is3ph ? 4 : 3,
      rail: 0,
      slot: 1,
      state: 'on',
      price: 6900,
      name: 'Счётчик электроэнергии',
      rating: '5(80) А',
      amps: 80,
      poles: is3ph ? '4P' : '2P',
      info: 'Класс точности 1.0, дисплей кВт·ч',
    })
  }

  const groups = new Map<string, ProjectDevice>()
  let breakerIdx = 1
  let rcdIdx = 1

  for (const calc of derived.circuits) {
    const circuit = circuitById.get(calc.id)
    if (!circuit) continue
    const poles = circuit.phases === 3 ? '4P' : '2P'

    if (calc.needsRcd) {
      push({
        id: `dev-rcbo-${circuit.id}`,
        circuitId: circuit.id,
        kind: 'rcbo',
        tag: `QF${breakerIdx++}`,
        modules: circuit.phases === 3 ? 4 : 2,
        rail: 0,
        slot: 1,
        state: 'on',
        price: calc.breaker * 340 + 3200,
        name: `АВДТ · ${circuit.name}`,
        rating: `${calc.curve}${calc.breaker} / 30мА`,
        amps: calc.breaker,
        diffMa: 30,
        ka: brand.breakingKa,
        poles,
        phase: circuit.phase,
        testable: true,
        info: `Тип A, кривая ${calc.curve}`,
      })
      continue
    }

    const key = `${is3ph ? `${circuit.phase}_` : ''}${circuit.category}`
    let group = groups.get(key)
    if (!group) {
      const amps = nextStd(Math.max(25, Math.ceil(calc.breaker * 1.6)), [25, 40, 63, 80, 100])
      group = {
        id: `dev-rcd-${key}`,
        circuitId: null,
        kind: 'rcd',
        tag: `QD${rcdIdx++}`,
        modules: is3ph ? 4 : 2,
        rail: 0,
        slot: 1,
        state: 'on',
        price: amps * 180 + 2600,
        name: `УЗО · ${circuit.category}${is3ph ? ` ${circuit.phase}` : ''}`,
        rating: `${amps} А / 30мА`,
        amps,
        diffMa: 30,
        ka: brand.breakingKa,
        poles,
        phase: circuit.phase,
        testable: true,
        info: 'Тип A, 30 мА, защита группы',
      }
      groups.set(key, group)
      push(group)
    }

    push({
      id: `dev-mcb-${circuit.id}`,
      circuitId: circuit.id,
      kind: 'mcb',
      tag: `QF${breakerIdx++}`,
      modules: circuit.phases === 3 ? 3 : 1,
      rail: 0,
      slot: 1,
      state: 'on',
      price: calc.breaker * 90 + 700,
      name: `АВ · ${circuit.name}`,
      rating: `${calc.curve}${calc.breaker}`,
      amps: calc.breaker,
      ka: brand.breakingKa,
      poles,
      parentId: group.id,
      phase: circuit.phase,
      info: `Характеристика ${calc.curve}`,
    })
  }

  return autoArrangeDevices(devices, panel.railModules)
}

export function createEmptyModel(id = 'draft'): ProjectModel {
  return {
    id,
    params: {
      name: 'Новый проект',
      objectType: 'house',
      phases: 3,
      earth: 'TN-C-S',
      entry: 'air',
      ip: 'IP54',
      powerKw: 15,
      cos: 0.95,
      demandFactor: 0.6,
    },
    floors: [],
    rooms: [],
    consumers: [],
    circuits: [],
    devices: [],
    panel: createDefaultPanelConfig(),
    revision: 1,
  }
}

/** Демо-объект для наполнения интерфейса */
export function createDemoModel(id = 'demo'): ProjectModel {
  const floorId = 'floor-1'
  const kitchen: Room = {
    id: 'room-kitchen',
    floorId,
    name: 'Кухня',
    area: 18,
    perimeter: 17,
    height: 3,
    distance: 12,
    wiringMethod: 'hidden',
    wetness: 2,
    demandFactor: 0.7,
  }
  const living: Room = {
    id: 'room-living',
    floorId,
    name: 'Гостиная',
    area: 32,
    perimeter: 24,
    height: 3,
    distance: 9,
    wiringMethod: 'hidden',
    wetness: 0,
    demandFactor: 0.6,
  }
  const model: ProjectModel = {
    id,
    params: {
      name: 'Резиденция «Графит»',
      objectType: 'house',
      phases: 3,
      earth: 'TN-C-S',
      entry: 'air',
      ip: 'IP54',
      powerKw: 15,
      cos: 0.95,
      demandFactor: 0.6,
    },
    floors: [{ id: floorId, name: '1 этаж', level: 1 }],
    rooms: [kitchen, living],
    consumers: [
      { id: 'c-hob', roomId: kitchen.id, name: 'Варочная панель', powerKw: 7, qty: 1, phases: 3, category: 'hvac', inrush: false },
      { id: 'c-sockets', roomId: kitchen.id, name: 'Розеточная группа', powerKw: 2.2, qty: 6, phases: 1, category: 'socket', inrush: false },
      { id: 'c-light', roomId: living.id, name: 'Освещение', powerKw: 0.6, qty: 1, phases: 1, category: 'light', inrush: false },
      { id: 'c-ac', roomId: living.id, name: 'Кондиционер', powerKw: 2.5, qty: 1, phases: 1, category: 'hvac', inrush: true },
    ],
    circuits: [
      { id: 'cr-hob', name: 'Кухня · варочная', roomId: kitchen.id, powerKw: 7, phases: 3, phase: 'L1', category: 'hvac', isWet: true, isOutdoor: false, hasMotor: false, lengthM: 18 },
      { id: 'cr-sockets', name: 'Кухня · розетки', roomId: kitchen.id, powerKw: 2.2, phases: 1, phase: 'L2', category: 'socket', isWet: true, isOutdoor: false, hasMotor: false, lengthM: 22 },
      { id: 'cr-light', name: 'Гостиная · свет', roomId: living.id, powerKw: 0.6, phases: 1, phase: 'L3', category: 'light', isWet: false, isOutdoor: false, hasMotor: false, lengthM: 18 },
      { id: 'cr-ac', name: 'Гостиная · кондиционер', roomId: living.id, powerKw: 2.5, phases: 1, phase: 'L1', category: 'hvac', isWet: false, isOutdoor: false, hasMotor: true, lengthM: 21 },
    ],
    devices: [],
    panel: {
      ...createDefaultPanelConfig(),
      stickers: [
        {
          id: 'stk-brand',
          templateId: 'stk-brand-se',
          category: 'brand',
          title: 'Systeme Electric',
          subtitle: 'CITY9 / ЩР-1',
          icon: 'award',
          color: '#22C55E',
          bg: '#101C16',
          brandKey: 'se',
          shape: 'badge',
          x: 470,
          y: 14,
          scale: 1,
          onCover: true,
        },
        {
          id: 'stk-hv',
          templateId: 'stk-spec-hv',
          category: 'special',
          title: '400 / 230 V',
          subtitle: 'ОПАСНО',
          icon: 'zap',
          color: '#FACC15',
          bg: '#231F0B',
          shape: 'hazard',
          x: 70,
          y: 12,
          scale: 0.95,
          onCover: true,
        },
      ],
    },
    revision: 1,
  }
  // Авто-компоновка DIN + ручные аппараты автоматики
  const extras = autoArrangeDevices(
    [
      { id: 'x-lamp', circuitId: null, kind: 'lamp', tag: 'HL1', modules: 1, rail: 0, slot: 1, state: 'on', price: 1200, name: 'Индикатор фаз L1-L3', rating: '3×LED', amps: 1, poles: '3P' },
      { id: 'x-timer', circuitId: null, kind: 'timer', tag: 'KT1', modules: 2, rail: 0, slot: 1, state: 'on', price: 4800, name: 'Астро-таймер фасада', rating: '16 А', amps: 16, poles: '1P' },
      { id: 'x-km', circuitId: null, kind: 'contactor', tag: 'KM1', modules: 2, rail: 0, slot: 1, state: 'on', price: 3200, name: 'Контактор освещения', rating: '25 А', amps: 25, poles: '2P' },
    ],
    model.panel.railModules,
  ).map((d) => ({ ...d, rail: d.rail + 1 }))

  model.devices = autoArrangeDevices([...composePanelDevices(model), ...extras], model.panel.railModules)
  model.panel.rails = railsFromDevices(model.devices)
  return model
}
