import type { PanelDerived, PanelWire, StickerTemplate } from '@nocturne/core'
import { DEVICE_KIND_META, WIRE_NET_META } from '@nocturne/core'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { StickerSvgContent } from './StickerSvg'
import { MOD_H, MOD_W, PAD_X, PAD_Y, RAIL_GAP_Y } from './panelGeometry'

export type PanelTool = 'select' | 'wire' | 'unwire'
export type PanelViewMode = '2d' | 'iso'
export type WireFilter = 'all' | 'power' | 'out' | 'bus'

export interface PanelViewportProps {
  panel: PanelDerived
  viewMode: PanelViewMode
  tool: PanelTool
  showWires: boolean
  showFlow: boolean
  showCover: boolean
  wireFilter: WireFilter
  selectedId: string | null
  selectedStickerId: string | null
  /** Провода для принудительной подсветки (прозвонка связей) */
  highlightWireIds?: ReadonlySet<string>
  energyKwh: number
  timerActive: boolean
  contactorClosed: boolean
  voltageV: number
  installingIds: Set<string>
  dismantlingIds: Set<string>
  dismantlingWireIds: Set<string>
  assemblyStep: number | null
  wireAnimProgress: number | null
  onSelectModule: (id: string | null) => void
  onSelectSticker: (id: string | null) => void
  onMoveSticker: (id: string, x: number, y: number) => void
  onDropSticker: (template: StickerTemplate, x: number, y: number) => void
  onDeleteSticker: (id: string) => void
  onToggleLever: (id: string) => void
  onTestRcd: (id: string) => void
  onResetTrip: (id: string) => void
  onDropPalette: (key: string, railIdx: number) => void
  onConnectWire: (fromDev: string, fromPin: string, toDev: string, toPin: string) => void
  onDismantleWire: (wire: PanelWire) => void
  onDismantleModule: (id: string) => void
}

interface Point3D {
  x: number
  y: number
  z: number
}

interface PinTarget {
  devId: string
  pinId: string
  label: string
}

const MIN_ZOOM = 0.45
const MAX_ZOOM = 3
const FOCUS_ZOOM = 1.7
const STICKER_W = 60
const STICKER_H = 30

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +value.toFixed(3)))
}

