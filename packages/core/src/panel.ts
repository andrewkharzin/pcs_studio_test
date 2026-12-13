import { CABLE_AMPACITY, lineCurrent, phaseImbalance } from './calc'
import { BRANDS } from './catalog'
import { deviceCode, parseDeviceCode } from './codes'
import {
  autoArrangeDevices,
  composePanelDevices,
  mainProtection,
  railsFromDevices,
  type DeviceKind,
  type DeviceState,
  type ModelDerived,
  type PanelCustomWire,
  type PhaseLabel,
  type PlacedSticker,
  type ProjectDevice,
  type ProjectModel,
  type StickerIconId,
  type StickerTemplate,
  type WireNet,
} from './model'
import {
  CABLE_PRICE_PER_M,
  DEVICE_KIND_META,
  PANEL_ENCLOSURE_SIZES,
  PANEL_PALETTE,
  STICKER_TEMPLATES,
  type PanelPaletteItem,
} from './panelCatalog'

export type PanelWireType = 'power' | 'out' | 'bus' | 'ctrl'

/** Состояние стенда: тумблеры, аварии, напряжение сети */
export interface PanelSimInput {
  tripped: ReadonlySet<string>
  off: ReadonlySet<string>
  voltageV: number
  timerActive: boolean
  contactorClosed: boolean
}

export const DEFAULT_PANEL_SIM: PanelSimInput = {
  tripped: new Set<string>(),
  off: new Set<string>(),
  voltageV: 230,
  timerActive: true,
  contactorClosed: true,
}

/** Модуль щита с рассчитанными полями для отрисовки и инспектора */
export interface PanelModule {
  id: string
  kind: DeviceKind
  tag: string
  name: string
  modules: number
  rail: number
  slot: number
  state: DeviceState
  price: number
  rating: string
  amps: number
  poles: string
  ka?: number
  diffMa?: number
  article: string
  info: string
  circuitId: string | null
  parentId: string | null
  children: string[]
  phase?: PhaseLabel | '3ф'
  testable: boolean
  custom: boolean
  energized: boolean
  activeLoadA: number
  activeLoadKw: number
}

export interface PanelWire {
  id: string
  fromDev: string
  fromPin: string
  toDev: string
  toPin: string
  color: WireNet
  sectionMm2: number
  type: PanelWireType
  net: string
  energized: boolean
  custom: boolean
  label: string
}

export type PanelCheckSeverity = 'ok' | 'warn' | 'err'

export interface PanelCheck {
  severity: PanelCheckSeverity
  text: string
}

export interface BomLine {
  article: string
  name: string
  qty: number
  price: number
  brand: string
}

export interface CableJournalRow {
  tag: string
  circuitId: string
  name: string
  room: string
  mark: string
  sectionMm2: number
  cores: number
  lengthM: number
  totalM: number
  method: string
  pipe: string
  dropPct: number
  pricePerM: number
  cost: number
}

export interface PanelDerived {
  modules: PanelModule[]
  byId: Map<string, PanelModule>
  groups: PanelModule[]
  rails: string[][]
  wires: PanelWire[]
  stickers: PlacedSticker[]
  railModules: number
  usedModules: number
  railRows: number
  enclosureModules: number
  inputCurrentA: number
  mainBreakerA: number
  mainCableMm2: number
  busEnergized: boolean
  phaseLive: Record<PhaseLabel, boolean>
  activeKw: number
  phaseLoadKw: Record<PhaseLabel, number>
  imbalancePct: number
  checks: PanelCheck[]
  bom: BomLine[]
  bomTotal: number
  cableJournal: CableJournalRow[]
  cableTotalM: number
  cableCost: number
  pipeTotalM: number
  installWork: number
  commission: number
  grandTotal: number
}

/** Обогащает аппарат каталогом, ценой бренда и связями */
function enrichDevice(
  device: ProjectDevice,
  model: ProjectModel,
  derived: ModelDerived,
  sim: PanelSimInput,
): PanelModule {
  const brand = brandOf(model)
  const calc = device.circuitId ? derived.circuits.find((c) => c.id === device.circuitId) : undefined
  const circuit = device.circuitId ? model.circuits.find((c) => c.id === device.circuitId) : undefined
  const amps = device.amps ?? calc?.breaker ?? 0
  const rating =
    device.rating ??
    (device.kind === 'mcb' && calc
      ? `${calc.curve}${calc.breaker}`
      : device.kind === 'rcbo' && calc
        ? `${calc.curve}${calc.breaker} / ${device.diffMa ?? 30}мА`
        : amps > 0
          ? `${amps} А`
          : '—')

  return {
    id: device.id,
    kind: device.kind,
    tag: device.tag,
    name: device.name ?? circuit?.name ?? device.tag,
    modules: Math.max(1, device.modules),
    rail: device.rail,
    slot: device.slot,
    state: stateOf(device, sim),
    price: Math.round(device.price * brand.priceMult),
    rating,
    amps,
    poles: device.poles ?? (model.params.phases === 3 ? '4P' : '2P'),
    ka: device.ka ?? brand.breakingKa,
    diffMa: device.diffMa,
    article: device.article ?? `${brand.code.toUpperCase()}-${device.kind.toUpperCase()}`,
    info: device.info ?? '',
    circuitId: device.circuitId,
    parentId: device.parentId ?? null,
    children: [],
    phase: device.phase ?? circuit?.phase,
    testable: device.testable ?? (device.kind === 'rcd' || device.kind === 'rcbo'),
    custom: device.custom ?? false,
    energized: false,
    activeLoadA: 0,
    activeLoadKw: 0,
  }
}

