import { buildModel, buildPanel, DEFAULT_PANEL_SIM, type PanelDerived, type ProjectModel, type WireNet } from '@nocturne/core'

/**
 * Данные для SDVV вне React-компонентов: расчёт щита и палитра проводников.
 * Вынесено отдельно, чтобы файл листа экспортировал только компоненты (fast refresh).
 */

/** Полный расчёт щита для SDVV: лист и карточка устройства используют один снапшот */
export function sddvPanel(model: ProjectModel): PanelDerived {
  return buildPanel(model, buildModel(model), DEFAULT_PANEL_SIM)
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
