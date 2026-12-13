import {
  buildModel,
  buildPanel,
  code128,
  DEFAULT_PANEL_SIM,
  DEVICE_KIND_META,
  deviceCodeUrl,
  parseDeviceCode,
  powerChain,
  projectIdFromKey,
  renderCode128SVG,
  traceConnection,
} from '@nocturne/core'
import type { DeviceInstallStatus } from '@nocturne/schema'
import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { RequireAuth } from '@/app/routes/RequireAuth'
import {
  addComment,
  describeCollabError,
  fetchComments,
  resolvePhotoUrl,
  uploadCommentPhoto,
  type ProjectComment,
} from '@/entities/collab/api'
import {
  fetchDeviceInstallations,
  INSTALL_STATUS_LABEL,
  INSTALL_STATUS_TONE,
  logDeviceInstallation,
  resetDeviceInstallation,
  type DeviceInstallation,
} from '@/entities/devices/install'
import { useProjectAccess } from '@/features/collab/useProjectAccess'
import { useSddvModel } from '@/features/sddv/useSddvModel'
import { renderQrSVG } from '@/shared/lib/qr'
import { resolveDeviceFromScan } from '@/shared/lib/scan'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { CodeScanner } from '@/features/panel/CodeScanner'
import { DeviceMap } from './DeviceMap'
import './device.css'

const STATUS_FLOW: ReadonlyArray<{ status: DeviceInstallStatus; label: string }> = [
  { status: 'installed', label: 'Смонтирован' },
  { status: 'verified', label: 'Проверен' },
  { status: 'issue', label: 'Замечание' },
]

/** Штрих-код под ширину карточки: полный код читается, если модуль ≥ 1px */
function barcodeSvg(code: string): string {
  let modules = code.length * 11 + 35
  try {
    modules = code128(code).width
  } catch {
    /* оставляем оценку */
  }
  const moduleWidth = Math.max(0.9, Math.min(3, 640 / (modules + 24)))
  return renderCode128SVG(code, { moduleWidth, height: 64, showText: false })
}