interface Powered {
  busEnergized: boolean
  phaseLive: Record<PhaseLabel, boolean>
  activeKw: number
  phaseLoadKw: Record<PhaseLabel, number>
  imbalancePct: number
}

/** Распространение питания и автоматов автоматики по схеме щита */
function computeEnergization(
  model: ProjectModel,
  modules: PanelModule[],
  byId: Map<string, PanelModule>,
  sim: PanelSimInput,
  derived: ModelDerived,
): Powered {
  const byKind = (kind: DeviceKind) => modules.find((m) => m.kind === kind)
  const main = byKind('main')
  const relay = byKind('relay')
  const meter = byKind('meter')
  const spd = byKind('spd')
  const timer = byKind('timer')
  const contactor = byKind('contactor')

  const inputAlive = main ? main.state === 'on' : true
  const uBus = sim.voltageV
  const relayOk = relay ? inputAlive && relay.state === 'on' && uBus >= 170 && uBus <= 255 : inputAlive
  const busEnergized = inputAlive && relayOk

  const phaseLive: Record<PhaseLabel, boolean> = {
    L1: busEnergized,
    L2: busEnergized && model.params.phases === 3,
    L3: busEnergized && model.params.phases === 3,
  }

  if (main) main.energized = main.state === 'on'
  if (spd) spd.energized = inputAlive && spd.state === 'on'
  if (relay) relay.energized = inputAlive && relay.state === 'on'
  if (meter) meter.energized = busEnergized && meter.state === 'on'

  for (const m of modules) {
    if (m.kind === 'lamp' || m.kind === 'switch' || m.kind === 'timer') {
      m.energized = busEnergized && m.state === 'on'
    }
  }

  const contactorShouldClose =
    busEnergized && (timer === undefined || (timer.energized && sim.timerActive)) && sim.contactorClosed
  if (contactor) contactor.energized = contactorShouldClose && contactor.state === 'on'

  for (const group of modules) {
    if (group.kind === 'rcd') group.energized = busEnergized && group.state === 'on'
  }

  let activeKw = 0
  for (const calc of derived.circuits) {
    const module = modules.find((m) => m.circuitId === calc.id)
    if (!module) continue
    const circuit = model.circuits.find((c) => c.id === calc.id)
    const parent = module.parentId ? byId.get(module.parentId) : undefined
    let upstream = parent ? parent.energized : busEnergized
    if (circuit?.isOutdoor && contactor) upstream = upstream && contactor.energized
    module.energized = upstream && module.state === 'on'
    if (module.energized) {
      module.activeLoadA = calc.current
      module.activeLoadKw = circuit?.powerKw ?? 0
      activeKw += circuit?.powerKw ?? 0
    }
  }

  for (const group of modules) {
    if (group.kind !== 'rcd') continue
    const kids = group.children.map((id) => byId.get(id)).filter((m): m is PanelModule => m !== undefined)
    group.activeLoadKw = +kids.reduce((sum, m) => sum + m.activeLoadKw, 0).toFixed(2)
    group.activeLoadA = +kids.reduce((sum, m) => sum + m.activeLoadA, 0).toFixed(1)
  }

  const totalA = lineCurrent(activeKw, model.params.phases, model.params.cos)
  for (const device of [main, meter, relay]) {
    if (!device) continue
    device.activeLoadKw = +activeKw.toFixed(2)
    device.activeLoadA = device.energized ? +totalA.toFixed(1) : 0
  }

  const phaseLoadKw: Record<PhaseLabel, number> = { L1: 0, L2: 0, L3: 0 }
  for (const circuit of model.circuits) {
    if (circuit.phases === 3) {
      phaseLoadKw.L1 += circuit.powerKw / 3
      phaseLoadKw.L2 += circuit.powerKw / 3
      phaseLoadKw.L3 += circuit.powerKw / 3
    } else {
      phaseLoadKw[circuit.phase] += circuit.powerKw
    }
  }
  const imbalancePct = model.params.phases === 3 ? phaseImbalance(phaseLoadKw) : 0

  return { busEnergized, phaseLive, activeKw: +activeKw.toFixed(2), phaseLoadKw, imbalancePct }
}

const PIPES: Record<string, string> = {
  hidden: 'гофра ⌀20',
  conduit: 'гофра ⌀20',
  tray: 'лоток 50×25',
}

const brandOf = (model: ProjectModel) => BRANDS.find((b) => b.code === model.panel.brand) ?? BRANDS[0]

function stateOf(device: ProjectDevice, sim: PanelSimInput): DeviceState {
  if (sim.tripped.has(device.id)) return 'tripped'
  if (sim.off.has(device.id)) return 'off'
  return device.state
}


