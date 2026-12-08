import {
  addConsumer,
  addFloor,
  addRoom,
  applyObjectTemplate,
  removeConsumer,
  removeFloor,
  removeRoom,
  type Consumer,
  type ConsumerCategory,
  type ObjectKind,
  type Room,
  type WiringMethod,
} from '@nocturne/core'
import { Button, EmptyState, Panel } from '@nocturne/ui'
import { useMemo } from 'react'
import { useProject } from '@/features/project/store'
import './object.css'

const CATEGORY_LABEL: Record<ConsumerCategory, string> = {
  light: 'Освещение',
  socket: 'Розетки',
  wet: 'Влажная зона',
  ev: 'ЭЗС',
  motor: 'Двигатель',
  hvac: 'Климат',
  other: 'Прочее',
}

const WIRING_LABEL: Record<WiringMethod, string> = {
  hidden: 'Скрытая',
  conduit: 'Гофра',
  tray: 'Лоток',
}

const WETNESS_LABEL: Readonly<Record<0 | 1 | 2, string>> = {
  0: 'Сухое',
  1: 'Влажное',
  2: 'Мокрое',
}

const TEMPLATES: ReadonlyArray<{ kind: ObjectKind; label: string; hint: string }> = [
  { kind: 'house', label: 'Дом', hint: 'этажи' },
  { kind: 'flat', label: 'Квартира', hint: 'комнаты' },
  { kind: 'tech', label: 'Техпомещение', hint: 'щитовая' },
  { kind: 'comm', label: 'Коммерция', hint: 'залы' },
]

