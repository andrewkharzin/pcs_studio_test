import { describe, expect, it } from 'vitest'
import {
  canonicalUnit,
  componentProblems,
  convertUnitValue,
  kindForCategory,
  mergeComponent,
  parseComponentName,
  parseNumeric,
  specFromRow,
  type ComponentSpec,
} from '../components'
import { basePriceFromGross, clientPrice, grossPrice } from '../pricing'

const breaker: ComponentSpec = {
  category: 'breaker',
  ratedCurrentA: 16,
  ratedVoltageV: 230,
  breakingCapacityKa: 6,
  widthModules: 1,
  poles: 1,
  price: 1200,
}

describe('convertUnitValue', () => {
  it('переводит отключающую способность из ампер в кА', () => {
    expect(convertUnitValue(4500, 'breakingCapacityKa', 'A')).toBe(4.5)
    expect(convertUnitValue(0.5, 'breakingCapacityKa', 'kA')).toBe(0.5)
  })

  it('переводит ток из мА и кА в амперы', () => {
    expect(convertUnitValue(30, 'ratedCurrentA', 'mA')).toBe(0.03)
    expect(convertUnitValue(1.5, 'ratedCurrentA', 'kA')).toBe(1500)
  })

  it('переводит миллиметры в модули DIN (18 мм)', () => {
    expect(convertUnitValue(54, 'widthModules', 'мм')).toBe(3)
    expect(convertUnitValue(1, 'widthModules', 'inch')).toBeCloseTo(1.411, 3)
  })

  it('переводит уставку УЗО из ампер в миллиамперы', () => {
    expect(convertUnitValue(0.03, 'diffMa', 'A')).toBe(30)
    expect(convertUnitValue(30, 'diffMa', 'mA')).toBe(30)
  })

  it('возвращает null для пустого значения', () => {
    expect(convertUnitValue(null, 'ratedCurrentA', 'A')).toBeNull()
    expect(convertUnitValue(undefined, 'ratedCurrentA', 'A')).toBeNull()
  })
})

describe('parseNumeric', () => {
  it('понимает запятую и пробелы', () => {
    expect(parseNumeric('12,5')).toBe(12.5)
    expect(parseNumeric(' 16 ')).toBe(16)
  })

  it('мусор превращает в null', () => {
    expect(parseNumeric('1 2,5')).toBeNull()
    expect(parseNumeric('')).toBeNull()
    expect(parseNumeric(null)).toBeNull()
  })
})

describe('mergeComponent', () => {
  it('сохраняет физику эталона и применяет оверрайды организации', () => {
    const merged = mergeComponent(breaker, { ratedCurrentA: 20, price: 990, name: 'своё' } as Partial<ComponentSpec>)
    expect(merged.ratedCurrentA).toBe(20)
    expect(merged.price).toBe(990)
    expect(merged.breakingCapacityKa).toBe(6)
    expect(merged.widthModules).toBe(1)
  })

  it('null в оверрайде не затирает значение эталона', () => {
    const merged = mergeComponent(breaker, { ratedCurrentA: null, price: null })
    expect(merged.ratedCurrentA).toBe(16)
    expect(merged.price).toBe(1200)
  })

  it('без эталона возвращает оверрайд как есть', () => {
    const merged = mergeComponent(null, { category: 'rcd', ratedCurrentA: 40, diffMa: 30 })
    expect(merged.category).toBe('rcd')
    expect(merged.ratedCurrentA).toBe(40)
    expect(merged.diffMa).toBe(30)
  })
})

describe('componentProblems', () => {
  it('корректный автомат проходит без замечаний', () => {
    expect(componentProblems(breaker)).toEqual([])
  })

  it('УЗО без уставки и ширины — с замечаниями', () => {
    const problems = componentProblems({ category: 'rcd', ratedCurrentA: 40, breakingCapacityKa: 6 })
    expect(problems).toContain('Ширина в модулях DIN должна быть 1…12')
    expect(problems).toContain('Для УЗО/АВДТ нужна уставка по току утечки, мА')
  })

  it('без тока и кА — два замечания', () => {
    const problems = componentProblems({ category: 'breaker', widthModules: 1 })
    expect(problems).toContain('Не указан номинальный ток, А')
    expect(problems).toContain('Укажите отключающую способность, кА')
  })
})

describe('совместимость с панелью', () => {
  it('категории маппятся в типы аппаратов', () => {
    expect(kindForCategory('breaker')).toBe('mcb')
    expect(kindForCategory('rcd')).toBe('rcd')
    expect(kindForCategory('contactor')).toBe('contactor')
    expect(kindForCategory('unknown')).toBe('other')
  })

  it('specFromRow собирает спецификацию и тип аппарата', () => {
    const spec = specFromRow({
      category: 'rcbo',
      rated_current_a: 16,
      rated_voltage_v: 230,
      breaking_capacity_ka: 6,
      width_modules: 2,
      poles: 2,
      diff_ma: 30,
      price: 5200,
    })
    expect(spec.kind).toBe('rcbo')
    expect(spec.widthModules).toBe(2)
    expect(spec.diffMa).toBe(30)
  })

  it('канонические единицы полей', () => {
    expect(canonicalUnit('ratedCurrentA')).toBe('A')
    expect(canonicalUnit('widthModules')).toBe('modules')
  })
})

describe('parseComponentName (SUBPART02)', () => {
  it('разбирает артикул EKF: AV-6 1P 10A (B) 6kA', () => {
    const parsed = parseComponentName('AV-6 1P 10A (B) 6kA')
    expect(parsed.sku).toBe('AV-6')
    expect(parsed.poles).toBe(1)
    expect(parsed.ratedCurrentA).toBe(10)
    expect(parsed.curve).toBe('B')
    expect(parsed.breakingCapacityKa).toBe(6)
  })

  it('понимает слитную запись C16 и кА отдельно', () => {
    const parsed = parseComponentName('Автомат C16 1P 6кА')
    expect(parsed.ratedCurrentA).toBe(16)
    expect(parsed.curve).toBe('C')
    expect(parsed.poles).toBe(1)
    expect(parsed.breakingCapacityKa).toBe(6)
  })

  it('достаёт уставку и тип УЗО', () => {
    const parsed = parseComponentName('УЗО 40А 30мА 2P тип A')
    expect(parsed.ratedCurrentA).toBe(40)
    expect(parsed.diffMa).toBe(30)
    expect(parsed.poles).toBe(2)
    expect(parsed.rcdType).toBe('A')
  })

  it('переводит ширину из миллиметров в модули', () => {
    const parsed = parseComponentName('Клемма 54мм 1M')
    expect(parsed.widthModules).toBe(1)
  })

  it('не ломается на пустой строке', () => {
    expect(parseComponentName('')).toEqual({})
  })
})

describe('цены: база без НДС и цена клиента', () => {
  it('выделает базовую цену из цены с НДС', () => {
    expect(basePriceFromGross(120, 0.2)).toBe(100)
    expect(basePriceFromGross(100, 0.2, 'base')).toBe(100)
  })

  it('считает цену с НДС из базы', () => {
    expect(grossPrice(100, 0.2)).toBe(120)
  })

  it('цена клиента: бренд, скидка и НДС', () => {
    expect(clientPrice(100)).toBe(120)
    expect(clientPrice(100, { discountPct: 15 })).toBe(102)
    expect(clientPrice(100, { brandMult: 1.35 })).toBe(162)
    expect(clientPrice(100, { brandMult: 1.35, discountPct: 10 })).toBe(145.8)
    expect(clientPrice(100, { vatRate: 0 })).toBe(100)
  })
})