/** Монтаж: питание, гребёнки, отходящие линии, пользовательские провода */
function buildWires(
  model: ProjectModel,
  modules: PanelModule[],
  byId: Map<string, PanelModule>,
  powered: Powered,
  derived: ModelDerived,
): PanelWire[] {
  const hidden = new Set(model.panel.hiddenWires)
  const wires: PanelWire[] = []
  const add = (wire: PanelWire): void => {
    if (!hidden.has(wire.id)) wires.push(wire)
  }
  const supplySection = 4

  const chain = modules
    .filter((m) => m.kind === 'main' || m.kind === 'spd' || m.kind === 'relay' || m.kind === 'meter')
    .sort((a, b) => a.rail - b.rail || a.slot - b.slot)

  for (let i = 0; i < chain.length - 1; i += 1) {
    const from = chain[i]
    const to = chain[i + 1]
    add({
      id: `aw-feed-${from.id}-${to.id}`,
      fromDev: from.id,
      fromPin: 'b0',
      toDev: to.id,
      toPin: 't0',
      color: 'BUS',
      sectionMm2: supplySection,
      type: 'power',
      net: 'feed',
      energized: from.energized && to.state === 'on',
      custom: false,
      label: `Питание ${from.tag} → ${to.tag}`,
    })
  }

  const feedSource = chain.length > 0 ? chain[chain.length - 1] : undefined
  const groups = modules.filter((m) => m.kind === 'rcd')

  for (const group of groups) {
    if (feedSource) {
      const color: WireNet = group.phase === 'L2' || group.phase === 'L3' ? group.phase : 'L1'
      add({
        id: `aw-grp-${group.id}`,
        fromDev: feedSource.id,
        fromPin: 'b0',
        toDev: group.id,
        toPin: 't0',
        color,
        sectionMm2: supplySection,
        type: 'power',
        net: group.id,
        energized: feedSource.energized && group.energized,
        custom: false,
        label: `${feedSource.tag} → ${group.tag}`,
      })
    }
    for (const kidId of group.children) {
      const kid = byId.get(kidId)
      if (!kid) continue
      add({
        id: `aw-comb-${group.id}-${kid.id}`,
        fromDev: group.id,
        fromPin: 'b0',
        toDev: kid.id,
        toPin: 't0',
        color: 'BUS',
        sectionMm2: 10,
        type: 'power',
        net: group.id,
        energized: group.energized,
        custom: false,
        label: `Шина ${group.tag} → ${kid.tag}`,
      })
    }
  }

  if (feedSource) {
    for (const module of modules) {
      if (!['rcbo', 'lamp', 'timer', 'switch', 'contactor'].includes(module.kind)) continue
      const color: WireNet = module.phase === 'L2' || module.phase === 'L3' ? module.phase : 'L1'
      add({
        id: `aw-sup-${module.id}`,
        fromDev: feedSource.id,
        fromPin: 'b0',
        toDev: module.id,
        toPin: 't0',
        color,
        sectionMm2: module.kind === 'rcbo' ? 6 : 1.5,
        type: 'power',
        net: module.id,
        energized: feedSource.energized && module.energized,
        custom: false,
        label: `Питание ${module.tag}`,
      })
    }
  }

  for (const calc of derived.circuits) {
    const module = modules.find((m) => m.circuitId === calc.id)
    if (!module) continue
    const circuit = model.circuits.find((c) => c.id === calc.id)
    const color: WireNet =
      circuit?.phases === 3 ? 'L3' : circuit?.phase === 'L2' || circuit?.phase === 'L3' ? circuit.phase : 'L1'
    add({
      id: `aw-out-p-${module.id}`,
      fromDev: module.id,
      fromPin: 'b0',
      toDev: 'out',
      toPin: module.id,
      color,
      sectionMm2: calc.cable,
      type: 'out',
      net: module.id,
      energized: module.energized,
      custom: false,
      label: `${module.tag} фаза → ${calc.name}`,
    })
    add({
      id: `aw-out-n-${module.id}`,
      fromDev: module.id,
      fromPin: 'b1',
      toDev: 'busN',
      toPin: module.id,
      color: 'N',
      sectionMm2: calc.cable,
      type: 'bus',
      net: module.id,
      energized: module.energized,
      custom: false,
      label: `${module.tag} ноль → Шина N`,
    })
    add({
      id: `aw-out-pe-${module.id}`,
      fromDev: 'busPE',
      fromPin: module.id,
      toDev: 'out',
      toPin: `${module.id}-pe`,
      color: 'PE',
      sectionMm2: calc.cable,
      type: 'bus',
      net: module.id,
      energized: false,
      custom: false,
      label: `PE → ${calc.name}`,
    })
  }

  for (const wire of model.panel.customWires) {
    const from = byId.get(wire.fromDev)
    const to = byId.get(wire.toDev)
    wires.push({
      id: wire.id,
      fromDev: wire.fromDev,
      fromPin: wire.fromPin,
      toDev: wire.toDev,
      toPin: wire.toPin,
      color: wire.color,
      sectionMm2: wire.sectionMm2,
      type: wire.color === 'CTRL' ? 'ctrl' : 'power',
      net: wire.fromDev,
      energized: (from?.energized ?? powered.busEnergized) || (to?.energized ?? false),
      custom: true,
      label: wire.label ?? `${from?.tag ?? wire.fromDev} → ${to?.tag ?? wire.toDev}`,
    })
  }

  return wires
}


