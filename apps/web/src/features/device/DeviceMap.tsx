import { DEVICE_KIND_META, type PanelDerived } from '@nocturne/core'

export interface DeviceMapProps {
  panel: PanelDerived
  /** Аппарат-цель (подсвечен пульсирующим маркером «вы здесь») */
  targetId: string
  /** Путь прозвонки: аппараты, через которые идёт связь */
  tracePath?: readonly string[]
  /** Клик по аппарату (для прозвонки) */
  onPick?: (id: string) => void
}

const MOD_W = 13
const MOD_H = 30
const RAIL_GAP = 46
const PAD_X = 14
const PAD_Y = 18

/**
 * Компактная карта щита для мобильного паспорта: рейки, аппараты, маркер «вы здесь»
 * и анимированный путь прозвонки. Позволяет прямо с телефона увидеть место аппарата
 * и проверить связь с соседом по скану.
 */
export function DeviceMap({ panel, targetId, tracePath, onPick }: DeviceMapProps) {
  const railModules = Math.max(panel.railModules, ...panel.rails.map((rail) => rail.length))
  const railCount = Math.max(panel.rails.length, ...panel.modules.map((module) => module.rail + 1), 1)
  const width = PAD_X * 2 + railModules * MOD_W
  const height = PAD_Y * 2 + railCount * RAIL_GAP
  const pathSet = new Set(tracePath ?? [])
  const targetTag = panel.byId.get(targetId)?.tag ?? ''

  const positions = new Map<string, { x: number; y: number; w: number }>()
  const ordered = [...panel.modules].sort((a, b) => a.rail - b.rail || a.slot - b.slot)
  for (const module of ordered) {
    positions.set(module.id, {
      x: PAD_X + (module.slot - 1) * MOD_W,
      y: PAD_Y + module.rail * RAIL_GAP + 8,
      w: Math.max(1, module.modules) * MOD_W - 2,
    })
  }

  const pathPoints = (tracePath ?? [])
    .map((id) => {
      const box = positions.get(id)
      return box === undefined ? null : { x: box.x + box.w / 2, y: box.y + MOD_H / 2 }
    })
    .filter((point): point is { x: number; y: number } => point !== null)

  return (
    <div className="devmap">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Карта щита">
        {Array.from({ length: railCount }, (_, rail) => (
          <g key={`rail-${rail}`}>
            <rect
              x={PAD_X - 6}
              y={PAD_Y + rail * RAIL_GAP}
              width={railModules * MOD_W + 12}
              height={RAIL_GAP - 14}
              rx={4}
              fill="#e9edf1"
              stroke="#cfd6dd"
            />
            <text x={4} y={PAD_Y + rail * RAIL_GAP + 16} fontSize={8} fill="#8a949d" fontFamily="'SFMono-Regular', monospace">
              {rail + 1}
            </text>
          </g>
        ))}

        {pathPoints.length > 1 && (
          <polyline
            className="devmap__trace"
            points={pathPoints.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none"
          />
        )}

        {ordered.map((module) => {
          const box = positions.get(module.id)
          if (box === undefined) return null
          const meta = DEVICE_KIND_META[module.kind]
          const isTarget = module.id === targetId
          const onPath = pathSet.has(module.id)
          return (
            <g
              key={module.id}
              className={`devmap__node${isTarget ? ' is-target' : ''}${onPath ? ' is-path' : ''}`}
              onClick={onPick ? () => onPick(module.id) : undefined}
              style={{ cursor: onPick ? 'pointer' : 'default' }}
            >
              <rect x={box.x} y={box.y} width={box.w} height={MOD_H} rx={2} fill="#232a31" stroke="#3e4752" strokeWidth={0.8} />
              <rect x={box.x + 1} y={box.y + 1} width={Math.max(0, box.w - 2)} height={3} rx={1} fill={meta.color} />
              {box.w >= 18 && (
                <text x={box.x + box.w / 2} y={box.y + 20} fontSize={6.5} textAnchor="middle" fill="#dbe2e8" fontFamily="'SFMono-Regular', monospace">
                  {module.tag}
                </text>
              )}
              {isTarget && <circle className="devmap__here" cx={box.x + box.w / 2} cy={box.y - 6} r={4} />}
            </g>
          )
        })}
      </svg>
      <p className="devmap__caption">
        {targetTag} на DIN {panel.byId.get(targetId)?.rail !== undefined ? (panel.byId.get(targetId)?.rail ?? 0) + 1 : '—'} ·
        нажмите аппарат, чтобы проверить связь
      </p>
    </div>
  )
}
