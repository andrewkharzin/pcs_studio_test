import type { DeviceKind } from './model'

/**
 * Каноническая модель компонентов (feat02).
 *
 * Одна и та же нормализация используется на клиенте и в БД (`catalog.convert_unit`,
 * `catalog.component_problems`): предпросмотр в форме и серверная валидация не расходятся.
 * Для расчётов берётся физика эталона + оверрайды организации (`mergeComponent`).
 */

export type ComponentCategory =
  | 'breaker'
  | 'rcbo'
  | 'rcd'
  | 'contactor'
  | 'relay'
  | 'spd'
  | 'meter'
  | 'terminal'
  | 'other'

/** Числовые поля канона — то, что нужно расчётному ядру */
export interface ComponentSpec {
  category: ComponentCategory | (string & {})
  ratedCurrentA?: number | null
  ratedVoltageV?: number | null
  breakingCapacityKa?: number | null
  widthModules?: number | null
  poles?: number | null
  diffMa?: number | null
  price?: number | null
}

export type UnitField =
  | 'ratedCurrentA'
  | 'ratedVoltageV'
  | 'breakingCapacityKa'
  | 'widthModules'
  | 'diffMa'

/** Категория канона → тип аппарата в щите (совместимость с @nocturne/core/panel) */
export const CATEGORY_KIND: Readonly<Record<string, DeviceKind>> = {
  breaker: 'mcb',
  rcbo: 'rcbo',
  rcd: 'rcd',
  contactor: 'contactor',
  relay: 'relay',
  spd: 'spd',
  meter: 'meter',
  terminal: 'terminal',
  other: 'other',
}

export function kindForCategory(category: string): DeviceKind {
  return CATEGORY_KIND[category] ?? 'other'
}

const CANONICAL_UNIT: Readonly<Record<UnitField, string>> = {
  ratedCurrentA: 'A',
  ratedVoltageV: 'V',
  breakingCapacityKa: 'kA',
  widthModules: 'modules',
  diffMa: 'mA',
}

export const UNIT_LABEL: Readonly<Record<UnitField, string>> = {
  ratedCurrentA: 'А',
  ratedVoltageV: 'В',
  breakingCapacityKa: 'кА',
  widthModules: 'мод.',
  diffMa: 'мА',
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * Приведение значения источника к канонической единице поля.
 * Те же правила, что в `catalog.convert_unit` (мм → модули DIN по 18 мм).
 */
export function convertUnitValue(
  value: number | null | undefined,
  field: UnitField,
  unit?: string | null,
): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null

  const from = (unit ?? '').trim().toLowerCase()
  let result = value

  switch (field) {
    case 'ratedCurrentA':
      if (['ka', 'ка', 'килоампер'].includes(from)) result = value * 1000
      else if (['ma', 'ма', 'миллиампер'].includes(from)) result = value / 1000
      break
    case 'ratedVoltageV':
      if (['kv', 'кв'].includes(from)) result = value * 1000
      break
    case 'breakingCapacityKa':
      if (['a', 'а', 'ампер'].includes(from)) result = value / 1000
      break
    case 'diffMa':
      if (['a', 'а'].includes(from)) result = value * 1000
      break
    case 'widthModules':
      if (['mm', 'мм'].includes(from)) result = value / 18
      else if (['inch', 'in', 'дюйм', '"'].includes(from)) result = (value * 25.4) / 18
      break
    default:
      break
  }

  return round3(result)
}

