import { useEffect, useRef } from 'react'

/** Куда ведут шорткаты «g + буква» */
const GO_TO: Readonly<Record<string, string>> = {
  d: '/app/admin/dashboard',
  u: '/app/admin/users',
  c: '/app/admin/catalog',
  m: '/app/admin/moderation',
  l: '/app/admin/landing',
  s: '/app/admin/settings',
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export interface AdminShortcutHandlers {
  onNavigate: (to: string) => void
  onPalette: () => void
  onHelp: () => void
}

/**
 * Keyboard-first админка: ⌘/Ctrl+K — палитра, «g d/u/c/m/l/s» — переходы, «?» — шорткаты.
 * В полях ввода не перехватываем, чтобы не ломать набор текста.
 */
export function useAdminShortcuts({ onNavigate, onPalette, onHelp }: AdminShortcutHandlers): void {
  const handlers = useRef({ onNavigate, onPalette, onHelp })

  // Обработчики обновляем в эффекте: во время рендера ref трогать нельзя
  useEffect(() => {
    handlers.current = { onNavigate, onPalette, onHelp }
  })

  useEffect(() => {
    let waitingForGo = false
    let goTimer: ReturnType<typeof setTimeout> | undefined

    const reset = () => {
      waitingForGo = false
      if (goTimer !== undefined) clearTimeout(goTimer)
      goTimer = undefined
    }

    const handler = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        handlers.current.onPalette()
        return
      }

      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return

      if (waitingForGo) {
        const to = GO_TO[event.key.toLowerCase()]
        reset()
        if (to !== undefined) {
          event.preventDefault()
          handlers.current.onNavigate(to)
        }
        return
      }

      if (event.key.toLowerCase() === 'g') {
        waitingForGo = true
        goTimer = setTimeout(reset, 900)
        return
      }

      if (event.key === '?') {
        event.preventDefault()
        handlers.current.onHelp()
      }
    }

    window.addEventListener('keydown', handler)
    return () => {
      window.removeEventListener('keydown', handler)
      reset()
    }
  }, [])
}

/** Список шорткатов для экрана «Настройки» и подсказки «?» */
export const SHORTCUTS: ReadonlyArray<{ keys: string[]; label: string }> = [
  { keys: ['⌘', 'K'], label: 'Палитра команд (поиск и переходы)' },
  { keys: ['g', 'd'], label: 'Дашборд' },
  { keys: ['g', 'u'], label: 'Пользователи' },
  { keys: ['g', 'c'], label: 'Эталон и импорт' },
  { keys: ['g', 'm'], label: 'Модерация' },
  { keys: ['g', 'l'], label: 'Главная страница' },
  { keys: ['g', 's'], label: 'Настройки' },
  { keys: ['?'], label: 'Показать шорткаты' },
  { keys: ['Esc'], label: 'Закрыть диалог' },
]
