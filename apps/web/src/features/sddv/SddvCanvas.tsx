import {
  buildModel,
  buildPanel,
  DEFAULT_PANEL_SIM,
  DEVICE_KIND_META,
  WIRE_NET_META,
  type PanelDerived,
  type PanelModule,
  type ProjectModel,
} from '@nocturne/core'
import { useMemo, useState } from 'react'
import './sddv.css'

/**
 * Simple Dynamic Vector View (SDVV).
 *
 * Векторное представление щита для вывода на отдельный экран (монитор, ТВ, проектор):
 * белый лист как чертёж, схематичные аппараты, цветные проводники, выноски-сноски,
 * которые появляются с задержкой, и подсветка связей при наведении.
 * Компонент чистый: данные приходят моделью, изменения подхватывает realtime.
 */

const MODULE_W = 26
const MODULE_H = 82
const RAIL_GAP = 132
const PAD_X = 54
const PAD_TOP = 96
const LEGEND_W = 208

interface Geometry {
  x: number
  y: number
  w: number
  h: number
}

function moduleGeometry(module: PanelModule): Geometry {
  return {
    x: PAD_X + (module.slot - 1) * MODULE_W,
    y: PAD_TOP + module.rail * RAIL_GAP,
    w: Math.max(1, module.modules) * MODULE_W,
    h: MODULE_H,
  }
}

/** Схематичный символ аппарата: только штрихи, как на принципиальной схеме */
function DeviceSymbol({ module, width, height }: { module: PanelModule; width: number; height: number }) {
  const cx = width / 2
  const stroke = module.energized ? '#111827' : '#9aa3af'

  if (module.kind === 'rcd' || module.kind === 'rcbo') {
    return (
      <g stroke={stroke} strokeWidth={1.1} fill="none">
        <circle cx={cx} cy={height * 0.56} r={Math.min(7, width / 4)} />
        <path d={`M${cx} ${height * 0.2} v${height * 0.22}`} />
        <path d={`M${cx} ${height * 0.74} v${height * 0.16}`} />
        <path d={`M${cx - 5} ${height * 0.42} l10 6`} />
      </g>
    )
  }

  if (module.kind === 'mcb' || module.kind === 'main') {
    return (
      <g stroke={stroke} strokeWidth={1.1} fill="none">
        <path d={`M${cx} ${height * 0.16} v${height * 0.2}`} />
        <path d={`M${cx - 6} ${height * 0.36} l12 ${height * 0.22}`} />
        <path d={`M${cx} ${height * 0.58} v${height * 0.26}`} />
        <circle cx={cx} cy={height * 0.36} r={1.6} fill={stroke} stroke="none" />
        <circle cx={cx} cy={height * 0.58} r={1.6} fill={stroke} stroke="none" />
      </g>
    )
  }

  if (module.kind === 'meter') {
    return (
      <g stroke={stroke} strokeWidth={1} fill="none">
        <rect x={cx - 8} y={height * 0.3} width={16} height={height * 0.36} rx={2} />
        <text x={cx} y={height * 0.55} textAnchor="middle" fontSize={7} fill={stroke} stroke="none">
          kWh
        </text>
      </g>
    )
  }

  if (module.kind === 'spd') {
    return (
      <g stroke={stroke} strokeWidth={1.1} fill="none">
        <path d={`M${cx} ${height * 0.24} v${height * 0.2}`} />
        <path d={`M${cx - 7} ${height * 0.44} h14`} />
        <path d={`M${cx} ${height * 0.44} v${height * 0.16}`} />
        <path d={`M${cx - 6} ${height * 0.72} l6 -6 l6 6`} />
      </g>
    )
  }

  if (module.kind === 'contactor' || module.kind === 'relay' || module.kind === 'timer') {
    return (
      <g stroke={stroke} strokeWidth={1.1} fill="none">
        <rect x={cx - 7} y={height * 0.3} width={14} height={height * 0.3} rx={2} />
        <path d={`M${cx - 4} ${height * 0.38} h8`} />
        <path d={`M${cx} ${height * 0.2} v${height * 0.1}`} />
        <path d={`M${cx} ${height * 0.6} v${height * 0.22}`} />
      </g>
    )
  }

  return (
    <g stroke={stroke} strokeWidth={1.1} fill="none">
      <rect x={cx - 6} y={height * 0.34} width={12} height={height * 0.26} rx={2} />
      <path d={`M${cx} ${height * 0.18} v${height * 0.16}`} />
      <path d={`M${cx} ${height * 0.6} v${height * 0.22}`} />
    </g>
  )
}

