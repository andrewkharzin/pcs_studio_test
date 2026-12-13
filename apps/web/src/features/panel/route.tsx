import {
  addSticker,
  autoStickers,
  buildPanel,
  composePanel,
  connectWire,
  createDeviceLabels,
  createStickerTemplate,
  deviceCode,
  placeModule,
  removeDevice,
  removeSticker,
  removeStickerTemplate,
  removeWire,
  restoreAutoWires,
  shiftDevice,
  STICKER_TEMPLATES,
  traceConnection,
  updateSticker,
  type PanelSimInput,
  type PanelWire,
  type ProjectDevice,
  type ProjectModel,
  type StickerTemplate,
  type WireNet,
} from '@nocturne/core'
import { Button, Hint, Kpi, KpiRow, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { addComment, fetchComments, type ProjectComment } from '@/entities/collab/api'
import { useProjectAccess } from '@/features/collab/useProjectAccess'
import { useProject } from '@/features/project/store'
import { formatMoney } from '@/shared/lib/format'
import { resolveDeviceFromScan } from '@/shared/lib/scan'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { CodeScanner } from './CodeScanner'
import { ConsumersDrawer } from './ConsumersDrawer'
import { InspectorSidebar } from './InspectorSidebar'
import { LabelSheet } from './LabelSheet'
import { Oscilloscope } from './Oscilloscope'
import { PaletteSidebar } from './PaletteSidebar'
import { PanelViewport, type PanelTool, type PanelViewMode, type WireFilter } from './PanelViewport'
import { moduleAnchor } from './panelGeometry'
import { usePanelSim } from './usePanelSim'
import { WalkthroughDrawer } from './WalkthroughDrawer'
import './panel.css'

interface Toast {
  id: number
  text: string
  tone: 'ok' | 'warn' | 'err' | 'info'
}

export function Component() {
  const { projectId } = useParams<{ projectId: string }>()
  const { access } = useProjectAccess(projectId ?? null)
  const [searchParams] = useSearchParams()
  const model = useProject((state) => state.model)
  const derived = useProject((state) => state.derived)
  const mutate = useProject((state) => state.mutate)
  const writeMode = useProject((state) => state.writeMode)
  const canEdit = writeMode !== 'readonly'

  const tripped = usePanelSim((state) => state.tripped)
  const off = usePanelSim((state) => state.off)
  const voltageV = usePanelSim((state) => state.voltageV)
  const timerActive = usePanelSim((state) => state.timerActive)
  const contactorClosed = usePanelSim((state) => state.contactorClosed)
  const energyKwh = usePanelSim((state) => state.energyKwh)
  const fault = usePanelSim((state) => state.fault)
  const faultT = usePanelSim((state) => state.faultT)
  const simLog = usePanelSim((state) => state.log)
  const toggleLever = usePanelSim((state) => state.toggleLever)
  const testRcd = usePanelSim((state) => state.testRcd)
  const resetTrip = usePanelSim((state) => state.resetTrip)
  const resetAll = usePanelSim((state) => state.resetAll)
  const setVoltage = usePanelSim((state) => state.setVoltage)
  const toggleTimer = usePanelSim((state) => state.toggleTimer)
  const toggleContactor = usePanelSim((state) => state.toggleContactor)
  const addEnergy = usePanelSim((state) => state.addEnergy)
  const pushLog = usePanelSim((state) => state.pushLog)

  const simInput = useMemo<PanelSimInput>(
    () => ({ tripped, off, voltageV, timerActive, contactorClosed }),
    [tripped, off, voltageV, timerActive, contactorClosed],
  )
  const panel = useMemo(() => buildPanel(model, derived, simInput), [model, derived, simInput])

  // Переход из паспорта устройства: ?device=QF3 — выделяем и приближаем аппарат
  useEffect(() => {
    const tag = searchParams.get('device')
    if (tag === null) return
    const target = panel.modules.find((module) => module.tag.toUpperCase() === tag.toUpperCase())
    if (target === undefined) return
    queueMicrotask(() => handleSelectModule(target.id))
  }, [searchParams, panel.modules])

  // Half-3D временно отключён: редактор работает в ортогональном 2D-плане.
  const viewMode: PanelViewMode = '2d'
  const [tool, setTool] = useState<PanelTool>('select')
  const [wireColor, setWireColor] = useState<WireNet>('L1')
  const [wireSec, setWireSec] = useState(2.5)
  const [showWires, setShowWires] = useState(true)
  const [showFlow, setShowFlow] = useState(true)
  const [showCover, setShowCover] = useState(false)
  const [wireFilter, setWireFilter] = useState<WireFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null)
  const [showScope, setShowScope] = useState(false)
  const [showConsumers, setShowConsumers] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [walkOpen, setWalkOpen] = useState(false)
  const [comments, setComments] = useState<ProjectComment[]>([])

  // Комментарии монтажников по проекту — показываем в инспекторе аппарата
  useEffect(() => {
    if (projectId === undefined || !isSupabaseConfigured) return
    let cancelled = false
    fetchComments(projectId)
      .then((rows) => {
        if (!cancelled) setComments(rows)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [projectId])
  const [traceMode, setTraceMode] = useState(false)
  const [tracePins, setTracePins] = useState<string[]>([])
  const [traceResult, setTraceResult] = useState<{ a: string; b: string; connected: boolean; via: string } | null>(null)
  const [traceWireIds, setTraceWireIds] = useState<ReadonlySet<string>>(() => new Set<string>())

  const [installingIds, setInstallingIds] = useState<Set<string>>(new Set())
  const [dismantlingIds, setDismantlingIds] = useState<Set<string>>(new Set())
  const [dismantlingWireIds, setDismantlingWireIds] = useState<Set<string>>(new Set())
  const [assemblyStep, setAssemblyStep] = useState<number | null>(null)
  const [wireAnimProgress, setWireAnimProgress] = useState<number | null>(null)
  const [sequencing, setSequencing] = useState(false)
  const timers = useRef<number[]>([])

  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }])
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 2600)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => addEnergy(panel.activeKw, 1), 1000)
    return () => window.clearInterval(timer)
  }, [addEnergy, panel.activeKw])

  // Аварийный стенд: таймер развёртки + срабатывание ближайшей защиты
  useEffect(() => {
    if (fault === null) return
    const timer = window.setInterval(() => {
      const state = usePanelSim.getState()
      state.advance(200)
      if (state.faultT < 600 || state.tripped.size > 0) return
      const target =
        panel.modules.find((module) => module.circuitId !== null && module.energized) ??
        panel.modules.find((module) => module.kind === 'rcd' || module.kind === 'rcbo') ??
        panel.modules[0]
      if (!target) return
      state.testRcd(target.id)
      state.pushLog(`Авария ${fault.toUpperCase()} → отключился ${target.tag}`, 'err')
      state.pushLog(`${target.tag} отключился по аварии ${fault.toUpperCase()}`, 'warn')
    }, 200)
    return () => window.clearInterval(timer)
  }, [fault, panel.modules])

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  const selectedModule = selectedId ? (panel.byId.get(selectedId) ?? null) : null
  const selectedSticker = selectedStickerId ? (panel.stickers.find((sticker) => sticker.id === selectedStickerId) ?? null) : null

  function markInstalling(id: string) {
    setInstallingIds((prev) => new Set(prev).add(id))
    window.setTimeout(() => {
      setInstallingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 650)
  }

  function handleSelectModule(id: string | null) {
    setSelectedId(id)
    if (id) setSelectedStickerId(null)
  }

  function handleToggleLever(id: string) {
    const module = panel.byId.get(id)
    if (!module) return
    if (tripped.has(id)) {
      toast(`${module.tag} в аварии — сначала взведите расцепитель`, 'warn')
      return
    }
    toggleLever(id)
    pushLog(`${module.tag} ${off.has(id) ? 'включён вручную' : 'отключён вручную'}`, 'info')
  }

  function handleTestRcd(id: string) {
    const module = panel.byId.get(id)
    if (!module) return
    pushLog(`Нажата кнопка TEST на ${module.tag}…`, 'info')
    window.setTimeout(() => {
      testRcd(id)
      const ms = Math.round(16 + Math.random() * 14)
      pushLog(`${module.tag} отработал по кнопке TEST за ${ms} мс (норма ≤300 мс)`, 'ok')
      toast(`${module.tag} · тест пройден (${ms} мс)`, 'ok')
    }, 280)
  }

  function handleDismantleModule(id: string) {
    const module = panel.byId.get(id)
    if (!module) return
    setDismantlingIds((prev) => new Set(prev).add(id))
    window.setTimeout(() => {
      mutate((draft) => removeDevice(draft, id))
      setDismantlingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      setSelectedId(null)
      pushLog(`Демонтирован аппарат ${module.tag}`, 'warn')
      toast(`Демонтирован ${module.tag}`, 'info')
    }, 360)
  }

  function handleDismantleWire(wire: PanelWire) {
    setDismantlingWireIds((prev) => new Set(prev).add(wire.id))
    window.setTimeout(() => {
      mutate((draft) => removeWire(draft, wire.id, wire.custom))
      setDismantlingWireIds((prev) => {
        const next = new Set(prev)
        next.delete(wire.id)
        return next
      })
      pushLog(`Демонтирован провод: ${wire.label}`, 'warn')
      toast('Провод снят', 'info')
    }, 380)
  }

  function handleConnectWire(fromDev: string, fromPin: string, toDev: string, toPin: string) {
    const from = panel.byId.get(fromDev)
    const to = panel.byId.get(toDev)
    mutate((draft) => {
      connectWire(draft, {
        fromDev,
        fromPin,
        toDev,
        toPin,
        color: wireColor,
        sectionMm2: wireSec,
        label: `${from?.tag ?? fromDev} → ${to?.tag ?? toDev} (${wireSec} мм²)`,
      })
    })
    pushLog(`Проложен провод ${wireColor} ${wireSec} мм²: ${from?.tag ?? fromDev} → ${to?.tag ?? toDev}`, 'ok')
    toast('Провод смонтирован', 'ok')
  }

  function handleQuickAdd(key: string) {
    mutate((draft) => {
      placeModule(draft, key)
    })
    toast('Модуль добавлен на рейку', 'ok')
  }

  function handleDropPalette(key: string, railIdx: number) {
    mutate((draft) => {
      placeModule(draft, key, railIdx)
    })
    toast('Модуль установлен на выбранную рейку', 'ok')
  }

  function handleMove(id: string, dir: 'l' | 'r' | 'u' | 'd') {
    mutate((draft) => shiftDevice(draft, id, dir))
    markInstalling(id)
  }

  function handleAddSticker(template: StickerTemplate) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    // Бренд-шильд ставим прямо на аппарат (выбранный или вводной), а не поверх щита
    if (template.category === 'brand') {
      const device = (selectedId !== null ? model.devices.find((item) => item.id === selectedId) : undefined) ?? model.devices[0]
      if (device !== undefined) {
        const anchor = moduleAnchor(device)
        let id: string | null = null
        mutate((draft) => {
          const placed = addSticker(
            draft,
            { ...template, deviceTag: device.tag, code: deviceCode(draft.id, device.tag) },
            Math.round(anchor.x + (anchor.w - 60) / 2),
            Math.round(anchor.y + 8),
          )
          id = placed
          updateSticker(draft, placed, { onCover: false })
        })
        if (id !== null) {
          setSelectedStickerId(id)
          setSelectedId(null)
        }
        toast(`Бренд на ${device.tag}`, 'ok')
        return
      }
    }
    let id: string | null = null
    mutate((draft) => {
      id = addSticker(draft, template)
    })
    if (id !== null) {
      setSelectedStickerId(id)
      setSelectedId(null)
    }
    toast(`Наклеен стикер: ${template.title}`, 'ok')
  }

  function handleStickerDrop(template: StickerTemplate, x: number, y: number) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    let id: string | null = null
    mutate((draft) => {
      id = addSticker(draft, template, x, y)
    })
    if (id !== null) {
      setSelectedStickerId(id)
      setSelectedId(null)
    }
  }

  function handleUpdateSticker(id: string, patch: Parameters<typeof updateSticker>[2]) {
    if (!canEdit) return
    mutate((draft) => updateSticker(draft, id, patch))
  }

  function handleDeleteSticker(id: string) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    mutate((draft) => removeSticker(draft, id))
    setSelectedStickerId(null)
    toast('Стикер удалён', 'info')
  }

  function handleCreateTemplate(input: Omit<StickerTemplate, 'id' | 'custom'>) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    let placed: string | null = null
    mutate((draft) => {
      const created = createStickerTemplate(draft, input)
      if (created) placed = addSticker(draft, created)
    })
    if (placed !== null) {
      setSelectedStickerId(placed)
      setSelectedId(null)
    }
    toast('Свой стикер добавлен', 'ok')
  }

  function handleDeleteTemplate(id: string) {
    if (!canEdit) return
    mutate((draft) => removeStickerTemplate(draft, id))
  }

  function handleAutoStickers() {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    let added = 0
    mutate((draft) => {
      added = autoStickers(draft)
      // Бренд-шильд переносим на вводной аппарат, а не поверх щита
      const main = draft.devices.find((device) => device.kind === 'main') ?? draft.devices[0]
      if (main !== undefined) {
        const anchor = moduleAnchor(main)
        for (const sticker of draft.panel.stickers) {
          if (sticker.category === 'brand' && sticker.deviceTag === undefined) {
            sticker.deviceTag = main.tag
            sticker.code = deviceCode(draft.id, main.tag)
            sticker.x = Math.round(anchor.x + (anchor.w - 60) / 2)
            sticker.y = Math.round(anchor.y + 8)
            sticker.onCover = false
          }
        }
      }
    })
    toast(added > 0 ? `Добавлено ${added} стикеров по проекту` : 'Все стикеры уже размещены', added > 0 ? 'ok' : 'info')
  }

  function handleDeviceLabels() {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    if (panel.modules.length === 0) {
      toast('В щите нет аппаратов — сначала выполните авто-компоновку', 'warn')
      return
    }
    let added = 0
    mutate((draft) => {
      added = createDeviceLabels(draft)
    })
    toast(added > 0 ? `Добавлено ${added} этикеток аппаратов` : 'Этикетки аппаратов уже созданы', added > 0 ? 'ok' : 'info')
  }

  /** Квадратный код 1M на аппарат (идемпотентно) */
  function placeDeviceCode(draft: ProjectModel, device: ProjectDevice): boolean {
    if (draft.panel.stickers.some((sticker) => sticker.category === 'code' && sticker.deviceTag === device.tag)) {
      return false
    }
    const anchor = moduleAnchor(device)
    addSticker(
      draft,
      {
        id: `tpl-code-${device.id}`,
        category: 'code',
        shape: 'code',
        title: device.tag,
        subtitle: device.rating,
        icon: 'award',
        color: '#111418',
        bg: '#ffffff',
        deviceTag: device.tag,
        code: deviceCode(draft.id, device.tag),
      },
      anchor.codeX,
      anchor.codeY,
    )
    return true
  }

  /** Бренд-шильд прямо на корпусе аппарата (не на пластроне) */
  function placeDeviceBrand(draft: ProjectModel, device: ProjectDevice): boolean {
    const base =
      STICKER_TEMPLATES.find((template) => template.category === 'brand' && template.brandKey === draft.panel.brand) ??
      STICKER_TEMPLATES.find((template) => template.category === 'brand')
    if (base === undefined) return false
    const anchor = moduleAnchor(device)
    const id = addSticker(
      draft,
      {
        ...base,
        id: `tpl-brand-${device.id}`,
        deviceTag: device.tag,
        code: deviceCode(draft.id, device.tag),
      },
      Math.round(anchor.x + (anchor.w - 60) / 2),
      Math.round(anchor.y + 8),
    )
    updateSticker(draft, id, { onCover: false })
    return true
  }

  /** Квадратные коды 1M на каждый аппарат — прямо на схеме щита */
  function handleDeviceCodes() {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    if (panel.modules.length === 0) {
      toast('В щите нет аппаратов — сначала выполните авто-компоновку', 'warn')
      return
    }
    let added = 0
    mutate((draft) => {
      for (const device of draft.devices) {
        if (placeDeviceCode(draft, device)) added += 1
      }
    })
    toast(added > 0 ? `Наложено ${added} кодов аппаратов` : 'Коды аппаратов уже наложены', added > 0 ? 'ok' : 'info')
  }

  function handleAddDeviceCode(id: string) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    const device = model.devices.find((item) => item.id === id)
    if (device === undefined) return
    let ok = false
    mutate((draft) => {
      ok = placeDeviceCode(draft, device)
    })
    toast(ok ? `Код ${device.tag} наложен` : `Код ${device.tag} уже есть`, ok ? 'ok' : 'info')
  }

  function handleAddDeviceBrand(id: string) {
    if (!canEdit) {
      toast('Нет прав на изменение: включён режим просмотра', 'warn')
      return
    }
    const device = model.devices.find((item) => item.id === id)
    if (device === undefined) return
    mutate((draft) => {
      placeDeviceBrand(draft, device)
    })
    toast(`Бренд на ${device.tag}`, 'ok')
  }

  function handleAddComment(tag: string, body: string) {
    if (projectId === undefined || !isSupabaseConfigured) {
      setComments((prev) => [
        {
          id: `local-${Date.now()}`,
          authorEmail: 'вы',
          authorRole: null,
          body,
          deviceTag: tag,
          photoPath: null,
          resolved: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ])
      return
    }
    void addComment({ projectId, body, deviceTag: tag })
      .then(() => fetchComments(projectId))
      .then((rows) => setComments(rows))
      .then(() => toast('Комментарий отправлен', 'ok'))
      .catch(() => toast('Не удалось отправить комментарий', 'warn'))
  }

  function runTrace(a: string, b: string) {
    const am = panel.byId.get(a)
    const bm = panel.byId.get(b)
    if (am === undefined || bm === undefined) return
    const result = traceConnection(panel, a, b)
    setTraceResult({ a: am.tag, b: bm.tag, connected: result.connected, via: result.via })
    setTraceWireIds(new Set(result.wireIds))
    toast(
      result.connected ? `Прозвонка ${am.tag} ↔ ${bm.tag}: связь есть (${result.via})` : `${am.tag} и ${bm.tag}: проектной связи нет`,
      result.connected ? 'ok' : 'warn',
    )
  }

  function pickForTrace(id: string) {
    const next = tracePins.includes(id) ? tracePins : [...tracePins, id].slice(-2)
    setTracePins(next)
    if (next.length === 2 && next[0] !== undefined && next[1] !== undefined) runTrace(next[0], next[1])
  }

  function handleModuleClick(id: string | null) {
    if (traceMode && id !== null) {
      pickForTrace(id)
      return
    }
    handleSelectModule(id)
  }

  function handleScanResult(code: string) {
    setScannerOpen(false)
    const device = resolveDeviceFromScan(model, code)
    if (device === null) {
      toast('Код не найден в этом щите', 'warn')
      return
    }
    if (traceMode) {
      pickForTrace(device.id)
      toast(`${device.tag} выбран для прозвонки`, 'info')
      return
    }
    handleSelectModule(device.id)
    toast(`${device.tag} · ${device.name ?? ''}`, 'ok')
  }

  function toggleTrace() {
    setTraceMode((value) => {
      const next = !value
      if (!next) {
        setTracePins([])
        setTraceResult(null)
        setTraceWireIds(new Set<string>())
      }
      return next
    })
  }

  function handleCompose() {
    mutate((draft) => composePanel(draft))
    toast('Выполнена авто-компоновка DIN', 'ok')
  }

  function handleRestoreWires() {
    mutate((draft) => restoreAutoWires(draft))
    toast('Снятые провода восстановлены', 'ok')
  }


  function clearSequence() {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
    setSequencing(false)
  }

  function runAssembly() {
    clearSequence()
    setSequencing(true)
    const moduleCount = panel.modules.length
    const wireCount = panel.wires.length
    setAssemblyStep(0)
    setWireAnimProgress(0)
    toast('Запуск анимации сборки щита…', 'info')

    for (let i = 1; i <= moduleCount; i += 1) {
      const module = panel.modules[i - 1]
      timers.current.push(
        window.setTimeout(() => {
          setAssemblyStep(i)
          if (module) markInstalling(module.id)
        }, i * 140),
      )
    }

    const wireStart = (moduleCount + 1) * 140
    for (let w = 1; w <= wireCount; w += 1) {
      timers.current.push(window.setTimeout(() => setWireAnimProgress(w), wireStart + w * 55))
    }

    timers.current.push(
      window.setTimeout(() => {
        setAssemblyStep(null)
        setWireAnimProgress(null)
        setSequencing(false)
        pushLog('Сборка щита завершена. Подано вводное напряжение.', 'ok')
        toast('Щит собран и поставлен под напряжение', 'ok')
      }, wireStart + (wireCount + 2) * 55),
    )
  }

  function runDismantle() {
    clearSequence()
    setSequencing(true)
    const moduleCount = panel.modules.length
    const wireCount = panel.wires.length
    setAssemblyStep(moduleCount)
    setWireAnimProgress(wireCount)
    pushLog('Отключение питания и старт пошагового демонтажа щита.', 'warn')

    for (let w = wireCount - 1; w >= 0; w -= 1) {
      const step = wireCount - w
      timers.current.push(window.setTimeout(() => setWireAnimProgress(w), step * 45))
    }

    const moduleStart = (wireCount + 2) * 45
    for (let m = moduleCount - 1; m >= 0; m -= 1) {
      const step = moduleCount - m
      timers.current.push(window.setTimeout(() => setAssemblyStep(m), moduleStart + step * 110))
    }

    timers.current.push(
      window.setTimeout(() => {
        setSequencing(false)
        toast('Щит демонтирован. Нажмите «Сборка» для монтажа.', 'info')
      }, moduleStart + (moduleCount + 2) * 110),
    )
  }

  function handleFault(kind: NonNullable<ReturnType<typeof usePanelSim.getState>['fault']>) {
    resetAll()
    usePanelSim.getState().startFault(kind)
    pushLog(`Подана авария: ${kind.toUpperCase()}`, 'warn')
  }

  const activeCurrent = panel.modules.find((module) => module.circuitId !== null && module.energized)?.activeLoadA ?? 0
  const leakMa = fault === 'leak' ? 30 : 0


  return (
    <div className="cad">
      <KpiRow>
        <Kpi label="Ток ввода" value={`${panel.inputCurrentA} А`} hint={`автомат ${panel.mainBreakerA} А`} />
        <Kpi label="Модулей занято" value={`${panel.usedModules} / ${panel.enclosureModules}`} hint={`${panel.railRows} рейки · ${panel.railModules}M`} />
        <Kpi label="Активная мощность" value={`${panel.activeKw.toFixed(1)} кВт`} hint={`счётчик ${energyKwh.toFixed(1)} кВт·ч`} />
        <Kpi label="Смета щита" value={formatMoney(panel.grandTotal)} hint={`BOM ${formatMoney(panel.bomTotal)}`} />
      </KpiRow>

      {writeMode !== 'direct' && (
        <Hint tone="warn">
          {writeMode === 'proposal'
            ? 'Режим «правки на утверждение»: изменения копятся локально и отправляются администратору проекта.'
            : access.canView
              ? 'Только просмотр: у вашей роли нет прав на изменение щита, стикеров и аппаратов. Обратитесь к администратору проекта.'
              : 'Проект недоступен вашей учётной записи — попросите приглашение.'}
        </Hint>
      )}

      {access.degraded !== null && (
        <Hint tone="warn">
          {access.degraded} Роли и права считаются полными для участника организации; запись защищена RLS.
        </Hint>
      )}

      {panel.modules.length === 0 && (
        <Panel title="Щит пуст" subtitle="нет аппаратов">
          <p className="sm">
            Соберите аппараты из групп проекта кнопкой «Авто-компоновка» или добавьте вручную из палитры. После этого
            станут доступны коды, этикетки и сканирование аппаратов.
          </p>
          <div className="acts" style={{ marginTop: 10 }}>
            <Button size="sm" disabled={!canEdit} onClick={handleCompose}>
              Авто-компоновка
            </Button>
          </div>
        </Panel>
      )}

      <div className="cad-top">
        <div className="meta">
          <b>{model.params.name}</b>
          <span>·</span>
          <span className="mono">{panel.modules.length} аппаратов</span>
          <span>·</span>
          <span className="mono">{panel.wires.length} проводов</span>
          <span>·</span>
          <span className="mono">{panel.cableTotalM} м кабеля</span>
        </div>
        <div className="acts">
          <div className="cad-seg">
            <button type="button" className="on--or" aria-pressed="true">
              2D план
            </button>
            <button type="button" disabled title="Half-3D временно отключён">
              Half-3D
            </button>
          </div>
          <button type="button" className={`cad-chip${showWires ? ' on' : ''}`} onClick={() => setShowWires((value) => !value)}>
            Провода
          </button>
          <button type="button" className={`cad-chip${showFlow ? ' on' : ''}`} onClick={() => setShowFlow((value) => !value)}>
            Ток
          </button>
          <button type="button" className={`cad-chip${showCover ? ' on' : ''}`} onClick={() => setShowCover((value) => !value)}>
            Пластрон
          </button>
          <button type="button" className={`cad-chip${showScope ? ' on' : ''}`} onClick={() => setShowScope((value) => !value)}>
            Осциллограф
          </button>
          <button type="button" className={`cad-chip${showConsumers ? ' on' : ''}`} onClick={() => setShowConsumers((value) => !value)}>
            Потребители
          </button>
          <button type="button" className={`cad-chip${traceMode ? ' on' : ''}`} aria-pressed={traceMode} onClick={toggleTrace}>
            Прозвонка
          </button>
          <button type="button" className="cad-chip" onClick={() => setScannerOpen(true)}>
            Сканировать
          </button>
          <button type="button" className="cad-chip" onClick={handleDeviceLabels}>
            Этикетки
          </button>
          <button type="button" className="cad-chip" onClick={handleDeviceCodes}>
            Коды 1M
          </button>
          <button type="button" className="cad-chip" onClick={() => setSheetOpen(true)}>
            Лист A4
          </button>
          <button type="button" className={`cad-chip${walkOpen ? ' on' : ''}`} aria-pressed={walkOpen} onClick={() => setWalkOpen((value) => !value)}>
            Обход
          </button>
          <Button variant="ok" size="sm" disabled={sequencing} onClick={runAssembly}>
            Сборка
          </Button>
          <Button variant="danger" size="sm" disabled={sequencing} onClick={runDismantle}>
            Демонтаж
          </Button>
          <Button variant="ghost" size="sm" onClick={handleCompose}>
            Авто-компоновка
          </Button>
        </div>
      </div>

      <div className="cad-top">
        <div className="meta">
          <span className="cad-chiprow">
            <button type="button" className={`cad-chip${wireFilter === 'all' ? ' on' : ''}`} onClick={() => setWireFilter('all')}>
              Все провода
            </button>
            <button type="button" className={`cad-chip${wireFilter === 'power' ? ' on' : ''}`} onClick={() => setWireFilter('power')}>
              Питание
            </button>
            <button type="button" className={`cad-chip${wireFilter === 'out' ? ' on' : ''}`} onClick={() => setWireFilter('out')}>
              Линии
            </button>
            <button type="button" className={`cad-chip${wireFilter === 'bus' ? ' on' : ''}`} onClick={() => setWireFilter('bus')}>
              Шины
            </button>
          </span>
        </div>
        <div className="acts">
          <Button variant="ghost" size="sm" onClick={() => setVoltage(voltageV === 230 ? 268 : 230)}>
            Напряжение {voltageV} В
          </Button>
          <Button variant="ghost" size="sm" onClick={() => handleFault('sc')}>
            Тест КЗ
          </Button>
          <Button variant="ghost" size="sm" onClick={() => resetAll()}>
            Сбросить аварии
          </Button>
          <Tag tone={panel.busEnergized ? 'ok' : 'warn'}>{panel.busEnergized ? 'шина под напряжением' : 'шина обесточена'}</Tag>
        </div>
      </div>


      {traceMode && (
        <div className="cad-trace">
          <b>Прозвонка связей</b>
          <span className="sm">
            {tracePins.length === 0
              ? 'Отсканируйте или выберите два аппарата — проверим проектную связь'
              : tracePins.length === 1
                ? `Первый: ${panel.byId.get(tracePins[0] ?? '')?.tag ?? '—'} · выберите второй`
                : traceResult !== null
                  ? traceResult.connected
                    ? `${traceResult.a} ↔ ${traceResult.b}: связь есть (${traceResult.via})`
                    : `${traceResult.a} и ${traceResult.b}: проектной связи нет`
                  : ''}
          </span>
          {tracePins.length > 0 && (
            <button
              type="button"
              className="cad-chip"
              onClick={() => {
                setTracePins([])
                setTraceResult(null)
                setTraceWireIds(new Set<string>())
              }}
            >
              Сбросить
            </button>
          )}
        </div>
      )}

      {scannerOpen && (
        <CodeScanner
          onClose={() => setScannerOpen(false)}
          onDetected={handleScanResult}
          hint={traceMode ? 'Сканируйте два аппарата для прозвонки' : 'Отсканируйте этикетку аппарата, чтобы найти его в щите'}
        />
      )}

      {sheetOpen && <LabelSheet model={model} panel={panel} onClose={() => setSheetOpen(false)} />}

      {walkOpen && (
        <WalkthroughDrawer
          model={model}
          panel={panel}
          projectId={projectId}
          canTrack={access.canComment}
          onSelectDevice={handleSelectModule}
          onClose={() => setWalkOpen(false)}
        />
      )}

      {showConsumers && (
        <ConsumersDrawer
          model={model}
          panel={panel}
          onClose={() => setShowConsumers(false)}
          onSelectDevice={(id) => {
            handleSelectModule(id)
            setShowConsumers(false)
          }}
        />
      )}

      {showScope && (
        <Oscilloscope
          voltageV={voltageV}
          currentA={activeCurrent}
          leakMa={leakMa}
          live={panel.busEnergized}
          fault={fault}
          tripped={tripped.size > 0}
          timeMs={faultT}
        />
      )}

      <div className="cad-shell">
        <PaletteSidebar
          tool={tool}
          wireColor={wireColor}
          wireSec={wireSec}
          hiddenAutoWires={model.panel.hiddenWires.length}
          templates={model.panel.templates}
          onSetTool={setTool}
          onSetWireColor={setWireColor}
          onSetWireSec={setWireSec}
          onRestoreWires={handleRestoreWires}
          onQuickAdd={handleQuickAdd}
          onAddSticker={handleAddSticker}
          onCreateSticker={handleCreateTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onAutoStickers={handleAutoStickers}
          onDeviceLabels={handleDeviceLabels}
          onDeviceCodes={handleDeviceCodes}
        />

        <PanelViewport
          panel={panel}
          viewMode={viewMode}
          tool={tool}
          showWires={showWires}
          showFlow={showFlow}
          showCover={showCover}
          wireFilter={wireFilter}
          selectedId={selectedId}
          selectedStickerId={selectedStickerId}
          highlightWireIds={traceWireIds}
          energyKwh={energyKwh}
          timerActive={timerActive}
          contactorClosed={contactorClosed}
          voltageV={voltageV}
          installingIds={installingIds}
          dismantlingIds={dismantlingIds}
          dismantlingWireIds={dismantlingWireIds}
          assemblyStep={assemblyStep}
          wireAnimProgress={wireAnimProgress}
          onSelectModule={handleModuleClick}
          onSelectSticker={(id) => {
            setSelectedStickerId(id)
            if (id) setSelectedId(null)
          }}
          onMoveSticker={(id, x, y) => mutate((draft) => updateSticker(draft, id, { x, y }))}
          onDropSticker={handleStickerDrop}
          onDeleteSticker={handleDeleteSticker}
          onToggleLever={handleToggleLever}
          onTestRcd={handleTestRcd}
          onResetTrip={(id) => {
            resetTrip(id)
            pushLog(`${panel.byId.get(id)?.tag ?? id} взведён`, 'ok')
          }}
          onDropPalette={handleDropPalette}
          onConnectWire={handleConnectWire}
          onDismantleWire={handleDismantleWire}
          onDismantleModule={handleDismantleModule}
        />

        <InspectorSidebar
          panel={panel}
          selected={selectedModule}
          selectedSticker={selectedSticker}
          stickers={panel.stickers}
          comments={comments}
          canComment={access.canComment}
          projectId={projectId}
          onAddDeviceCode={handleAddDeviceCode}
          onAddDeviceBrand={handleAddDeviceBrand}
          onAddComment={handleAddComment}
          voltageV={voltageV}
          timerActive={timerActive}
          contactorClosed={contactorClosed}
          onToggleLever={handleToggleLever}
          onTestRcd={handleTestRcd}
          onResetTrip={(id) => {
            resetTrip(id)
            pushLog(`${panel.byId.get(id)?.tag ?? id} взведён`, 'ok')
          }}
          onMove={handleMove}
          onDismantleModule={handleDismantleModule}
          onDismantleWire={handleDismantleWire}
          onUpdateSticker={handleUpdateSticker}
          onDeleteSticker={handleDeleteSticker}
          onSelectSticker={(id) => {
            setSelectedStickerId(id)
            if (id) setSelectedId(null)
          }}
          onSetVoltage={setVoltage}
          onToggleTimer={toggleTimer}
          onToggleContactor={toggleContactor}
        />
      </div>

      <Panel title="Журнал стенда" subtitle={`${panel.checks.length} проверок`} actions={<Tag tone={fault ? 'err' : 'ok'}>{fault ? fault : 'норма'}</Tag>}>
        <div className="stack" style={{ maxHeight: 190, overflow: 'auto' }}>
          {simLog.map((entry) => (
            <div key={entry.id} className="row-between">
              <span className="sm">{entry.text}</span>
              <Tag tone={entry.tone === 'err' ? 'err' : entry.tone === 'warn' ? 'warn' : entry.tone === 'ok' ? 'ok' : 'default'}>
                {entry.tone}
              </Tag>
            </div>
          ))}
        </div>
      </Panel>

      <div className="cad-toasts">
        {toasts.map((item) => (
          <div key={item.id} className={`cad-toast ${item.tone}`}>
            {item.text}
          </div>
        ))}
      </div>
    </div>
  )
}