function resolveRails(
  model: ProjectModel,
  modules: PanelModule[],
  byId: Map<string, PanelModule>,
): string[][] {
  const ids = new Set(modules.map((m) => m.id))
  const rails = model.panel.rails.map((rail) => rail.filter((id) => ids.has(id)))
  for (const module of [...modules].sort((a, b) => a.rail - b.rail || a.slot - b.slot)) {
    if (rails.some((rail) => rail.includes(module.id))) continue
    let target = rails.find(
      (rail) =>
        rail.reduce((sum, id) => sum + (byId.get(id)?.modules ?? 0), 0) + module.modules <=
        model.panel.railModules,
    )
    if (!target) {
      target = []
      rails.push(target)
    }
    target.push(module.id)
  }
  return rails.length > 0 ? rails : [[]]
}

function buildBom(
  model: ProjectModel,
  modules: PanelModule[],
  rows: number,
  enclosureModules: number,
): { lines: BomLine[]; total: number } {
  const brand = brandOf(model)
  const aggregated = new Map<string, BomLine>()

  for (const module of modules) {
    if (module.kind === 'blank') continue
    const key = `${module.article}|${module.rating}`
    const line = aggregated.get(key)
    if (line) {
      line.qty += 1
      continue
    }
    aggregated.set(key, {
      article: module.article,
      name: `${module.name.replace(/ · .*/, '')} ${module.rating}`.trim(),
      qty: 1,
      price: module.price,
      brand: brand.name,
    })
  }

  const wireSection = model.params.phases === 3 ? 10 : 4
  const lines = [...aggregated.values()]
  lines.push(
    {
      article: `CORP-${enclosureModules}-${model.params.ip}`,
      name: `Корпус распределительный ${enclosureModules} мод. ${model.params.ip}`,
      qty: 1,
      price: enclosureModules * 260 + 2200,
      brand: '—',
    },
    { article: 'DIN-35', name: 'DIN-рейка 35 мм оцинкованная', qty: rows, price: 340, brand: '—' },
    {
      article: 'BUS-N',
      name: 'Шина нулевая N на дин-изоляторах',
      qty: Math.max(1, Math.ceil(model.circuits.length / 12)),
      price: 520,
      brand: '—',
    },
    { article: 'BUS-PE', name: 'Шина заземления PE латунная', qty: 1, price: 460, brand: '—' },
    {
      article: `COMB-${model.params.phases === 3 ? '4P' : '2P'}`,
      name: `Соединительная гребёнка ${model.params.phases === 3 ? '4P' : '2P'}`,
      qty: rows,
      price: model.params.phases === 3 ? 1980 : 1180,
      brand: brand.name,
    },
    {
      article: `PUGV-${wireSection}`,
      name: `Провод монтажный ПуГВ 1×${wireSection} мм² (м)`,
      qty: Math.max(4, rows * 3),
      price: wireSection * 22,
      brand: '—',
    },
    {
      article: `NSHVI-${wireSection}`,
      name: `Наконечник втулочный НШВИ ${wireSection}`,
      qty: modules.length * 2,
      price: 9,
      brand: '—',
    },
  )

  return { lines, total: lines.reduce((sum, line) => sum + line.qty * line.price, 0) }
}

function buildCableJournal(
  model: ProjectModel,
  modules: PanelModule[],
  derived: ModelDerived,
): CableJournalRow[] {
  const reserve = 1 + model.panel.reservePct / 100
  const rows: CableJournalRow[] = []

  for (const calc of derived.circuits) {
    const circuit = model.circuits.find((c) => c.id === calc.id)
    if (!circuit) continue
    const room = circuit.roomId ? model.rooms.find((r) => r.id === circuit.roomId) : undefined
    const module = modules.find((m) => m.circuitId === circuit.id)
    const cores = circuit.phases === 3 ? 5 : 3
    const method = circuit.isOutdoor ? 'ground' : (room?.wiringMethod ?? 'hidden')
    const pipe = method === 'ground' ? 'ПНД ⌀25' : (PIPES[method] ?? 'гофра ⌀20')
    const pricePerM = (CABLE_PRICE_PER_M[calc.cable] ?? 58) * (cores === 5 ? 1.62 : 1)
    const totalM = Math.round(circuit.lengthM * reserve)
    rows.push({
      tag: module?.tag ?? '—',
      circuitId: circuit.id,
      name: circuit.name,
      room: room?.name ?? '—',
      mark: `ВВГнг(А)-LS ${cores}×${calc.cable}`,
      sectionMm2: calc.cable,
      cores,
      lengthM: circuit.lengthM,
      totalM,
      method,
      pipe,
      dropPct: calc.drop,
      pricePerM: +pricePerM.toFixed(2),
      cost: Math.round(totalM * pricePerM),
    })
  }
  return rows
}


