import { z } from 'zod'

export const orgRoleSchema = z.enum(['owner', 'admin', 'engineer', 'viewer'])
export const planTierSchema = z.enum(['free', 'pro', 'studio', 'enterprise'])
export const subStatusSchema = z.enum(['trialing', 'active', 'past_due', 'canceled', 'incomplete'])

export const objectTypeSchema = z.enum(['house', 'flat', 'comm', 'ind', 'tech'])
export const phaseCountSchema = z.union([z.literal(1), z.literal(3)])
export const earthSystemSchema = z.enum(['TN-S', 'TN-C-S', 'TT'])
export const entrySchema = z.enum(['cable', 'air'])
export const ipSchema = z.enum(['IP31', 'IP54', 'IP65'])

/** Параметры паспорта объекта (projects.params) */
export const projectParamsSchema = z.object({
  name: z.string().min(1).max(120),
  objectType: objectTypeSchema,
  phases: phaseCountSchema,
  earth: earthSystemSchema,
  entry: entrySchema,
  ip: ipSchema,
  powerKw: z.number().min(1).max(400),
  cos: z.number().min(0.5).max(1),
  demandFactor: z.number().min(0.1).max(1),
})

export const projectStatusSchema = z.enum(['draft', 'review', 'approved', 'archived'])

export const projectSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  name: z.string().min(1).max(160),
  objectType: objectTypeSchema,
  coreVersion: z.string().default('3.0.0'),
  revision: z.number().int().positive(),
  status: projectStatusSchema,
  params: projectParamsSchema,
})

export type OrgRole = z.infer<typeof orgRoleSchema>
export type PlanTier = z.infer<typeof planTierSchema>
export type SubStatus = z.infer<typeof subStatusSchema>
export type ObjectType = z.infer<typeof objectTypeSchema>
export type PhaseCount = z.infer<typeof phaseCountSchema>
export type ProjectParams = z.infer<typeof projectParamsSchema>
export type ProjectInput = z.infer<typeof projectSchema>

/** Квоты тарифной сетки — используются клиентом (UX) и Edge Function (безопасность) */
export const PLAN_LIMITS = {
  free: { projects: 3, pdf: 5, seats: 1, devices: 24, customSku: 0 },
  pro: { projects: 50, pdf: 200, seats: 3, devices: 120, customSku: 50 },
  studio: { projects: 500, pdf: 2000, seats: 15, devices: 400, customSku: 500 },
  enterprise: {
    projects: Number.POSITIVE_INFINITY,
    pdf: Number.POSITIVE_INFINITY,
    seats: 100,
    devices: Number.POSITIVE_INFINITY,
    customSku: Number.POSITIVE_INFINITY,
  },
} as const

export type PlanLimits = (typeof PLAN_LIMITS)[PlanTier]
