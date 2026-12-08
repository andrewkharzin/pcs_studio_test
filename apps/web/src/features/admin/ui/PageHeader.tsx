import type { ReactNode } from 'react'

export interface PageHeaderProps {
  eyebrow?: string
  title: string
  description?: ReactNode
  actions?: ReactNode
}

/** Заголовок страницы: надзаголовок + h1 + описание + действия справа */
export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="adm-page__head">
      <div style={{ minWidth: 0 }}>
        {eyebrow !== undefined && <span className="eyeb">{eyebrow}</span>}
        <h1>{title}</h1>
        {description !== undefined && <p>{description}</p>}
      </div>
      {actions !== undefined && <div className="adm-page__acts">{actions}</div>}
    </header>
  )
}
