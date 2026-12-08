import type { SVGProps } from 'react'

export type AdminIconName =
  | 'dashboard'
  | 'users'
  | 'catalog'
  | 'moderation'
  | 'content'
  | 'settings'
  | 'search'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'chevronLeft'
  | 'chevronRight'
  | 'panel'
  | 'plus'
  | 'help'
  | 'logout'
  | 'arrowUp'
  | 'arrowDown'
  | 'check'

const PATHS: Readonly<Record<AdminIconName, string>> = {
  dashboard: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm13 9v-1a4 4 0 0 0-3-3.87M16 3.13A4 4 0 0 1 16 11',
  catalog: 'M4 5h16M4 12h16M4 19h10M17 16l3 3 3-3',
  moderation: 'M12 3 4 6v6c0 4.4 3.4 7.4 8 9 4.6-1.6 8-4.6 8-9V6l-8-3Zm-1 12 4-4-1.4-1.4L11 12.2 9.4 10.6 8 12l3 3Z',
  content: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  settings:
    'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8.4-2.1.9 2-2.1 2-1.7-1.1a7.6 7.6 0 0 1-1.9 1.1L15.2 20h-2.9l-.4-2.1a7.6 7.6 0 0 1-1.9-1.1L8.3 17.9l-2.1-2 .9-2a7.7 7.7 0 0 1 0-2.2l-.9-2 2.1-2 1.7 1.1a7.6 7.6 0 0 1 1.9-1.1L12.3 4h2.9l.4 2.1a7.6 7.6 0 0 1 1.9 1.1l1.7-1.1 2.1 2-.9 2a7.7 7.7 0 0 1 0 2.2Z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.9-.4L20 21',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-13v2m0 12v2M4 12h2m12 0h2M6.3 6.3l1.4 1.4m8.6 8.6 1.4 1.4m0-11.4-1.4 1.4m-8.6 8.6-1.4 1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  panel: 'M4 4h16v16H4zM9 4v16',
  plus: 'M12 5v14M5 12h14',
  help: 'M12 17h.01M9.1 9a3 3 0 1 1 4.4 2.7c-.9.5-1.5 1.1-1.5 2.3M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h10',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  check: 'M5 13l4 4 10-10',
}

export function AdminIcon({
  name,
  size = 18,
  ...rest
}: { name: AdminIconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
