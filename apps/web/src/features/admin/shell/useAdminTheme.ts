import { useCallback, useEffect, useState } from 'react'

export type AdminTheme = 'dark' | 'light'

const THEME_KEY = 'nocturne:admin-theme'

function readTheme(): AdminTheme {
  if (typeof window === 'undefined') return 'dark'
  return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
}

/**
 * Тема админки: класс на `<html>` (`data-admin-theme`) + localStorage.
 *
 * Скоуп именно на админку: студия и лендинг остаются в своей тёмной палитре,
 * а панель управления можно держать в светлой — как в Stripe/Linear.
 */
export function useAdminTheme(): { theme: AdminTheme; setTheme: (value: AdminTheme) => void; toggle: () => void } {
  const [theme, setThemeState] = useState<AdminTheme>(readTheme)

  useEffect(() => {
    document.documentElement.dataset.adminTheme = theme
    window.localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const setTheme = useCallback((value: AdminTheme) => setThemeState(value), [])
  const toggle = useCallback(() => setThemeState((value) => (value === 'light' ? 'dark' : 'light')), [])

  return { theme, setTheme, toggle }
}

const SIDEBAR_KEY = 'nocturne:admin-sidebar'

/** Свёрнутый сайдбар персистится между сессиями */
export function useAdminSidebar(): { collapsed: boolean; toggle: () => void } {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
  })

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded')
  }, [collapsed])

  return { collapsed, toggle: () => setCollapsed((value) => !value) }
}
