import { z } from 'zod'
import { consumerCategorySchema, phaseLabelSchema, wiringMethodSchema } from './circuit'
import { phaseCountSchema } from './project'

export const wireNetSchema = z.enum(['L1', 'L2', 'L3', 'N', 'PE', 'BUS', 'CTRL'])
export const stickerCategorySchema = z.enum(['brand', 'consumer', 'special', 'label', 'code'])
export const stickerShapeSchema = z.enum(['badge', 'hazard', 'plaque', 'round', 'code'])
export const stickerIconSchema = z.enum([
  'lamp',
  'plug',
  'flame',
  'snowflake',
  'droplets',
  'car',
  'wifi',
  'shield',
  'zap',
  'fan',
  'lock',
  'award',
  'earth',
  'kitchen',
  'gate',
  'cpu',
])

export const panelDeviceKindSchema = z.enum([
  'main',
  'rcd',
  'rcbo',
  'mcb',
  'contactor',
  'relay',
  'meter',
  'terminal',
  'spd',
  'lamp',
  'timer',
  'switch',
  'blank',
  'other',
])

export const stickerTemplateSchema = z.object({
  id: z.string().min(1),
  category: stickerCategorySchema,
  title: z.string().min(1).max(40),
  subtitle: z.string().max(40).optional(),
  icon: stickerIconSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  bg: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  brandKey: z.string().max(16).optional(),
  shape: stickerShapeSchema.optional(),
  custom: z.boolean().optional(),
  deviceTag: z.string().max(24).optional(),
  code: z.string().max(64).optional(),
})

export const placedStickerSchema = stickerTemplateSchema.extend({
  templateId: z.string().min(1),
  x: z.number().min(0).max(4000),
  y: z.number().min(0).max(4000),
  scale: z.number().min(0.4).max(2.5).default(1),
  onCover: z.boolean().default(true),
  rotation: z.number().min(-360).max(360).optional(),
  locked: z.boolean().optional(),
  z: z.number().int().optional(),
})

export const panelCustomWireSchema = z.object({
  id: z.string().min(1),
  fromDev: z.string().min(1),
  fromPin: z.string().min(1),
  toDev: z.string().min(1),
  toPin: z.string().min(1),
  color: wireNetSchema,
  sectionMm2: z.number().positive(),
  label: z.string().max(120).optional(),
})

export const projectDeviceSchema = z.object({
  id: z.string().min(1),
  circuitId: z.string().min(1).nullable(),
  kind: panelDeviceKindSchema,
  tag: z.string().min(1).max(24),
  modules: z.number().int().min(1).max(12),
  rail: z.number().int().nonnegative(),
  slot: z.number().int().nonnegative(),
  state: z.enum(['on', 'off', 'tripped']),
  price: z.number().nonnegative(),
  name: z.string().max(120).optional(),
  rating: z.string().max(40).optional(),
  amps: z.number().nonnegative().optional(),
  poles: z.string().max(8).optional(),
  ka: z.number().nonnegative().optional(),
  diffMa: z.number().nonnegative().optional(),
  parentId: z.string().min(1).nullable().optional(),
  phase: z.enum(['L1', 'L2', 'L3', '3ф']).optional(),
  testable: z.boolean().optional(),
  article: z.string().max(60).optional(),
  info: z.string().max(160).optional(),
  custom: z.boolean().optional(),
})

export const panelConfigSchema = z.object({
  railModules: z.union([z.literal(12), z.literal(18), z.literal(24)]).default(18),
  brand: z.string().min(1).max(24).default('se'),
  reservePct: z.number().min(0).max(100).default(20),
  options: z
    .object({
      main: z.boolean().default(true),
      spd: z.boolean().default(true),
      relay: z.boolean().default(true),
      meter: z.boolean().default(true),
    })
    .default({ main: true, spd: true, relay: true, meter: true }),
  rails: z.array(z.array(z.string())).default([]),
  stickers: z.array(placedStickerSchema).default([]),
  templates: z.array(stickerTemplateSchema).default([]),
  customWires: z.array(panelCustomWireSchema).default([]),
  hiddenWires: z.array(z.string()).default([]),
})

/** Снимок компоновки щита — projects.layout */
export const projectLayoutSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]).default(1),
  panel: panelConfigSchema,
  devices: z.array(projectDeviceSchema).default([]),
  /**
   * Структура объекта (v2): этажи → помещения → потребители → группы.
   * Разбирается отдельной схемой, чтобы битое поле не убивало весь снапшот щита.
   */
  structure: z.unknown().optional(),
})


export type PanelConfigInput = z.infer<typeof panelConfigSchema>
export type ProjectLayoutInput = z.infer<typeof projectLayoutSchema>
export type PlacedStickerInput = z.infer<typeof placedStickerSchema>
export type ProjectDeviceInput = z.infer<typeof projectDeviceSchema>

/**
 * Структура объекта в projects.layout.structure (версия снапшота 2).
 *
 * Числовые/строковые поля восстановлены через `.catch(...)`: пользователь может
 * оставить пустое поле, и один кривой ввод не должен обнулять весь объект при
 * чтении из БД. id остаётся строгим — без него строку не к чему привязать.
 */
export const projectFloorSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(80).catch('Этаж'),
  level: z.number().int().min(-5).max(200).catch(0),
})

export const projectRoomSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1).nullable().catch(null),
  name: z.string().max(80).catch('Помещение'),
  area: z.number().min(0).max(100000).catch(18),
  perimeter: z.number().min(0).max(10000).catch(17),
  height: z.number().min(0).max(20).catch(3),
  distance: z.number().min(0).max(10000).catch(12),
  wiringMethod: wiringMethodSchema.catch('hidden'),
  wetness: z.union([z.literal(0), z.literal(1), z.literal(2)]).catch(0),
  demandFactor: z.number().min(0.1).max(1).catch(0.7),
})

export const projectConsumerSchema = z.object({
  id: z.string().min(1),
  roomId: z.string().min(1),
  name: z.string().max(80).catch('Потребитель'),
  powerKw: z.number().min(0).max(1000).catch(0.1),
  qty: z.number().int().min(1).max(200).catch(1),
  phases: phaseCountSchema.catch(1),
  category: consumerCategorySchema.catch('socket'),
  inrush: z.boolean().catch(false),
})

export const projectCircuitSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(120).catch('Группа'),
  roomId: z.string().min(1).nullable().catch(null),
  powerKw: z.number().min(0).max(10000).catch(0),
  phases: phaseCountSchema.catch(1),
  phase: phaseLabelSchema.catch('L1'),
  category: consumerCategorySchema.catch('socket'),
  isWet: z.boolean().catch(false),
  isOutdoor: z.boolean().catch(false),
  hasMotor: z.boolean().catch(false),
  lengthM: z.number().min(0).max(10000).catch(20),
  breakerOverride: z.number().int().positive().optional(),
  cableOverride: z.number().positive().optional(),
})

export const projectStructureSchema = z.object({
  floors: z.array(projectFloorSchema).default([]),
  rooms: z.array(projectRoomSchema).default([]),
  consumers: z.array(projectConsumerSchema).default([]),
  circuits: z.array(projectCircuitSchema).default([]),
})

export type ProjectFloorInput = z.infer<typeof projectFloorSchema>
export type ProjectRoomInput = z.infer<typeof projectRoomSchema>
export type ProjectConsumerInput = z.infer<typeof projectConsumerSchema>
export type ProjectCircuitInput = z.infer<typeof projectCircuitSchema>
export type ProjectStructureInput = z.infer<typeof projectStructureSchema>

