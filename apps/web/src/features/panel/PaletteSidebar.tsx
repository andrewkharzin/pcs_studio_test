import { PANEL_PALETTE, STICKER_ICON_OPTIONS, STICKER_TEMPLATES, WIRE_NET_META } from '@nocturne/core'
import type { StickerIconId, StickerTemplate, WireNet } from '@nocturne/core'
import { useState, type FormEvent } from 'react'
import { StickerSvgContent } from './StickerSvg'
import type { PanelTool } from './PanelViewport'

export interface PaletteSidebarProps {
  tool: PanelTool
  wireColor: WireNet
  wireSec: number
  hiddenAutoWires: number
  templates: readonly StickerTemplate[]
  onSetTool: (tool: PanelTool) => void
  onSetWireColor: (color: WireNet) => void
  onSetWireSec: (section: number) => void
  onRestoreWires: () => void
  onQuickAdd: (key: string) => void
  onAddSticker: (template: StickerTemplate) => void
  onCreateSticker: (template: Omit<StickerTemplate, 'id' | 'custom'>) => void
  onDeleteTemplate: (id: string) => void
  onAutoStickers: () => void
  onDeviceLabels: () => void
  onDeviceCodes: () => void
}

const WIRE_SECTIONS = [1.5, 2.5, 4, 6, 10] as const

