/**
 * Машиночитаемые коды аппаратов щита (feat: маркировка и сканирование).
 *
 * Код детерминирован от проекта и обозначения аппарата, поэтому напечатанная
 * этикетка остаётся валидной между ревизиями. Формат:
 *
 *     NCT-<projectKey>-<TAG>-<checksum>
 *
 * `projectKey` — id проекта (для UUID это 32 hex-символа без дефисов),
 * `TAG` — обозначение аппарата (QF1, KM1 …), `checksum` — 2 символа base36.
 *
 * Здесь же — кодирование Code128 (set B), чтобы штрих-код рисовался и в React-SVG,
 * и в воркере, и на сервере без внешних зависимостей. QR строится в web-слое.
 */

const PREFIX = 'NCT'

export interface ParsedDeviceCode {
  /** Ключ проекта как он записан в коде (hex без дефисов либо исходная строка) */
  projectKey: string
  /** Обозначение аппарата (верхний регистр) */
  tag: string
  /** Код валиден по структуре (checksum ещё проверяйте через isValidDeviceCode) */
  valid: boolean
}

function fnv1a(input: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** 2 символа base36 от контрольной суммы */
export function codeChecksum(input: string): string {
  return (fnv1a(input) % 1296).toString(36).toUpperCase().padStart(2, '0')
}

export function projectKey(projectId: string): string {
  const clean = projectId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  return clean.length > 0 ? clean.slice(0, 32) : 'demo'
}

export function sanitizeTag(tag: string): string {
  const clean = tag.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  return clean.length > 0 ? clean.slice(0, 8) : 'DEV'
}

/** Код аппарата для этикетки/QR */
export function deviceCode(projectId: string, tag: string): string {
  const key = projectKey(projectId)
  const cleanTag = sanitizeTag(tag)
  return `${PREFIX}-${key}-${cleanTag}-${codeChecksum(`${key}-${cleanTag}`)}`
}

/** Проект из ключа кода: 32-hex превращаем назад в UUID, иначе отдаём как есть */
export function projectIdFromKey(key: string): string {
  if (/^[0-9a-f]{32}$/.test(key)) {
    return `${key.slice(0, 8)}-${key.slice(8, 12)}-${key.slice(12, 16)}-${key.slice(16, 20)}-${key.slice(20)}`
  }
  return key
}

export function parseDeviceCode(code: string): ParsedDeviceCode | null {
  const trimmed = code.trim().toUpperCase()
  const match = /^NCT-([A-Z0-9]{1,32})-([A-Z0-9]{1,8})-([A-Z0-9]{2})$/.exec(trimmed)
  if (match === null) return null
  const [, key, tag, sum] = match
  if (key === undefined || tag === undefined || sum === undefined) return null
  const lowerKey = key.toLowerCase()
  return { projectKey: lowerKey, tag, valid: sum === codeChecksum(`${lowerKey}-${tag}`) }
}

export function isValidDeviceCode(code: string): boolean {
  return parseDeviceCode(code)?.valid === true
}

/** Deep-link для QR: обычная камера телефона открывает мобильную страницу устройства */
export function deviceCodeUrl(code: string, origin: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/device/${encodeURIComponent(code)}`
}

/* ------------------------------- Code 128 --------------------------------- */
/* Ширины элементов (бар/пробел поочерёдно), 107 символов набора. Индексы:
   0…102 — данные, 103 START A, 104 START B, 105 START C, 106 STOP. */

const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

const START_B = 104
const STOP = 106

export interface Code128Bar {
  /** Позиция бара в модулях (от левого края полосы) */
  x: number
  /** Ширина бара в модулях */
  width: number
}

export interface Code128 {
  bars: readonly Code128Bar[]
  /** Полная ширина в модулях (без тихой зоны) */
  width: number
}

/**
 * Кодирует строку в Code128 set B (ASCII 32…126). Возвращает бары в модулях —
 * вызывающий сам выбирает толщину модуля и рисует `<rect>`.
 */
export function code128(value: string): Code128 {
  const values: number[] = [START_B]
  for (let index = 0; index < value.length; index += 1) {
    const char = value.charCodeAt(index)
    if (char < 32 || char > 126) {
      throw new Error(`Code128 set B не поддерживает символ с кодом ${char}`)
    }
    values.push(char - 32)
  }

  let checksum = START_B
  for (let index = 1; index < values.length; index += 1) {
    checksum += values[index]! * index
  }
  values.push(checksum % 103)
  values.push(STOP)

  const bars: Code128Bar[] = []
  let x = 0
  for (const value of values) {
    const pattern = CODE128_PATTERNS[value]!
    for (let element = 0; element < pattern.length; element += 1) {
      const width = pattern.charCodeAt(element) - 48
      if (element % 2 === 0) bars.push({ x, width })
      x += width
    }
  }
  return { bars, width: x }
}

export interface Code128SvgOptions {
  height?: number
  moduleWidth?: number
  quietZone?: number
  color?: string
  background?: string
  showText?: boolean
}

/** Готовый SVG-строкой — для печати листа этикеток и стендового рендера */
export function renderCode128SVG(value: string, options: Code128SvgOptions = {}): string {
  const { bars, width } = code128(value)
  const moduleWidth = options.moduleWidth ?? 2
  const height = options.height ?? 46
  const quiet = options.quietZone ?? 10
  const color = options.color ?? '#111111'
  const background = options.background ?? '#ffffff'
  const textHeight = options.showText === false ? 0 : 14
  const totalModules = width + quiet * 2
  const svgWidth = totalModules * moduleWidth
  const svgHeight = height + textHeight

  const rects = bars
    .map((bar) => `<rect x="${(bar.x + quiet) * moduleWidth}" y="0" width="${bar.width * moduleWidth}" height="${height}" fill="${color}"/>`)
    .join('')

  const text =
    textHeight > 0
      ? `<text x="${svgWidth / 2}" y="${height + 11}" text-anchor="middle" font-family="'SFMono-Regular', ui-monospace, monospace" font-size="11" letter-spacing="1.5" fill="${color}">${value.replace(/[<>&"]/g, '')}</text>`
      : ''

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="Штрих-код ${value}">` +
    `<rect width="${svgWidth}" height="${svgHeight}" fill="${background}"/>` +
    rects +
    text +
    `</svg>`
  )
}
