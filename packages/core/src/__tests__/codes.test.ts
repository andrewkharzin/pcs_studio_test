import { describe, expect, it } from 'vitest'
import {
  code128,
  codeChecksum,
  deviceCode,
  deviceCodeUrl,
  isValidDeviceCode,
  parseDeviceCode,
  projectIdFromKey,
  renderCode128SVG,
} from '../codes'

describe('коды аппаратов', () => {
  const projectId = '7f3a2b10-4c5d-4e6f-8a9b-0c1d2e3f4a5b'

  it('код детерминирован и повторяем', () => {
    const a = deviceCode(projectId, 'QF3')
    const b = deviceCode(projectId, 'QF3')
    expect(a).toBe(b)
    expect(a).toMatch(/^NCT-[0-9a-f]{32}-QF3-[A-Z0-9]{2}$/)
  })

  it('разбор возвращает исходный проект и аппарат', () => {
    const code = deviceCode(projectId, 'KM1')
    const parsed = parseDeviceCode(code)
    expect(parsed).not.toBeNull()
    expect(parsed?.valid).toBe(true)
    expect(parsed?.tag).toBe('KM1')
    expect(projectIdFromKey(parsed?.projectKey ?? '')).toBe(projectId)
    expect(isValidDeviceCode(code)).toBe(true)
  })

  it('подделанная контрольная сумма отсекается', () => {
    const code = deviceCode(projectId, 'QF1')
    const broken = `${code.slice(0, -2)}ZZ`
    expect(isValidDeviceCode(broken)).toBe(false)
  })

  it('ссылка ведёт на мобильную страницу устройства', () => {
    const code = deviceCode(projectId, 'QF1')
    expect(deviceCodeUrl(code, 'https://nocturne.app/')).toBe(`https://nocturne.app/device/${code}`)
  })

  it('переживает не-uuid локальный режим', () => {
    const code = deviceCode('demo', 'HL1')
    const parsed = parseDeviceCode(code)
    expect(parsed?.tag).toBe('HL1')
    expect(projectIdFromKey(parsed?.projectKey ?? '')).toBe('demo')
  })

  it('checksum всегда 2 символа', () => {
    expect(codeChecksum('x')).toHaveLength(2)
    expect(codeChecksum('a-very-long-input-string-1234567890')).toHaveLength(2)
  })
})

describe('Code128', () => {
  it('ширина одного пробела = 46 модулей (start + data + checksum + stop)', () => {
    expect(code128(' ').width).toBe(46)
  })

  it('начинается с бара в нуле и содержит бары', () => {
    const encoded = code128(deviceCode('demo', 'QF1'))
    expect(encoded.bars.length).toBeGreaterThan(10)
    expect(encoded.bars[0]).toEqual({ x: 0, width: 2 })
  })

  it('падает на неподдерживаемом символе', () => {
    expect(() => code128('жила')).toThrow()
  })

  it('рисует валидный svg', () => {
    const svg = renderCode128SVG(deviceCode('demo', 'QF1'))
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('<rect')
  })
})
