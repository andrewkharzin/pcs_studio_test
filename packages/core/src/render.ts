import type { ModelDerived } from './model'

export interface RenderOptions {
  width?: number
  theme?: 'dark' | 'light'
  /** Название объекта для штампа листа */
  title?: string
  /** Фазность ввода: 1 — одна шина L1, 3 — шины L1…L3 */
  phases?: 1 | 3
}

interface Palette {
  bg: string
  ink: string
  soft: string
  line: string
  grid: string
  accent: string
  info: string
  warn: string
  device: string
  deviceStroke: string
  L1: string
  L2: string
  L3: string
  N: string
  PE: string
}

function palette(dark: boolean): Palette {
  return dark
    ? {
        bg: '#171A1E',
        ink: '#EDF0F3',
        soft: '#9BA4AE',
        line: '#2C3238',
        grid: '#20252B',
        accent: '#FFA05C',
        info: '#6FA8FF',
        warn: '#FF5A46',
        device: '#23282E',
        deviceStroke: '#4A535D',
        L1: '#C98A4B',
        L2: '#9AA3AC',
        L3: '#5E6873',
        N: '#3B82F6',
        PE: '#9ACD32',
      }
    : {
        bg: '#FFFFFF',
        ink: '#121417',
        soft: '#5A636C',
        line: '#D9DEE3',
        grid: '#EEF1F4',
        accent: '#FF6B2C',
        info: '#2F6FDB',
        warn: '#E23B2A',
        device: '#F4F6F8',
        deviceStroke: '#A9B2BB',
        L1: '#8B5A2B',
        L2: '#3A4046',
        L3: '#7C858F',
        N: '#2F6FDB',
        PE: '#5C8F1E',
      }
}

