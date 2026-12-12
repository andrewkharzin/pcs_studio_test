import { describe, expect, it } from 'vitest'
import { buildModel } from '../model'
import {
  addConsumer,
  addFloor,
  addRoom,
  createObjectModel,
  createObjectTemplate,
  removeFloor,
  removeRoom,
} from '../objectTemplates'

describe('шаблоны объектов', () => {
  it('дом создаёт этажи и помещения на каждом', () => {
    const model = createObjectModel({ id: 'p1', name: 'Коттедж', kind: 'house', floors: 3, roomsPerFloor: 2 })
    expect(model.params.objectType).toBe('house')
    expect(model.floors.map((floor) => floor.name)).toEqual(['Этаж 1', 'Этаж 2', 'Этаж 3'])
    expect(model.rooms).toHaveLength(6)
    // Трасса растёт с этажом — это влияет на расчёт ΔU
    expect(model.rooms[4]?.distance).toBeGreaterThan(model.rooms[0]?.distance ?? 0)
    expect(model.rooms.every((room) => model.floors.some((floor) => floor.id === room.floorId))).toBe(true)
  })

  it('квартира создаёт комнаты в одном контейнере', () => {
    const model = createObjectModel({ id: 'p2', name: 'Квартира', kind: 'flat', rooms: 4 })
    expect(model.params.objectType).toBe('flat')
    expect(model.params.phases).toBe(1)
    expect(model.floors).toHaveLength(1)
    expect(model.rooms.map((room) => room.name)).toEqual(['Комната 1', 'Комната 2', 'Комната 3', 'Комната 4'])
  })

  it('мастер создания перекрывает инженерные параметры шаблона', () => {
    const model = createObjectModel({
      id: 'p2b',
      name: 'Квартира с электроплитой',
      kind: 'flat',
      rooms: 2,
      params: { phases: 3, powerKw: 21, earth: 'TN-S', ip: 'IP31', cos: 0.92, demandFactor: 0.85 },
    })
    expect(model.params.name).toBe('Квартира с электроплитой')
    expect(model.params.phases).toBe(3)
    expect(model.params.powerKw).toBe(21)
    expect(model.params.earth).toBe('TN-S')
    expect(model.params.ip).toBe('IP31')
    expect(model.params.cos).toBe(0.92)
    expect(model.params.demandFactor).toBe(0.85)
  })

  it('техпомещение — одна комната без этажа', () => {
    const model = createObjectModel({ id: 'p3', name: 'Щитовая', kind: 'tech' })
    expect(model.params.objectType).toBe('tech')
    expect(model.floors).toHaveLength(0)
    expect(model.rooms).toHaveLength(1)
    expect(model.rooms[0]?.floorId).toBeNull()
    expect(model.rooms[0]?.wetness).toBe(1)
  })

  it('структура попадает в производные значения', () => {
    const model = createObjectModel({ id: 'p4', name: 'Дом', kind: 'house', floors: 2 })
    const derived = buildModel(model)
    expect(derived.floors).toBe(2)
    expect(derived.rooms).toBe(2)
    expect(derived.areaM2).toBeGreaterThan(0)
  })

  it('ids этажей и помещений уникальны', () => {
    const template = createObjectTemplate({ name: 'Дом', kind: 'house', floors: 2, roomsPerFloor: 3 })
    const ids = [...template.floors.map((floor) => floor.id), ...template.rooms.map((room) => room.id)]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('удаление этажа чистит помещения и потребителей', () => {
    const model = createObjectModel({ id: 'p5', name: 'Дом', kind: 'house', floors: 2 })
    const firstFloor = model.floors[0]
    expect(firstFloor).toBeDefined()
    if (firstFloor === undefined) return

    const roomId = model.rooms.find((room) => room.floorId === firstFloor.id)?.id
    expect(roomId).toBeDefined()
    if (roomId === undefined) return

    addConsumer(model, roomId)
    expect(model.consumers).toHaveLength(1)

    removeFloor(model, firstFloor.id)
    expect(model.floors).toHaveLength(1)
    expect(model.rooms.some((room) => room.id === roomId)).toBe(false)
    expect(model.consumers).toHaveLength(0)
  })

  it('addFloor/addRoom/addConsumer и removeRoom работают на точечных правках', () => {
    const model = createObjectModel({ id: 'p6', name: 'Техпомещение', kind: 'tech' })
    const floor = addFloor(model)
    const room = addRoom(model, floor.id)
    expect(room.floorId).toBe(floor.id)

    const consumer = addConsumer(model, room.id)
    expect(consumer.roomId).toBe(room.id)

    removeRoom(model, room.id)
    expect(model.consumers).toHaveLength(0)
  })
})
