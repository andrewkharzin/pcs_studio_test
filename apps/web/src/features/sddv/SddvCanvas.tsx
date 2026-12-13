import type { PanelDerived, PanelModule, ProjectModel } from '@nocturne/core'
import { deviceCode, deviceCodeUrl } from '@nocturne/core'
import { useMemo, useState } from 'react'
import { qrPath } from '@/shared/lib/qr'
import {
  DEVICE_H,
  earthLane,
  neutralLane,
  phaseLane,
  RAIL_H,
  RAIL_TOP,
  rowTop,
  SCREW_BOTTOM,
  SCREW_TOP,
  sddvPanel,
  sddvSheet,
  START_X,
  WIRE_LEGEND,
  WIRE_STROKE,
  type SddvBox,
  type SddvSheet,
} from './sddvPanel'
import './sddv.css'

/**
 * Simple Dynamic Vector View (SDVV) — фронтальный вид щита по мотивам features/SDVV.html:
 * DIN-рейки, модульные корпуса «через рейку», винты-клеммы, красная полоса, рукоятки
 * по типу аппарата, повёрнутые таблички-сноски, фазные/нейтральные/защитные проводники,
 * шины N и PE, подсветка связей и карточка устройства.
 *
 * Геометрия и палитра — `sddvPanel.ts` (одна точка правды с масштабированием).
 */

/** Цвет рукоятки аппарата по типу — как в эталонном макете */
const HANDLE_COLOR: Record<string, string> = {
  main: '#fa8a80',
  rcd: '#38a6d0',
  rcbo: '#38a6d0',
  switch: '#16b73d',
  mcb: '#999999',
  contactor: '#888888',
  relay: '#999999',
  timer: '#999999',
  lamp: '#999999',
  terminal: '#999999',
  meter: '#999999',
  spd: '#f6a637',
  other: '#999999',
  blank: '#cccccc',
}

/** Подбор кегля под ширину корпуса (узкие 1M-модули не обрезают номинал) */
function fitFont(text: string, maxWidth: number, base = 12, min = 8): number {
  const estimated = text.length * base * 0.56
  if (estimated <= maxWidth) return base
  return Math.max(min, Math.floor(maxWidth / Math.max(1, text.length) / 0.56))
}

function Screw({ x, y }: { x: number; y: number }) {
  return (
    <g className="sddv-screw">
      <circle cx={x} cy={y} r={7} />
      <line x1={x - 3} y1={y - 3} x2={x + 3} y2={y + 3} />
      <line x1={x + 3} y1={y - 3} x2={x - 3} y2={y + 3} />
    </g>
  )
}

/** Квадратный код аппарата (1M) — печатается на корпусе, читается сканером */
function SddvCode({ code, box }: { code: string; box: SddvBox }) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const qr = qrPath(deviceCodeUrl(code, origin), { moduleSize: 1, margin: 1 })
  const size = Math.min(34, Math.max(22, box.w - 8))
  const x = box.x + (box.w - size) / 2
  const y = box.y + 4
  const scale = qr.size > 0 ? (size - 6) / qr.size : 1
  return (
    <g className="sddv-code" pointerEvents="none">
      <rect x={x} y={y} width={size} height={size} rx={2} fill="#ffffff" stroke="#333333" strokeWidth={0.7} />
      <g transform={`translate(${x + 3} ${y + 3}) scale(${scale})`}>
        <path d={qr.d} fill="#111111" />
      </g>
    </g>
  )
}

/** Короткая подпись для узких 1M-корпусов */
function clipFaceText(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value
}