/** Текст источника → число: запятая как разделитель, мусор → null */
export function parseNumeric(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isNaN(value) ? null : value
  const normalized = value.trim().replace(',', '.')
  if (normalized === '') return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

/** Каноническая единица поля — для подсказок в форме импорта */
export function canonicalUnit(field: UnitField): string {
  return CANONICAL_UNIT[field]
}

/**
 * Слияние эталона и оверрайдов организации: физика из эталона, значения
 * пользователя приоритетнее (только непустые). Так расчёт не сломается,
 * даже если пользователь переопределил одно поле.
 */
export function mergeComponent<T extends ComponentSpec>(
  base: T | null | undefined,
  override: Partial<ComponentSpec> | null | undefined,
): T {
  const source = (base ?? { category: 'other' }) as T
  if (override === null || override === undefined) return { ...source }

  const pick = <K extends keyof ComponentSpec>(key: K): ComponentSpec[K] => {
    const value = override[key]
    return value === null || value === undefined ? source[key] : value
  }

  return {
    ...source,
    category: (override.category ?? source.category) as T['category'],
    ratedCurrentA: pick('ratedCurrentA'),
    ratedVoltageV: pick('ratedVoltageV'),
    breakingCapacityKa: pick('breakingCapacityKa'),
    widthModules: pick('widthModules'),
    poles: pick('poles'),
    diffMa: pick('diffMa'),
    price: pick('price'),
  }
}

/** Те же проверки, что `catalog.component_problems` в БД */
export function componentProblems(spec: ComponentSpec): string[] {
  const problems: string[] = []
  const category = spec.category

  if (category === undefined || category === null || category === '') {
    return ['Неизвестная категория']
  }

  const current = spec.ratedCurrentA ?? null
  if (current === null || current <= 0) problems.push('Не указан номинальный ток, А')
  else if (current > 2500) problems.push('Ток вне диапазона 0…2500 А')

  const width = spec.widthModules ?? null
  if (width === null || width < 1 || width > 12) problems.push('Ширина в модулях DIN должна быть 1…12')

  const poles = spec.poles ?? null
  if (poles !== null && (poles < 1 || poles > 4)) problems.push('Число полюсов 1…4')

  // кА нужны для аппаратов защиты от сверхтока; у УЗО (rcd) параметр необязателен
  if (['breaker', 'rcbo'].includes(category) && (spec.breakingCapacityKa ?? 0) <= 0) {
    problems.push('Укажите отключающую способность, кА')
  }

  if (['rcd', 'rcbo'].includes(category) && (spec.diffMa ?? 0) <= 0) {
    problems.push('Для УЗО/АВДТ нужна уставка по току утечки, мА')
  }

  const voltage = spec.ratedVoltageV ?? null
  if (voltage !== null && (voltage < 24 || voltage > 1000)) problems.push('Напряжение вне диапазона 24…1000 В')

  return problems
}

/** Разобранное название производителя (зеркало `catalog.parse_component_name`) */
export interface ParsedComponentName {
  sku?: string
  ratedCurrentA?: number
  poles?: number
  curve?: 'B' | 'C' | 'D'
  breakingCapacityKa?: number
  widthModules?: number
  diffMa?: number
  rcdType?: 'A' | 'AC' | 'B'
}

function firstMatch(name: string, pattern: RegExp): string | undefined {
  const match = name.match(pattern)
  return match?.[1]
}

function toNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Regex-разбор названия прайса (SUBPART02): «AV-6 1P 10A (B) 6kA» →
 * артикул, ток, полюса, кривая, кА, модули, уставка УЗО.
 * Тот же набор правил, что в `catalog.parse_component_name` (БД) — для превью в UI.
 */
export function parseComponentName(name: string): ParsedComponentName {
  const text = (name ?? '').toUpperCase().replace(/,/g, '.')
  if (text.trim() === '') return {}

  const result: ParsedComponentName = {}

  const currentExplicit = firstMatch(text, /([0-9]{1,4}(?:\.[0-9]+)?)\s*(?:A|А|АМП)(?:[^A-ZА-Я0-9]|$)/)
  if (currentExplicit !== undefined) result.ratedCurrentA = toNumber(currentExplicit)

  const curve = firstMatch(text, /(?:^|[^A-ZА-Я])([BCD])(?:[^A-ZА-Я]|$)/)
  if (curve === 'B' || curve === 'C' || curve === 'D') result.curve = curve

  if (result.ratedCurrentA === undefined) {
    const fromCurve = text.match(/([BCD])\s?([0-9]{1,4})(?![0-9])(?!\s*(?:KA|КА|MA|МА))/)
    if (fromCurve !== null) result.ratedCurrentA = toNumber(fromCurve[2])
  }

  const ka = firstMatch(text, /([0-9]{1,2}(?:\.[0-9]+)?)\s*(?:KA|КА)(?:[^A-ZА-Я]|$)/)
  if (ka !== undefined) result.breakingCapacityKa = toNumber(ka)

  const width = firstMatch(text, /(?:^|[^A-ZА-Я0-9])([0-9]{1,2})\s*(?:M|МОД|МОДУЛ)(?:[^A-ZА-Я]|$)/)
  if (width !== undefined) result.widthModules = toNumber(width)

  if (result.widthModules === undefined) {
    const mm = firstMatch(text, /([0-9]{2,3})\s*(?:ММ|MM)(?:[^A-ZА-Я]|$)/)
    if (mm !== undefined) result.widthModules = Math.max(1, Math.round((toNumber(mm) ?? 0) / 18))
  }

  const diff = firstMatch(text, /([0-9]{2,3})\s*(?:MA|МА)(?:[^A-ZА-Я]|$)/)
  if (diff !== undefined) result.diffMa = toNumber(diff)

  const poles = firstMatch(text, /(?:^|[^A-ZА-Я0-9])([1-4])\s*[PР](?:[^A-ZА-Я0-9]|$)/)
  if (poles !== undefined) result.poles = toNumber(poles)

  const rcdType = firstMatch(text, /ТИП\s*(AC|A|B)(?:[^A-ZА-Я]|$)/)
  if (rcdType !== undefined) result.rcdType = rcdType as ParsedComponentName['rcdType']

  const sku = firstMatch(text, /(?:^|[^A-ZА-Я0-9])([A-ZА-Я]{1,6}[-/]?[0-9]{1,6}[A-ZА-Я0-9./-]*)/)
  if (sku !== undefined) result.sku = sku

  return result
}

export function specFromRow(row: {
  category: string
  rated_current_a: number | null
  rated_voltage_v: number | null
  breaking_capacity_ka: number | null
  width_modules: number | null
  poles: number | null
  diff_ma: number | null
  price: number
}): ComponentSpec & { kind: DeviceKind } {
  return {
    category: row.category,
    kind: kindForCategory(row.category),
    ratedCurrentA: row.rated_current_a,
    ratedVoltageV: row.rated_voltage_v,
    breakingCapacityKa: row.breaking_capacity_ka,
    widthModules: row.width_modules,
    poles: row.poles,
    diffMa: row.diff_ma,
    price: row.price,
  }
}

