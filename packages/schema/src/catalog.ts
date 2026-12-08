import { z } from 'zod'

/**
 * Схемы каталога (feat02 / SUBPART02).
 *
 * `importRowSchema` описывает «грязную» строку прайса: любые колонки, значения —
 * строки/числа/null. Нормализация и проверки физики живут в БД (`catalog.transform_staging`)
 * и в `@nocturne/core/components`; zod отсекает структурный мусор (не объект, не те числа)
 * ещё до отправки в базу.
 */

export const componentCategorySchema = z.enum([
  'breaker',
  'rcbo',
  'rcd',
  'contactor',
  'relay',
  'spd',
  'meter',
  'terminal',
  'other',
])

export const stagingStatusSchema = z.enum(['new', 'parsed', 'needs_review', 'accepted', 'rejected'])

/** Строка прайса как она пришла: произвольный набор колонок */
export const importRowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))

export type ImportRowInput = z.infer<typeof importRowSchema>

const optionalNumber = z.number().finite().nullish()

/** Разобранные поля строки staging (jsonb `parsed`) */
export const parsedComponentSchema = z.object({
  sku: z.string().min(1).max(64),
  name: z.string().min(1).max(160),
  manufacturer: z.string().max(120).nullish(),
  category: z.string().min(3).max(32),
  current: optionalNumber,
  voltage: optionalNumber,
  ka: optionalNumber,
  width: z.number().int().min(1).max(12).nullish(),
  poles: z.number().int().min(1).max(4).nullish(),
  diff: optionalNumber,
  curve: z.enum(['B', 'C', 'D']).nullish(),
  price: optionalNumber,
  price_base: optionalNumber,
  vat_rate: optionalNumber,
})

export type ParsedComponentInput = z.infer<typeof parsedComponentSchema>

/** Строка очереди валидации, как её отдаёт `catalog_staging_list` */
export const stagingRowSchema = z.object({
  id: z.string().uuid(),
  batch_id: z.string().uuid(),
  row_index: z.number().int().nonnegative(),
  raw: z.record(z.string(), z.unknown()),
  parsed: parsedComponentSchema.partial(),
  status: stagingStatusSchema,
  problems: z.array(z.string()).default([]),
  match_score: z.number().min(0).max(1).nullish(),
  matched_component_id: z.string().uuid().nullish(),
  edited: z.record(z.string(), z.unknown()).nullish(),
  note: z.string().nullish(),
  created_at: z.string(),
  updated_at: z.string(),
})

export type StagingRowInput = z.infer<typeof stagingRowSchema>

/** Подсказка привязки к эталону (pg_trgm + совпадение характеристик) */
export const baseSuggestionSchema = z.object({
  id: z.string().uuid(),
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  score: z.number().min(0).max(1),
})

export type BaseSuggestion = z.infer<typeof baseSuggestionSchema>

/** Правка строки в очереди валидации (то, что разрешено менять руками) */
export const stagingEditSchema = z
  .object({
    sku: z.string().min(1).max(64),
    name: z.string().min(1).max(160),
    category: componentCategorySchema,
    current: optionalNumber,
    voltage: optionalNumber,
    ka: optionalNumber,
    width: z.number().int().min(1).max(12).nullish(),
    poles: z.number().int().min(1).max(4).nullish(),
    diff: optionalNumber,
    price: optionalNumber,
  })
  .partial()

export type StagingEditInput = z.infer<typeof stagingEditSchema>

/** Колонки файла и поля канона — для экрана «Маппинг колонок» с drag&drop */
export const mappingFieldsSchema = z.record(z.string(), z.string().min(1).max(64))
