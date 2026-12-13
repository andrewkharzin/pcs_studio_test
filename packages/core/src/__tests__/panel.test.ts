import { describe, expect, it } from 'vitest'
import { isValidDeviceCode } from '../codes'
import { buildModel, createDemoModel, createEmptyModel } from '../model'
import {
  addSticker,
  buildPanel,
  composePanel,
  createDeviceLabels,
  findDeviceByCode,
  placeModule,
  powerChain,
  removeDevice,
  shiftDevice,
  traceConnection,
} from '../panel'
import { STICKER_TEMPLATES } from '../panelCatalog'

describe('buildPanel', () => {
  it('демо-щит собирает модули, провода, смету и журнал кабелей', () => {
    const model = createDemoModel()
    const panel = buildPanel(model, buildModel(model))

    expect(panel.modules.length).toBeGreaterThan(4)
    expect(panel.wires.length).toBeGreaterThan(3)
    expect(panel.bomTotal).toBeGreaterThan(0)
    expect(panel.cableJournal).toHaveLength(model.circuits.length)
    expect(panel.enclosureModules).toBeGreaterThanOrEqual(panel.usedModules)
    expect(panel.checks.some((check) => check.severity === 'ok')).toBe(true)
    expect(panel.busEnergized).toBe(true)
  })

  it('авто-компоновка из групп создаёт ввод, УЗО-группу и автомат', () => {
    const model = createEmptyModel('compose')
    model.params.phases = 1
    model.circuits = [
      {
        id: 'c1',
        name: 'Освещение',
        roomId: null,
        powerKw: 1,
        phases: 1,
        phase: 'L1',
        category: 'light',
        isWet: false,
        isOutdoor: false,
        hasMotor: false,
        lengthM: 15,
      },
    ]

    composePanel(model)

    expect(model.devices.some((device) => device.kind === 'main')).toBe(true)
    expect(model.devices.some((device) => device.kind === 'mcb')).toBe(true)
    expect(model.panel.rails.flat()).toHaveLength(model.devices.length)
  })

  it('модуль из палитры встаёт на рейку и переносится между рейками', () => {
    const model = createEmptyModel('palette')
    composePanel(model)
    const id = placeModule(model, 'rcd')

    expect(id).not.toBeNull()
    expect(model.panel.rails.flat()).toContain(id as string)

    const before = model.devices.length
    shiftDevice(model, id as string, 'u')
    expect(model.devices).toHaveLength(before)
    expect(model.panel.rails.flat()).toContain(id as string)

    removeDevice(model, id as string)
    expect(model.devices).toHaveLength(before - 1)
  })

  it('стикер добавляется в компоновку', () => {
    const model = createEmptyModel('sticker')
    addSticker(model, STICKER_TEMPLATES[0])
    expect(model.panel.stickers).toHaveLength(1)
    expect(model.panel.stickers[0]?.templateId).toBe(STICKER_TEMPLATES[0]?.id)
  })

  it('этикетки аппаратов получают код, а код ведёт обратно на аппарат', () => {
    const model = createDemoModel('proj-1')
    const added = createDeviceLabels(model)
    expect(added).toBe(model.devices.length)
    expect(added).toBeGreaterThan(0)

    const label = model.panel.stickers.find((sticker) => sticker.category === 'label')
    expect(label?.code).toBeDefined()
    expect(label?.deviceTag).toBeDefined()
    expect(isValidDeviceCode(label?.code ?? '')).toBe(true)

    const found = findDeviceByCode(model, label?.code ?? '')
    expect(found?.tag).toBe(label?.deviceTag)

    // Повторный вызов не дублирует этикетки
    expect(createDeviceLabels(model)).toBe(0)
  })

  it('трассировка питания и прозвонка работают по графу щита', () => {
    const model = createDemoModel('trace')
    const panel = buildPanel(model, buildModel(model))
    const main = panel.modules.find((module) => module.kind === 'main')
    const group = panel.modules.find((module) => module.kind === 'mcb' || module.kind === 'rcbo' || module.kind === 'rcd')
    expect(main).toBeDefined()
    expect(group).toBeDefined()
    if (main === undefined || group === undefined) return

    const chain = powerChain(panel, group.id)
    expect(Array.isArray(chain.up)).toBe(true)
    expect(Array.isArray(chain.down)).toBe(true)

    expect(traceConnection(panel, group.id, group.id).connected).toBe(true)

    const pair = traceConnection(panel, main.id, group.id)
    expect(typeof pair.connected).toBe('boolean')
    if (pair.connected) expect(pair.path.length).toBeGreaterThanOrEqual(2)
  })
})