function escapeXml(value: string): string {
  const map: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }
  return value.replace(/[<>&"']/g, (ch) => map[ch] ?? ch)
}

const FONT = "Space Grotesk, Manrope, system-ui, sans-serif"
const MONO = "'SFMono-Regular', ui-monospace, monospace"

type PhaseLabel = 'L1' | 'L2' | 'L3'

const PHASE_NAME: Record<PhaseLabel, string> = { L1: 'L1', L2: 'L2', L3: 'L3' }

/**
 * Однолинейная схема как SVG-строка — работает в браузере, воркере и Deno.
 *
 * Рисует условные графические обозначения как на реальном щите: вводной аппарат,
 * шины фаз L1…L3, нейтраль N и защиту PE, линейные АВ с характеристикой и номиналом,
 * УЗО/АВДТ с контуром дифференциальной защиты и кнопкой «T», нагрузочные узлы,
 * кабель каждой группы и падение напряжения.
 */
export function renderSingleLineSVG(model: ModelDerived, opts: RenderOptions = {}): string {
  const width = opts.width ?? 860
  const dark = opts.theme !== 'light'
  const c = palette(dark)
  const circuits = model.circuits

  const inferredPhases: 1 | 3 =
    new Set(circuits.map((circuit) => circuit.phase)).size > 1 ? 3 : 1
  const phases = opts.phases ?? inferredPhases

  const rowH = 52
  const top = 168
  const bottom = 88
  const height = Math.max(240, top + circuits.length * rowH + bottom)

  const busX = 150
  const laneX: Record<PhaseLabel, number> = phases === 3 ? { L1: 118, L2: 150, L3: 182 } : { L1: busX, L2: busX, L3: busX }
  const nBusX = phases === 3 ? 64 : 84
  const peBusX = phases === 3 ? 40 : 56
  const deviceX = 240
  const deviceW = 46
  const deviceH = 24
  const loadX = width - 168
  const cableX = width - 14

  const title = opts.title ?? 'Однолинейная схема'

  const parts: string[] = []

  // ---- Штамп и легенда ----
  parts.push(
    `<text x="14" y="28" fill="${c.ink}" font-family="${FONT}" font-size="15" font-weight="600">${escapeXml(title)}</text>`,
    `<text x="14" y="48" fill="${c.soft}" font-family="${FONT}" font-size="11">` +
      `${circuits.length} групп · ${model.calculatedKw} кВт расчётных · ${model.installedKw} кВт установленных · ` +
      `${model.areaM2} м² · трасс ${model.cableLengthM} м · перекос ${model.imbalancePct}%</text>`,
  )

  // ---- Вертикальные шины фаз, N и PE ----
  const busTop = 118
  const busBottom = top + circuits.length * rowH + 8
  if (phases === 3) {
    for (const phase of ['L1', 'L2', 'L3'] as const) {
      parts.push(
        `<line x1="${laneX[phase]}" y1="${busTop}" x2="${laneX[phase]}" y2="${busBottom}" stroke="${c[phase]}" stroke-width="2.4" stroke-linecap="round"/>`,
        `<text x="${laneX[phase]}" y="${busTop - 10}" fill="${c[phase]}" font-family="${FONT}" font-size="11" font-weight="700" text-anchor="middle">${PHASE_NAME[phase]}</text>`,
      )
    }
  } else {
    parts.push(
      `<line x1="${laneX.L1}" y1="${busTop}" x2="${laneX.L1}" y2="${busBottom}" stroke="${c.L1}" stroke-width="2.6" stroke-linecap="round"/>`,
      `<text x="${laneX.L1}" y="${busTop - 10}" fill="${c.L1}" font-family="${FONT}" font-size="11" font-weight="700" text-anchor="middle">L1</text>`,
    )
  }
  parts.push(
    `<line x1="${nBusX}" y1="${busTop}" x2="${nBusX}" y2="${busBottom}" stroke="${c.N}" stroke-width="2.2" stroke-dasharray="7 5" stroke-linecap="round"/>`,
    `<text x="${nBusX}" y="${busTop - 10}" fill="${c.N}" font-family="${FONT}" font-size="11" font-weight="700" text-anchor="middle">N</text>`,
    `<line x1="${peBusX}" y1="${busTop}" x2="${peBusX}" y2="${busBottom}" stroke="${c.PE}" stroke-width="2.2" stroke-dasharray="3 4" stroke-linecap="round"/>`,
    `<text x="${peBusX}" y="${busTop - 10}" fill="${c.PE}" font-family="${FONT}" font-size="11" font-weight="700" text-anchor="middle">PE</text>`,
  )

  // ---- Вводной аппарат и счётчик ----
  const mainX = busX
  const mainY = 132
  parts.push(
    // Счётчик (окружность с литерой «kWh»)
    `<circle cx="${mainX}" cy="${mainY}" r="15" fill="${c.device}" stroke="${c.deviceStroke}" stroke-width="1.4"/>`,
    `<text x="${mainX}" y="${mainY + 3.5}" fill="${c.accent}" font-family="${MONO}" font-size="8" font-weight="700" text-anchor="middle">kWh</text>`,
    `<line x1="${mainX}" y1="78" x2="${mainX}" y2="${mainY - 15}" stroke="${c.ink}" stroke-width="2"/>`,
  )
  // Вводной автомат как прямоугольник с рукояткой над шинами
  parts.push(
    `<rect x="${mainX - 15}" y="92" width="30" height="20" rx="3" fill="${c.device}" stroke="${c.accent}" stroke-width="1.6"/>`,
    `<line x1="${mainX - 7}" y1="106" x2="${mainX + 7}" y2="98" stroke="${c.accent}" stroke-width="2" stroke-linecap="round"/>`,
    `<text x="${mainX + 24}" y="106" fill="${c.soft}" font-family="${FONT}" font-size="10.5">Вводной АВ</text>`,
  )

  // ---- Группы ----
  circuits.forEach((circuit, index) => {
    const y = top + index * rowH
    const phase = circuit.phase
    const lane = laneX[phase] ?? laneX.L1
    const ratingLabel = `${circuit.curve}${circuit.breaker}`
    const isRcd = circuit.needsRcd

    // Подводка от шины к аппарату
    parts.push(
      `<line x1="${lane}" y1="${y}" x2="${deviceX}" y2="${y}" stroke="${c[phase]}" stroke-width="2"/>`,
    )

    // Название группы и кабель
    parts.push(
      `<text x="14" y="${y - 10}" fill="${c.ink}" font-family="${FONT}" font-size="12" font-weight="600">${escapeXml(circuit.name)}</text>`,
      `<text x="${cableX}" y="${y - 10}" fill="${c.soft}" font-family="${MONO}" font-size="10.5" text-anchor="end">` +
        `${circuit.needsRcd ? 'АВДТ ' : 'АВ '}${ratingLabel} · ${circuit.cable} мм² · ${circuit.phase}</text>`,
    )

    // Корпус аппарата
    parts.push(
      `<rect x="${deviceX}" y="${y - deviceH / 2}" width="${deviceW}" height="${deviceH}" rx="3" fill="${c.device}" stroke="${isRcd ? c.info : c.deviceStroke}" stroke-width="${isRcd ? 1.8 : 1.4}"/>`,
      // Рукоятка-разъединитель
      `<line x1="${deviceX + 12}" y1="${y + 8}" x2="${deviceX + 24}" y2="${y - 8}" stroke="${isRcd ? c.info : c.accent}" stroke-width="2" stroke-linecap="round"/>`,
      `<text x="${deviceX + deviceW / 2}" y="${y + 5}" fill="${c.ink}" font-family="${MONO}" font-size="10" font-weight="700" text-anchor="middle">${ratingLabel}</text>`,
      // Клеммы
      `<circle cx="${deviceX}" cy="${y}" r="3.2" fill="${c.bg}" stroke="${c.ink}" stroke-width="1.4"/>`,
      `<circle cx="${deviceX + deviceW}" cy="${y}" r="3.2" fill="${c.bg}" stroke="${c.ink}" stroke-width="1.4"/>`,
    )

    // Контур дифференциальной защиты и кнопка «T» для УЗО/АВДТ
    if (isRcd) {
      parts.push(
        `<ellipse cx="${deviceX + deviceW / 2}" cy="${y}" rx="${deviceW / 2 + 12}" ry="${deviceH / 2 + 8}" fill="none" stroke="${c.info}" stroke-width="1.1" stroke-dasharray="4 3"/>`,
        `<rect x="${deviceX + deviceW + 6}" y="${y - 20}" width="13" height="9" rx="1.5" fill="none" stroke="${c.info}" stroke-width="1.2"/>`,
        `<text x="${deviceX + deviceW + 12.5}" y="${y - 13}" fill="${c.info}" font-family="${FONT}" font-size="7" font-weight="800" text-anchor="middle">T</text>`,
        `<text x="${deviceX + deviceW / 2}" y="${y - deviceH / 2 - 7}" fill="${c.info}" font-family="${MONO}" font-size="9" text-anchor="middle">${circuit.diffMa} мА</text>`,
      )
    }

    // Отвод к нагрузке и её узел
    parts.push(
      `<line x1="${deviceX + deviceW}" y1="${y}" x2="${loadX}" y2="${y}" stroke="${c[phase]}" stroke-width="2"/>`,
      `<circle cx="${loadX}" cy="${y}" r="4.5" fill="${c.bg}" stroke="${c.ink}" stroke-width="1.5"/>`,
      `<path d="M${loadX + 4.5} ${y - 4.5} l7 -5 M${loadX + 4.5} ${y + 4.5} l7 5" fill="none" stroke="${c.soft}" stroke-width="1.2"/>`,
    )

    // Падение напряжения: предупреждение при превышении нормы
    const over = circuit.drop > circuit.dropLimit
    parts.push(
      `<text x="${loadX + 16}" y="${y + 4}" fill="${over ? c.warn : c.soft}" font-family="${MONO}" font-size="10">` +
        `ΔU ${circuit.drop}%${over ? ' ⚠' : ''}</text>`,
    )
  })

  // ---- Итоговый контур листа ----
  if (circuits.length === 0) {
    parts.push(
      `<text x="${width / 2}" y="${top + 20}" fill="${c.soft}" font-family="${FONT}" font-size="12" text-anchor="middle">Нет групп — добавьте потребители и сгенерируйте группы</text>`,
    )
  }

  const legendY = height - 30
  parts.push(
    `<line x1="14" y1="${legendY - 14}" x2="${width - 14}" y2="${legendY - 14}" stroke="${c.line}" stroke-width="1"/>`,
    `<circle cx="22" cy="${legendY}" r="4" fill="none" stroke="${c.ink}" stroke-width="1.4"/>`,
    `<text x="32" y="${legendY + 3.5}" fill="${c.soft}" font-family="${FONT}" font-size="10">нагрузочный узел</text>`,
    `<ellipse cx="138" cy="${legendY}" rx="12" ry="7" fill="none" stroke="${c.info}" stroke-width="1.1" stroke-dasharray="4 3"/>`,
    `<text x="154" y="${legendY + 3.5}" fill="${c.soft}" font-family="${FONT}" font-size="10">контур УЗО 30 мА</text>`,
    `<line x1="${width - 210}" y1="${legendY}" x2="${width - 190}" y2="${legendY}" stroke="${c.L1}" stroke-width="2.4"/>`,
    `<text x="${width - 184}" y="${legendY + 3.5}" fill="${c.soft}" font-family="${FONT}" font-size="10">фаза</text>`,
    `<line x1="${width - 130}" y1="${legendY}" x2="${width - 110}" y2="${legendY}" stroke="${c.N}" stroke-width="2.2" stroke-dasharray="7 5"/>`,
    `<text x="${width - 104}" y="${legendY + 3.5}" fill="${c.soft}" font-family="${FONT}" font-size="10">N</text>`,
    `<line x1="${width - 78}" y1="${legendY}" x2="${width - 58}" y2="${legendY}" stroke="${c.PE}" stroke-width="2.2" stroke-dasharray="3 4"/>`,
    `<text x="${width - 52}" y="${legendY + 3.5}" fill="${c.soft}" font-family="${FONT}" font-size="10">PE</text>`,
  )

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Однолинейная схема: ${escapeXml(title)}">` +
    `<rect width="${width}" height="${height}" rx="12" fill="${c.bg}"/>` +
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="11.5" fill="none" stroke="${c.line}" stroke-width="1"/>` +
    parts.join('') +
    `</svg>`
  )
}
