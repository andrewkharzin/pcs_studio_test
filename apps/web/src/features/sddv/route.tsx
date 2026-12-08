import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useProject } from '@/features/project/store'
import { SddvCanvas, SddvInspector, SddvLegend } from './SddvCanvas'
import { sddvPanel } from './sddvPanel'
import './sddv.css'

/**
 * SDVV во вкладке проекта: белый лист «как на чертеже сборки» + карточка устройства.
 *
 * Лист читает модель из стора, поэтому правки дизайнера видны сразу, без сохранения;
 * на монитор/ТВ тот же лист открывается отдельным окном `/sddv/:projectId`.
 */
export function Component() {
  const { projectId } = useParams<{ projectId: string }>()
  const model = useProject((state) => state.model)
  const [showWires, setShowWires] = useState(true)
  const [showPlaques, setShowPlaques] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const panel = useMemo(() => sddvPanel(model), [model])
  const selected = selectedId === null ? null : (panel.byId.get(selectedId) ?? null)

  const openWindow = useCallback(() => {
    if (projectId === undefined) return
    window.open(`/sddv/${projectId}`, '_blank', 'noopener,noreferrer')
  }, [projectId])

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div>
          <span className="eyeb">Simple Dynamic Vector View</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Векторный экран щита
          </h1>
        </div>
        <div className="acts">
          <Tag tone="info">белый лист · без интерфейса</Tag>
          <Button variant="ghost" size="sm" onClick={openWindow}>
            Открыть в новом окне
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            Печать
          </Button>
        </div>
      </div>

      <div className="sddv-toolbar">
        <button
          type="button"
          className={`sddv-chip${showWires ? ' on' : ''}`}
          aria-pressed={showWires}
          onClick={() => setShowWires((value) => !value)}
        >
          Проводники
        </button>
        <button
          type="button"
          className={`sddv-chip${showPlaques ? ' on' : ''}`}
          aria-pressed={showPlaques}
          onClick={() => setShowPlaques((value) => !value)}
        >
          Таблички линий
        </button>
        <span className="sddv-toolbar__hint">
          Наведите на аппарат — подсветятся его проводники; нажмите, чтобы открыть карточку устройства.
        </span>
      </div>

      {model.devices.length === 0 ? (
        <Panel title="Лист пока пуст" subtitle="SDVV">
          <Hint>
            Соберите щит в разделе «Щит CAD» (авто-компоновка DIN) — условное изображение щита появится автоматически и
            будет обновляться по мере правок.
          </Hint>
        </Panel>
      ) : (
        <div className="sddv-layout">
          <div className="sddv-sheet">
            <div className="sddv-sheet__head">
              <h1>{model.params.name}</h1>
              <p className="sddv-sheet__intro">
                Условное изображение щита: {panel.modules.length} аппаратов на {Math.max(panel.railRows, 1)} DIN-рейк(ах),{' '}
                {panel.wires.length} связей, кабель {panel.cableTotalM} м · ревизия {model.revision}.
              </p>
            </div>

            <SddvCanvas
              model={model}
              panel={panel}
              showWires={showWires}
              showPlaques={showPlaques}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <SddvLegend />
          </div>

          <SddvInspector panel={panel} selected={selected} />
        </div>
      )}
    </div>
  )
}
