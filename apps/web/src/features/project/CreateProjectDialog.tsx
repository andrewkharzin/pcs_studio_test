import type { ObjectKind } from '@nocturne/core'
import { Button, Hint } from '@nocturne/ui'
import { useEffect, useId, useState, type FormEvent } from 'react'
import './project.css'

export interface CreateProjectSpec {
  name: string
  kind: ObjectKind
  floors: number
  rooms: number
  roomsPerFloor: number
}

interface KindOption {
  kind: ObjectKind
  label: string
  hint: string
  defaultName: string
}

const KINDS: KindOption[] = [
  { kind: 'house', label: 'Дом · коттедж', hint: 'Этажи 1…N, на каждом — помещения', defaultName: 'Коттедж' },
  { kind: 'flat', label: 'Квартира', hint: 'Комнаты 1…N в одной квартире', defaultName: 'Квартира' },
  { kind: 'tech', label: 'Техпомещение', hint: 'Щитовая, ИТП, насосная', defaultName: 'Техпомещение' },
  { kind: 'comm', label: 'Коммерция', hint: 'Залы и офисы по этажам', defaultName: 'Коммерческий объект' },
]

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

interface CreateProjectDialogProps {
  busy: boolean
  error: string | null
  onCancel: () => void
  onCreate: (spec: CreateProjectSpec) => void
}

/** Создание объекта по шаблону: дом по этажам, квартира по комнатам, техпомещение */
export function CreateProjectDialog({ busy, error, onCancel, onCreate }: CreateProjectDialogProps) {
  const titleId = useId()
  const [kind, setKind] = useState<ObjectKind>('house')
  const [name, setName] = useState('Коттедж')
  const [floors, setFloors] = useState(2)
  const [rooms, setRooms] = useState(3)
  const [roomsPerFloor, setRoomsPerFloor] = useState(1)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  function choose(option: KindOption) {
    setKind(option.kind)
    setName(option.defaultName)
    if (option.kind === 'house') setFloors(2)
    if (option.kind === 'comm') setFloors(1)
    if (option.kind === 'flat') setRooms(3)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length === 0 || busy) return
    onCreate({ name: trimmed, kind, floors, rooms, roomsPerFloor })
  }

  const multiFloor = kind === 'house' || kind === 'comm'

  return (
    <div
      className="dlg"
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <form className="dlg__panel" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit}>
        <header className="dlg__head">
          <span className="eyeb">Ведение проектов</span>
          <h2 id={titleId} className="dsp">
            Новый объект
          </h2>
          <p className="xs">
            Шаблон сразу создаст этажи и помещения — переименовать и наполнить их можно во вкладке «Объект».
          </p>
        </header>

        <div className="dlg__body">
          <div>
            <label className="fl" htmlFor="create-name">
              Название объекта
            </label>
            <input
              id="create-name"
              type="text"
              value={name}
              maxLength={120}
              autoFocus
              required
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </div>


          <div>
            <span className="fl">Тип объекта</span>
            <div className="dlg__kinds" role="radiogroup" aria-label="Тип объекта">
              {KINDS.map((option) => (
                <button
                  key={option.kind}
                  type="button"
                  role="radio"
                  aria-checked={kind === option.kind}
                  className={kind === option.kind ? 'dlg__kind on' : 'dlg__kind'}
                  disabled={busy}
                  onClick={() => choose(option)}
                >
                  <b>{option.label}</b>
                  <span>{option.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid2">
            {multiFloor && (
              <div>
                <label className="fl" htmlFor="create-floors">
                  Этажей
                </label>
                <input
                  id="create-floors"
                  type="number"
                  min={1}
                  max={5}
                  value={floors}
                  disabled={busy}
                  onChange={(event) => setFloors(clamp(Number(event.target.value), 1, 5))}
                />
              </div>
            )}
            {multiFloor && (
              <div>
                <label className="fl" htmlFor="create-per-floor">
                  Помещений на этаж
                </label>
                <input
                  id="create-per-floor"
                  type="number"
                  min={1}
                  max={8}
                  value={roomsPerFloor}
                  disabled={busy}
                  onChange={(event) => setRoomsPerFloor(clamp(Number(event.target.value), 1, 8))}
                />
              </div>
            )}
            {kind === 'flat' && (
              <div>
                <label className="fl" htmlFor="create-rooms">
                  Комнат
                </label>
                <input
                  id="create-rooms"
                  type="number"
                  min={1}
                  max={12}
                  value={rooms}
                  disabled={busy}
                  onChange={(event) => setRooms(clamp(Number(event.target.value), 1, 12))}
                />
              </div>
            )}
          </div>

          {error !== null && <Hint tone="warn">{error}</Hint>}
        </div>

        <footer className="dlg__foot">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Создаём…' : 'Создать объект'}
          </Button>
        </footer>
      </form>
    </div>
  )
}
