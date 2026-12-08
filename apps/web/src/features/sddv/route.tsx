import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useProject } from '@/features/project/store'
import { SddvCanvas } from './SddvCanvas'
import './sddv.css'

/**
 * SDVV во вкладке проекта: тот же лист, что и в отдельном окне, но с живым
 * состоянием стора — правки дизайнера видны сразу, без сохранения.
 */
export function Component() {
  const { projectId } = useParams<{ projectId: string }>()
  const model = useProject((state) => state.model)
  const [showCallouts, setShowCallouts] = useState(true)
  const [showWires, setShowWires] = useState(true)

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
          className={`sddv-chip${showCallouts ? ' on' : ''}`}
          aria-pressed={showCallouts}
          onClick={() => setShowCallouts((value) => !value)}
        >
          Сноски
        </button>
        <button
          type="button"
          className={`sddv-chip${showWires ? ' on' : ''}`}
          aria-pressed={showWires}
          onClick={() => setShowWires((value) => !value)}
        >
          Проводники
        </button>
        <span className="xs">Наведите на аппарат — подсветятся его связи; клик закрепляет карточку.</span>
      </div>

      {model.devices.length === 0 ? (
        <Panel title="Лист пока пуст" subtitle="SDVV">
          <Hint>
            Соберите щит в разделе «Щит CAD» (авто-компоновка DIN) — векторный лист появится автоматически и будет
            обновляться по мере правок.
          </Hint>
        </Panel>
      ) : (
        <div className="sddv-wrap">
          <SddvCanvas model={model} showCallouts={showCallouts} showWires={showWires} />
        </div>
      )}
    </div>
  )
}
