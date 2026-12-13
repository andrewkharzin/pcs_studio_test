import { Button, Pill } from '@nocturne/ui'
import { useCallback, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { RequireAuth } from '@/app/routes/RequireAuth'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { SddvViewport } from './SddvViewport'
import { sddvPanel } from './sddvPanel'
import { useSddvModel } from './useSddvModel'
import './sddv.css'

/**
 * Отдельное окно SDVV: без шапки студии и табов — чистый лист для монитора/ТВ.
 * Модель тянется из БД и обновляется по Realtime; масштаб по умолчанию вписывает
 * лист целиком (раньше нижние ряды обрезались высотой окна).
 */
function SddvWindow() {
  const { projectId } = useParams<{ projectId: string }>()
  const { model, loading, error, revision } = useSddvModel(projectId)
  const [showWires, setShowWires] = useState(true)
  const [showPlaques, setShowPlaques] = useState(true)
  const [showCodes, setShowCodes] = useState(true)

  const panel = useMemo(() => (model === null ? null : sddvPanel(model)), [model])

  const openStudio = useCallback(() => {
    window.open(`/app/p/${projectId ?? ''}/sddv`, '_blank', 'noopener,noreferrer')
  }, [projectId])

  return (
    <div className="sddv-window">
      <header className="sddv-window__bar">
        <b>{model?.params.name ?? 'SDVV'}</b>
        <span>{loading ? 'загрузка…' : `ревизия ${revision}`}</span>
        <span>{isSupabaseConfigured ? 'realtime' : 'локальный режим'}</span>
        <div className="sddv-window__acts">
          <Pill tone={error === null ? 'ok' : 'warn'}>
            {error === null ? 'лист синхронизирован' : 'ошибка доступа'}
          </Pill>
          <Button variant="ghost" size="sm" onClick={() => setShowWires((value) => !value)}>
            {showWires ? 'Скрыть проводники' : 'Показать проводники'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowPlaques((value) => !value)}>
            {showPlaques ? 'Скрыть таблички' : 'Показать таблички'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowCodes((value) => !value)}>
            {showCodes ? 'Скрыть коды' : 'Показать коды'}
          </Button>
          <Button variant="ghost" size="sm" onClick={openStudio}>
            Открыть студию
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            Печать
          </Button>
        </div>
      </header>

      <div className="sddv-window__sheet">
        {error !== null && <p className="sm">{error}</p>}

        {model === null || panel === null ? (
          loading ? (
            <p className="sm">Готовим лист щита…</p>
          ) : (
            <p className="sm">
              Нет данных для отображения. <Link to="/app">Вернуться к проектам</Link>
            </p>
          )
        ) : (
          <div className="sddv-sheet sddv-sheet--window">
            <div className="sddv-sheet__head">
              <h1>{model.params.name}</h1>
              <p className="sddv-sheet__intro">
                Условное изображение щита: {panel.modules.length} аппаратов, {panel.wires.length} связей, кабель{' '}
                {panel.cableTotalM} м · ревизия {model.revision}
              </p>
            </div>
            <SddvViewport
              model={model}
              panel={panel}
              showWires={showWires}
              showPlaques={showPlaques}
              showCodes={showCodes}
              fitAxis="both"
            />
          </div>
        )}
      </div>
    </div>
  )
}

/** Маршрут /sddv/:projectId — приватный: RLS всё равно режет данные без сессии */
export function Component() {
  return (
    <RequireAuth>
      <SddvWindow />
    </RequireAuth>
  )
}