function buildChecks(
  model: ProjectModel,
  modules: PanelModule[],
  derived: ModelDerived,
  powered: Powered,
  usedModules: number,
  railRows: number,
): PanelCheck[] {
  const main = mainProtection(model.params)
  const checks: PanelCheck[] = [
    {
      severity: 'ok',
      text: `Ток ввода ${main.inputCurrentA} А → ${main.breakerA} А, питающий кабель ${main.cableMm2} мм² Cu.`,
    },
  ]

  if (derived.installedKw > model.params.powerKw) {
    checks.push({
      severity: 'warn',
      text: `Установленная мощность ${derived.installedKw} кВт > разрешённой ${model.params.powerKw} кВт (с Ku: ${derived.calculatedKw} кВт).`,
    })
  }
  if (model.params.entry === 'air' && !modules.some((m) => m.kind === 'spd')) {
    checks.push({
      severity: 'err',
      text: 'Воздушный ввод без УЗИП — добавьте защиту от импульсных перенапряжений.',
    })
  }
  if (model.params.phases === 3 && powered.imbalancePct > 15) {
    checks.push({
      severity: 'warn',
      text: `Перекос фаз ${powered.imbalancePct}% > 15%. Выполните авто-балансировку групп.`,
    })
  } else if (model.params.phases === 3 && model.circuits.length > 0) {
    checks.push({ severity: 'ok', text: `Перекос фаз ${powered.imbalancePct}% — в допустимых пределах.` })
  }

  for (const calc of derived.circuits) {
    if (calc.drop > calc.dropLimit) {
      checks.push({
        severity: 'err',
        text: `${calc.name}: потеря напряжения ΔU ${calc.drop}% > ${calc.dropLimit}%. Увеличьте сечение кабеля.`,
      })
    }
    if ((CABLE_AMPACITY[calc.cable] ?? 0) < calc.breaker) {
      checks.push({
        severity: 'err',
        text: `${calc.name}: АВ ${calc.breaker} А превышает допустимый ток кабеля ${calc.cable} мм² (${CABLE_AMPACITY[calc.cable]} А).`,
      })
    }
  }

  if (model.params.earth === 'TT' && !modules.some((m) => m.kind === 'rcd' || m.kind === 'rcbo')) {
    checks.push({ severity: 'err', text: 'Система TT требует обязательной дифзащиты УЗО/АВДТ.' })
  }

  const capacity = railRows * model.panel.railModules
  if (usedModules > capacity) {
    checks.push({
      severity: 'err',
      text: `Превышена вместимость щита: ${usedModules} мод. при ${capacity} доступных.`,
    })
  }

  const maxGroup = derived.circuits.reduce((max, c) => Math.max(max, c.breaker), 0)
  if (model.panel.options.main && derived.circuits.length > 0) {
    if (main.breakerA / Math.max(1, maxGroup) < 1.6) {
      checks.push({
        severity: 'warn',
        text: `Селективность ввод/группа недостаточна (${main.breakerA}/${maxGroup} А).`,
      })
    } else {
      checks.push({
        severity: 'ok',
        text: `Селективность соблюдена: ввод ${main.breakerA} А → макс. группа ${maxGroup} А.`,
      })
    }
  }

  const tripped = modules.filter((m) => m.state === 'tripped').length
  if (tripped > 0) {
    checks.push({ severity: 'err', text: `В симуляции ${tripped} аппарат(ов) в аварийном отключении.` })
  }

  return checks
}

/** Полный расчёт щита: модули, провода, проверки, BOM и кабельный журнал */
export function buildPanel(
  model: ProjectModel,
  derived: ModelDerived,
  sim: PanelSimInput = DEFAULT_PANEL_SIM,
): PanelDerived {
  const main = mainProtection(model.params)
  const modules = model.devices.map((device) => enrichDevice(device, model, derived, sim))
  const byId = new Map(modules.map((m) => [m.id, m]))

  for (const module of modules) {
    if (!module.parentId) continue
    byId.get(module.parentId)?.children.push(module.id)
  }

  const rails = resolveRails(model, modules, byId)
  const powered = computeEnergization(model, modules, byId, sim, derived)
  const wires = buildWires(model, modules, byId, powered, derived)
  const usedModules = modules.reduce((sum, m) => sum + m.modules, 0)
  const railRows = Math.max(
    rails.length,
    Math.ceil((usedModules * (1 + model.panel.reservePct / 100)) / model.panel.railModules),
  )
  const enclosureModules =
    PANEL_ENCLOSURE_SIZES.find((size) => size >= railRows * model.panel.railModules) ??
    railRows * model.panel.railModules
  const bom = buildBom(model, modules, rails.length, enclosureModules)
  const cableJournal = buildCableJournal(model, modules, derived)
  const cableTotalM = cableJournal.reduce((sum, row) => sum + row.totalM, 0)
  const cableCost = cableJournal.reduce((sum, row) => sum + row.cost, 0)
  const pipeTotalM = cableJournal
    .filter((row) => !row.pipe.includes('лоток'))
    .reduce((sum, row) => sum + row.totalM, 0)
  const installWork = Math.round(modules.length * 680 + cableTotalM * 95 + model.rooms.length * 420)
  const commission = Math.round((bom.total + cableCost) * 0.08)

  return {
    modules,
    byId,
    groups: modules.filter((m) => m.kind === 'rcd'),
    rails,
    wires,
    stickers: model.panel.stickers,
    railModules: model.panel.railModules,
    usedModules,
    railRows,
    enclosureModules,
    inputCurrentA: main.inputCurrentA,
    mainBreakerA: main.breakerA,
    mainCableMm2: main.cableMm2,
    busEnergized: powered.busEnergized,
    phaseLive: powered.phaseLive,
    activeKw: powered.activeKw,
    phaseLoadKw: powered.phaseLoadKw,
    imbalancePct: powered.imbalancePct,
    checks: buildChecks(model, modules, derived, powered, usedModules, railRows),
    bom: bom.lines,
    bomTotal: bom.total,
    cableJournal,
    cableTotalM,
    cableCost,
    pipeTotalM,
    installWork,
    commission,
    grandTotal: bom.total + cableCost + installWork + commission,
  }
}