/** Внутренности корпуса: табло реле/счётчика, варисторы УЗИП, рукоятка, кнопка «Тест» */
function DeviceFace({
  module,
  width,
  voltageV,
  on,
}: {
  module: PanelModule
  width: number
  voltageV: number
  on: boolean
}) {
  const center = width / 2
  const kind = module.kind
  const units = Math.max(1, module.modules)
  const tripped = module.state === 'tripped'
  const testable = kind === 'rcd' || kind === 'rcbo'

  if (kind === 'relay') {
    return (
      <g className="sddv-face">
        <rect className="sddv-display" x={6} y={76} width={Math.max(0, width - 12)} height={34} rx={2} />
        <text className="sddv-display__small" x={center} y={88} textAnchor="middle">
          {on ? 'U' : 'OFF'}
        </text>
        <text className="sddv-display__value" x={center} y={103} textAnchor="middle">
          {on ? `${Math.round(voltageV)}` : '—'}
        </text>
        <circle className="sddv-status-led" cx={9} cy={120} r={2.6} data-state={on ? 'on' : 'off'} />
        <text className="sddv-face__tech" x={center} y={123} textAnchor="middle">
          {clipFaceText(module.rating, 12)}
        </text>
      </g>
    )
  }

  if (kind === 'meter') {
    return (
      <g className="sddv-face">
        <rect className="sddv-display" x={6} y={74} width={Math.max(0, width - 12)} height={42} rx={2} />
        <text className="sddv-display__small" x={center} y={88} textAnchor="middle">
          кВт·ч
        </text>
        <text className="sddv-display__value" x={center} y={104} textAnchor="middle">
          {on ? '0.00' : '—'}
        </text>
        <circle className="sddv-pulse-led" cx={9} cy={121} r={2.4} data-on={on ? 'on' : 'off'} />
        <text className="sddv-face__tech" x={center} y={124} textAnchor="middle">
          {clipFaceText(module.rating, 12)}
        </text>
      </g>
    )
  }

  if (kind === 'spd') {
    const cartridges = Math.max(1, Math.min(4, units))
    const step = Math.max(8, (width - 14) / cartridges)
    return (
      <g className="sddv-face">
        {Array.from({ length: cartridges }, (_, index) => {
          const x = 7 + index * step
          return (
            <g key={index}>
              <rect className="sddv-varistor" x={x} y={78} width={Math.max(5, step - 4)} height={34} rx={1.5} />
              <rect
                className="sddv-varistor__window"
                x={x + Math.max(1, (step - 4) / 2 - 2)}
                y={84}
                width={4}
                height={7}
                rx={1}
                data-good={on ? 'yes' : 'no'}
              />
            </g>
          )
        })}
        <text className="sddv-face__tech" x={center} y={123} textAnchor="middle">
          T2 · {clipFaceText(module.rating, 8)}
        </text>
      </g>
    )
  }

  if (kind === 'lamp') {
    return (
      <g className="sddv-face">
        {(['L1', 'L2', 'L3'] as const).map((phase, index) => (
          <g key={phase}>
            <text className="sddv-face__phase" x={center - 7} y={88 + index * 13} textAnchor="end">
              {phase}
            </text>
            <circle
              className={`sddv-lamp sddv-lamp--${phase.toLowerCase()}`}
              cx={center + 6}
              cy={84 + index * 13}
              r={4.4}
              data-on={on ? 'on' : 'off'}
            />
          </g>
        ))}
      </g>
    )
  }

  if (kind === 'contactor') {
    return (
      <g className="sddv-face">
        <rect className="sddv-coil" x={center - 13} y={74} width={26} height={16} rx={2} />
        <text className="sddv-coil__label" x={center} y={85} textAnchor="middle">
          A1·A2
        </text>
        <circle className="sddv-contact-pin" cx={center - 9} cy={101} r={3} />
        <circle className="sddv-contact-pin" cx={center + 9} cy={101} r={3} />
        <line
          className="sddv-contact-arm"
          x1={center - 7}
          y1={100}
          x2={center + 8}
          y2={tripped ? 95 : 108}
        />
        <text className="sddv-face__tech" x={center} y={123} textAnchor="middle">
          {on ? 'замкнут' : 'разомкнут'}
        </text>
      </g>
    )
  }

  if (kind === 'timer') {
    return (
      <g className="sddv-face">
        <circle className="sddv-clock" cx={center - 9} cy={90} r={7} />
        <line className="sddv-clock__hand" x1={center - 9} y1={90} x2={center - 9} y2={85} />
        <line className="sddv-clock__hand" x1={center - 9} y1={90} x2={center - 4} y2={92} />
        <rect className="sddv-display" x={center} y={79} width={Math.max(0, width / 2 - 8)} height={22} rx={2} />
        <text className="sddv-display__value sddv-display__value--sm" x={center + width / 4 - 4} y={95} textAnchor="middle">
          {on ? '18:30' : '--:--'}
        </text>
        <text className="sddv-face__tech" x={center} y={123} textAnchor="middle">
          астро
        </text>
      </g>
    )
  }

  if (kind === 'terminal') {
    const blocks = Math.max(1, Math.min(4, units))
    const step = Math.max(7, (width - 12) / blocks)
    return (
      <g className="sddv-face">
        {Array.from({ length: blocks }, (_, index) => (
          <g key={index}>
            <rect className="sddv-terminal-block" x={6 + index * step} y={76} width={Math.max(5, step - 3)} height={44} rx={2} />
            <line className="sddv-terminal-screw" x1={6 + index * step} y1={86} x2={6 + index * step + Math.max(5, step - 3)} y2={86} />
            <line className="sddv-terminal-screw" x1={6 + index * step} y1={110} x2={6 + index * step + Math.max(5, step - 3)} y2={110} />
          </g>
        ))}
      </g>
    )
  }

  if (kind === 'blank') {
    return (
      <g className="sddv-face">
        {Array.from({ length: Math.max(3, Math.round((width + 30) / 14)) }, (_, index) => (
          <line
            key={index}
            className="sddv-blank-hatch"
            x1={4 + index * 12}
            y1={70}
            x2={4 + index * 12 - 28}
            y2={128}
          />
        ))}
        <text className="sddv-face__tech" x={center} y={123} textAnchor="middle">
          резерв
        </text>
      </g>
    )
  }

  return (
    <g className="sddv-face">
      <rect className="sddv-lever-slot" x={center - 16} y={103} width={32} height={6} />
      {testable && (
        <g>
          <rect className="sddv-test" x={center + 12} y={57} width={16} height={8} rx={1.5} />
          <text className="sddv-test__label" x={center + 20} y={63} textAnchor="middle">
            T
          </text>
        </g>
      )}
      {testable ? (
        <text className="sddv-face__residual" x={center} y={116} textAnchor="middle">
          IΔn {module.diffMa ?? 30} мА
        </text>
      ) : (
        <rect
          className="sddv-trip-window"
          x={center - 7}
          y={110}
          width={14}
          height={5}
          rx={1}
          data-tripped={tripped ? 'yes' : 'no'}
        />
      )}
    </g>
  )
}