function toNumber(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

/**
 * Ведение структуры объекта: этажи (дом), помещения (квартира, техпомещение),
 * потребители по помещениям. Все правки идут через immer-патчи стора, поэтому
 * автосохранение в projects.layout.structure и пересчёт ядра происходят сразу.
 */
export function ObjectStructure() {
  const model = useProject((s) => s.model)
  const mutate = useProject((s) => s.mutate)
  const derived = useProject((s) => s.derived)

  const roomsByFloor = useMemo(() => {
    const map = new Map<string | null, Room[]>()
    map.set(null, [])
    for (const floor of model.floors) map.set(floor.id, [])
    for (const room of model.rooms) {
      const bucket = map.get(room.floorId)
      if (bucket !== undefined) bucket.push(room)
      else map.get(null)?.push(room)
    }
    return map
  }, [model.floors, model.rooms])

  const consumersByRoom = useMemo(() => {
    const map = new Map<string, Consumer[]>()
    for (const consumer of model.consumers) {
      const list = map.get(consumer.roomId)
      if (list === undefined) map.set(consumer.roomId, [consumer])
      else list.push(consumer)
    }
    return map
  }, [model.consumers])

  const unattached = roomsByFloor.get(null) ?? []
  const firstRoomId = model.rooms[0]?.id ?? null

  function updateFloor(floorId: string, name: string) {
    mutate((draft) => {
      const floor = draft.floors.find((item) => item.id === floorId)
      if (floor !== undefined) floor.name = name
    })
  }

  function updateRoom(roomId: string, patch: Partial<Room>) {
    mutate((draft) => {
      const room = draft.rooms.find((item) => item.id === roomId)
      if (room !== undefined) Object.assign(room, patch)
    })
  }

  function updateConsumer(consumerId: string, patch: Partial<Consumer>) {
    mutate((draft) => {
      const consumer = draft.consumers.find((item) => item.id === consumerId)
      if (consumer !== undefined) Object.assign(consumer, patch)
    })
  }

  function dropFloor(floorId: string, name: string) {
    const rooms = roomsByFloor.get(floorId) ?? []
    if (rooms.length > 0 && !window.confirm(`Удалить «${name}» вместе с ${rooms.length} помещ. и их потребителями?`)) return
    mutate((draft) => removeFloor(draft, floorId))
  }

  function dropRoom(roomId: string, name: string) {
    if (!window.confirm(`Удалить помещение «${name}» вместе с потребителями?`)) return
    mutate((draft) => removeRoom(draft, roomId))
  }

  function applyTemplate(kind: ObjectKind) {
    const label = TEMPLATES.find((item) => item.kind === kind)?.label ?? 'шаблон'
    const ok = window.confirm(
      `Заменить структуру объекта шаблоном «${label}»? Текущие этажи, помещения, потребители и аппараты щита будут удалены.`,
    )
    if (!ok) return
    mutate((draft) => applyObjectTemplate(draft, { name: draft.params.name, kind }))
  }

  function addConsumerTo(roomId: string) {
    mutate((draft) => {
      addConsumer(draft, roomId)
    })
  }

  function renderRooms(rooms: Room[]) {
    if (rooms.length === 0) return <p className="obj-note">Помещений нет — добавьте первое.</p>

    return (
      <div className="tw">
        <table className="obj-table">
          <thead>
            <tr>
              <th>Помещение</th>
              <th>S, м²</th>
              <th>P, м</th>
              <th>H, м</th>
              <th>Трасса, м</th>
              <th>Проводка</th>
              <th>Влажность</th>
              <th>Ku</th>
              <th aria-label="Удалить" />
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => (
              <tr key={room.id}>
                <td>
                  <input
                    type="text"
                    value={room.name}
                    maxLength={80}
                    aria-label="Название помещения"
                    onChange={(event) => updateRoom(room.id, { name: event.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={room.area}
                    aria-label="Площадь, м²"
                    onChange={(event) =>
                      updateRoom(room.id, { area: toNumber(event.target.value, room.area, 0, 100000) })
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={room.perimeter}
                    aria-label="Периметр, м"
                    onChange={(event) =>
                      updateRoom(room.id, { perimeter: toNumber(event.target.value, room.perimeter, 0, 10000) })
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.1}
                    value={room.height}
                    aria-label="Высота, м"
                    onChange={(event) =>
                      updateRoom(room.id, { height: toNumber(event.target.value, room.height, 0, 20) })
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={room.distance}
                    aria-label="Длина трассы, м"
                    onChange={(event) =>
                      updateRoom(room.id, { distance: toNumber(event.target.value, room.distance, 0, 10000) })
                    }
                  />
                </td>
                <td>
                  <select
                    value={room.wiringMethod}
                    aria-label="Способ прокладки"
                    onChange={(event) => updateRoom(room.id, { wiringMethod: event.target.value as WiringMethod })}
                  >
                    {Object.entries(WIRING_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    value={room.wetness}
                    aria-label="Влажность"
                    onChange={(event) => updateRoom(room.id, { wetness: Number(event.target.value) as 0 | 1 | 2 })}
                  >
                    {[0, 1, 2].map((value) => (
                      <option key={value} value={value}>
                        {WETNESS_LABEL[value as 0 | 1 | 2]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={room.demandFactor}
                    aria-label="Коэффициент спроса"
                    onChange={(event) =>
                      updateRoom(room.id, {
                        demandFactor: toNumber(event.target.value, room.demandFactor, 0.1, 1),
                      })
                    }
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="obj-del"
                    aria-label={`Удалить ${room.name}`}
                    title="Удалить помещение"
                    onClick={() => dropRoom(room.id, room.name)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      <Panel
        title="Структура объекта"
        subtitle={`${model.floors.length} этаж. · ${model.rooms.length} помещ. · ${derived.areaM2} м²`}
        actions={
          <div className="acts">
            {TEMPLATES.map((template) => (
              <Button
                key={template.kind}
                variant="ghost"
                size="sm"
                title={`Шаблон: ${template.label} (${template.hint})`}
                onClick={() => applyTemplate(template.kind)}
              >
                {template.label}
              </Button>
            ))}
            <Button
              size="sm"
              onClick={() =>
                mutate((draft) => {
                  addFloor(draft)
                })
              }
            >
              Добавить этаж
            </Button>
          </div>
        }
      >
        {model.floors.length === 0 && model.rooms.length === 0 ? (
          <EmptyState
            title="Структура не задана"
            description="Начните с шаблона: дом по этажам, квартира по комнатам или техпомещение. Затем добавьте потребителей."
            action={
              <Button
                onClick={() =>
                  mutate((draft) => {
                    addFloor(draft)
                  })
                }
              >
                Добавить этаж
              </Button>
            }
          />
        ) : (
          <>
            {model.floors.map((floor) => {
              const rooms = roomsByFloor.get(floor.id) ?? []
              const area = rooms.reduce((sum, room) => sum + room.area, 0)
              const consumers = rooms.reduce((sum, room) => sum + (consumersByRoom.get(room.id)?.length ?? 0), 0)

              return (
                <div className="obj-floor" key={floor.id}>
                  <header className="obj-floor__head">
                    <input
                      type="text"
                      className="obj-floor__name"
                      value={floor.name}
                      maxLength={80}
                      aria-label="Название этажа"
                      onChange={(event) => updateFloor(floor.id, event.target.value)}
                    />
                    <span className="obj-note">
                      {rooms.length} помещ. · {area.toFixed(0)} м² · {consumers} потр.
                    </span>
                    <div className="obj-floor__acts">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          mutate((draft) => {
                            addRoom(draft, floor.id)
                          })
                        }
                      >
                        Помещение
                      </Button>
                      <button
                        type="button"
                        className="obj-del"
                        aria-label={`Удалить ${floor.name}`}
                        title="Удалить этаж"
                        onClick={() => dropFloor(floor.id, floor.name)}
                      >
                        ×
                      </button>
                    </div>
                  </header>
                  {renderRooms(rooms)}
                </div>
              )
            })}

            {unattached.length > 0 && (
              <div className="obj-group">
                <div className="obj-group__head">
                  <b>Без этажа</b>
                  <span className="obj-note">{unattached.length} помещ.</span>
                  <div className="obj-group__acts">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        mutate((draft) => {
                          addRoom(draft, null)
                        })
                      }
                    >
                      Помещение
                    </Button>
                  </div>
                </div>
                {renderRooms(unattached)}
              </div>
            )}
          </>
        )}
      </Panel>

      <Panel
        title="Потребители"
        subtitle={`${model.consumers.length} ед. · установленная ${derived.installedKw} кВт`}
        actions={
          <Button
            size="sm"
            disabled={firstRoomId === null}
            onClick={() => {
              if (firstRoomId !== null) addConsumerTo(firstRoomId)
            }}
          >
            Добавить потребителя
          </Button>
        }
      >
        {model.rooms.length === 0 ? (
          <p className="sm">Сначала добавьте помещение — потребитель всегда привязан к помещению.</p>
        ) : model.consumers.length === 0 ? (
          <EmptyState
            title="Потребителей пока нет"
            description="Добавьте группы: освещение, розетки, варочная панель, кондиционер. Затем в меню «Объект» сгенерируйте группы и аппараты щита."
            action={
              <Button
                onClick={() => {
                  if (firstRoomId !== null) addConsumerTo(firstRoomId)
                }}
              >
                Добавить потребителя
              </Button>
            }
          />
        ) : (
          <div className="tw">
            <table className="obj-table">
              <thead>
                <tr>
                  <th>Помещение</th>
                  <th>Потребитель</th>
                  <th>P, кВт</th>
                  <th>Кол.</th>
                  <th>Сеть</th>
                  <th>Категория</th>
                  <th>Пуск</th>
                  <th aria-label="Удалить" />
                </tr>
              </thead>
              <tbody>
                {model.consumers.map((consumer) => (
                  <tr key={consumer.id}>
                    <td>
                      <select
                        value={consumer.roomId}
                        aria-label="Помещение потребителя"
                        onChange={(event) => updateConsumer(consumer.id, { roomId: event.target.value })}
                      >
                        {model.rooms.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        value={consumer.name}
                        maxLength={80}
                        aria-label="Название потребителя"
                        onChange={(event) => updateConsumer(consumer.id, { name: event.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={0.1}
                        value={consumer.powerKw}
                        aria-label="Мощность, кВт"
                        onChange={(event) =>
                          updateConsumer(consumer.id, {
                            powerKw: toNumber(event.target.value, consumer.powerKw, 0, 1000),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        step={1}
                        value={consumer.qty}
                        aria-label="Количество"
                        onChange={(event) =>
                          updateConsumer(consumer.id, { qty: toNumber(event.target.value, consumer.qty, 1, 200) })
                        }
                      />
                    </td>
                    <td>
                      <select
                        value={consumer.phases}
                        aria-label="Фазность"
                        onChange={(event) =>
                          updateConsumer(consumer.id, { phases: Number(event.target.value) === 3 ? 3 : 1 })
                        }
                      >
                        <option value="1">1ф</option>
                        <option value="3">3ф</option>
                      </select>
                    </td>
                    <td>
                      <select
                        value={consumer.category}
                        aria-label="Категория"
                        onChange={(event) =>
                          updateConsumer(consumer.id, { category: event.target.value as ConsumerCategory })
                        }
                      >
                        {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={consumer.inrush}
                        aria-label="Пусковой ток"
                        onChange={(event) => updateConsumer(consumer.id, { inrush: event.target.checked })}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="obj-del"
                        aria-label={`Удалить ${consumer.name}`}
                        title="Удалить потребителя"
                        onClick={() =>
                          mutate((draft) => {
                            removeConsumer(draft, consumer.id)
                          })
                        }
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  )
}
