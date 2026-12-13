import { findDeviceByCode, type PanelDerived, type ProjectModel } from '@nocturne/core'
import { Button, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { describeCollabError } from '@/entities/collab/api'
import {
  fetchDeviceInstallations,
  INSTALL_STATUS_LABEL,
  INSTALL_STATUS_TONE,
  logDeviceInstallation,
  resetDeviceInstallation,
  type DeviceInstallation,
  type DeviceInstallStatus,
} from '@/entities/devices/install'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { CodeScanner } from './CodeScanner'

export interface WalkthroughDrawerProps {
  model: ProjectModel
  panel: PanelDerived
  projectId: string | undefined
  canTrack: boolean
  onSelectDevice: (id: string) => void
  onClose: () => void
}

/**
 * «Монтажный обход»: сканируем аппараты, отмечаем смонтированное, контролируем
 * нехватку/лишние и выгружаем протокол as-built.
 */
export function WalkthroughDrawer({ model, panel, projectId, canTrack, onSelectDevice, onClose }: WalkthroughDrawerProps) {
  const [installs, setInstalls] = useState<Record<string, DeviceInstallation>>({})
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    if (projectId === undefined || !isSupabaseConfigured) return
    void fetchDeviceInstallations(projectId)
      .then((rows) => {
        const map: Record<string, DeviceInstallation> = {}
        for (const row of rows) map[row.deviceTag] = row
        setInstalls(map)
      })
      .catch((cause: unknown) => setError(describeCollabError(cause)))
  }, [projectId])

  useEffect(() => {
    refresh()
  }, [refresh])

  const tags = useMemo(() => new Set(panel.modules.map((module) => module.tag)), [panel.modules])
  const done = panel.modules.filter((module) => {
    const status = installs[module.tag]?.status
    return status === 'installed' || status === 'verified'
  }).length
  const issues = panel.modules.filter((module) => installs[module.tag]?.status === 'issue').length
  const extra = Object.keys(installs).filter((tag) => !tags.has(tag))
  const progress = panel.modules.length === 0 ? 0 : Math.round((done / panel.modules.length) * 100)

  async function mark(tag: string, status: DeviceInstallStatus) {
    if (projectId === undefined || !canTrack) return
    setBusy(true)
    setError(null)
    try {
      if (isSupabaseConfigured) {
        const row = await logDeviceInstallation({ projectId, deviceTag: tag, status })
        if (row !== null) setInstalls((prev) => ({ ...prev, [tag]: row }))
      } else {
        setInstalls((prev) => ({
          ...prev,
          [tag]: {
            id: tag,
            projectId,
            deviceTag: tag,
            deviceId: null,
            status,
            note: null,
            photoPath: null,
            checkedBy: null,
            checkedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }))
      }
    } catch (cause: unknown) {
      setError(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  async function clear(tag: string) {
    if (projectId === undefined || !canTrack) return
    setBusy(true)
    try {
      if (isSupabaseConfigured) await resetDeviceInstallation(projectId, tag)
      setInstalls((prev) => {
        const next = { ...prev }
        delete next[tag]
        return next
      })
    } catch (cause: unknown) {
      setError(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  function handleScan(code: string) {
    setScanning(false)
    const device =
      findDeviceByCode(model, code) ?? model.devices.find((item) => item.tag.toUpperCase() === code.trim().toUpperCase())
    if (device === null || device === undefined) {
      setError('Код не найден в этом щите')
      return
    }
    onSelectDevice(device.id)
    void mark(device.tag, 'installed')
  }

  function exportProtocol() {
    const header = ['Обозначение', 'Аппарат', 'Статус', 'Проверен', 'Комментарий']
    const lines = panel.modules.map((module) => {
      const row = installs[module.tag]
      return [
        module.tag,
        module.name,
        row !== undefined ? INSTALL_STATUS_LABEL[row.status] : 'не отмечен',
        row !== undefined ? new Date(row.checkedAt).toLocaleString('ru-RU') : '',
        row?.note ?? '',
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(';')
    })
    const csv = `\uFEFF${[header.join(';'), ...lines].join('\r\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `walkthrough-${projectId ?? 'project'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <Panel
        title="Монтажный обход"
        subtitle={`${done} из ${panel.modules.length} · ${progress}%`}
        actions={
          <div className="acts">
            <Button variant="ghost" size="sm" onClick={() => setScanning(true)} disabled={!canTrack}>
              Сканировать
            </Button>
            <Button variant="ghost" size="sm" onClick={exportProtocol}>
              Протокол CSV
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              Скрыть
            </Button>
          </div>
        }
      >
        {error !== null && <p className="sm" style={{ color: 'var(--warn)' }}>{error}</p>}
        {!canTrack && <p className="sm">Отметки монтажа доступны роли «монтажник» или инженеру.</p>}

        <div className="walk-bar">
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="cad-chiprow" style={{ margin: '8px 0' }}>
          <Tag tone="ok">смонтировано {done}</Tag>
          <Tag tone="default">осталось {panel.modules.length - done}</Tag>
          {issues > 0 && <Tag tone="warn">замечаний {issues}</Tag>}
          {extra.length > 0 && <Tag tone="err">лишних отметок {extra.length}</Tag>}
        </div>

        <div className="walk-list">
          {panel.modules.map((module) => {
            const row = installs[module.tag]
            return (
              <div key={module.id} className="walk-row">
                <button type="button" className="walk-row__tag" onClick={() => onSelectDevice(module.id)}>
                  {module.tag}
                </button>
                <span className="walk-row__name">{module.name}</span>
                {row !== undefined ? (
                  <Tag tone={INSTALL_STATUS_TONE[row.status]}>{INSTALL_STATUS_LABEL[row.status]}</Tag>
                ) : (
                  <Tag tone="default">не отмечен</Tag>
                )}
                <div className="walk-row__acts">
                  <button type="button" className="chip" disabled={busy || !canTrack} onClick={() => void mark(module.tag, 'installed')}>
                    ✓
                  </button>
                  <button type="button" className="chip" disabled={busy || !canTrack} onClick={() => void mark(module.tag, 'issue')}>
                    !
                  </button>
                  <button type="button" className="chip" disabled={busy || !canTrack} onClick={() => void clear(module.tag)}>
                    ×
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {extra.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div className="cad-sec">Лишние отметки (аппаратов нет в щите)</div>
            {extra.map((tag) => (
              <div key={tag} className="walk-row">
                <span className="walk-row__tag">{tag}</span>
                <span className="walk-row__name">—</span>
                <Tag tone="err">лишний</Tag>
                <div className="walk-row__acts">
                  <button type="button" className="chip" disabled={busy || !canTrack} onClick={() => void clear(tag)}>
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {scanning && (
        <CodeScanner
          onClose={() => setScanning(false)}
          onDetected={handleScan}
          hint="Сканируйте этикетки смонтированных аппаратов"
        />
      )}
    </>
  )
}