export function PaletteSidebar(props: PaletteSidebarProps) {
  const [tab, setTab] = useState<'devices' | 'stickers'>('devices')
  const [category, setCategory] = useState<'all' | 'brand' | 'consumer' | 'special'>('all')
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [icon, setIcon] = useState<StickerIconId>('lamp')
  const [color, setColor] = useState('#FF6B2C')

  const allTemplates = [...props.templates, ...STICKER_TEMPLATES].filter(
    (template) => category === 'all' || template.category === category,
  )

  function submitCreator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return
    props.onCreateSticker({
      category: 'consumer',
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      icon,
      color,
      bg: '#161b22',
      shape: 'plaque',
    })
    setTitle('')
    setSubtitle('')
    setCreatorOpen(false)
  }

  return (
    <aside className="cad-aside">
      <div>
        <div className="cad-sec">Инструмент редактора</div>
        <div className="cad-tools">
          <button type="button" className={`cad-tool${props.tool === 'select' ? ' on' : ''}`} onClick={() => props.onSetTool('select')}>
            Выбор
          </button>
          <button type="button" className={`cad-tool${props.tool === 'wire' ? ' on' : ''}`} onClick={() => props.onSetTool('wire')}>
            Провод
          </button>
          <button
            type="button"
            className={`cad-tool${props.tool === 'unwire' ? ' on on--danger' : ''}`}
            onClick={() => props.onSetTool('unwire')}
          >
            Снять
          </button>
        </div>
      </div>

      {props.tool === 'wire' && (
        <div className="cad-block">
          <div className="cad-note">Кликните клемму A, затем клемму B на схеме.</div>
          <div>
            <div className="cad-sec" style={{ marginBottom: 6 }}>
              Жила / цвет
            </div>
            <div className="cad-chiprow">
              {(Object.keys(WIRE_NET_META) as WireNet[]).map((net) => (
                <button
                  key={net}
                  type="button"
                  className={`cad-chip${props.wireColor === net ? ' on' : ''}`}
                  onClick={() => props.onSetWireColor(net)}
                >
                  <i style={{ backgroundColor: WIRE_NET_META[net].color }} />
                  {net}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="cad-sec" style={{ marginBottom: 6 }}>
              Сечение, мм²
            </div>
            <div className="cad-seg">
              {WIRE_SECTIONS.map((section) => (
                <button
                  key={section}
                  type="button"
                  className={props.wireSec === section ? 'on--or' : ''}
                  onClick={() => props.onSetWireSec(section)}
                >
                  {section}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {props.hiddenAutoWires > 0 && (
        <button type="button" className="cad-chip" onClick={props.onRestoreWires}>
          Вернуть снятые провода ({props.hiddenAutoWires})
        </button>
      )}

      <div className="cad-seg">
        <button type="button" className={tab === 'devices' ? 'on' : ''} onClick={() => setTab('devices')}>
          Аппараты
        </button>
        <button type="button" className={tab === 'stickers' ? 'on' : ''} onClick={() => setTab('stickers')}>
          Стикеры
        </button>
      </div>

      {tab === 'devices' ? (
        <div>
          <div className="cad-sec">
            Аппараты DIN 35 <b>клик / drag</b>
          </div>
          <div className="cad-list" style={{ marginTop: 6 }}>
            {PANEL_PALETTE.map((item) => (
              <button
                key={item.key}
                type="button"
                className="cad-pal-item"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData('application/x-palette', item.key)
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => props.onQuickAdd(item.key)}
              >
                <i style={{ backgroundColor: 'var(--or)' }} />
                <span>
                  <b>{item.name}</b>
                  <em>
                    {item.modules} мод · {item.rating}
                  </em>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div className="cad-seg" style={{ marginBottom: 8 }}>
            {(
              [
                ['all', 'Все'],
                ['brand', 'Бренды'],
                ['consumer', 'Потребители'],
                ['special', 'Спец.'],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" className={category === key ? 'on' : ''} onClick={() => setCategory(key)}>
                {label}
              </button>
            ))}
          </div>

          <div className="cad-chiprow" style={{ marginBottom: 8 }}>
            <button type="button" className="cad-chip" onClick={() => setCreatorOpen((open) => !open)}>
              + Свой стикер
            </button>
            <button type="button" className="cad-chip" onClick={props.onAutoStickers}>
              Авто-метки
            </button>
            <button type="button" className="cad-chip" onClick={props.onDeviceLabels}>
              Этикетки аппаратов
            </button>
            <button type="button" className="cad-chip" onClick={props.onDeviceCodes}>
              Коды 1M
            </button>
          </div>

          {creatorOpen && (
            <form className="cad-block" onSubmit={submitCreator} style={{ marginBottom: 8 }}>
              <input type="text" placeholder="Текст (напр. Сауна 6 кВт)" value={title} onChange={(event) => setTitle(event.target.value)} />
              <input type="text" placeholder="Подпись" value={subtitle} onChange={(event) => setSubtitle(event.target.value)} />
              <div className="cad-chiprow">
                {STICKER_ICON_OPTIONS.slice(0, 8).map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    className={`cad-chip${icon === option.id ? ' on' : ''}`}
                    onClick={() => setIcon(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="cad-chiprow">
                {['#FF6B2C', '#4FBF8B', '#6FA8FF', '#FACC15', '#FF5A46', '#B98CFF'].map((hex) => (
                  <button
                    type="button"
                    key={hex}
                    onClick={() => setColor(hex)}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      backgroundColor: hex,
                      border: color === hex ? '2px solid #fff' : '1px solid var(--line)',
                    }}
                    aria-label={hex}
                  />
                ))}
              </div>
              <button type="submit" className="btn btn--sm">
                Добавить и наклеить
              </button>
            </form>
          )}

          <div className="cad-list">
            {allTemplates.map((template) => (
              <div
                key={template.id}
                className="cad-pal-item"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData('application/x-sticker', JSON.stringify(template))
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => props.onAddSticker(template)}
              >
                <svg
                  className={`cad-sticker-prev${template.category === 'label' ? ' cad-sticker-prev--lg' : ''}`}
                  viewBox={template.category === 'label' ? '0 0 204 76' : '0 0 120 44'}
                >
                  <g transform={template.category === 'label' ? 'translate(2,2)' : template.shape === 'round' ? 'translate(32,0) scale(0.88)' : 'translate(0,4)'}>
                    <StickerSvgContent sticker={template} />
                  </g>
                </svg>
                {template.custom && (
                  <button
                    type="button"
                    className="cad-chip"
                    onClick={(event) => {
                      event.stopPropagation()
                      props.onDeleteTemplate(template.id)
                    }}
                  >
                    удалить
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  )
}