/** Граф питания щита: направленные вверх/вниз связи по проводам и группам */
function buildPowerGraph(panel: PanelDerived): { up: Map<string, Set<string>>; down: Map<string, Set<string>> } {
  const up = new Map<string, Set<string>>()
  const down = new Map<string, Set<string>>()
  const ensure = (map: Map<string, Set<string>>, key: string): Set<string> => {
    const existing = map.get(key)
    if (existing !== undefined) return existing
    const created = new Set<string>()
    map.set(key, created)
    return created
  }

  for (const module of panel.modules) {
    ensure(up, module.id)
    ensure(down, module.id)
    if (module.parentId !== null) {
      ensure(up, module.id).add(module.parentId)
      ensure(down, module.parentId).add(module.id)
    }
    for (const child of module.children) {
      ensure(down, module.id).add(child)
      ensure(up, child).add(module.id)
    }
  }

  for (const wire of panel.wires) {
    if (!panel.byId.has(wire.fromDev) || !panel.byId.has(wire.toDev)) continue
    ensure(down, wire.fromDev).add(wire.toDev)
    ensure(up, wire.toDev).add(wire.fromDev)
  }

  return { up, down }
}

export interface DevicePowerChain {
  /** Что питает аппарат (ввод → группа → …) */
  up: PanelModule[]
  /** Что отключится вместе с аппаратом */
  down: PanelModule[]
  /** Провода, попадающие в оба плеча */
  wireIds: string[]
}

/** Трассировка питания: цепочка «откуда» и «что отключится» для аппарата */
export function powerChain(panel: PanelDerived, id: string): DevicePowerChain {
  const { up, down } = buildPowerGraph(panel)
  const walk = (start: string, direction: Map<string, Set<string>>): string[] => {
    const seen = new Set<string>()
    const queue = [start]
    while (queue.length > 0) {
      const current = queue.shift()
      if (current === undefined) break
      for (const next of direction.get(current) ?? []) {
        if (next !== start && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return [...seen]
  }

  const upIds = walk(id, up)
  const downIds = walk(id, down)
  const touched = new Set([...upIds, ...downIds, id])
  const wireIds = panel.wires
    .filter((wire) => touched.has(wire.fromDev) && touched.has(wire.toDev))
    .map((wire) => wire.id)

  const toModules = (ids: string[]): PanelModule[] =>
    ids.map((item) => panel.byId.get(item)).filter((module): module is PanelModule => module !== undefined)

  return { up: toModules(upIds), down: toModules(downIds), wireIds }
}

export interface TraceResult {
  connected: boolean
  via: string
  /** Путь по аппаратам (id), включая начальный и конечный */
  path: string[]
  wireIds: string[]
}

/** «Прозвонка»: ищем проектную связь между двумя аппаратами по проводам и группам */
export function traceConnection(panel: PanelDerived, a: string, b: string): TraceResult {
  if (a === b) return { connected: true, via: 'тот же аппарат', path: [a], wireIds: [] }

  const { up, down } = buildPowerGraph(panel)
  const neighbors = (id: string): Set<string> => new Set([...(up.get(id) ?? []), ...(down.get(id) ?? [])])

  const previous = new Map<string, string>()
  const seen = new Set([a])
  const queue = [a]
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) break
    if (current === b) break
    for (const next of neighbors(current)) {
      if (!seen.has(next)) {
        seen.add(next)
        previous.set(next, current)
        queue.push(next)
      }
    }
  }

  if (!seen.has(b)) return { connected: false, via: 'нет связи', path: [], wireIds: [] }

  const path: string[] = []
  let cursor: string | undefined = b
  while (cursor !== undefined) {
    path.unshift(cursor)
    if (cursor === a) break
    cursor = previous.get(cursor)
  }

  const wireIds: string[] = []
  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index]
    const to = path[index + 1]
    for (const wire of panel.wires) {
      if ((wire.fromDev === from && wire.toDev === to) || (wire.fromDev === to && wire.toDev === from)) {
        wireIds.push(wire.id)
      }
    }
  }

  const middle = path.length === 3 ? panel.byId.get(path[1] ?? '') : undefined
  const via =
    path.length === 2 && wireIds.length > 0
      ? 'напрямую'
      : middle !== undefined
        ? `через ${middle.tag}`
        : `через ${Math.max(1, path.length - 2)} аппарат(ов)`

  return { connected: true, via, path, wireIds }
}

/** Пересчитывает rail/slot по порядку реек */
function reindexDevices(draft: ProjectModel): void {
  draft.panel.rails.forEach((rail, railIdx) => {
    let slot = 1
    for (const id of rail) {
      const device = draft.devices.find((d) => d.id === id)
      if (!device) continue
      device.rail = railIdx
      device.slot = slot
      slot += Math.max(1, device.modules)
    }
  })
}

/** Полная авто-компоновка: аппараты из групп + раскладка по DIN */
export function composePanel(draft: ProjectModel): void {
  draft.devices = composePanelDevices(draft)
  draft.panel.rails = railsFromDevices(draft.devices)
}

