import { describe, expect, it } from 'vitest'
import { buildModel, createDemoModel, createEmptyModel } from '../model'
import { renderSingleLineSVG } from '../render'

describe('однолинейная схема', () => {
  it('рисует группы, шины и легенду', () => {
    const svg = renderSingleLineSVG(buildModel(createDemoModel()), { width: 860, theme: 'dark', title: 'Дом' })
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('Однолинейная схема')
    expect(svg).toContain('L1')
    expect(svg).toContain('PE')
    expect(svg).toContain('контур УЗО')
    expect(svg).toContain('Дом')
  })

  it('пустая модель не падает и сообщает об отсутствии групп', () => {
    const svg = renderSingleLineSVG(buildModel(createEmptyModel()))
    expect(svg).toContain('Нет групп')
  })

  it('однофазный проект рисует одну фазную шину', () => {
    const svg = renderSingleLineSVG(buildModel(createDemoModel()), { phases: 1 })
    expect(svg).toContain('>L1<')
    expect(svg).not.toContain('>L3<')
  })
})