interface SddvDeviceProps {
  module: PanelModule
  box: SddvBox
  unit: number
  label: string
  active: boolean
  showPlaques: boolean
  voltageV: number
  index: number
  /** Визуальная примерка: пользователь «перещёлкнул» рукоятку в SDVV */
  previewOff: boolean
  /** Квадратный машиночитаемый код аппарата (1M) */
  code?: string
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  onToggle: (id: string) => void
}

/** Один аппарат: корпус на рейке, клеммы, обозначение, номинал, рукоятка и табличка линии */
function SddvDevice({
  module,
  box,
  unit,
  label,
  active,
  showPlaques,
  voltageV,
  index,
  previewOff,
  code,
  onHover,
  onSelect,
  onToggle,
}: SddvDeviceProps) {
  const units = Math.max(1, module.modules)
  const center = box.x + box.w / 2
  const on = module.state === 'on' && !previewOff
  const tripped = module.state === 'tripped'
  const tagSize = fitFont(module.tag, box.w - 8, 12, 9)
  const ratingSize = fitFont(module.rating, box.w - 6, 12, 8)
  const plaqueSize = Math.max(55, label.length * 7 + 14)
  const handleColor = HANDLE_COLOR[module.kind] ?? '#999999'
  const hasLever = ['main', 'mcb', 'rcd', 'rcbo', 'switch'].includes(module.kind)
  const spec = [module.poles, module.ka !== undefined ? `${module.ka} кА` : null, module.phase]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' · ')
  const specSize = fitFont(spec, box.w - 6, 8, 6)
  const article = module.article.length > 0 ? clipFaceText(module.article, 22) : ''
  const articleSize = fitFont(article, box.w - 4, 7, 5)

  return (
    <g
      className={`sddv-device${active ? ' is-active' : ''}${tripped ? ' is-tripped' : ''}`}
      onMouseEnter={() => onHover(module.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(module.id)}
      onBlur={() => onHover(null)}
      onClick={() => onSelect(module.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(module.id)
        }
      }}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      aria-label={`${module.tag}, ${module.name}, ${module.rating}, ${on ? 'включено' : 'выключено'}`}
    >
      <title>{`${module.tag} · ${module.name} · ${module.rating}`}</title>

      <rect className="sddv-body" x={box.x} y={box.y} width={box.w} height={box.h} />
      <line className="sddv-separator" x1={box.x} y1={box.y + 48} x2={box.x + box.w} y2={box.y + 48} />
      <line className="sddv-separator" x1={box.x} y1={box.y + 140} x2={box.x + box.w} y2={box.y + 140} />
      <rect className="sddv-band" x={box.x} y={box.y + 45} width={box.w} height={7} />

      {Array.from({ length: units }, (_, unitIndex) => {
        const screwX = box.x + unitIndex * unit + unit / 2
        return (
          <g key={`screw-${unitIndex}`}>
            <Screw x={screwX} y={box.y + SCREW_TOP} />
            <Screw x={screwX} y={box.y + SCREW_BOTTOM} />
            <text className="sddv-terminal-index" x={screwX} y={box.y + SCREW_TOP - 9} textAnchor="middle">
              {unitIndex * 2 + 1}
            </text>
            <text className="sddv-terminal-index" x={screwX} y={box.y + SCREW_BOTTOM + 14} textAnchor="middle">
              {unitIndex * 2 + 2}
            </text>
          </g>
        )
      })}

      {module.kind !== 'blank' && (
        <circle
          className="sddv-status-led sddv-status-led--body"
          cx={box.x + 7}
          cy={box.y + 61}
          r={2.5}
          data-state={tripped ? 'trip' : module.energized ? 'on' : 'off'}
        />
      )}

      <text className="sddv-device__tag" x={center} y={box.y + 73} textAnchor="middle" style={{ fontSize: tagSize }}>
        {module.tag}
      </text>

      {code !== undefined && <SddvCode code={code} box={box} />}

      {hasLever && spec.length > 0 && (
        <text className="sddv-device__spec" x={center} y={box.y + 83} textAnchor="middle" style={{ fontSize: specSize }}>
          {spec}
        </text>
      )}

      <g transform={`translate(${box.x} ${box.y})`}>
        <DeviceFace module={module} width={box.w} voltageV={voltageV} on={on} />
      </g>

      {/* Рукоятка: положение анимируется, клик — визуальная примерка (в проект не пишется) */}
      {hasLever && (
        <g className={`sddv-lever${on ? ' is-on' : ' is-off'}`} style={{ transform: `translateY(${on ? 0 : 9}px)` }}>
          <rect x={center - 12} y={box.y + 87} width={24} height={16} rx={2} fill={handleColor} />
          <line className="sddv-lever__mark" x1={center - 8} y1={box.y + 93} x2={center + 8} y2={box.y + 93} />
        </g>
      )}

      {tripped && (
        <path
          className="sddv-tripped"
          d={`M${center - 10} ${box.y + 82} l20 20 m0 -20 l-20 20`}
          fill="none"
          strokeWidth={2.4}
        />
      )}

      {hasLever && (
        <rect
          className="sddv-lever-hit"
          x={center - 16}
          y={box.y + 78}
          width={32}
          height={40}
          onClick={(event) => {
            event.stopPropagation()
            onToggle(module.id)
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              event.stopPropagation()
              onToggle(module.id)
            }
          }}
          role="button"
          tabIndex={-1}
          aria-pressed={on}
          aria-label={`Переключить ${module.tag}`}
        >
          <title>{on ? `Выключить ${module.tag} (примерка)` : `Включить ${module.tag} (примерка)`}</title>
        </rect>
      )}

      <text
        className="sddv-device__rating"
        x={center}
        y={box.y + 128}
        textAnchor="middle"
        style={{ fontSize: ratingSize }}
      >
        {module.rating}
      </text>

      {article !== '' && (
        <text
          className="sddv-device__article"
          x={center}
          y={box.y + 138}
          textAnchor="middle"
          style={{ fontSize: articleSize }}
        >
          {article}
        </text>
      )}

      {showPlaques && (
        <g
          className="sddv-plaque"
          style={{ animationDelay: `${Math.min(index * 45, 1500)}ms` }}
          transform={`translate(${center} ${box.y + DEVICE_H + 4}) rotate(90)`}
        >
          <rect x={0} y={-11} width={plaqueSize} height={20} rx={4} />
          <text x={6} y={4}>
            {label}
          </text>
        </g>
      )}
    </g>
  )
}

