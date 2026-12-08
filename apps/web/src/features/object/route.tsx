import { BRANDS, PANEL_RAIL_SIZES, arrangePanel, composePanel, type ObjectType } from '@nocturne/core'
import { Button, Panel } from '@nocturne/ui'
import { useProject } from '@/features/project/store'
import { ObjectStructure } from './ObjectStructure'

const OBJECT_TYPES: { value: ObjectType; label: string }[] = [
  { value: 'house', label: 'Коттедж' },
  { value: 'flat', label: 'Квартира' },
  { value: 'tech', label: 'Техпомещение' },
  { value: 'comm', label: 'Коммерция' },
  { value: 'ind', label: 'Промышленность' },
]

export function Component() {
  const params = useProject((s) => s.model.params)
  const panelConfig = useProject((s) => s.model.panel)
  const mutate = useProject((s) => s.mutate)

  return (
    <>
    <Panel title="Паспорт объекта" subtitle="ввод · сеть">
      <div className="grid3" style={{ marginBottom: 14 }}>
        <div>
          <label className="fl" htmlFor="pj-name">
            Название
          </label>
          <input
            id="pj-name"
            type="text"
            value={params.name}
            onChange={(e) =>
              mutate((d) => {
                d.params.name = e.target.value
              })
            }
          />
        </div>
        <div>
          <label className="fl" htmlFor="pj-type">
            Тип
          </label>
          <select
            id="pj-type"
            value={params.objectType}
            onChange={(e) =>
              mutate((d) => {
                d.params.objectType = e.target.value as ObjectType
              })
            }
          >
            {OBJECT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="pj-phases">
            Фазность
          </label>
          <select
            id="pj-phases"
            value={params.phases}
            onChange={(e) =>
              mutate((d) => {
                d.params.phases = Number(e.target.value) === 3 ? 3 : 1
              })
            }
          >
            <option value="1">1ф · 230 В</option>
            <option value="3">3ф · 400 В</option>
          </select>
        </div>
      </div>

      <div className="grid3" style={{ marginBottom: 14 }}>
        <div>
          <label className="fl" htmlFor="pj-earth">
            Система
          </label>
          <select
            id="pj-earth"
            value={params.earth}
            onChange={(e) =>
              mutate((d) => {
                d.params.earth = e.target.value as 'TN-S' | 'TN-C-S' | 'TT'
              })
            }
          >
            <option value="TN-S">TN-S</option>
            <option value="TN-C-S">TN-C-S</option>
            <option value="TT">TT</option>
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="pj-entry">
            Ввод
          </label>
          <select
            id="pj-entry"
            value={params.entry}
            onChange={(e) =>
              mutate((d) => {
                d.params.entry = e.target.value === 'air' ? 'air' : 'cable'
              })
            }
          >
            <option value="cable">Кабель в земле</option>
            <option value="air">Воздушный СИП</option>
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="pj-ip">
            IP корпуса
          </label>
          <select
            id="pj-ip"
            value={params.ip}
            onChange={(e) =>
              mutate((d) => {
                d.params.ip = e.target.value as 'IP31' | 'IP54' | 'IP65'
              })
            }
          >
            <option value="IP31">IP31</option>
            <option value="IP54">IP54</option>
            <option value="IP65">IP65</option>
          </select>
        </div>
      </div>

      <div className="grid3">
        <div>
          <label className="fl" htmlFor="pj-power">
            P разреш., кВт
          </label>
          <input
            id="pj-power"
            type="number"
            min={1}
            max={400}
            step={0.5}
            value={params.powerKw}
            onChange={(e) =>
              mutate((d) => {
                d.params.powerKw = Number(e.target.value)
              })
            }
          />
        </div>
        <div>
          <label className="fl" htmlFor="pj-cos">
            cos φ
          </label>
          <input
            id="pj-cos"
            type="number"
            min={0.5}
            max={1}
            step={0.01}
            value={params.cos}
            onChange={(e) =>
              mutate((d) => {
                d.params.cos = Number(e.target.value)
              })
            }
          />
        </div>
        <div>
          <label className="fl" htmlFor="pj-ku">
            Ku (спроса)
          </label>
          <input
            id="pj-ku"
            type="number"
            min={0.1}
            max={1}
            step={0.05}
            value={params.demandFactor}
            onChange={(e) =>
              mutate((d) => {
                d.params.demandFactor = Number(e.target.value)
              })
            }
          />
        </div>
      </div>
    </Panel>

    <ObjectStructure />

    <Panel title="Щит и бренд" subtitle="корпус · рейки · опции">
      <div className="grid3" style={{ marginBottom: 14 }}>
        <div>
          <label className="fl" htmlFor="panel-brand">
            Бренд аппаратов
          </label>
          <select
            id="panel-brand"
            value={panelConfig.brand}
            onChange={(e) =>
              mutate((draft) => {
                draft.panel.brand = e.target.value
              })
            }
          >
            {BRANDS.map((brand) => (
              <option key={brand.code} value={brand.code}>
                {brand.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="panel-rails">
            Рейка, модулей
          </label>
          <select
            id="panel-rails"
            value={panelConfig.railModules}
            onChange={(e) =>
              mutate((draft) => {
                draft.panel.railModules = Number(e.target.value) as 12 | 18 | 24
                arrangePanel(draft)
              })
            }
          >
            {PANEL_RAIL_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}M
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="panel-reserve">
            Резерв корпуса, %
          </label>
          <input
            id="panel-reserve"
            type="number"
            min={0}
            max={80}
            step={5}
            value={panelConfig.reservePct}
            onChange={(e) =>
              mutate((draft) => {
                draft.panel.reservePct = Number(e.target.value)
              })
            }
          />
        </div>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        {(
          [
            ['main', 'Вводной АВ'],
            ['spd', 'УЗИП'],
            ['relay', 'Реле напряжения'],
            ['meter', 'Счётчик'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`chip${panelConfig.options[key] ? ' on' : ''}`}
            onClick={() =>
              mutate((draft) => {
                draft.panel.options[key] = !draft.panel.options[key]
              })
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="cad-acts">
        <Button variant="ghost" size="sm" onClick={() => mutate((draft) => composePanel(draft))}>
          Авто-компоновка DIN
        </Button>
        <Button variant="ghost" size="sm" onClick={() => mutate((draft) => arrangePanel(draft))}>
          Переставить по рейкам
        </Button>
      </div>
    </Panel>
    </>
  )
}