/** Перекладка существующих аппаратов по рейкам без изменения состава */
export function arrangePanel(draft: ProjectModel): void {
  draft.devices = autoArrangeDevices(draft.devices, draft.panel.railModules)
  draft.panel.rails = railsFromDevices(draft.devices)
}

/** Добавляет модуль из палитры на рейку, возвращает id */
export function placeModule(draft: ProjectModel, paletteKey: string, railIdx?: number): string | null {
  const item: PanelPaletteItem | undefined = PANEL_PALETTE.find((p) => p.key === paletteKey)
  if (!item) return null

  const prefix =
    item.kind === 'mcb'
      ? 'QF'
      : item.kind === 'rcd'
        ? 'QD'
        : item.kind === 'rcbo'
          ? 'QFD'
          : item.kind === 'contactor'
            ? 'KM'
            : item.kind === 'timer'
              ? 'KT'
              : item.kind === 'relay'
                ? 'KV'
                : item.kind === 'spd'
                  ? 'FV'
                  : item.kind === 'lamp'
                    ? 'HL'
                    : 'X'
  const id = `x-${Date.now().toString(36)}-${draft.devices.length}`
  const device: ProjectDevice = {
    id,
    circuitId: null,
    kind: item.kind,
    tag: `${prefix}${draft.devices.length + 1}`,
    modules: item.modules,
    rail: 0,
    slot: 1,
    state: 'on',
    price: item.price,
    name: item.name,
    rating: item.rating,
    amps: item.amps,
    poles: item.poles,
    diffMa: item.diffMa,
    info: 'Установлено вручную',
    custom: true,
    testable: item.kind === 'rcd' || item.kind === 'rcbo',
  }
  draft.devices.push(device)

  const rails = draft.panel.rails.length > 0 ? draft.panel.rails.map((r) => r.slice()) : [[]]
  while (rails.length <= (railIdx ?? rails.length - 1)) rails.push([])
  const target = rails[railIdx ?? rails.length - 1]
  target.push(id)
  draft.panel.rails = rails
  reindexDevices(draft)
  return id
}

/** Сдвиг аппарата по рейкам и внутри рейки */
export function shiftDevice(draft: ProjectModel, id: string, dir: 'l' | 'r' | 'u' | 'd'): void {
  const rails =
    draft.panel.rails.length > 0
      ? draft.panel.rails.map((r) => r.slice())
      : [draft.devices.map((d) => d.id)]
  const railIdx = rails.findIndex((rail) => rail.includes(id))
  if (railIdx < 0) return
  const index = rails[railIdx].indexOf(id)

  if (dir === 'l' && index > 0) {
    rails[railIdx].splice(index, 1)
    rails[railIdx].splice(index - 1, 0, id)
  } else if (dir === 'r' && index < rails[railIdx].length - 1) {
    rails[railIdx].splice(index, 1)
    rails[railIdx].splice(index + 1, 0, id)
  } else if (dir === 'u' && railIdx > 0) {
    rails[railIdx].splice(index, 1)
    rails[railIdx - 1].push(id)
  } else if (dir === 'd' && railIdx < rails.length - 1) {
    rails[railIdx].splice(index, 1)
    rails[railIdx + 1].push(id)
  }

  draft.panel.rails = rails
  reindexDevices(draft)
}

/** Переносит аппарат на конкретную рейку */
export function moveDeviceToRail(draft: ProjectModel, id: string, railIdx: number): void {
  const rails = draft.panel.rails.length > 0 ? draft.panel.rails.map((r) => r.slice()) : [[]]
  while (rails.length <= railIdx) rails.push([])
  const current = rails.findIndex((rail) => rail.includes(id))
  if (current >= 0) rails[current] = rails[current].filter((x) => x !== id)
  rails[railIdx].push(id)
  draft.panel.rails = rails
  reindexDevices(draft)
}

/** Наклеивает стикер; координаты по умолчанию раскладываются сеткой */
export function addSticker(
  draft: ProjectModel,
  template: StickerTemplate,
  x?: number,
  y?: number,
): string {
  const index = draft.panel.stickers.length
  const defaultX =
    template.category === 'brand'
      ? 470 - (index % 3) * 105
      : template.category === 'special'
        ? 70 + (index % 4) * 108
        : 72 + (index % 5) * 92
  const defaultY =
    template.category === 'brand'
      ? 14
      : template.category === 'special'
        ? 14 + Math.floor(index / 4) * 38
        : 176 + (Math.floor(index / 5) % 2) * 148
  const sticker: PlacedSticker = {
    id: `stk-${Date.now().toString(36)}-${index}`,
    templateId: template.id,
    category: template.category,
    title: template.title,
    subtitle: template.subtitle,
    icon: template.icon,
    color: template.color,
    bg: template.bg,
    brandKey: template.brandKey,
    shape: template.shape,
    deviceTag: template.deviceTag,
    code: template.code,
    x: Math.round(x ?? defaultX),
    y: Math.round(y ?? defaultY),
    scale: 1,
    onCover: true,
  }
  draft.panel.stickers.push(sticker)
  return sticker.id
}

export function updateSticker(draft: ProjectModel, id: string, patch: Partial<PlacedSticker>): void {
  const sticker = draft.panel.stickers.find((s) => s.id === id)
  if (sticker) Object.assign(sticker, patch)
}

export function removeSticker(draft: ProjectModel, id: string): void {
  draft.panel.stickers = draft.panel.stickers.filter((s) => s.id !== id)
}