export function PanelViewport(props: PanelViewportProps) {
  const {
    panel,
    viewMode,
    tool,
    showWires,
    showFlow,
    showCover,
    wireFilter,
    selectedId,
    selectedStickerId,
    timerActive,
    contactorClosed,
    voltageV,
    installingIds,
    dismantlingIds,
    dismantlingWireIds,
    assemblyStep,
    wireAnimProgress,
  } = props

  const svgRef = useRef<SVGSVGElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pendingScroll = useRef<{ left: number; top: number } | null>(null)
  const focusRef = useRef<(id: string) => void>(() => {})
  const stickerCtx = useRef<{ zoom: number; stickers: PanelDerived['stickers'] }>({ zoom: 1, stickers: [] })
  const [pendingPin, setPendingPin] = useState<PinTarget | null>(null)
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null)
  const [dragRail, setDragRail] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)
  const [followSelection, setFollowSelection] = useState(true)
  const [dragSticker, setDragSticker] = useState<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null)

  const showIso = viewMode === 'iso'
  const railCapacity = panel.railModules
  const cabWorldW = Math.max(railCapacity * MOD_W + PAD_X * 2, 620)
  const cabWorldH = Math.max(panel.rails.length * RAIL_GAP_Y + PAD_Y * 2 + 48, 380)

  const project = useMemo(() => {
    if (!showIso) return (x: number, y: number) => ({ x, y })
    return (x: number, y: number, z = 0) => ({
      x: 84 + x * 0.92 - z * 0.54,
      y: 24 + x * 0.19 + y * 0.95 + z * 0.28,
    })
  }, [showIso])

  const ptsStr = (points: Point3D[]): string =>
    points
      .map((point) => {
        const projected = project(point.x, point.y, point.z)
        return `${projected.x.toFixed(1)},${projected.y.toFixed(1)}`
      })
      .join(' ')

  const cursor: CSSProperties = {
    cursor: tool === 'unwire' ? 'not-allowed' : tool === 'wire' ? 'crosshair' : 'pointer',
  }

  const layout = useMemo(() => {
    const mods: { module: PanelDerived['modules'][number]; x: number; y: number; w: number; h: number; index: number }[] = []
    const pinMap = new Map<string, Point3D>()
    let index = 0

    panel.rails.forEach((rail, railIdx) => {
      let pos = PAD_X
      const y = PAD_Y + railIdx * RAIL_GAP_Y
      rail.forEach((id) => {
        const module = panel.byId.get(id)
        if (!module) return
        const w = module.modules * MOD_W - 3
        mods.push({ module, x: pos, y, w, h: MOD_H, index: index++ })
        const pins = Math.max(1, Math.min(4, module.modules))
        for (let p = 0; p < pins; p += 1) {
          const px = pos + ((p + 0.5) / pins) * w
          pinMap.set(`${id}:t${p}`, { x: px, y: y + 4, z: 22 })
          pinMap.set(`${id}:b${p}`, { x: px, y: y + MOD_H - 4, z: 22 })
        }
        pos += module.modules * MOD_W
      })
    })

    const busY = cabWorldH - 46
    const busNStartX = PAD_X + 24
    const busPEStartX = PAD_X + cabWorldW * 0.48
    for (let i = 0; i < 16; i += 1) {
      pinMap.set(`busN:n${i}`, { x: busNStartX + i * 16, y: busY, z: 16 })
      pinMap.set(`busPE:pe${i}`, { x: busPEStartX + i * 16, y: busY, z: 16 })
    }
    return { mods, pinMap, busY, busNStartX, busPEStartX }
  }, [panel, cabWorldW, cabWorldH])

  const hotSet = useMemo(() => {
    if (!selectedId) return null
    const module = panel.byId.get(selectedId)
    if (!module) return null
    const set = new Set<string>(['feed', module.id])
    module.children.forEach((child) => set.add(child))
    if (module.parentId) {
      set.add(module.parentId)
      panel.byId.get(module.parentId)?.children.forEach((sibling) => set.add(sibling))
    }
    return set
  }, [selectedId, panel])

  const renderedWires = useMemo(() => {
    if (!showWires) return []
    const filtered = wireFilter === 'all' ? panel.wires : panel.wires.filter((wire) => wire.type === wireFilter)
    return filtered
      .map((wire, index) => {
        let from = layout.pinMap.get(`${wire.fromDev}:${wire.fromPin}`)
        let to = layout.pinMap.get(`${wire.toDev}:${wire.toPin}`)

        if (wire.toDev === 'out') {
          const pin = layout.pinMap.get(`${wire.fromDev}:b0`)
          if (wire.fromDev === 'busPE') {
            from = { x: layout.busPEStartX + (index % 10) * 16, y: layout.busY, z: 16 }
            to = { x: layout.busPEStartX + (index % 10) * 16, y: cabWorldH + 14, z: 8 }
          } else if (pin) {
            from = pin
            to = { x: pin.x - 10 + (index % 3) * 8, y: cabWorldH + 14, z: 8 }
          }
        } else if (wire.toDev === 'busN') {
          const pin = layout.pinMap.get(`${wire.fromDev}:b1`) ?? layout.pinMap.get(`${wire.fromDev}:b0`)
          if (pin) {
            from = pin
            to = { x: layout.busNStartX + ((index * 3) % 12) * 16, y: layout.busY, z: 16 }
          }
        }
        if (!from || !to) return null

        const zLayer =
          wire.color === 'N' ? 24 : wire.color === 'PE' ? 14 : wire.color === 'BUS' ? 32 : wire.color === 'CTRL' ? 36 : 28 + (index % 3) * 2
        const lane = 14 + (index % 5) * 5
        const points: Point3D[] = []

        if (Math.abs(from.y - to.y) < 25) {
          const mid = from.y + (wire.fromPin.startsWith('b') ? lane : -lane)
          points.push(from, { ...from, z: zLayer }, { x: from.x, y: mid, z: zLayer }, { x: to.x, y: mid, z: zLayer }, { ...to, z: zLayer }, to)
        } else {
          const duct = from.x < cabWorldW / 2 ? 32 + (index % 4) * 5 : cabWorldW - 32 - (index % 4) * 5
          const outY = from.y + (wire.fromPin.startsWith('b') ? 14 : -14)
          const inY = to.y + (wire.toPin.startsWith('t') ? -14 : 14)
          points.push(
            from,
            { ...from, z: zLayer },
            { x: from.x, y: outY, z: zLayer },
            { x: duct, y: outY, z: zLayer },
            { x: duct, y: inY, z: zLayer },
            { x: to.x, y: inY, z: zLayer },
            { ...to, z: zLayer },
            to,
          )
        }

        const projected = points.map((point) => project(point.x, point.y, point.z))
        const d = projected.map((point, i) => `${i === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
        return { wire, index, d, start: projected[0], end: projected[projected.length - 1] }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
  }, [showWires, wireFilter, panel.wires, layout, cabWorldW, cabWorldH, project])

  const svgW = showIso ? cabWorldW + 170 : cabWorldW + 40
  const svgH = showIso ? cabWorldH + 175 : cabWorldH + 54


  function handlePinClick(devId: string, pinId: string, label: string, event: React.MouseEvent) {
    event.stopPropagation()
    if (tool !== 'wire') return
    if (!pendingPin) {
      setPendingPin({ devId, pinId, label })
      return
    }
    if (pendingPin.devId === devId && pendingPin.pinId === pinId) {
      setPendingPin(null)
      return
    }
    props.onConnectWire(pendingPin.devId, pendingPin.pinId, devId, pinId)
    setPendingPin(null)
  }

  function handleRailDrop(event: React.DragEvent, railIdx: number) {
    event.preventDefault()
    setDragRail(null)
    const paletteKey = event.dataTransfer.getData('application/x-palette')
    if (paletteKey) props.onDropPalette(paletteKey, railIdx)
  }

  function renderModule(item: (typeof layout.mods)[number]) {
    const { module, x, y, w, h, index } = item
    if (assemblyStep !== null && index >= assemblyStep) return null

    const meta = DEVICE_KIND_META[module.kind]
    const isOn = module.state === 'on'
    const isTrip = module.state === 'tripped'
    const isSelected = selectedId === module.id
    const isFaded = hotSet !== null && !hotSet.has(module.id)
    const zBody = showIso ? 24 : 0
    const zNose = showIso ? 42 : 0
    const noseY1 = y + 22
    const noseY2 = y + h - 22
    const front = project(x, y, zBody)
    const nose = project(x, noseY1, zNose)
    const bodyTransform = showIso
      ? `matrix(0.92, 0.19, 0, 0.95, ${front.x.toFixed(1)}, ${front.y.toFixed(1)})`
      : `translate(${x}, ${y})`
    const noseTransform = showIso
      ? `matrix(0.92, 0.19, 0, 0.95, ${nose.x.toFixed(1)}, ${nose.y.toFixed(1)})`
      : `translate(${x}, ${noseY1})`
    const pins = Math.max(1, Math.min(4, module.modules))
    const classes = [
      'cad-module',
      installingIds.has(module.id) ? 'cad-module--installing' : '',
      dismantlingIds.has(module.id) ? 'cad-module--dismantling' : '',
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <g
        key={module.id}
        className={classes}
        style={cursor}
        opacity={isFaded ? 0.3 : 1}
        onClick={(event) => {
          event.stopPropagation()
          if (tool === 'wire') return
          props.onSelectModule(isSelected ? null : module.id)
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
          if (module.kind !== 'blank') props.onToggleLever(module.id)
        }}
      >
        {showIso && (
          <polygon
            points={ptsStr([
              { x, y, z: 0 },
              { x: x + w, y, z: 0 },
              { x: x + w, y, z: zBody },
              { x, y, z: zBody },
            ])}
            fill="#353d47"
            stroke="#191d23"
            strokeWidth={0.8}
          />
        )}

        <g transform={bodyTransform}>
          <rect
            x={0}
            y={0}
            width={w}
            height={h}
            rx={3}
            fill={module.kind === 'blank' ? '#20252b' : '#262c33'}
            stroke={isSelected ? '#FF6B2C' : isTrip ? '#FF5A46' : '#3e4752'}
            strokeWidth={isSelected || isTrip ? 1.8 : 1}
          />
          <rect x={1} y={1} width={Math.max(0, w - 2)} height={3.5} rx={1.5} fill={meta.color} />
          {module.kind !== 'blank' &&
            Array.from({ length: pins }).map((_, p) => {
              const px = ((p + 0.5) / pins) * w
              const topActive = pendingPin?.devId === module.id && pendingPin.pinId === `t${p}`
              const bottomActive = pendingPin?.devId === module.id && pendingPin.pinId === `b${p}`
              return (
                <g key={`pin-${p}`}>
                  <circle
                    cx={px}
                    cy={11}
                    r={tool === 'wire' ? 5 : 3.8}
                    fill="#111418"
                    stroke={topActive ? '#FF6B2C' : '#555f6b'}
                    strokeWidth={topActive ? 2 : 1}
                    onClick={(event) => handlePinClick(module.id, `t${p}`, `${module.tag} верх #${p + 1}`, event)}
                  />
                  <circle
                    cx={px}
                    cy={h - 11}
                    r={tool === 'wire' ? 5 : 3.8}
                    fill="#111418"
                    stroke={bottomActive ? '#FF6B2C' : '#555f6b'}
                    strokeWidth={bottomActive ? 2 : 1}
                    onClick={(event) => handlePinClick(module.id, `b${p}`, `${module.tag} низ #${p + 1}`, event)}
                  />
                  {zoom >= 1.6 && (
                    <g fill="#7a8490" fontFamily="JetBrains Mono, monospace" fontWeight={700} textAnchor="middle">
                      <text x={px} y={7} fontSize={5.4}>{p * 2 + 1}</text>
                      <text x={px} y={h - 2} fontSize={5.4}>{p * 2 + 2}</text>
                    </g>
                  )}
                </g>
              )
            })}
        </g>


        <g transform={noseTransform}>
          <rect
            x={0}
            y={0}
            width={w}
            height={noseY2 - noseY1}
            rx={2}
            fill={module.kind === 'blank' ? '#252b33' : '#2f3741'}
            stroke={isSelected ? '#FF6B2C' : '#454f5b'}
            strokeWidth={isSelected ? 1.4 : 0.8}
          />
          <text x={w / 2} y={10} textAnchor="middle" fill="#edf0f3" fontSize={w < 30 ? 7.4 : 8.6} fontWeight={700} fontFamily="JetBrains Mono, monospace">
            {module.tag}
          </text>

          {module.kind !== 'blank' && module.kind !== 'lamp' && (
            <circle
              cx={5}
              cy={7}
              r={2.4}
              fill={isTrip ? '#FF5A46' : module.energized ? '#4FBF8B' : '#3c444d'}
              className={isTrip ? 'cad-led-blink' : undefined}
            />
          )}

          {module.kind === 'relay' && (
            <text x={w / 2} y={27} textAnchor="middle" fill={module.energized ? '#48D1CC' : '#4a525c'} fontSize={9} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              {module.energized ? `${Math.round(voltageV)}V` : 'OFF'}
            </text>
          )}

          {module.kind === 'meter' && (
            <text x={w - 6} y={27} textAnchor="end" fill={module.energized ? '#6DF2A8' : '#3a5344'} fontSize={7.5} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              {module.energized ? `${module.activeLoadKw.toFixed(1)}kW` : '0.0kW'}
            </text>
          )}

          {module.kind === 'lamp' && (
            <g>
              {(['L1', 'L2', 'L3'] as const).map((phase, phaseIdx) => (
                <circle
                  key={phase}
                  cx={w / 2}
                  cy={16 + phaseIdx * 10}
                  r={3.5}
                  fill={panel.phaseLive[phase] ? (phaseIdx === 0 ? '#FF5A46' : phaseIdx === 1 ? '#FFB020' : '#E2E8F0') : '#1b2026'}
                  stroke="#47505b"
                  strokeWidth={0.8}
                />
              ))}
            </g>
          )}

          {module.kind === 'timer' && (
            <text x={w / 2} y={25} textAnchor="middle" fill={module.energized && timerActive ? '#8EA8FF' : '#55606e'} fontSize={7} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              {module.energized ? (timerActive ? 'ON' : '0') : '---'}
            </text>
          )}

          {module.kind === 'contactor' && (
            <rect x={5} y={18} width={Math.max(0, w - 10)} height={9} rx={1} fill={module.energized && contactorClosed ? '#FF6B2C' : '#313842'} />
          )}

          {module.kind === 'spd' && (
            <g>
              {Array.from({ length: Math.min(4, module.modules) }).map((_, cartridge) => (
                <rect
                  key={cartridge}
                  x={((cartridge + 0.5) / Math.min(4, module.modules)) * w - 4}
                  y={18}
                  width={8}
                  height={9}
                  rx={1.5}
                  fill="#4FBF8B"
                  stroke="#111418"
                  strokeWidth={0.7}
                />
              ))}
            </g>
          )}

          {module.testable && (
            <g
              onClick={(event) => {
                event.stopPropagation()
                props.onTestRcd(module.id)
              }}
            >
              <rect x={Math.max(0, w - 13)} y={4} width={10} height={8} rx={1.5} fill="#FFB020" stroke="#14171c" strokeWidth={0.6} />
              <text x={Math.max(5, w - 8)} y={10.2} textAnchor="middle" fill="#111418" fontSize={6.4} fontWeight={800}>
                T
              </text>
            </g>
          )}

          <text x={w / 2} y={noseY2 - noseY1 - 4} textAnchor="middle" fill="#9ba4ae" fontSize={w < 30 ? 6.4 : 7.2} fontFamily="JetBrains Mono, monospace">
            {module.rating.slice(0, 9)}
          </text>
        </g>

        {['main', 'mcb', 'rcd', 'rcbo', 'switch'].includes(module.kind) && (
          <g
            transform={noseTransform}
            onClick={(event) => {
              event.stopPropagation()
              if (isTrip) props.onResetTrip(module.id)
              else props.onToggleLever(module.id)
            }}
          >
            <rect
              x={4}
              y={isOn ? 15 : 27}
              width={Math.max(0, w - 8)}
              height={9}
              rx={2}
              fill={isTrip ? '#FF5A46' : isOn ? meta.color : '#46505c'}
              stroke="#111418"
              strokeWidth={0.8}
            />
            <text x={w / 2} y={isOn ? 21.5 : 33.5} textAnchor="middle" fill="#111418" fontSize={6.2} fontWeight={800}>
              {isTrip ? 'TRIP' : isOn ? 'ON' : 'OFF'}
            </text>
          </g>
        )}

        {isSelected && (
          <g
            transform={`translate(${project(x + w, noseY2, zNose).x + 8}, ${project(x + w, noseY2, zNose).y - 4})`}
            onClick={(event) => {
              event.stopPropagation()
              props.onDismantleModule(module.id)
            }}
          >
            <circle cx={0} cy={0} r={8} fill="#251718" stroke="#FF5A46" strokeWidth={1.2} />
            <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#FF5A46" strokeWidth={1.6} strokeLinecap="round" />
          </g>
        )}
      </g>
    )
  }


  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    const raw = event.dataTransfer.getData('application/x-sticker')
    if (!raw || !svgRef.current) return
    event.preventDefault()
    try {
      const template = JSON.parse(raw) as StickerTemplate
      const rect = svgRef.current.getBoundingClientRect()
      const sx = (event.clientX - rect.left) / zoom
      const sy = (event.clientY - rect.top) / zoom
      const z = showCover ? 52.5 : 43
      const wx = showIso ? (sx - 84 + z * 0.54) / 0.92 : sx
      const wy = showIso ? (sy - 24 - wx * 0.19 - z * 0.28) / 0.95 : sy
      props.onDropSticker(
        template,
        Math.max(6, Math.min(cabWorldW - 90, Math.round(wx - 45))),
        Math.max(4, Math.min(cabWorldH - 34, Math.round(wy - 14))),
      )
    } catch {
      /* некорректный drag-payload игнорируем */
    }
  }

  function handleCanvasPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragSticker || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const dxSvg = (event.clientX - rect.left) / zoom - dragSticker.sx
    const dySvg = (event.clientY - rect.top) / zoom - dragSticker.sy
    const dxWorld = showIso ? dxSvg / 0.92 : dxSvg
    const dyWorld = showIso ? (dySvg - dxWorld * 0.19) / 0.95 : dySvg
    props.onMoveSticker(
      dragSticker.id,
      Math.max(4, Math.min(cabWorldW - 60, Math.round(dragSticker.ox + dxWorld))),
      Math.max(4, Math.min(cabWorldH - 32, Math.round(dragSticker.oy + dyWorld))),
    )
  }

  // Камера: применение отложенного скролла после перерисовки под новый масштаб
  useLayoutEffect(() => {
    const node = scrollRef.current
    const pending = pendingScroll.current
    if (node !== null && pending !== null) {
      node.scrollLeft = pending.left
      node.scrollTop = pending.top
      pendingScroll.current = null
    }
  }, [zoom])

  // Ctrl/⌘ + колесо — зум к курсору; обычное колесо прокручивает холст
  useEffect(() => {
    const node = scrollRef.current
    if (node === null) return
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      event.preventDefault()
      const next = clampZoom(zoom + (event.deltaY < 0 ? 1 : -1) * 0.12)
      if (next === zoom) return
      const rect = node.getBoundingClientRect()
      const ratio = next / zoom
      pendingScroll.current = {
        left: (event.clientX - rect.left + node.scrollLeft) * ratio - (event.clientX - rect.left),
        top: (event.clientY - rect.top + node.scrollTop) * ratio - (event.clientY - rect.top),
      }
      setZoom(next)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [zoom])

  /** Зум на аппарат с центрированием в видимой области */
  function focusModule(id: string, targetZoom = zoom) {
    const item = layout.mods.find((mod) => mod.module.id === id)
    const node = scrollRef.current
    const svg = svgRef.current
    if (item === undefined || node === null || svg === null) return
    const next = clampZoom(Math.max(targetZoom, FOCUS_ZOOM))
    const svgRect = svg.getBoundingClientRect()
    const scrollRect = node.getBoundingClientRect()
    const target = {
      left: svgRect.left - scrollRect.left + node.scrollLeft + (item.x + item.w / 2) * next - node.clientWidth / 2,
      top: svgRect.top - scrollRect.top + node.scrollTop + (item.y + item.h / 2) * next - node.clientHeight / 2,
    }
    if (next === zoom) node.scrollTo({ left: target.left, top: target.top, behavior: 'smooth' })
    else {
      pendingScroll.current = target
      setZoom(next)
    }
  }

  function fitView() {
    const node = scrollRef.current
    if (node === null) return
    pendingScroll.current = { left: 0, top: 0 }
    setZoom(clampZoom(Math.min((node.clientWidth - 28) / svgW, (node.clientHeight - 28) / svgH, 1)))
  }

  useEffect(() => {
    focusRef.current = focusModule
  })

  useEffect(() => {
    stickerCtx.current = { zoom, stickers: panel.stickers }
  })

  // Выбор стикера (в т.ч. сразу после добавления) — прокручиваем его в видимую область
  useEffect(() => {
    if (selectedStickerId === null) return
    const node = scrollRef.current
    const svg = svgRef.current
    if (node === null || svg === null) return
    const { zoom: currentZoom, stickers } = stickerCtx.current
    const sticker = stickers.find((item) => item.id === selectedStickerId)
    if (sticker === undefined) return
    const svgRect = svg.getBoundingClientRect()
    const scrollRect = node.getBoundingClientRect()
    const originX = svgRect.left - scrollRect.left + node.scrollLeft
    const originY = svgRect.top - scrollRect.top + node.scrollTop
    node.scrollTo({
      left: originX + sticker.x * currentZoom - node.clientWidth / 2,
      top: originY + sticker.y * currentZoom - node.clientHeight / 2,
      behavior: 'smooth',
    })
  }, [selectedStickerId])

  useEffect(() => {
    if (!followSelection || selectedId === null) return
    const id = selectedId
    queueMicrotask(() => focusRef.current(id))
  }, [selectedId, followSelection])

  return (
    <div className="cad-stage">
      <div className="cad-stage-bar">
        <span>
          <b>{showIso ? 'Half-3D изометрия' : '2D орто-план'}</b> · {panel.enclosureModules} мод. · DIN {panel.railModules}
        </span>
        <div className="acts">
          {pendingPin && <span className="hint">Соединение от {pendingPin.label} → выберите вторую клемму</span>}
          <button type="button" className="chip" onClick={() => setZoom((z) => clampZoom(z - 0.15))} aria-label="Уменьшить">
            −
          </button>
          <span className="mono sm">{Math.round(zoom * 100)}%</span>
          <button type="button" className="chip" onClick={() => setZoom((z) => clampZoom(z + 0.15))} aria-label="Увеличить">
            +
          </button>
          <button type="button" className="chip" onClick={fitView}>
            Вписать
          </button>
          <button type="button" className="chip" onClick={() => setZoom(1)}>
            1:1
          </button>
          <button
            type="button"
            className={`chip${followSelection ? ' on' : ''}`}
            aria-pressed={followSelection}
            title="Зум и центрирование при выборе аппарата"
            onClick={() => setFollowSelection((value) => !value)}
          >
            Следить
          </button>
        </div>
      </div>

      <div
        className="cad-scroll"
        ref={scrollRef}
        onClick={() => {
          setPendingPin(null)
          props.onSelectModule(null)
          props.onSelectSticker(null)
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('application/x-sticker')) event.preventDefault()
        }}
        onDrop={handleCanvasDrop}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={() => setDragSticker(null)}
      >
        <svg ref={svgRef} className="cad-svg" width={svgW * zoom} height={svgH * zoom} viewBox={`0 0 ${svgW} ${svgH}`}>
          <defs>
            <linearGradient id="cadBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1b2026" />
              <stop offset="100%" stopColor="#12161b" />
            </linearGradient>
            <linearGradient id="cadDin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5c6672" />
              <stop offset="50%" stopColor="#3b434d" />
              <stop offset="100%" stopColor="#262c33" />
            </linearGradient>
            <filter id="cadWireGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>


          {showIso && (
            <g>
              <polygon
                points={ptsStr([{ x: 0, y: 0, z: 0 }, { x: 0, y: cabWorldH, z: 0 }, { x: 0, y: cabWorldH, z: 54 }, { x: 0, y: 0, z: 54 }])}
                fill="#15191e"
                stroke="#2b323b"
                strokeWidth={1.2}
              />
              <polygon
                points={ptsStr([{ x: 0, y: 0, z: 0 }, { x: cabWorldW, y: 0, z: 0 }, { x: cabWorldW, y: 0, z: 54 }, { x: 0, y: 0, z: 54 }])}
                fill="#232931"
                stroke="#313944"
                strokeWidth={1.2}
              />
              <polygon
                points={ptsStr([
                  { x: cabWorldW, y: 0, z: 0 },
                  { x: cabWorldW, y: cabWorldH, z: 0 },
                  { x: cabWorldW, y: cabWorldH, z: 54 },
                  { x: cabWorldW, y: 0, z: 54 },
                ])}
                fill="#181c22"
                stroke="#2d3540"
                strokeWidth={1.2}
              />
            </g>
          )}

          <polygon
            points={ptsStr([
              { x: 0, y: 0, z: 0 },
              { x: cabWorldW, y: 0, z: 0 },
              { x: cabWorldW, y: cabWorldH, z: 0 },
              { x: 0, y: cabWorldH, z: 0 },
            ])}
            fill="url(#cadBack)"
            stroke="#323a45"
            strokeWidth={1.4}
          />

          {panel.rails.map((_, railIdx) => {
            const ry = PAD_Y + railIdx * RAIL_GAP_Y + 26
            const rLen = railCapacity * MOD_W + 16
            const isOver = dragRail === railIdx
            const label = project(PAD_X - 6, ry - 34, 2)
            return (
              <g
                key={`rail-${railIdx}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragRail(railIdx)
                }}
                onDragLeave={() => setDragRail(null)}
                onDrop={(event) => handleRailDrop(event, railIdx)}
              >
                <polygon
                  points={ptsStr([
                    { x: PAD_X - 10, y: ry - 32, z: 0 },
                    { x: PAD_X + rLen, y: ry - 32, z: 0 },
                    { x: PAD_X + rLen, y: ry + 72, z: 0 },
                    { x: PAD_X - 10, y: ry + 72, z: 0 },
                  ])}
                  fill={isOver ? 'rgba(255,107,44,0.08)' : 'transparent'}
                  stroke={isOver ? '#FF6B2C' : 'none'}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
                <polygon
                  points={ptsStr([
                    { x: PAD_X - 12, y: ry, z: 1 },
                    { x: PAD_X + rLen, y: ry, z: 1 },
                    { x: PAD_X + rLen, y: ry + 38, z: 1 },
                    { x: PAD_X - 12, y: ry + 38, z: 1 },
                  ])}
                  fill="url(#cadDin)"
                  stroke="#5b6572"
                  strokeWidth={0.9}
                />
                <text x={label.x} y={label.y} fill="#7a8490" fontSize={9} fontFamily="JetBrains Mono, monospace">
                  DIN {railIdx + 1} · {railCapacity}M
                </text>
              </g>
            )
          })}


          <g>
            <polygon
              points={ptsStr([
                { x: layout.busNStartX - 10, y: layout.busY - 8, z: 6 },
                { x: layout.busNStartX + 260, y: layout.busY - 8, z: 6 },
                { x: layout.busNStartX + 260, y: layout.busY + 12, z: 6 },
                { x: layout.busNStartX - 10, y: layout.busY + 12, z: 6 },
              ])}
              fill="#1e3a5f"
              stroke="#3b82f6"
              strokeWidth={1}
            />
            {Array.from({ length: 14 }).map((_, i) => {
              const point = project(layout.busNStartX + i * 16, layout.busY, 16)
              const active = pendingPin?.devId === 'busN' && pendingPin.pinId === `n${i}`
              return (
                <circle
                  key={`bus-n-${i}`}
                  cx={point.x}
                  cy={point.y}
                  r={tool === 'wire' ? 4.2 : 2.8}
                  fill="#d4a656"
                  stroke={active ? '#FF6B2C' : '#111418'}
                  strokeWidth={active ? 2 : 0.8}
                  onClick={(event) => handlePinClick('busN', `n${i}`, `Шина N #${i + 1}`, event)}
                />
              )
            })}
            <text
              x={project(layout.busNStartX - 8, layout.busY + 24, 6).x}
              y={project(layout.busNStartX - 8, layout.busY + 24, 6).y}
              fill="#60a5fa"
              fontSize={9.5}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              ШИНА N (НОЛЬ)
            </text>

            <polygon
              points={ptsStr([
                { x: layout.busPEStartX - 10, y: layout.busY - 8, z: 6 },
                { x: layout.busPEStartX + 260, y: layout.busY - 8, z: 6 },
                { x: layout.busPEStartX + 260, y: layout.busY + 12, z: 6 },
                { x: layout.busPEStartX - 10, y: layout.busY + 12, z: 6 },
              ])}
              fill="#2b421b"
              stroke="#9acd32"
              strokeWidth={1}
            />
            {Array.from({ length: 14 }).map((_, i) => {
              const point = project(layout.busPEStartX + i * 16, layout.busY, 16)
              const active = pendingPin?.devId === 'busPE' && pendingPin.pinId === `pe${i}`
              return (
                <circle
                  key={`bus-pe-${i}`}
                  cx={point.x}
                  cy={point.y}
                  r={tool === 'wire' ? 4.2 : 2.8}
                  fill="#d4a656"
                  stroke={active ? '#FF6B2C' : '#111418'}
                  strokeWidth={active ? 2 : 0.8}
                  onClick={(event) => handlePinClick('busPE', `pe${i}`, `Шина PE #${i + 1}`, event)}
                />
              )
            })}
            <text
              x={project(layout.busPEStartX - 8, layout.busY + 24, 6).x}
              y={project(layout.busPEStartX - 8, layout.busY + 24, 6).y}
              fill="#a3e635"
              fontSize={9.5}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              ШИНА PE (ЗАЗЕМЛЕНИЕ)
            </text>
          </g>

          {layout.mods.map(renderModule)}


          {renderedWires.map(({ wire, index, d, start, end }) => {
            if (wireAnimProgress !== null && index >= wireAnimProgress) return null
            const color = WIRE_NET_META[wire.color]?.color ?? '#FF6B2C'
            const forced = props.highlightWireIds?.has(wire.id) ?? false
            const isHot = forced || (hotSet !== null && (hotSet.has(wire.net) || hotSet.has(wire.fromDev) || hotSet.has(wire.toDev)))
            const isDim = hotSet !== null && !isHot && !forced
            const isHovered = hoveredWireId === wire.id
            const isCut = dismantlingWireIds.has(wire.id)
            const strokeWidth = (wire.type === 'bus' ? 3 : 2.4) + (isHovered || isHot ? 1.2 : 0)

            return (
              <g
                key={wire.id}
                opacity={isDim ? 0.16 : 1}
                style={{ cursor: tool === 'unwire' ? 'pointer' : 'default' }}
                onMouseEnter={() => setHoveredWireId(wire.id)}
                onMouseLeave={() => setHoveredWireId(null)}
                onClick={(event) => {
                  if (tool !== 'unwire') return
                  event.stopPropagation()
                  props.onDismantleWire(wire)
                }}
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
                <path
                  d={d}
                  fill="none"
                  stroke={isCut ? '#FF5A46' : color}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={wire.color === 'PE' ? '8 4' : undefined}
                  opacity={isCut ? 0.25 : 1}
                  filter={isHot || isHovered ? 'url(#cadWireGlow)' : undefined}
                />
                {showFlow && wire.energized && !isCut && (
                  <path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={0.55}
                    strokeWidth={Math.max(1.2, strokeWidth * 0.45)}
                    strokeDasharray="4 20"
                    strokeLinecap="round"
                    className="cad-wire-flow"
                    pointerEvents="none"
                  />
                )}
                <circle cx={start.x} cy={start.y} r={2.4} fill={color} stroke="#0c0e11" strokeWidth={0.8} />
                <circle cx={end.x} cy={end.y} r={2.4} fill={color} stroke="#0c0e11" strokeWidth={0.8} />
              </g>
            )
          })}


          {showCover && (
            <g pointerEvents="none">
              <polygon
                points={ptsStr([
                  { x: 4, y: 4, z: showIso ? 52 : 0 },
                  { x: cabWorldW - 4, y: 4, z: showIso ? 52 : 0 },
                  { x: cabWorldW - 4, y: cabWorldH - 4, z: showIso ? 52 : 0 },
                  { x: 4, y: cabWorldH - 4, z: showIso ? 52 : 0 },
                ])}
                fill="rgba(165,200,235,0.08)"
                stroke="#4a5563"
                strokeWidth={2}
              />
              <text
                x={project(18, 20, showIso ? 52 : 0).x}
                y={project(18, 20, showIso ? 52 : 0).y}
                fill="#9ba4ae"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                ПЛАСТРОН / ДВЕРЦА {panel.enclosureModules}М
              </text>
            </g>
          )}

          {[...panel.stickers].sort((a, b) => (a.z ?? 0) - (b.z ?? 0)).map((sticker) => {
            const z = showIso ? (sticker.onCover && showCover ? 53 : 43) : 0
            const pos = project(sticker.x, sticker.y, z)
            const scale = sticker.scale || 1
            const rotate = sticker.rotation ?? 0
            const transform = showIso
              ? `matrix(${(0.92 * scale).toFixed(3)}, ${(0.19 * scale).toFixed(3)}, 0, ${(0.95 * scale).toFixed(3)}, ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`
              : `translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}) rotate(${rotate}) scale(${scale})`
            const isLabel = sticker.category === 'label'
            const isCode = sticker.shape === 'code' || sticker.category === 'code'
            const width = isCode
              ? 28
              : sticker.shape === 'round'
                ? 44
                : isLabel
                  ? 200
                  : sticker.category === 'brand'
                    ? STICKER_W
                    : sticker.shape === 'hazard'
                      ? 98
                      : 104
            const height = isCode
              ? 28
              : sticker.shape === 'round'
                ? 44
                : isLabel
                  ? 72
                  : sticker.category === 'brand' || sticker.shape === 'hazard'
                    ? STICKER_H
                    : 30
            const locked = sticker.locked === true
            const isSelected = selectedStickerId === sticker.id

            return (
              <g
                key={sticker.id}
                transform={transform}
                style={{ cursor: tool === 'unwire' ? 'pointer' : locked ? 'default' : 'grab' }}
                onPointerDown={(event) => {
                  if (tool === 'unwire' || locked || !svgRef.current) return
                  event.stopPropagation()
                  const rect = svgRef.current.getBoundingClientRect()
                  setDragSticker({
                    id: sticker.id,
                    sx: (event.clientX - rect.left) / zoom,
                    sy: (event.clientY - rect.top) / zoom,
                    ox: sticker.x,
                    oy: sticker.y,
                  })
                }}
                onClick={(event) => {
                  event.stopPropagation()
                  if (tool === 'unwire') {
                    props.onDeleteSticker(sticker.id)
                    return
                  }
                  props.onSelectSticker(isSelected ? null : sticker.id)
                }}
              >
                <rect x={2} y={2} width={width} height={height} rx={sticker.shape === 'round' ? 22 : 4} fill="rgba(0,0,0,0.45)" />
                <StickerSvgContent sticker={sticker} />
                {isSelected && (
                  <rect
                    x={-3}
                    y={-3}
                    width={width + 6}
                    height={height + 6}
                    rx={sticker.shape === 'round' ? 25 : 6}
                    fill="none"
                    stroke="#FF6B2C"
                    strokeWidth={1.6}
                    strokeDasharray="4 2"
                  />
                )}
              </g>
            )
          })}
        </svg>
      </div>

      <div className="cad-legend">
        <div className="row">
          {(Object.keys(WIRE_NET_META) as (keyof typeof WIRE_NET_META)[]).map((net) => (
            <span key={net}>
              <i style={{ backgroundColor: WIRE_NET_META[net].color }} />
              {WIRE_NET_META[net].name}
            </span>
          ))}
        </div>
        <span className="mono">Активно {panel.activeKw.toFixed(1)} кВт · проводов {renderedWires.length}</span>
      </div>
    </div>
  )
}

