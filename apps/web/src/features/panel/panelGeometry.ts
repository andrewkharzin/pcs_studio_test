/**
 * Геометрия редактора щита (2D-план). Одна точка правды для канваса и для
 * размещения стикеров/кодов: координаты аппарата в мировых единицах листа.
 */

export const MOD_W = 28
export const MOD_H = 92
export const RAIL_GAP_Y = 148
export const PAD_X = 68
export const PAD_Y = 66

export interface ModuleAnchorInput {
  rail: number
  slot: number
  modules: number
}

export interface ModuleAnchor {
  x: number
  y: number
  w: number
  h: number
  /** Верх-центр аппарата — удобно для квадратного кода 1M */
  codeX: number
  codeY: number
}

/** Позиция аппарата на листе по рейке и слоту */
export function moduleAnchor(device: ModuleAnchorInput): ModuleAnchor {
  const w = Math.max(1, device.modules) * MOD_W - 3
  const x = PAD_X + (device.slot - 1) * MOD_W
  const y = PAD_Y + device.rail * RAIL_GAP_Y
  return { x, y, w, h: MOD_H, codeX: Math.round(x + (w - 28) / 2), codeY: Math.round(y + 4) }
}
