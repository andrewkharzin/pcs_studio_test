import { code128, deviceCode, deviceCodeUrl, renderCode128SVG, type PanelDerived, type ProjectModel } from '@nocturne/core'
import { Button } from '@nocturne/ui'
import { renderQrSVG } from '@/shared/lib/qr'
import './label-sheet.css'

export interface LabelSheetProps {
  model: ProjectModel
  panel: PanelDerived
  onClose: () => void
}

/** Штрих-код под ширину ячейки: полный код читается, если модуль ≥ 1.25px (≈0.33 мм) */
function barcodeSvg(code: string): string {
  let modules = code.length * 11 + 35
  try {
    modules = code128(code).width
  } catch {
    /* оставляем оценку, чтобы лист всё равно отрисовался */
  }
  const moduleWidth = Math.max(0.9, Math.min(3, 700 / (modules + 24)))
  return renderCode128SVG(code, { moduleWidth, height: 48, showText: false })
}

/**
 * Печатный лист этикеток A4: на каждый аппарат — обозначение, название, номинал,
 * штрих-код Code128 (полный код) и QR со ссылкой на мобильный паспорт.
 * Одна этикетка в строку: только так полный код сохраняет сканируемый размер модуля.
 */
export function LabelSheet({ model, panel, onClose }: LabelSheetProps) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const modules = [...panel.modules].sort((a, b) => a.tag.localeCompare(b.tag, 'ru', { numeric: true }))

  return (
    <div className="label-overlay" role="dialog" aria-label="Лист этикеток">
      <div className="label-overlay__bar">
        <b>Лист этикеток A4</b>
        <span className="sm">{modules.length} аппаратов · {model.params.name} · полный код Code128</span>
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
                <span className="label-cell__rating">
                  {module.name} · {module.rating}
                </span>
              </div>
              <div className="label-cell__codes">
                <div className="label-cell__bars" dangerouslySetInnerHTML={{ __html: barcodeSvg(code) }} />
                <div
                  className="label-cell__qr"
                  dangerouslySetInnerHTML={{ __html: renderQrSVG(deviceCodeUrl(code, origin), { moduleSize: 2, margin: 1, color: '#0f1114', background: '#ffffff' }) }}
                />
              </div>
              <div className="label-cell__code">{code}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
