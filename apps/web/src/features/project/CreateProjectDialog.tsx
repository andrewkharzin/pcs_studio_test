import { mainProtection, type ObjectKind } from '@nocturne/core'
import type { ProjectParams } from '@nocturne/schema'
import { Button, Hint, Tag } from '@nocturne/ui'
import { useEffect, useId, useState, type FormEvent } from 'react'
import './project.css'

export interface CreateProjectSpec {
  name: string
  kind: ObjectKind
  floors: number
  rooms: number
  roomsPerFloor: number
  phases: ProjectParams['phases']
  earth: ProjectParams['earth']
  entry: ProjectParams['entry']
  ip: ProjectParams['ip']
  powerKw: number
  cos: number
  demandFactor: number
}

interface KindOption {
  kind: ObjectKind
  label: string
  hint: string
  defaultName: string
  mark: string
  defaults: Pick<CreateProjectSpec, 'phases' | 'earth' | 'entry' | 'ip' | 'powerKw' | 'cos' | 'demandFactor'>
}

const KINDS: KindOption[] = [
  {
    kind: 'house',
    label: 'Дом · коттедж',
    hint: 'Этажи 1…5, на каждом — помещения и трассы',
    defaultName: 'Коттедж',
    mark: 'H',
    defaults: { phases: 3, earth: 'TN-C-S', entry: 'air', ip: 'IP54', powerKw: 15, cos: 0.95, demandFactor: 0.6 },
  },
  {
    kind: 'flat',
    label: 'Квартира',
    hint: 'Комнаты 1…12 в одном квартирном щите',
    defaultName: 'Квартира',
    mark: 'F',
    defaults: { phases: 1, earth: 'TN-C-S', entry: 'cable', ip: 'IP31', powerKw: 10, cos: 0.95, demandFactor: 0.7 },
  },
  {
    kind: 'tech',
    label: 'Техпомещение',
    hint: 'Щитовая, ИТП, насосная, вводно-распределительное',
    defaultName: 'Техпомещение',
    mark: 'T',
    defaults: { phases: 3, earth: 'TN-S', entry: 'cable', ip: 'IP54', powerKw: 30, cos: 0.9, demandFactor: 0.8 },
  },
  {
    kind: 'comm',
    label: 'Коммерция',
    hint: 'Залы, офисы и склады по этажам',
    defaultName: 'Коммерческий объект',
    mark: 'C',
    defaults: { phases: 3, earth: 'TN-S', entry: 'cable', ip: 'IP54', powerKw: 60, cos: 0.92, demandFactor: 0.75 },
  },
]