export interface SddvCanvasProps {
  model: ProjectModel
  /** Готовый расчёт щита (если уже собран снаружи — второй раз не считаем) */
  panel?: PanelDerived
  /** Готовый лист: размеры и позиции. Считает SddvViewport, чтобы «вписать» было точным */
  sheet?: SddvSheet
  /** Масштаб: SVG тянется векторно, качество не теряется */
  scale?: number
  showWires?: boolean
  showPlaques?: boolean
  /** Квадратные коды аппаратов на корпусах (1M) */
  showCodes?: boolean
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  voltageV?: number
}

/**
 * Лист SDVV: рейки, аппараты, проводники, таблички.
 * Выбранный аппарат можно передавать снаружи (карточка устройства), иначе выбор живёт внутри.
 */
export function SddvCanvas({
  model,
  panel,
  sheet,
  scale = 1,
  showWires = true,
  showPlaques = true,
  showCodes = true,
  selectedId,
  onSelect,
  voltageV = 230,
}: SddvCanvasProps) {
  const derivedPanel = useMemo(() => panel ?? sddvPanel(model), [panel, model])
  const layout = useMemo(
    () => sheet ?? sddvSheet(model, derivedPanel, showPlaques),
    [sheet, model, derivedPanel, showPlaques],
  )
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [internalSelected, setInternalSelected] = useState<string | null>(null)
  const [previewOff, setPreviewOff] = useState<ReadonlySet<string>>(() => new Set<string>())

  const selected = selectedId === undefined ? internalSelected : selectedId
  const focusId = hoverId ?? selected

  interface Conductor {
    id: string
    d: string
    color: string
    cold: boolean
    devices: string[]
  }

  const conductors: Conductor[] = []
  const neutralRows = new Set<number>()
  const earthRows = new Set<number>()
  const seen = new Set<string>()

  derivedPanel.wires.forEach((wire, index) => {
    const from = layout.boxes.get(wire.fromDev)
    const to = layout.boxes.get(wire.toDev)
    const fromModule = derivedPanel.byId.get(wire.fromDev)
    const toModule = derivedPanel.byId.get(wire.toDev)
    const stagger = (index % 4) * 6

    // Связь между аппаратами: питание, гребёнка, пользовательский провод
    if (from !== undefined && to !== undefined && fromModule !== undefined && toModule !== undefined) {
      const key = `${wire.fromDev}|${wire.toDev}|${wire.color}`
      if (seen.has(key)) return
      seen.add(key)

      const ax = from.x + from.w / 2
      const ay = from.y + SCREW_TOP
      const bx = to.x + to.w / 2
      const by = to.y + SCREW_TOP
      const d =
        fromModule.rail === toModule.rail
          ? `M${ax} ${ay} V${phaseLane(fromModule.rail, stagger)} H${bx} V${by}`
          : `M${ax} ${ay} V${phaseLane(fromModule.rail, stagger)} H${layout.corridorX + stagger} V${phaseLane(
              toModule.rail,
              stagger,
            )} H${bx} V${by}`

      conductors.push({
        id: wire.id,
        d,
        color: WIRE_STROKE[wire.color],
        cold: !wire.energized,
        devices: [wire.fromDev, wire.toDev],
      })
      return
    }

    // Ноль на шину N: жила поднимается от клеммы аппарата к общей шине ряда
    if (wire.toDev === 'busN' && from !== undefined && fromModule !== undefined) {
      neutralRows.add(fromModule.rail)
      conductors.push({
        id: wire.id,
        d: `M${from.x + from.w / 2} ${from.y + SCREW_TOP} V${neutralLane(fromModule.rail)}`,
        color: WIRE_STROKE.N,
        cold: !wire.energized,
        devices: [wire.fromDev],
      })
      return
    }

    // Защитная жила: от шины PE к аппарату линии (ядро кабеля)
    if (wire.fromDev === 'busPE') {
      const targetId = derivedPanel.byId.has(wire.fromPin) ? wire.fromPin : wire.toPin.replace(/-pe$/, '')
      const target = layout.boxes.get(targetId)
      const targetModule = derivedPanel.byId.get(targetId)
      if (target === undefined || targetModule === undefined) return

      earthRows.add(targetModule.rail)
      conductors.push({
        id: wire.id,
        d: `M${target.x + target.w / 2} ${target.y + SCREW_TOP} V${earthLane(targetModule.rail)}`,
        color: WIRE_STROKE.PE,
        cold: true,
        devices: [targetId],
      })
    }
  })

  const related = new Set<string>()
  if (focusId !== null) {
    for (const conductor of conductors) {
      if (conductor.devices.includes(focusId)) related.add(conductor.id)
    }
  }

  const busRight = derivedPanel.modules.reduce((right, module) => {
    const box = layout.boxes.get(module.id)
    return box === undefined ? right : Math.max(right, box.x + box.w)
  }, START_X + 40)

  const select = (id: string | null): void => {
    if (onSelect !== undefined) onSelect(id)
    else setInternalSelected(id)
  }

  const toggleLever = (id: string): void => {
    setPreviewOff((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }


  return (
    <svg
      className="sddv"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      style={{ width: layout.width * scale, height: layout.height * scale }}
      role="img"
      aria-label={`Условное изображение щита ${model.params.name}`}
    >
      {/* DIN-рейки: аппараты «сидят» на них, выступая вверх и вниз */}
      {Array.from({ length: layout.railRows }, (_, rail) => (
        <rect
          key={`rail-${rail}`}
          className="sddv-rail"
          x={layout.railX}
          y={rowTop(rail) + RAIL_TOP}
          width={layout.railW}
          height={RAIL_H}
        />
      ))}

      {/* Шины N и PE над рядом: к ним сходятся нейтральные и защитные жилы */}
      {showWires && (
        <g className="sddv-buses">
          {[...neutralRows].map((rail) => (
            <g key={`bus-n-${rail}`}>
              <line
                className="sddv-bus"
                x1={START_X - 4}
                y1={neutralLane(rail)}
                x2={busRight}
                y2={neutralLane(rail)}
                stroke={WIRE_STROKE.N}
              />
              <text className="sddv-bus__label" x={START_X - 10} y={neutralLane(rail) + 4} textAnchor="end">
                N
              </text>
            </g>
          ))}
          {[...earthRows].map((rail) => (
            <g key={`bus-pe-${rail}`}>
              <line
                className="sddv-bus"
                x1={START_X - 4}
                y1={earthLane(rail)}
                x2={busRight}
                y2={earthLane(rail)}
                stroke={WIRE_STROKE.PE}
              />
              <text className="sddv-bus__label" x={START_X - 10} y={earthLane(rail) + 4} textAnchor="end">
                PE
              </text>
            </g>
          ))}
        </g>
      )}

      {/* Проводники: фазные — красные, нейтральные — бирюзовые, PE — зелёные */}
      {showWires && (
        <g className="sddv-wires">
          {conductors.map((conductor) => {
            const active = focusId !== null && related.has(conductor.id)
            const dim = focusId !== null && !active
            return (
              <path
                key={conductor.id}
                className={`sddv-wire${active ? ' is-active' : ''}${dim ? ' is-dim' : ''}${
                  conductor.cold ? ' is-cold' : ''
                }`}
                d={conductor.d}
                stroke={conductor.color}
                strokeWidth={active ? 3.4 : 2.4}
              />
            )
          })}
        </g>
      )}

      {/* Аппараты */}
      <g className="sddv-devices">
        {derivedPanel.modules.map((module, index) => {
          const box = layout.boxes.get(module.id)
          if (box === undefined) return null
          return (
            <SddvDevice
              key={module.id}
              module={module}
              box={box}
              unit={layout.unit}
              label={layout.labels.get(module.id) ?? module.name}
              active={focusId === module.id}
              showPlaques={showPlaques}
              voltageV={voltageV}
              index={index}
              previewOff={previewOff.has(module.id)}
              code={showCodes ? deviceCode(model.id, module.tag) : undefined}
              onHover={setHoverId}
              onSelect={(id) => select(selected === id ? null : id)}
              onToggle={toggleLever}
            />
          )
        })}
      </g>
    </svg>
  )
}

export function SddvLegend() {
  return (
    <div className="sddv-legend">
      {WIRE_LEGEND.map((item) => (
        <span key={item.label}>
          <i style={{ background: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  )
}

const STATE_LABEL: Record<PanelModule['state'], string> = {
  on: 'Включено',
  off: 'Выключено',
  tripped: 'Аварийное отключение',
}

/** Карточка выбранного аппарата — аналог боковой панели эталонного макета */
export function SddvInspector({ panel, selected }: { panel: PanelDerived; selected: PanelModule | null }) {
  const wires =
    selected === null
      ? 0
      : panel.wires.filter((wire) => wire.fromDev === selected.id || wire.toDev === selected.id).length

  return (
    <aside className="sddv-aside">
      <h2>Устройство</h2>

      <div className="sddv-field">
        <small>Обозначение</small>
        <strong>{selected?.tag ?? 'Выберите аппарат'}</strong>
      </div>
      <div className="sddv-field">
        <small>Название</small>
        <span>{selected?.name ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Номинал</small>
        <span>{selected?.rating ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Полюсов</small>
        <span>{selected?.poles ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Отключающая способность</small>
        <span>{selected?.ka !== undefined ? `${selected.ka} кА` : '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Дифференциальный ток</small>
        <span>{selected?.diffMa !== undefined ? `${selected.diffMa} мА` : '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Фаза</small>
        <span>{selected?.phase ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Нагрузка</small>
        <span>{selected === null ? '—' : `${selected.activeLoadKw.toFixed(2)} кВт · ${selected.activeLoadA} А`}</span>
      </div>
      <div className="sddv-field">
        <small>Артикул</small>
        <span className="mono">{selected?.article ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Характеристика</small>
        <span>{selected?.info ?? '—'}</span>
      </div>
      <div className="sddv-field">
        <small>Положение</small>
        {selected === null ? (
          <span>—</span>
        ) : (
          <span className={selected.state === 'on' ? 'sddv-status' : 'sddv-status sddv-status--off'}>
            {STATE_LABEL[selected.state]}
          </span>
        )}
      </div>
      <div className="sddv-field">
        <small>Установка</small>
        <span>{selected === null ? '—' : `DIN ${selected.rail + 1} · ${selected.modules}M · слот ${selected.slot}`}</span>
      </div>
      <div className="sddv-field">
        <small>Связи</small>
        <span>{selected === null ? '—' : `${wires} проводников`}</span>
      </div>

      <p className="sddv-hint">
        Клик по рукоятке аппарата переключает её для примерки — состояние проекта при этом не меняется. Наведите на
        корпус, чтобы подсветить его проводники.
      </p>
      <p className="sddv-hint">
        Лист строится по сохранённой конфигурации проекта и обновляется, когда дизайнер вносит изменения.
      </p>
    </aside>
  )
}

