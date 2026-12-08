import { useEffect, useMemo, useRef, useState } from 'react'
import { AdminIcon, type AdminIconName } from './icons'

export interface PaletteItem {
  id: string
  label: string
  group: string
  icon: AdminIconName
  hint?: string
  keywords?: string
  onSelect: () => void
}

export interface CommandPaletteProps {
  open: boolean
  items: readonly PaletteItem[]
  onClose: () => void
  placeholder?: string
}

/**
 * Палитра команд (⌘K): фильтр по названию/подсказке, стрелки, Enter, Esc.
 * Доступность: role="dialog" + aria-modal, фокус в поле ввода, актуальный пункт помечен.
 */
export function CommandPalette(props: CommandPaletteProps) {
  // Внутренний компонент монтируется только при открытии — состояние сбрасывается само,
  // без setState в эффекте (правило react(set-state-in-effect))
  if (!props.open) return null
  return <PaletteDialog {...props} />
}

function PaletteDialog({ items, onClose, placeholder = 'Поиск по разделам и действиям…' }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (term === '') return items
    return items.filter((item) =>
      `${item.label} ${item.group} ${item.hint ?? ''} ${item.keywords ?? ''}`.toLowerCase().includes(term),
    )
  }, [items, query])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const run = (item: PaletteItem | undefined) => {
    if (item === undefined) return
    item.onSelect()
    onClose()
  }

  return (
    <div
      className="adm-palette"
      role="dialog"
      aria-modal="true"
      aria-label="Палитра команд"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="adm-palette__panel">
        <input
          ref={inputRef}
          className="adm-palette__input"
          value={query}
          placeholder={placeholder}
          aria-label="Поиск команд"
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((value) => Math.min(value + 1, filtered.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((value) => Math.max(value - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              run(filtered[active])
            }
          }}
        />

        <div className="adm-palette__list" role="listbox" aria-label="Команды">
          {filtered.length === 0 ? (
            <div className="adm-palette__empty">Ничего не найдено — попробуйте другой запрос</div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === active}
                className={`adm-palette__item${index === active ? ' on' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(item)}
              >
                <AdminIcon name={item.icon} />
                <span>{item.label}</span>
                <small>{item.hint ?? item.group}</small>
              </button>
            ))
          )}
        </div>

        <div className="adm-palette__foot">
          ↑↓ — выбор · Enter — открыть · Esc — закрыть · ⌘K — палитра
        </div>
      </div>
    </div>
  )
}