const STEPS = ['Шаблон', 'Параметры', 'Проверка'] as const

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function clampFloat(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function kindLabel(kind: ObjectKind): string {
  return KINDS.find((item) => item.kind === kind)?.label ?? kind
}

function fmtPower(value: number): string {
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)} кВт`
}

interface CreateProjectDialogProps {
  busy: boolean
  error: string | null
  onCancel: () => void
  onCreate: (spec: CreateProjectSpec) => void
}

/** Мастер создания объекта: шаблон → инженерные параметры → проверка */
export function CreateProjectDialog({ busy, error, onCancel, onCreate }: CreateProjectDialogProps) {
  const titleId = useId()
  const [step, setStep] = useState(0)
  const [kind, setKind] = useState<ObjectKind>('house')
  const [name, setName] = useState('Коттедж')
  const [floors, setFloors] = useState(2)
  const [rooms, setRooms] = useState(3)
  const [roomsPerFloor, setRoomsPerFloor] = useState(1)
  const [phases, setPhases] = useState<ProjectParams['phases']>(3)
  const [earth, setEarth] = useState<ProjectParams['earth']>('TN-C-S')
  const [entry, setEntry] = useState<ProjectParams['entry']>('air')
  const [ip, setIp] = useState<ProjectParams['ip']>('IP54')
  const [powerKw, setPowerKw] = useState(15)
  const [cos, setCos] = useState(0.95)
  const [demandFactor, setDemandFactor] = useState(0.6)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const trimmed = name.trim()
  const multiFloor = kind === 'house' || kind === 'comm'
  const roomsTotal = multiFloor ? floors * roomsPerFloor : kind === 'flat' ? rooms : 1
  const inputCurrent = mainProtection({ phases, powerKw, cos, demandFactor, earth, entry, ip, name: trimmed || 'Проект', objectType: 'house' })

  function choose(option: KindOption) {
    setKind(option.kind)
    setName(option.defaultName)
    setPhases(option.defaults.phases)
    setEarth(option.defaults.earth)
    setEntry(option.defaults.entry)
    setIp(option.defaults.ip)
    setPowerKw(option.defaults.powerKw)
    setCos(option.defaults.cos)
    setDemandFactor(option.defaults.demandFactor)
    if (option.kind === 'house') {
      setFloors(2)
      setRoomsPerFloor(1)
    }
    if (option.kind === 'comm') {
      setFloors(1)
      setRoomsPerFloor(2)
    }
    if (option.kind === 'flat') setRooms(3)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (trimmed.length === 0 || busy) return
    if (step < STEPS.length - 1) {
      setStep((value) => value + 1)
      return
    }
    onCreate({
      name: trimmed,
      kind,
      floors,
      rooms,
      roomsPerFloor,
      phases,
      earth,
      entry,
      ip,
      powerKw,
      cos,
      demandFactor,
    })
  }

  const canContinue = step !== 1 || trimmed.length > 0

  return (
    <div
      className="dlg"
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <form className="dlg__panel dlg__panel--wizard" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit}>
        <header className="dlg__head">
          <span className="eyeb">Ведение проектов</span>
          <h2 id={titleId} className="dsp">
            Новый объект
          </h2>
          <p className="xs">
            Мастер создаст структуру и паспорт проекта. Инженерные параметры можно уточнить позже во вкладке «Объект».
          </p>
          <ol className="dlg__steps" aria-label="Шаги создания">
            {STEPS.map((label, index) => (
              <li key={label} className={index === step ? 'on' : index < step ? 'done' : ''}>
                <button
                  type="button"
                  onClick={() => {
                    if (index <= step) setStep(index)
                  }}
                  disabled={busy || index > step}
                >
                  <i>{index < step ? '✓' : index + 1}</i>
                  {label}
                </button>
              </li>
            ))}
          </ol>
        </header>

        <div className="dlg__body">
          {step === 0 && (
            <>
              <div>
                <span className="fl">Шаблон объекта</span>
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
                      <i className="dlg__kind-mark" aria-hidden="true">
                        {option.mark}
                      </i>
                      <b>{option.label}</b>
                      <span>{option.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <p className="dlg__calm">
                Шаблон задаёт этажи и помещения. Группы и аппараты появятся после наполнения объекта или авто-компоновки.
              </p>
            </>
          )}

          {step === 1 && (
            <>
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
                <span className="fl">Структура · {kindLabel(kind)}</span>
                <div className="dlg__grid">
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
                  <div className="dlg__metric">
                    <small>Всего помещений</small>
                    <b>{roomsTotal}</b>
                  </div>
                </div>
              </div>

              <div>
                <span className="fl">Электроснабжение</span>
                <div className="dlg__grid">
                  <div>
                    <label className="fl" htmlFor="create-phases">
                      Фазность
                    </label>
                    <select
                      id="create-phases"
                      value={phases}
                      disabled={busy}
                      onChange={(event) => setPhases(Number(event.target.value) === 3 ? 3 : 1)}
                    >
                      <option value="1">1 фаза · 230 В</option>
                      <option value="3">3 фазы · 400 В</option>
                    </select>
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-earth">
                      Система заземления
                    </label>
                    <select
                      id="create-earth"
                      value={earth}
                      disabled={busy}
                      onChange={(event) => setEarth(event.target.value as ProjectParams['earth'])}
                    >
                      <option value="TN-S">TN-S</option>
                      <option value="TN-C-S">TN-C-S</option>
                      <option value="TT">TT</option>
                    </select>
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-entry">
                      Ввод
                    </label>
                    <select
                      id="create-entry"
                      value={entry}
                      disabled={busy}
                      onChange={(event) => setEntry(event.target.value as ProjectParams['entry'])}
                    >
                      <option value="cable">Кабель в земле</option>
                      <option value="air">Воздушный СИП</option>
                    </select>
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-ip">
                      IP корпуса
                    </label>
                    <select
                      id="create-ip"
                      value={ip}
                      disabled={busy}
                      onChange={(event) => setIp(event.target.value as ProjectParams['ip'])}
                    >
                      <option value="IP31">IP31</option>
                      <option value="IP54">IP54</option>
                      <option value="IP65">IP65</option>
                    </select>
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-power">
                      Разрешённая мощность, кВт
                    </label>
                    <input
                      id="create-power"
                      type="number"
                      min={1}
                      max={400}
                      step={0.5}
                      value={powerKw}
                      disabled={busy}
                      onChange={(event) => setPowerKw(clampFloat(Number(event.target.value), 1, 400, 15))}
                    />
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-cos">
                      cos φ
                    </label>
                    <input
                      id="create-cos"
                      type="number"
                      min={0.5}
                      max={1}
                      step={0.01}
                      value={cos}
                      disabled={busy}
                      onChange={(event) => setCos(clampFloat(Number(event.target.value), 0.5, 1, 0.95))}
                    />
                  </div>
                  <div>
                    <label className="fl" htmlFor="create-demand">
                      Коэффициент спроса
                    </label>
                    <input
                      id="create-demand"
                      type="number"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={demandFactor}
                      disabled={busy}
                      onChange={(event) => setDemandFactor(clampFloat(Number(event.target.value), 0.1, 1, 0.6))}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="dlg__review">
                <div className="dlg__review-head">
                  <div>
                    <span className="eyeb">Проект</span>
                    <h3>{trimmed || 'Без названия'}</h3>
                  </div>
                  <Tag tone="or">{kindLabel(kind)}</Tag>
                </div>

                <dl className="dlg__facts">
                  <div>
                    <dt>Структура</dt>
                    <dd>
                      {multiFloor
                        ? `${floors} эт. · ${roomsPerFloor} пом./эт. · всего ${roomsTotal}`
                        : kind === 'flat'
                          ? `${rooms} комнат`
                          : 'Одно техпомещение'}
                    </dd>
                  </div>
                  <div>
                    <dt>Сеть</dt>
                    <dd>
                      {phases === 3 ? '3 фазы · 400 В' : '1 фаза · 230 В'} · {earth}
                    </dd>
                  </div>
                  <div>
                    <dt>Ввод</dt>
                    <dd>
                      {entry === 'air' ? 'Воздушный СИП' : 'Кабель в земле'} · {ip}
                    </dd>
                  </div>
                  <div>
                    <dt>Режим</dt>
                    <dd>
                      {fmtPower(powerKw)} · cos φ {cos.toFixed(2)} · Ku {demandFactor.toFixed(2)}
                    </dd>
                  </div>
                </dl>

                <div className="dlg__estimate">
                  <div>
                    <small>Расчётный ток ввода</small>
                    <b>{inputCurrent.inputCurrentA} А</b>
                  </div>
                  <div>
                    <small>Вводной автомат</small>
                    <b>{inputCurrent.breakerA} А</b>
                  </div>
                  <div>
                    <small>Питающий кабель</small>
                    <b>{inputCurrent.cableMm2} мм²</b>
                  </div>
                </div>
              </div>
              <p className="dlg__calm">
                После создания откроется паспорт объекта. Аппараты и группы можно собрать автоматически в «Щит CAD».
              </p>
            </>
          )}

          {error !== null && <Hint tone="warn">{error}</Hint>}
        </div>

        <footer className="dlg__foot">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
          <div className="dlg__foot-nav">
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep((value) => value - 1)} disabled={busy}>
                Назад
              </Button>
            )}
            <Button type="submit" disabled={busy || !canContinue}>
              {step < STEPS.length - 1 ? 'Далее' : busy ? 'Создаём…' : 'Создать объект'}
            </Button>
          </div>
        </footer>
      </form>
    </div>
  )
}