/** Мобильный паспорт аппарата: открывается по QR-ссылке /device/:code */
function DeviceScreen() {
  const { code = '' } = useParams<{ code: string }>()
  const parsed = useMemo(() => parseDeviceCode(code), [code])
  const projectId = parsed === null ? undefined : projectIdFromKey(parsed.projectKey)
  const { model, loading, error } = useSddvModel(projectId)
  const { access } = useProjectAccess(projectId ?? null)
  const [probeId, setProbeId] = useState<string | null>(null)
  const [scanSecond, setScanSecond] = useState(false)
  const [booting, setBooting] = useState(true)

  const device = useMemo(() => (model === null ? null : resolveDeviceFromScan(model, code)), [model, code])
  const derived = useMemo(() => (model === null ? null : buildModel(model)), [model])
  const panel = useMemo(
    () => (model === null || derived === null ? null : buildPanel(model, derived, DEFAULT_PANEL_SIM)),
    [model, derived],
  )
  const chain = useMemo(
    () => (panel === null || device === null ? null : powerChain(panel, device.id)),
    [panel, device],
  )
  const probe = probeId !== null && probeId !== device?.id ? probeId : null
  const trace = useMemo(
    () => (panel === null || device === null || probe === null ? null : traceConnection(panel, device.id, probe)),
    [panel, device, probe],
  )
  const circuit = device?.circuitId != null ? model?.circuits.find((c) => c.id === device.circuitId) : undefined
  const calc = device?.circuitId != null ? derived?.circuits.find((c) => c.id === device.circuitId) : undefined
  const room = circuit?.roomId != null ? model?.rooms.find((r) => r.id === circuit.roomId) : undefined

  const [install, setInstall] = useState<DeviceInstallation | null>(null)
  const [comments, setComments] = useState<ProjectComment[]>([])
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const refreshInstall = useCallback(() => {
    if (projectId === undefined || device === null || !isSupabaseConfigured) return
    void fetchDeviceInstallations(projectId)
      .then((rows) => setInstall(rows.find((row) => row.deviceTag === device.tag) ?? null))
      .catch((cause: unknown) => setProblem(describeCollabError(cause)))
  }, [projectId, device])

  const refreshComments = useCallback(() => {
    if (projectId === undefined || !isSupabaseConfigured) return
    void fetchComments(projectId)
      .then((rows) => setComments(rows))
      .catch((cause: unknown) => setProblem(describeCollabError(cause)))
  }, [projectId])

  useEffect(() => {
    refreshInstall()
  }, [refreshInstall])

  useEffect(() => {
    refreshComments()
  }, [refreshComments])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const paths = [
      ...comments.map((comment) => comment.photoPath),
      install?.photoPath ?? null,
    ].filter((path): path is string => typeof path === 'string' && path.length > 0 && photos[path] === undefined)
    if (paths.length === 0) return
    let cancelled = false
    void Promise.all(paths.map(async (path) => [path, await resolvePhotoUrl(path)] as const)).then((entries) => {
      if (cancelled) return
      setPhotos((prev) => {
        const next = { ...prev }
        for (const [path, url] of entries) if (url !== null) next[path] = url
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [comments, install, photos])

  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 1800)
    return () => window.clearTimeout(timer)
  }, [])

  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const canTrack = access.canComment

  async function setStatus(status: DeviceInstallStatus, photoPath?: string | null) {
    if (projectId === undefined || device === null || busy) return
    setBusy(true)
    setProblem(null)
    try {
      if (isSupabaseConfigured) {
        const row = await logDeviceInstallation({
          projectId,
          deviceTag: device.tag,
          status,
          note: note.trim() || null,
          photoPath: photoPath ?? install?.photoPath ?? null,
          deviceId: device.id,
        })
        setInstall(row)
      } else {
        setInstall((prev) => ({
          id: prev?.id ?? 'local',
          projectId,
          deviceTag: device.tag,
          deviceId: device.id,
          status,
          note: note.trim() || null,
          photoPath: photoPath ?? null,
          checkedBy: null,
          checkedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }))
      }
      setNote('')
      setNotice(`${device.tag}: ${INSTALL_STATUS_LABEL[status].toLowerCase()}`)
    } catch (cause: unknown) {
      setProblem(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  async function clearStatus() {
    if (projectId === undefined || device === null || busy) return
    setBusy(true)
    try {
      if (isSupabaseConfigured) await resetDeviceInstallation(projectId, device.tag)
      setInstall(null)
      setNotice('Отметка монтажа снята')
    } catch (cause: unknown) {
      setProblem(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file === undefined || projectId === undefined) return
    setBusy(true)
    try {
      const path = await uploadCommentPhoto(projectId, file)
      await setStatus(install?.status ?? 'installed', path)
    } catch (cause: unknown) {
      setProblem(describeCollabError(cause))
    } finally {
      setBusy(false)
      event.target.value = ''
    }
  }

  async function submitComment() {
    if (projectId === undefined || device === null || note.trim().length === 0) return
    setBusy(true)
    try {
      if (isSupabaseConfigured) await addComment({ projectId, body: note.trim(), deviceTag: device.tag })
      setNote('')
      refreshComments()
    } catch (cause: unknown) {
      setProblem(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  const deviceComments = device === null ? [] : comments.filter((comment) => comment.deviceTag === device.tag)

  if (parsed === null) {
    return (
      <div className="dev">
        <Hint tone="warn">Код не распознан. Отсканируйте этикетку аппарата заново.</Hint>
        <Link to="/app">К проектам</Link>
      </div>
    )
  }

  return (
    <div className="dev">
      <header className="dev__bar">
        <Link to="/app" className="dev__back">
          ←
        </Link>
        <div className="dev__title">
          <b>{device ? `${device.tag} · ${device.name ?? DEVICE_KIND_META[device.kind].name}` : code}</b>
          <span className="sm">{model?.params.name ?? (loading ? 'загрузка…' : 'проект')}</span>
        </div>
        {install !== null && <Tag tone={INSTALL_STATUS_TONE[install.status]}>{INSTALL_STATUS_LABEL[install.status]}</Tag>}
        <button type="button" className="dev__print" onClick={() => window.print()}>
          Печать
        </button>
      </header>

      {device !== null && (
        <div className="dev-hud" aria-hidden="true">
          <div className="dev-hud__radar">
            <i />
          </div>
          <div className="dev-hud__readout mono">
            <span>SYS · NOCTURNE</span>
            <span>ID {device.tag}</span>
            <span>DIN {(device.rail ?? 0) + 1}.{device.slot ?? 0}</span>
            <span>{device.poles ?? '—'} · {device.rating ?? '—'}</span>
          </div>
          <div className="dev-hud__status">
            <i />
            <span>LINK</span>
          </div>
        </div>
      )}

      {error !== null && <Hint tone="warn">{error}</Hint>}
      {problem !== null && <Hint tone="warn">{problem}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}
      {model === null && loading && <p className="sm">Готовим паспорт аппарата…</p>}

      {device !== null && model !== null && (
        <>
          <section className="dev-label" id="device-label">
            <div className="dev-label__head">
              <span className="dev-label__tag">{device.tag}</span>
              <span className="dev-label__kind" style={{ color: DEVICE_KIND_META[device.kind].color }}>
                {DEVICE_KIND_META[device.kind].name}
              </span>
            </div>
            <div className="dev-label__row">
              <div className="dev-label__barcode" dangerouslySetInnerHTML={{ __html: barcodeSvg(code) }} />
              <div className="dev-label__qr" dangerouslySetInnerHTML={{ __html: renderQrSVG(deviceCodeUrl(code, origin), { moduleSize: 3, margin: 2, color: '#0f1114', background: '#ffffff' }) }} />
            </div>
            <div className="dev-label__code mono">{code}</div>
            <div className="dev-label__meta">
              {device.rating ?? '—'} · {device.modules} мод. · {model.params.name}
            </div>
          </section>

          <Panel title="Паспорт аппарата" subtitle={DEVICE_KIND_META[device.kind].short}>
            <dl className="dev-kv">
              <dt>Название</dt>
              <dd>{device.name ?? '—'}</dd>
              <dt>Артикул</dt>
              <dd className="mono">{device.article ?? '—'}</dd>
              <dt>Номинал</dt>
              <dd>{device.rating ?? '—'}</dd>
              <dt>Полюсов</dt>
              <dd>{device.poles ?? '—'}</dd>
              <dt>Откл. способность</dt>
              <dd>{device.ka !== undefined ? `${device.ka} кА` : '—'}</dd>
              <dt>Диф. ток</dt>
              <dd>{device.diffMa !== undefined ? `${device.diffMa} мА` : '—'}</dd>
              <dt>Установка</dt>
              <dd>DIN {device.rail + 1} · слот {device.slot}</dd>
              <dt>Фаза</dt>
              <dd>{device.phase ?? '—'}</dd>
              <dt>Характеристика</dt>
              <dd>{device.info ?? '—'}</dd>
            </dl>
          </Panel>

          {circuit !== undefined && (
            <Panel title="Линия и кабель" subtitle={calc?.curve ? `кривая ${calc.curve}` : 'расчёт'}>
              <dl className="dev-kv">
                <dt>Группа</dt>
                <dd>{circuit.name}</dd>
                <dt>Помещение</dt>
                <dd>{room?.name ?? '—'}</dd>
                <dt>Мощность</dt>
                <dd>{circuit.powerKw} кВт · {circuit.phases}ф</dd>
                <dt>Аппарат</dt>
                <dd>{calc !== undefined ? `${calc.curve}${calc.breaker} А` : '—'}</dd>
                <dt>Кабель</dt>
                <dd>{calc !== undefined ? `${calc.cable} мм²` : '—'}</dd>
                <dt>ΔU</dt>
                <dd className={calc !== undefined && calc.drop > calc.dropLimit ? 'dev-warn' : ''}>
                  {calc !== undefined ? `${calc.drop}%` : '—'}
                </dd>
              </dl>
            </Panel>
          )}

          {panel !== null && (
            <Panel
              title="Карта щита и прозвонка"
              subtitle="интерактивно"
              actions={
                <Button variant="ghost" size="sm" onClick={() => setScanSecond(true)}>
                  Сканировать соседний
                </Button>
              }
            >
              <DeviceMap
                panel={panel}
                targetId={device.id}
                tracePath={trace?.path}
                onPick={(id) => {
                  if (id !== device.id) setProbeId(id)
                }}
              />

              {trace !== null ? (
                <div className="dev-trace">
                  <Tag tone={trace.connected ? 'ok' : 'err'}>{trace.connected ? `связь: ${trace.via}` : 'связи нет'}</Tag>
                  {trace.path.length > 1 && (
                    <span className="sm">{trace.path.map((id) => panel.byId.get(id)?.tag ?? id).join(' → ')}</span>
                  )}
                  <button type="button" className="chip" onClick={() => setProbeId(null)}>
                    Сбросить
                  </button>
                </div>
              ) : (
                <p className="sm">Нажмите аппарат на карте или отсканируйте второй код — проверим проектную связь прямо с телефона.</p>
              )}

              {chain !== null && (
                <div className="dev-chain">
                  <div>
                    <span className="fl">Питается от</span>
                    <div className="cad-chiprow">
                      {chain.up.length === 0 ? (
                        <span className="sm">—</span>
                      ) : (
                        chain.up.map((module) => (
                          <button key={module.id} type="button" className="chip" onClick={() => setProbeId(module.id)}>
                            {module.tag} · {module.name}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="fl">Отключится вместе</span>
                    <div className="cad-chiprow">
                      {chain.down.length === 0 ? (
                        <span className="sm">—</span>
                      ) : (
                        chain.down.map((module) => (
                          <button key={module.id} type="button" className="chip" onClick={() => setProbeId(module.id)}>
                            {module.tag} · {module.name}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </Panel>
          )}

          {scanSecond && (
            <CodeScanner
              onClose={() => setScanSecond(false)}
              onDetected={(value) => {
                setScanSecond(false)
                const found =
                  model === null
                    ? null
                    : (resolveDeviceFromScan(model, value) ?? model.devices.find((item) => item.tag.toUpperCase() === value.trim().toUpperCase()))
                if (found !== null && found !== undefined && found.id !== device.id) setProbeId(found.id)
                else setProblem('Второй аппарат не найден в этом щите')
              }}
              hint="Сканируйте второй аппарат для прозвонки связи"
            />
          )}

          <Panel title="Монтаж" subtitle={canTrack ? 'обход' : 'только просмотр'}>
            {!canTrack ? (
              <p className="sm">Ваша роль не позволяет отмечать монтаж — войдите как монтажник или инженер.</p>
            ) : (
              <div className="stack">
                <div className="dev-statuses">
                  {STATUS_FLOW.map((item) => (
                    <button
                      key={item.status}
                      type="button"
                      className={`dev-status${install?.status === item.status ? ' on' : ''}`}
                      disabled={busy}
                      onClick={() => void setStatus(item.status)}
                    >
                      {item.label}
                    </button>
                  ))}
                  {install !== null && (
                    <button type="button" className="dev-status" disabled={busy} onClick={() => void clearStatus()}>
                      Снять отметку
                    </button>
                  )}
                </div>
                <textarea
                  placeholder="Комментарий монтажника: что проверено, замечания…"
                  value={note}
                  maxLength={1000}
                  onChange={(event) => setNote(event.target.value)}
                />
                <div className="dev-actions">
                  <label className="dev-upload">
                    <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(event) => void onPhoto(event)} />
                    Фото работ
                  </label>
                  <Button variant="ghost" size="sm" disabled={busy || note.trim().length === 0} onClick={() => void submitComment()}>
                    Отправить комментарий
                  </Button>
                </div>
                {install?.photoPath !== undefined && install?.photoPath !== null && photos[install.photoPath] !== undefined && (
                  <img className="dev-photo" src={photos[install.photoPath]} alt={`Фото ${device.tag}`} />
                )}
              </div>
            )}
          </Panel>

          {deviceComments.length > 0 && (
            <Panel title="Обсуждение" subtitle={`${deviceComments.length}`}>
              <ul className="dev-comments">
                {deviceComments.map((comment) => (
                  <li key={comment.id}>
                    <div className="dev-comments__meta">
                      <span>{comment.authorEmail ?? 'участник'}</span>
                      <time>{new Date(comment.createdAt).toLocaleString('ru-RU')}</time>
                    </div>
                    <p>{comment.body}</p>
                    {comment.photoPath !== null && photos[comment.photoPath] !== undefined && (
                      <img className="dev-photo" src={photos[comment.photoPath]} alt="Фото работ" />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <div className="dev-actions">
            <Link className="btn btn--sm" to={`/app/p/${projectId ?? ''}/panel?device=${encodeURIComponent(device.tag)}`}>
              Показать в щите
            </Link>
            <Button variant="ghost" size="sm" onClick={() => window.print()}>
              Печать этикетки
            </Button>
          </div>
        </>
      )}

      {booting && (
        <div className="dev-boot" aria-hidden="true">
          <div className="dev-boot__scanline" />
          <div className="dev-boot__lines">
            <span>▚ ИНИЦИАЛИЗАЦИЯ КАНАЛА…</span>
            <span>▚ СИНХРОНИЗАЦИЯ С ЩИТОМ…</span>
            <span className="dev-boot__ok">◉ НАЙДЕН ОБЪЕКТ {device?.tag ?? code}</span>
          </div>
        </div>
      )}
    </div>
  )
}

/** Маршрут /device/:code — приватный: данные всё равно режет RLS */
export function Component() {
  return (
    <RequireAuth>
      <DeviceScreen />
    </RequireAuth>
  )
}
