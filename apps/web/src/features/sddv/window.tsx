import { Button, Pill } from '@nocturne/ui'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { RequireAuth } from '@/app/routes/RequireAuth'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { SddvCanvas } from './SddvCanvas'
import { useSddvModel } from './useSddvModel'
import './sddv.css'

/**
 * Отдельное окно SDVV: без шапки студии и табов — чистый лист для монитора/ТВ.
 * Модель тянется из БД и обновляется по Realtime; доступ — по сессии (RLS).
 */
function SddvWindow() {
  const { projectId } = useParams<{ projectId: string }>()
  const { model, loading, error, revision } = useSddvModel(projectId)
  const [showCallouts, setShowCallouts] = useState(true)
  const [showWires, setShowWires] = useState(true)

  const openMain = useCallback(() => {
    window.open(`/app/p/${projectId ?? ''}/sddv`, '_blank', 'noopener,noreferrer')
  }, [projectId])

  return (
    <div className="sddv-window">
      <header className="sddv-window__bar">
        <b>{model?.params.name ?? 'SDVV'}</b>
        <span>{loading ? 'загрузка…' : `ревизия ${revision}`}</span>
        <span>{isSupabaseConfigured ? 'realtime' : 'локальный режим'}</span>
        <div className="sddv-window__acts">
          <Pill tone={error === null ? 'ok' : 'warn'}>{error === null ? 'лист синхронизирован' : 'ошибка доступа'}</Pill>
          <Button variant="ghost" size="sm" onClick={() => setShowCallouts((value) => !value)}>
            {showCallouts ? 'Скрыть сноски' : 'Показать сноски'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowWires((value) => !value)}>
            {showWires ? 'Скрыть проводники' : 'Показать проводники'}
          </Button>
          <Button variant="ghost" size="sm" onClick={openMain}>
            Открыть студию
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            Печать
          </Button>
        </div>
      </header>

      <div className="sddv-window__sheet">
        {error !== null && <p className="sm">{error}</p>}
        {model === null ? (
          loading ? (
            <p className="sm">Готовим векторный лист…</p>
          ) : (
            <p className="sm">
              Нет данных для отображения. <Link to="/app">Вернуться к проектам</Link>
            </p>
          )
        ) : (
          <SddvCanvas model={model} showCallouts={showCallouts} showWires={showWires} />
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
