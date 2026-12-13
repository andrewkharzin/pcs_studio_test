import { deviceCode, deviceCodeUrl, renderCode128SVG, type PanelDerived, type ProjectModel } from '@nocturne/core'
import { Button } from '@nocturne/ui'
import { renderQrSVG } from '@/shared/lib/qr'
import './label-sheet.css'

export interface LabelSheetProps {
  model: ProjectModel
  panel: PanelDerived
  onClose: () => void
}

/**
 * Печатный лист этикеток A4: на каждый аппарат — обозначение, название, номинал,
 * штрих-код Code128 и QR со ссылкой на мобильный паспорт. Метки реза и сетка 3×N.
 */
export function LabelSheet({ model, panel, onClose }: LabelSheetProps) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const modules = [...panel.modules].sort((a, b) => a.tag.localeCompare(b.tag, 'ru', { numeric: true }))

  return (
    <div className="label-overlay" role="dialog" aria-label="Лист этикеток">
      <div className="label-overlay__bar">
        <b>Лист этикеток A4</b>
        <span className="sm">{modules.length} аппаратов · {model.params.name}</span>
        <div className="acts">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Закрыть
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            Печать
          </Button>
        </div>
      </div>

      <div className="label-sheet">
        {modules.map((module) => {
          const code = deviceCode(model.id, module.tag)
          return (
            <div className="label-cell" key={module.id}>
              <div className="label-cell__head">
                <span className="label-cell__tag">{module.tag}</span>
                <span className="label-cell__rating">{module.rating}</span>
              </div>
              <div className="label-cell__name">{module.name}</div>
              <div className="label-cell__codes">
                <div className="label-cell__bars" dangerouslySetInnerHTML={{ __html: renderCode128SVG(code, { moduleWidth: 1.4, height: 40, showText: true }) }} />
                <div className="label-cell__qr" dangerouslySetInnerHTML={{ __html: renderQrSVG(deviceCodeUrl(code, origin), { moduleSize: 2, margin: 1, color: '#0f1114', background: '#ffffff' }) }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
