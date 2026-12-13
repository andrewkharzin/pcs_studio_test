import type { PanelDerived, PanelModule, PanelWire, PlacedSticker } from '@nocturne/core'
import { DEVICE_KIND_META, deviceCode, deviceCodeUrl, WIRE_NET_META } from '@nocturne/core'
import { Panel, Tag } from '@nocturne/ui'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ProjectComment } from '@/entities/collab/api'
import { qrPath } from '@/shared/lib/qr'
import { formatMoney } from '@/shared/lib/format'
import { StickerSvgContent } from './StickerSvg'

export interface InspectorSidebarProps {
  panel: PanelDerived
  selected: PanelModule | null
  selectedSticker: PlacedSticker | null
  stickers: readonly PlacedSticker[]
  comments: readonly ProjectComment[]
  canComment: boolean
  projectId: string | undefined
  onAddDeviceCode: (id: string) => void
  onAddDeviceBrand: (id: string) => void
  onAddComment: (tag: string, body: string) => void
  voltageV: number
  timerActive: boolean
  contactorClosed: boolean
  onToggleLever: (id: string) => void
  onTestRcd: (id: string) => void
  onResetTrip: (id: string) => void
  onMove: (id: string, dir: 'l' | 'r' | 'u' | 'd') => void
  onDismantleModule: (id: string) => void
  onDismantleWire: (wire: PanelWire) => void
  onUpdateSticker: (id: string, patch: Partial<PlacedSticker>) => void
  onDeleteSticker: (id: string) => void
  onSelectSticker: (id: string | null) => void
  onSetVoltage: (voltageV: number) => void
  onToggleTimer: () => void
  onToggleContactor: () => void
}

const SWATCHES = ['#FF6B2C', '#4FBF8B', '#38BDF8', '#FACC15', '#FF5A46', '#B98CFF', '#22C55E', '#EDF0F3']

type Tab = 'device' | 'sticker' | 'board'

const STATUS_LABEL: Record<PanelModule['state'], string> = {
  on: 'включено',
  off: 'выключено',
  tripped: 'авария',
}

