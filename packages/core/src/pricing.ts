/**
 * Цены каталога (feat02 / SUBPART02).
 *
 * В прайсе хранится **базовая цена без НДС**, а цена клиента считается на лету:
 * база × множитель бренда × (1 − скидка) × (1 + НДС). Поэтому смена политики скидок
 * не требует переимпорта прайса — это ключевой совет из SUBPART02.
 */

export interface PricePolicy {
  /** Ставка НДС, доля: 0.2 = 20% */
  vatRate?: number
  /** Персональная скидка клиента, проценты: 15 = −15% */
  discountPct?: number
  /** Множитель бренда (как `catalog.brands.price_mult`) */
  brandMult?: number
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** Цена прайса → базовая без НДС (зеркало `catalog.price_split`) */
export function basePriceFromGross(gross: number, vatRate = 0.2, mode: 'gross' | 'base' = 'gross'): number {
  if (!Number.isFinite(gross)) return 0
  if (mode === 'base') return round2(gross)
  return round2(gross / (1 + (Number.isFinite(vatRate) ? vatRate : 0.2)))
}

/** Базовая цена → цена с НДС (без скидки клиента) */
export function grossPrice(base: number, vatRate = 0.2): number {
  if (!Number.isFinite(base)) return 0
  return round2(base * (1 + (Number.isFinite(vatRate) ? vatRate : 0.2)))
}

/** Итоговая цена для клиента: база × бренд × скидка × НДС */
export function clientPrice(base: number, policy: PricePolicy = {}): number {
  if (!Number.isFinite(base)) return 0
  const brand = policy.brandMult === undefined || !Number.isFinite(policy.brandMult) ? 1 : policy.brandMult
  const discount = policy.discountPct === undefined || !Number.isFinite(policy.discountPct) ? 0 : policy.discountPct
  const vatRate = policy.vatRate === undefined || !Number.isFinite(policy.vatRate) ? 0.2 : policy.vatRate
  const withVat = base * brand * (1 - discount / 100) * (1 + vatRate)
  return round2(withVat)
}
