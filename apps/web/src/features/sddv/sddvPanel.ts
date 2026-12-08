import {
  buildModel,
  buildPanel,
  DEFAULT_PANEL_SIM,
  type PanelDerived,
  type PanelModule,
  type ProjectModel,
  type WireNet,
} from '@nocturne/core'

/**
 * Геометрия и палитра SDVV — вне React-компонентов.
 *
 * Пропорции взяты из макета features/SDVV.html: модуль 1M = 42 px, корпус 190 px
 * «перешагивает» DIN-рейку, ряды идут с шагом 355 px. Лист и масштабирование
 * (features/sddv/SddvViewport.tsx) считают размеры одной и той же функцией `sddvSheet`,
 * поэтому «вписать» всегда попадает в лист без обрезки.
 */

export const BASE_UNIT = 42
export const DEVICE_H = 190
export const START_X = 48
export const TOP_Y = 120
export const ROW_GAP = 355
export const RAIL_H = 75
export const RAIL_X = 28
/** Верх DIN-рейки относительно верха корпуса: аппарат «сидит» на рейке */
export const RAIL_TOP = 55
/** Клеммы-винты: верхние и нижние */
export const SCREW_TOP = 19
export const SCREW_BOTTOM = 171

export interface SddvBox {
  x: number
  y: number
  w: number
  h: number
}

export interface SddvSheet {
  unit: number
  railRows: number
  railX: number
  railW: number
  /** Коридор межрядных проводников справа от рейки */
  corridorX: number
  width: number
  height: number
  boxes: Map<string, SddvBox>
  labels: Map<string, string>
}

/** Полный расчёт щита для SDVV: лист и карточка устройства используют один снапшот */
export function sddvPanel(model: ProjectModel): PanelDerived {
  return buildPanel(model, buildModel(model), DEFAULT_PANEL_SIM)
}

/** Ширина модуля подстраивается под размер корпуса (12M шире, 24M уже) */
export function unitWidth(railModules: number): number {
  const fit = Math.round((900 - 2 * START_X) / Math.max(1, railModules))
  return Math.max(26, Math.min(BASE_UNIT, fit))
}

export function rowTop(rail: number): number {
  return TOP_Y + rail * ROW_GAP
}

/** Полки проводников над рядом: фазные ниже, шины N и PE — выше */
export function phaseLane(rail: number, stagger = 0): number {
  return rowTop(rail) - 18 - stagger
}

export function neutralLane(rail: number): number {
  return rowTop(rail) - 48
}

export function earthLane(rail: number): number {
  return rowTop(rail) - 62
}

export function moduleBox(module: PanelModule, unit: number): SddvBox {
  const units = Math.max(1, module.modules)
  return {
    x: START_X + (module.slot - 1) * unit,
    y: rowTop(module.rail),
    w: units * unit,
    h: DEVICE_H,
  }
}

/** Длина повёрнутой таблички-сноски под корпусом */
export function plaqueLength(label: string): number {
  return Math.max(55, label.length * 7 + 14)
}

export function clipLabel(text: string, limit = 24): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

/** Название линии для таблички: группа проекта, иначе имя аппарата */
export function plaqueLabel(model: ProjectModel, module: PanelModule): string {
  const circuit = module.circuitId === null ? undefined : model.circuits.find((c) => c.id === module.circuitId)
  return clipLabel(circuit?.name ?? module.name)
}

/** Размеры листа и позиции аппаратов: одна точка правды для листа и масштаба */
export function sddvSheet(model: ProjectModel, panel: PanelDerived, showPlaques = true): SddvSheet {
  const unit = unitWidth(panel.railModules)
  // Реек столько, сколько реально занято аппаратами (panel.railRows включает запас)
  const railRows = Math.max(panel.rails.length, ...panel.modules.map((module) => module.rail + 1), 1)
  const railW = panel.railModules * unit + 40
  const corridorX = RAIL_X + railW + 24
  const width = Math.max(820, corridorX + 34)

  const labels = new Map<string, string>(panel.modules.map((module) => [module.id, plaqueLabel(model, module)]))
  const maxPlaque = panel.modules.reduce(
    (longest, module) => Math.max(longest, plaqueLength(labels.get(module.id) ?? '')),
    55,
  )
  const height = TOP_Y + (railRows - 1) * ROW_GAP + DEVICE_H + 24 + (showPlaques ? maxPlaque : 40)

  const boxes = new Map<string, SddvBox>(panel.modules.map((module) => [module.id, moduleBox(module, unit)]))

  return { unit, railRows, railX: RAIL_X, railW, corridorX, width, height, boxes, labels }
}

/** Цвета проводников по сети: фаза — красный, ноль — бирюзовый, PE — зелёный */
export const WIRE_STROKE: Record<WireNet, string> = {
  L1: '#ef2929',
  L2: '#ef2929',
  L3: '#ef2929',
  BUS: '#ef2929',
  N: '#087f9f',
  PE: '#2f9e44',
  CTRL: '#8a949b',
}

export const WIRE_LEGEND: ReadonlyArray<{ color: string; label: string }> = [
  { color: '#ef2929', label: 'Фазный проводник (L1–L3, шина)' },
  { color: '#087f9f', label: 'Нейтральный проводник (N)' },
  { color: '#2f9e44', label: 'Защитный проводник (PE)' },
  { color: '#8a949b', label: 'Цепь управления' },
]