/** Инспектор щита: паспорт аппарата, редактор стикера и режимы стенда — по табам */
export function InspectorSidebar(props: InspectorSidebarProps) {
  const { panel, selected, selectedSticker } = props
  const selectionKey = `${selected?.id ?? ''}|${selectedSticker?.id ?? ''}`
  const [pinned, setPinned] = useState<{ tab: Tab; key: string } | null>(null)
  const [commentText, setCommentText] = useState('')
  const tab: Tab =
    pinned !== null && pinned.key === selectionKey
      ? pinned.tab
      : selectedSticker !== null
        ? 'sticker'
        : selected !== null
          ? 'device'
          : 'board'
  const chooseTab = (next: Tab) => setPinned({ tab: next, key: selectionKey })

  const attachedWires = selected !== null
    ? panel.wires.filter((wire) => wire.fromDev === selected.id || wire.toDev === selected.id)
    : []
  const maxPhase = Math.max(panel.phaseLoadKw.L1, panel.phaseLoadKw.L2, panel.phaseLoadKw.L3, 1)
  const deviceStickers = selected === null ? [] : props.stickers.filter((sticker) => sticker.deviceTag === selected.tag)
  const deviceComments = selected === null ? [] : props.comments.filter((comment) => comment.deviceTag === selected.tag)
  const deviceQr =
    selected !== null && selected.kind !== 'blank' && props.projectId !== undefined
      ? qrPath(
          deviceCodeUrl(deviceCode(props.projectId, selected.tag), typeof window === 'undefined' ? '' : window.location.origin),
          { moduleSize: 1, margin: 1 },
        )
      : null

  return (
    <div className="cad-insp">
      <div className="cad-insp__tabs" role="tablist" aria-label="Инспектор">
        <button type="button" role="tab" aria-selected={tab === 'device'} className={tab === 'device' ? 'on' : ''} onClick={() => chooseTab('device')}>
          Аппарат {selected !== null && <i>{selected.tag}</i>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sticker'} className={tab === 'sticker' ? 'on' : ''} onClick={() => chooseTab('sticker')}>
          Стикер
        </button>
        <button type="button" role="tab" aria-selected={tab === 'board'} className={tab === 'board' ? 'on' : ''} onClick={() => chooseTab('board')}>
          Щит
        </button>
      </div>

      {tab === 'sticker' && (
        <Panel title="Стикер" subtitle={selectedSticker ? selectedSticker.category : 'не выбран'}>
          {selectedSticker === null ? (
            <p className="sm">Выберите стикер на листе или добавьте его из палитры «Стикеры».</p>
          ) : (
            <div className="stack">
              <input
                type="text"
                value={selectedSticker.title}
                maxLength={24}
                onChange={(event) => props.onUpdateSticker(selectedSticker.id, { title: event.target.value })}
              />
              <input
                type="text"
                value={selectedSticker.subtitle ?? ''}
                maxLength={28}
                placeholder="Подпись"
                onChange={(event) => props.onUpdateSticker(selectedSticker.id, { subtitle: event.target.value })}
              />
              <label className="fl" htmlFor="sticker-scale">
                Масштаб {Math.round(selectedSticker.scale * 100)}%
              </label>
              <input
                id="sticker-scale"
                type="range"
                min={0.7}
                max={1.6}
                step={0.05}
                value={selectedSticker.scale}
                onChange={(event) => props.onUpdateSticker(selectedSticker.id, { scale: Number(event.target.value) })}
              />
              <label className="fl" htmlFor="sticker-rotation">
                Поворот {Math.round(selectedSticker.rotation ?? 0)}°
              </label>
              <input
                id="sticker-rotation"
                type="range"
                min={-90}
                max={90}
                step={5}
                value={selectedSticker.rotation ?? 0}
                onChange={(event) => props.onUpdateSticker(selectedSticker.id, { rotation: Number(event.target.value) })}
              />
              <div className="cad-chiprow">
                {SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => props.onUpdateSticker(selectedSticker.id, { color: hex })}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      backgroundColor: hex,
                      border: selectedSticker.color === hex ? '2px solid #fff' : '1px solid var(--line)',
                    }}
                  />
                ))}
              </div>
              {selectedSticker.code !== undefined && selectedSticker.deviceTag !== undefined && props.projectId !== undefined && (
                <div className="cad-code">
                  <span className="mono xs">{selectedSticker.code}</span>
                  <Link className="chip" to={`/device/${selectedSticker.code}`} target="_blank" rel="noreferrer">
                    Паспорт
                  </Link>
                </div>
              )}
              <div className="cad-acts">
                <button
                  type="button"
                  className="chip"
                  onClick={() => props.onUpdateSticker(selectedSticker.id, { onCover: !selectedSticker.onCover })}
                >
                  {selectedSticker.onCover ? 'Слой: пластрон' : 'Слой: корпус'}
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => props.onUpdateSticker(selectedSticker.id, { locked: !(selectedSticker.locked ?? false) })}
                >
                  {selectedSticker.locked ? 'Разблокировать' : 'Закрепить'}
                </button>
                <button type="button" className="btn btn--dan btn--sm" onClick={() => props.onDeleteSticker(selectedSticker.id)}>
                  Удалить
                </button>
              </div>
            </div>
          )}

          <div className="cad-sec" style={{ marginTop: 12 }}>
            Размещённые стикеры <b>{props.stickers.length}</b>
          </div>
          <div className="cad-list" style={{ maxHeight: 200, marginTop: 6 }}>
            {props.stickers.length === 0 ? (
              <p className="sm">Стикеров на листе нет — добавьте из палитры «Стикеры».</p>
            ) : (
              props.stickers.map((sticker) => (
                <button
                  key={sticker.id}
                  type="button"
                  className={`cad-pal-item${sticker.id === selectedSticker?.id ? ' on' : ''}`}
                  onClick={() => props.onSelectSticker(sticker.id)}
                >
                  <i style={{ backgroundColor: sticker.color }} />
                  <span>
                    <b>{sticker.title}</b>
                    <em>{sticker.deviceTag ? `${sticker.deviceTag} · ${sticker.category}` : sticker.category}</em>
                  </span>
                </button>
              ))
            )}
          </div>
        </Panel>
      )}

      {tab === 'device' && (
        <>
          <Panel
            title="Инспектор аппарата"
            subtitle={selected ? DEVICE_KIND_META[selected.kind].short : 'не выбран'}
            actions={
              selected ? (
                <Tag tone={selected.state === 'tripped' ? 'err' : selected.energized ? 'ok' : 'default'}>
                  {selected.state === 'tripped' ? 'авария' : selected.energized ? 'под напр.' : 'обесточен'}
                </Tag>
              ) : undefined
            }
          >
            {!selected ? (
              <p className="sm">Кликните аппарат на листе — студия приблизит его и покажет паспорт, связи и действия.</p>
            ) : (
              <div className="stack">
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {selected.tag} · {selected.name}
                  </div>
                  <div className="xs mono">
                    {selected.article} · {selected.rating}
                  </div>
                </div>
                <dl className="cad-kv">
                  <dt>Габарит</dt>
                  <dd>
                    {selected.modules} мод. ({selected.poles})
                  </dd>
                  <dt>Ток / мощность</dt>
                  <dd>
                    {selected.activeLoadA} А · {selected.activeLoadKw} кВт
                  </dd>
                  <dt>Откл. способность</dt>
                  <dd>{selected.ka !== undefined ? `${selected.ka} кА` : '—'}</dd>
                  <dt>Диф. ток</dt>
                  <dd>{selected.diffMa !== undefined ? `${selected.diffMa} мА` : '—'}</dd>
                  <dt>Установка</dt>
                  <dd>
                    DIN {selected.rail + 1} · слот {selected.slot}
                  </dd>
                  <dt>Фаза</dt>
                  <dd>{selected.phase ?? '—'}</dd>
                  <dt>Цена</dt>
                  <dd>{formatMoney(selected.price)}</dd>
                  <dt>Состояние</dt>
                  <dd>{STATUS_LABEL[selected.state]}</dd>
                </dl>
                <div className="cad-mv">
                  <button type="button" title="Влево" onClick={() => props.onMove(selected.id, 'l')}>
                    ←
                  </button>
                  <button type="button" title="Вправо" onClick={() => props.onMove(selected.id, 'r')}>
                    →
                  </button>
                  <button type="button" title="Выше" onClick={() => props.onMove(selected.id, 'u')}>
                    ↑
                  </button>
                  <button type="button" title="Ниже" onClick={() => props.onMove(selected.id, 'd')}>
                    ↓
                  </button>
                </div>
                <div className="cad-acts">
                  {selected.kind !== 'blank' && (
                    <button
                      type="button"
                      className="btn btn--gh btn--sm"
                      onClick={() => (selected.state === 'tripped' ? props.onResetTrip(selected.id) : props.onToggleLever(selected.id))}
                    >
                      {selected.state === 'tripped' ? 'Взвести' : selected.state === 'on' ? 'Отключить' : 'Включить'}
                    </button>
                  )}
                  {selected.testable && (
                    <button type="button" className="btn btn--ok btn--sm" onClick={() => props.onTestRcd(selected.id)}>
                      Тест T
                    </button>
                  )}
                  <button type="button" className="btn btn--dan btn--sm" onClick={() => props.onDismantleModule(selected.id)}>
                    Снять
                  </button>
                </div>

                {props.projectId !== undefined && selected.kind !== 'blank' && (
                  <div className="cad-code">
                    {deviceQr !== null && (
                      <svg className="cad-qr" viewBox={`0 0 ${deviceQr.size} ${deviceQr.size}`} role="img" aria-label="QR аппарата">
                        <rect x={0} y={0} width={deviceQr.size} height={deviceQr.size} fill="#ffffff" />
                        <path d={deviceQr.d} fill="#0d1114" />
                      </svg>
                    )}
                    <span className="mono xs">{deviceCode(props.projectId, selected.tag)}</span>
                    <Link className="chip" to={`/device/${deviceCode(props.projectId, selected.tag)}`} target="_blank" rel="noreferrer">
                      Паспорт
                    </Link>
                  </div>
                )}

                <div>
                  <div className="cad-sec" style={{ marginBottom: 6 }}>
                    Коды и стикеры <b>{deviceStickers.length}</b>
                  </div>
                  <div className="cad-chiprow" style={{ marginBottom: 6 }}>
                    <button type="button" className="cad-chip" onClick={() => props.onAddDeviceCode(selected.id)}>
                      + Код 1M
                    </button>
                    <button type="button" className="cad-chip" onClick={() => props.onAddDeviceBrand(selected.id)}>
                      + Бренд
                    </button>
                  </div>
                  <div className="cad-wires">
                    {deviceStickers.length === 0 ? (
                      <p className="sm">На аппарате нет кодов и брендов — добавьте кнопками выше.</p>
                    ) : (
                      deviceStickers.map((sticker) => (
                        <button
                          key={sticker.id}
                          type="button"
                          className="cad-pal-item"
                          onClick={() => props.onSelectSticker(sticker.id)}
                        >
                          <svg
                            className={sticker.shape === 'code' ? 'cad-sticker-prev cad-sticker-prev--sq' : 'cad-sticker-prev'}
                            viewBox={
                              sticker.shape === 'code'
                                ? '0 0 28 28'
                                : sticker.category === 'label'
                                  ? '0 0 204 76'
                                  : '0 0 60 30'
                            }
                          >
                            <StickerSvgContent sticker={sticker} />
                          </svg>
                          <span>
                            <b>{sticker.title}</b>
                            <em>{sticker.category}{sticker.code !== undefined ? ` · ${sticker.code.slice(0, 16)}` : ''}</em>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <div className="cad-sec" style={{ marginBottom: 6 }}>
                    Комментарии монтажа <b>{deviceComments.length}</b>
                  </div>
                  {props.canComment && (
                    <div className="cad-block" style={{ marginBottom: 6 }}>
                      <textarea
                        value={commentText}
                        maxLength={1000}
                        placeholder="Замечание или статус работ по аппарату…"
                        onChange={(event) => setCommentText(event.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={commentText.trim().length === 0}
                        onClick={() => {
                          if (commentText.trim().length === 0) return
                          props.onAddComment(selected.tag, commentText.trim())
                          setCommentText('')
                        }}
                      >
                        Отправить
                      </button>
                    </div>
                  )}
                  <div className="cad-wires">
                    {deviceComments.length === 0 ? (
                      <p className="sm">Пока нет комментариев по этому аппарату.</p>
                    ) : (
                      deviceComments.map((comment) => (
                        <div key={comment.id} className="cad-wire">
                          <span>
                            <i style={{ backgroundColor: 'var(--info)' }} />
                            {comment.authorEmail ?? 'монтажник'}: {comment.body}
                          </span>
                          <time className="xs">{new Date(comment.createdAt).toLocaleDateString('ru-RU')}</time>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {attachedWires.length > 0 && (
                  <div>
                    <div className="cad-sec" style={{ marginBottom: 6 }}>
                      Провода <b>{attachedWires.length}</b>
                    </div>
                    <div className="cad-wires">
                      {attachedWires.map((wire) => (
                        <div key={wire.id} className="cad-wire">
                          <span>
                            <i style={{ backgroundColor: WIRE_NET_META[wire.color]?.color ?? '#FF6B2C' }} />
                            {wire.label || wire.color}
                          </span>
                          <button type="button" onClick={() => props.onDismantleWire(wire)}>
                            снять
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </>
      )}

      {tab === 'board' && (
        <>
          <Panel title="Автоматика щита" subtitle="live">
            <div className="stack">
              <div>
                <div className="row-between" style={{ fontSize: 11.5 }}>
                  <span>Напряжение сети (РН)</span>
                  <span className="mono" style={{ color: props.voltageV > 255 || props.voltageV < 170 ? 'var(--err)' : 'var(--ok)' }}>
                    {props.voltageV} В
                  </span>
                </div>
                <input
                  type="range"
                  min={150}
                  max={280}
                  step={2}
                  value={props.voltageV}
                  onChange={(event) => props.onSetVoltage(Number(event.target.value))}
                />
                <div className="cad-chiprow" style={{ marginTop: 4 }}>
                  <button type="button" className="cad-chip" onClick={() => props.onSetVoltage(158)}>
                    158 В
                  </button>
                  <button type="button" className="cad-chip" onClick={() => props.onSetVoltage(230)}>
                    230 В
                  </button>
                  <button type="button" className="cad-chip" onClick={() => props.onSetVoltage(268)}>
                    268 В
                  </button>
                </div>
              </div>
              <div className="cad-acts">
                <button type="button" className={`btn btn--sm ${props.timerActive ? 'btn--ok' : 'btn--gh'}`} onClick={props.onToggleTimer}>
                  Таймер: {props.timerActive ? 'ВКЛ' : 'ВЫКЛ'}
                </button>
                <button
                  type="button"
                  className={`btn btn--sm ${props.contactorClosed ? 'btn--ok' : 'btn--gh'}`}
                  onClick={props.onToggleContactor}
                >
                  КМ1: {props.contactorClosed ? 'ЗАМКН' : 'РАЗОМ'}
                </button>
              </div>
            </div>
          </Panel>

          <Panel title="Нагрузка по фазам" subtitle={`перекос ${panel.imbalancePct}%`}>
            <div className="cad-bars">
              {(['L1', 'L2', 'L3'] as const).map((phase) => (
                <div key={phase} className="cad-bar-row">
                  <b>{phase}</b>
                  <div className="cad-track">
                    <i
                      style={{
                        width: `${(panel.phaseLoadKw[phase] / maxPhase) * 100}%`,
                        backgroundColor: WIRE_NET_META[phase].color,
                      }}
                    />
                  </div>
                  <b>{panel.phaseLoadKw[phase].toFixed(1)} кВт</b>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Проверки щита" subtitle={`${panel.checks.length}`}>
            <div className="stack">
              {panel.checks.slice(0, 6).map((check) => (
                <div key={check.text} className="row-between">
                  <span className="sm">{check.text}</span>
                  <Tag tone={check.severity === 'err' ? 'err' : check.severity === 'warn' ? 'warn' : 'ok'}>{check.severity}</Tag>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}
    </div>
  )
}