/** Трасса проводника: от нижнего вывода к нижнему выводу через общую «дорожку» */
function wirePath(from: Geometry, to: Geometry): string {
  const ax = from.x + from.w / 2
  const ay = from.y + from.h
  const bx = to.x + to.w / 2
  const by = to.y + to.h
  if (Math.abs(ax - bx) < 1) return `M${ax} ${ay} V${by}`
  const lane = Math.max(ay, by) + 16
  return `M${ax} ${ay} V${lane} H${bx} V${by}`
}

export interface SddvCanvasProps {
  model: ProjectModel
  showCallouts?: boolean
  showWires?: boolean
}

export function SddvCanvas({ model, showCallouts = true, showWires = true }: SddvCanvasProps) {
  const panel: PanelDerived = useMemo(() => buildPanel(model, buildModel(model), DEFAULT_PANEL_SIM), [model])
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [pinnedId, setPinnedId] = useState<string | null>(null)
  const [stampDate] = useState(() => new Date().toLocaleDateString('ru-RU'))
  const focusId = pinnedId ?? hoverId
  const focus = focusId === null ? null : (panel.byId.get(focusId) ?? null)

  const geometry = new Map<string, Geometry>(panel.modules.map((module) => [module.id, moduleGeometry(module)]))
  const railRows = Math.max(panel.railRows, 1)
  const railsWidth = panel.railModules * MODULE_W
  const width = PAD_X * 2 + railsWidth + LEGEND_W
  const height = PAD_TOP + railRows * RAIL_GAP + 176

  const relatedWires = new Set<string>()
  if (focusId !== null) {
    for (const wire of panel.wires) {
      if (wire.fromDev === focusId || wire.toDev === focusId) relatedWires.add(wire.id)
    }
  }

  return (
    <svg
      className="sddv"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Векторная схема щита ${model.params.name}`}
    >
      {/* Лист: белый фон, внешняя рамка, штамп — как на чертеже */}
      <rect className="sddv-sheet" x={0} y={0} width={width} height={height} />
      <rect className="sddv-frame" x={10} y={10} width={width - 20} height={height - 20} rx={4} />

      <text className="sddv-title" x={PAD_X} y={44}>
        {model.params.name}
      </text>
      <text className="sddv-sub" x={PAD_X} y={64}>
        Принципиальная схема щита · {panel.modules.length} аппаратов · {panel.wires.length} связей · ревизия{' '}
        {model.revision}
      </text>

      {/* Корпус щита и DIN-рейки */}
      <rect
        className="sddv-enclosure"
        x={PAD_X - 20}
        y={PAD_TOP - 34}
        width={railsWidth + 40}
        height={railRows * RAIL_GAP + 26}
        rx={6}
      />
      {Array.from({ length: railRows }, (_, rail) => {
        const y = PAD_TOP + rail * RAIL_GAP + MODULE_H + 12
        return (
          <g key={`rail-${rail}`} className="sddv-rail">
            <line x1={PAD_X - 10} y1={y} x2={PAD_X + railsWidth + 10} y2={y} />
            <text x={PAD_X - 16} y={y + 4} textAnchor="end">
              DIN {rail + 1}
            </text>
          </g>
        )
      })}

      {/* Проводники: цвет по сети, подсветка связей выбранного аппарата */}
      {showWires && (
        <g className="sddv-wires">
          {panel.wires.map((wire) => {
            const from = geometry.get(wire.fromDev)
            const to = geometry.get(wire.toDev)
            if (from === undefined || to === undefined) return null
            const active = focusId !== null && relatedWires.has(wire.id)
            const dim = focusId !== null && !active
            return (
              <path
                key={wire.id}
                className={`sddv-wire${active ? ' is-active' : ''}${dim ? ' is-dim' : ''}${
                  wire.energized ? '' : ' is-cold'
                }`}
                d={wirePath(from, to)}
                stroke={WIRE_NET_META[wire.color].color}
                strokeWidth={Math.min(2.6, 1 + wire.sectionMm2 / 4)}
              />
            )
          })}
        </g>
      )}

      {/* Аппараты: схематичные символы и выноски-обозначения с анимацией появления */}
      <g className="sddv-modules">
        {panel.modules.map((module, index) => {
          const box = geometry.get(module.id)
          if (box === undefined) return null
          const meta = DEVICE_KIND_META[module.kind]
          const active = focusId === module.id
          return (
            <g
              key={module.id}
              className={`sddv-module${active ? ' is-active' : ''}`}
              onMouseEnter={() => setHoverId(module.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => setPinnedId((current) => (current === module.id ? null : module.id))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setPinnedId(module.id)
              }}
              role="button"
              tabIndex={0}
              aria-label={`${module.tag} · ${module.name}`}
            >
              <rect
                className="sddv-module__body"
                x={box.x + 1}
                y={box.y}
                width={box.w - 2}
                height={box.h}
                rx={3}
                fill={meta.color}
              />
              <DeviceSymbol module={module} width={box.w} height={box.h} />
              {module.state === 'tripped' && (
                <path className="sddv-trip" d={`M${box.x + box.w / 2 - 4} ${box.y + box.h * 0.5} l8 8 m0 -8 l-8 8`} />
              )}

              {showCallouts && (
                <g className="sddv-callout" style={{ animationDelay: `${Math.min(index * 45, 1400)}ms` }}>
                  <path className="sddv-callout__leader" d={`M${box.x + box.w / 2} ${box.y - 2} V${box.y - 10}`} />
                  <text
                    className="sddv-callout__label"
                    transform={`translate(${box.x + box.w / 2 - 3} ${box.y - 13}) rotate(-90)`}
                  >
                    {module.tag}
                  </text>
                </g>
              )}
            </g>
          )
        })}
      </g>

      {/* Легенда проводников и карточка выбранного аппарата */}
      <g className="sddv-legend" transform={`translate(${PAD_X - 20 + railsWidth + 36} ${PAD_TOP - 34})`}>
        <text className="sddv-legend__title" x={0} y={0}>
          Проводники
        </text>
        {(['L1', 'L2', 'L3', 'N', 'PE', 'BUS', 'CTRL'] as const).map((net, index) => (
          <g key={net} transform={`translate(0 ${18 + index * 18})`}>
            <line x1={0} y1={0} x2={22} y2={0} stroke={WIRE_NET_META[net].color} strokeWidth={2.4} />
            <text className="sddv-legend__item" x={30} y={3.5}>
              {net} · {WIRE_NET_META[net].name}
            </text>
          </g>
        ))}

        <text className="sddv-legend__title" x={0} y={172}>
          Щит
        </text>
        <text className="sddv-legend__item" x={0} y={190} style={{ fontSize: 11, letterSpacing: '.06em' }}>
          {`ввод ${panel.inputCurrentA} А · автомат ${panel.mainBreakerA} А`}
        </text>
        <text className="sddv-legend__item" x={0} y={206} style={{ fontSize: 11, letterSpacing: '.06em' }}>
          {`${panel.usedModules} / ${panel.enclosureModules} модулей`}
        </text>
        <text className="sddv-legend__item" x={0} y={222} style={{ fontSize: 11, letterSpacing: '.06em' }}>
          {`кабель ${panel.cableTotalM} м · ${panel.checks.length} проверок`}
        </text>

        {focus !== null && (
          <g className="sddv-focus-card">
            <rect x={0} y={238} width={LEGEND_W - 30} height={104} rx={6} />
            <text className="sddv-focus-card__tag" x={10} y={260}>
              {focus.tag}
            </text>
            <text className="sddv-focus-card__name" x={10} y={278}>
              {focus.name.length > 28 ? `${focus.name.slice(0, 28)}…` : focus.name}
            </text>
            <text className="sddv-focus-card__row" x={10} y={296}>
              {`${focus.rating} · ${focus.poles}`}
            </text>
            <text className="sddv-focus-card__row" x={10} y={312}>
              {`${focus.ka !== undefined ? `${focus.ka} кА` : '—'} · ${focus.modules}M`}
            </text>
            <text className="sddv-focus-card__row" x={10} y={328}>
              {focus.state === 'tripped' ? 'аварийное отключение' : focus.state === 'off' ? 'отключён' : 'включён'}
            </text>
          </g>
        )}
      </g>

      {/* Штамп: место листа в проектной документации */}
      <g className="sddv-stamp" transform={`translate(${width - 316} ${height - 92})`}>
        <rect x={0} y={0} width={296} height={72} rx={4} />
        <text className="sddv-stamp__row" x={10} y={20}>
          {`SDVV · лист 1 · ${model.params.objectType}`}
        </text>
        <text className="sddv-stamp__row" x={10} y={38}>
          {`${model.params.phases === 3 ? '3 фазы' : '1 фаза'} · ${model.params.earth} · ${model.params.ip}`}
        </text>
        <text className="sddv-stamp__row" x={10} y={56}>
          {`${stampDate} · ревизия ${model.revision}`}
        </text>
      </g>
    </svg>
  )
}

