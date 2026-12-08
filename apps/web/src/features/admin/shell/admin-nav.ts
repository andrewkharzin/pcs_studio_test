import type { AdminIconName } from './icons'

/** Навигация админки: группы как в SaaS-консолях (Linear/Vercel) */
export interface AdminNavItem {
  to: string
  label: string
  icon: AdminIconName
  group: string
  /** Подсказка клавиатурного шортката: «g d» */
  shortcut?: string
  /** Короткое имя для палитры ⌘K */
  hint?: string
}

export const ADMIN_NAV: readonly AdminNavItem[] = [
  { to: '/app/admin/dashboard', label: 'Дашборд', icon: 'dashboard', group: 'Обзор', shortcut: 'g d', hint: 'KPI, активность' },
  { to: '/app/admin/users', label: 'Пользователи', icon: 'users', group: 'Доступ', shortcut: 'g u', hint: 'роли, блокировки' },
  { to: '/app/admin/catalog', label: 'Эталон и импорт', icon: 'catalog', group: 'Каталог', shortcut: 'g c', hint: 'ETL, маппинги' },
  { to: '/app/admin/moderation', label: 'Модерация', icon: 'moderation', group: 'Каталог', shortcut: 'g m', hint: 'компоненты организаций' },
  { to: '/app/admin/landing', label: 'Главная страница', icon: 'content', group: 'Контент', shortcut: 'g l', hint: 'блоки лендинга' },
  { to: '/app/admin/settings', label: 'Настройки', icon: 'settings', group: 'Система', shortcut: 'g s', hint: 'тема, шорткаты' },
]

/** Заголовки для хлебных крошек: путь → название */
export const ADMIN_ROUTE_TITLES: Readonly<Record<string, string>> = {
  '/app/admin': 'Админка',
  '/app/admin/dashboard': 'Дашборд',
  '/app/admin/users': 'Пользователи',
  '/app/admin/catalog': 'Эталон и импорт',
  '/app/admin/moderation': 'Модерация',
  '/app/admin/landing': 'Главная страница',
  '/app/admin/settings': 'Настройки',
}

/** Быстрые действия в палитре и меню «Создать» */
export interface AdminAction {
  id: string
  label: string
  to: string
  hint: string
  icon: AdminIconName
}

export const ADMIN_ACTIONS: readonly AdminAction[] = [
  { id: 'wizard', label: 'Загрузить прайс (мастер импорта)', to: '/app/admin/catalog?step=wizard', hint: 'staging → очередь', icon: 'catalog' },
  { id: 'queue', label: 'Открыть очередь модерации', to: '/app/admin/moderation', hint: 'pending/draft', icon: 'moderation' },
  { id: 'users', label: 'Найти пользователя', to: '/app/admin/users', hint: 'поиск по email', icon: 'users' },
  { id: 'landing', label: 'Править тексты главной', to: '/app/admin/landing', hint: 'site_blocks', icon: 'content' },
]

/** Группы для сайдбара в порядке появления */
export function navGroups(items: readonly AdminNavItem[] = ADMIN_NAV): Array<{ group: string; items: AdminNavItem[] }> {
  const groups: Array<{ group: string; items: AdminNavItem[] }> = []
  for (const item of items) {
    const last = groups.at(-1)
    if (last !== undefined && last.group === item.group) last.items.push(item)
    else groups.push({ group: item.group, items: [item] })
  }
  return groups
}
