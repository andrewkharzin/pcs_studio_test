import type { PanelDerived, ProjectModel } from '@nocturne/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SddvCanvas, SddvLegend } from './SddvCanvas'
import { sddvPanel, sddvSheet } from './sddvPanel'
import './sddv.css'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.5
const ZOOM_STEP = 0.15

type ZoomMode = 'fit' | 'manual'

export interface SddvViewportProps {
  model: ProjectModel
  /** Готовый расчёт щита, чтобы карточка и лист не считали дважды */
  panel?: PanelDerived
  showWires?: boolean
  showPlaques?: boolean
  /** Квадратные коды аппаратов на листе */
  showCodes?: boolean
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  /**
   * Как вписывать лист в контейнер:
   *  - `width` — по ширине (вкладка студии: страница скроллится сама);
   *  - `both`  — по ширине и высоте (отдельное окно/ТВ: лист виден целиком).
   */
  fitAxis?: 'width' | 'both'
  showLegend?: boolean
}

function clamp(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(3))))
}

/**
 * Масштабируемый лист SDVV.
 *
 * По умолчанию лист «вписан» в контейнер (zoom = fit): на большом экране он не выглядит
 * гигантским, в отдельном окне — виден целиком без обрезки нижних рядов. Кнопки −/+/100%
 * переключают ручной масштаб; SVG масштабируется векторно, качество не теряется.
 */
export function SddvViewport({
  model,
  panel,
  showWires = true,
  showPlaques = true,
  showCodes = true,
  selectedId,
  onSelect,
  fitAxis = 'width',
  showLegend = true,
}: SddvViewportProps) {
  const derivedPanel = useMemo(() => panel ?? sddvPanel(model), [panel, model])
  const sheet = useMemo(() => sddvSheet(model, derivedPanel, showPlaques), [model, derivedPanel, showPlaques])

  const scrollRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<ZoomMode>('fit')
  const [manualZoom, setManualZoom] = useState(1)
  const [fitZoom, setFitZoom] = useState(1)

  const measure = useCallback(() => {
    const node = scrollRef.current
    if (node === null) return
    const availableWidth = Math.max(240, node.clientWidth - 24)
    const byWidth = availableWidth / sheet.width
    const byHeight =
      fitAxis === 'both' && node.clientHeight > 0 ? (node.clientHeight - 24) / sheet.height : Number.POSITIVE_INFINITY
    // В студии лист не растягиваем больше натурального размера, в окне/на ТВ — до 1.25
    const cap = fitAxis === 'both' ? 1.25 : 1
    setFitZoom(clamp(Math.min(byWidth, byHeight, cap)))
  }, [fitAxis, sheet.width, sheet.height])

  useEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    if (scrollRef.current !== null) observer.observe(scrollRef.current)
    return () => observer.disconnect()
  }, [measure])

  const zoom = mode === 'fit' ? fitZoom : manualZoom
  const zoomBy = (delta: number): void => {
    setManualZoom(clamp((mode === 'fit' ? fitZoom : manualZoom) + delta))
    setMode('manual')
  }

  return (
    <div className="sddv-viewport">
      <div className="sddv-zoom" role="group" aria-label="Масштаб листа">
        <button type="button" className="sddv-zoom__btn" onClick={() => zoomBy(-ZOOM_STEP)} aria-label="Уменьшить">
          −
        </button>
        <span className="sddv-zoom__value">{Math.round(zoom * 100)}%</span>
        <button type="button" className="sddv-zoom__btn" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Увеличить">
          +
        </button>
        <button
          type="button"
          className={`sddv-zoom__btn sddv-zoom__btn--wide${mode === 'fit' ? ' on' : ''}`}
          aria-pressed={mode === 'fit'}
          onClick={() => setMode('fit')}
        >
          Вписать
        </button>
        <button
          type="button"
          className={`sddv-zoom__btn sddv-zoom__btn--wide${mode === 'manual' && Math.abs(manualZoom - 1) < 0.001 ? ' on' : ''}`}
          aria-pressed={mode === 'manual' && Math.abs(manualZoom - 1) < 0.001}
          onClick={() => {
            setManualZoom(1)
            setMode('manual')
          }}
        >
          100%
        </button>
      </div>

      <div className="sddv-scroll" ref={scrollRef}>
        <SddvCanvas
          model={model}
          panel={derivedPanel}
          sheet={sheet}
          scale={zoom}
          showWires={showWires}
          showPlaques={showPlaques}
          showCodes={showCodes}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </div>

      {showLegend && <SddvLegend />}
    </div>
  )
}
