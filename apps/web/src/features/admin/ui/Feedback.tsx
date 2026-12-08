import type { ReactNode } from 'react'
import type { AdminIconName } from '../shell/icons'
import { AdminIcon } from '../shell/icons'

export function Skeleton({ width = '100%', height = 14 }: { width?: number | string; height?: number }) {
  return <span className="adm-skel" style={{ display: 'block', width, height }} aria-hidden="true" />
}

/** Заготовка строк таблицы на время загрузки */
export function TableSkeleton({ rows = 6, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="adm-skel-row" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
          {Array.from({ length: columns }, (_, cell) => (
            <Skeleton key={cell} width={cell === 0 ? '80%' : '55%'} height={12} />
          ))}
        </div>
      ))}
    </div>
  )
}

export interface EmptyStateProps {
  icon?: AdminIconName
  title: string
  description?: string
  action?: ReactNode
}

/** Пустое состояние с иконкой и CTA */
export function AdminEmptyState({ icon = 'search', title, description, action }: EmptyStateProps) {
  return (
    <div className="adm-table__empty">
      <div style={{ display: 'grid', justifyItems: 'center', gap: 8 }}>
        <AdminIcon name={icon} size={22} style={{ color: 'var(--muted)' }} />
        <b style={{ color: 'var(--ink2)', fontWeight: 600 }}>{title}</b>
        {description !== undefined && <span>{description}</span>}
        {action !== undefined && <div style={{ marginTop: 6 }}>{action}</div>}
      </div>
    </div>
  )
}