/** Создаёт пользовательский шаблон стикера */
export function createStickerTemplate(
  draft: ProjectModel,
  input: Omit<StickerTemplate, 'id' | 'custom'>,
): StickerTemplate {
  const template: StickerTemplate = { ...input, id: `tpl-${Date.now().toString(36)}`, custom: true }
  draft.panel.templates.unshift(template)
  return template
}

export function removeStickerTemplate(draft: ProjectModel, id: string): void {
  draft.panel.templates = draft.panel.templates.filter((t) => t.id !== id)
}

/** Автоматически расставляет логотип бренда и метки по категориям групп */
export function autoStickers(draft: ProjectModel): number {
  const existing = new Set(draft.panel.stickers.map((s) => s.templateId))
  const toAdd: StickerTemplate[] = []

  const brandTemplate = STICKER_TEMPLATES.find(
    (t) => t.category === 'brand' && t.brandKey === draft.panel.brand,
  )
  if (brandTemplate && !existing.has(brandTemplate.id)) toAdd.push(brandTemplate)

  const categoryTemplate: Record<string, string> = {
    light: 'stk-cons-light',
    socket: 'stk-cons-socket',
    hvac: 'stk-cons-clima',
    wet: 'stk-cons-bath',
    ev: 'stk-cons-ev',
    motor: 'stk-cons-kitchen',
    other: 'stk-cons-gate',
  }
  for (const circuit of draft.circuits) {
    const templateId = categoryTemplate[circuit.category]
    if (!templateId || existing.has(templateId)) continue
    const template = STICKER_TEMPLATES.find((t) => t.id === templateId)
    if (!template) continue
    existing.add(templateId)
    toAdd.push(template)
  }

  for (const template of toAdd) addSticker(draft, template)
  return toAdd.length
}

/** Иконка этикетки по типу аппарата */
const DEVICE_STICKER_ICON: Record<DeviceKind, StickerIconId> = {
  main: 'zap',
  mcb: 'zap',
  rcd: 'shield',
  rcbo: 'shield',
  spd: 'zap',
  relay: 'cpu',
  meter: 'cpu',
  lamp: 'lamp',
  blank: 'award',
  switch: 'zap',
  contactor: 'cpu',
  timer: 'cpu',
  terminal: 'earth',
  other: 'award',
}

/** Шаблон этикетки аппарата: обозначение, номинал и машиночитаемый код */
export function deviceLabelTemplate(projectId: string, device: ProjectDevice): StickerTemplate {
  const meta = DEVICE_KIND_META[device.kind]
  return {
    id: `tpl-label-${device.id}`,
    category: 'label',
    title: device.tag,
    subtitle: device.rating ?? meta.name,
    icon: DEVICE_STICKER_ICON[device.kind],
    color: meta.color,
    bg: '#10141a',
    shape: 'plaque',
    deviceTag: device.tag,
    code: deviceCode(projectId, device.tag),
  }
}

/** Раскладывает этикетки с кодами для аппаратов, у которых их ещё нет */
export function createDeviceLabels(draft: ProjectModel): number {
  const existing = new Set(
    draft.panel.stickers.filter((sticker) => sticker.category === 'label').map((sticker) => sticker.deviceTag),
  )
  let added = 0
  for (const device of draft.devices) {
    if (existing.has(device.tag)) continue
    const template = deviceLabelTemplate(draft.id, device)
    addSticker(draft, template, 72 + (added % 4) * 124, 176 + Math.floor(added / 4) * 60)
    existing.add(device.tag)
    added += 1
  }
  return added
}

/** Аппарат по отсканированному коду — для мобильной страницы и «прозвонки» */
export function findDeviceByCode(model: ProjectModel, code: string): ProjectDevice | null {
  const parsed = parseDeviceCode(code)
  if (parsed === null) return null
  return model.devices.find((device) => device.tag.toUpperCase() === parsed.tag) ?? null
}

/** Прокладывает пользовательский провод */
export function connectWire(
  draft: ProjectModel,
  wire: Omit<PanelCustomWire, 'id'>,
): string {
  const id = `cw-${Date.now().toString(36)}`
  draft.panel.customWires.push({ ...wire, id })
  return id
}

/** Снимает провод: ручной — удаляет, автоматический — скрывает */
export function removeWire(draft: ProjectModel, wireId: string, custom: boolean): void {
  if (custom) {
    draft.panel.customWires = draft.panel.customWires.filter((w) => w.id !== wireId)
    return
  }
  if (!draft.panel.hiddenWires.includes(wireId)) draft.panel.hiddenWires.push(wireId)
}

/** Возвращает все снятые автоматические провода */
export function restoreAutoWires(draft: ProjectModel): void {
  draft.panel.hiddenWires = []
}

/** Демонтаж аппарата и связанных ручных проводов */
export function removeDevice(draft: ProjectModel, id: string): void {
  draft.devices = draft.devices.filter((d) => d.id !== id)
  draft.panel.rails = draft.panel.rails.map((rail) => rail.filter((x) => x !== id))
  draft.panel.customWires = draft.panel.customWires.filter((w) => w.fromDev !== id && w.toDev !== id)
  draft.panel.hiddenWires = draft.panel.hiddenWires.filter((wireId) => !wireId.includes(id))
  reindexDevices(draft)
}
