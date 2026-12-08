import { useMemo, type ReactNode } from 'react'
import { TableSkeleton } from './Feedback'

export interface DataColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  /** Значение для сортировки: без него колонка не сортируется */
  sortValue?: (row: T) => string | number
  width?: string
  align?: 'left' | 'right'
}

export interface SortState {
  id: string
  dir: 'asc' | 'desc'
}

export interface DataTableProps<T> {
  rows: readonly T[]
  columns: readonly DataColumn<T>[]
  rowKey: (row: T) => string
  loading?: boolean
  empty?: ReactNode
  toolbar?: ReactNode
  sort?: SortState | null
  onSortChange?: (next: SortState | null) => void
  selectable?: boolean
  selected?: ReadonlySet<string>
  onSelectedChange?: (next: Set<string>) => void
  /** Серверная пагинация: страница с нуля + «есть ли ещё» */
  page?: number
  pageSize?: number
  onPageChange?: (page: number) => void
  hasMore?: boolean
  total?: number
}

/**
 * Переиспользуемая таблица: toolbar → table → pagination.
 * Сортировка локальная (по загруженной странице), пагинация — серверная (limit/offset).
 * Без @tanstack/react-table: объём данных админки небольшой, лишняя зависимость не нужна.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading = false,
  empty,
  toolbar,
  sort,
  onSortChange,
  selectable = false,
  selected,
  onSelectedChange,
  page = 0,
  pageSize = 25,
  onPageChange,
  hasMore = false,
  total,
}: DataTableProps<T>) {
  const sorted = useMemo(() => {
    if (sort === null || sort === undefined) return rows
    const column = columns.find((item) => item.id === sort.id)
    if (column?.sortValue === undefined) return rows
    const getValue = column.sortValue
    return [...rows].sort((a, b) => {
      const left = getValue(a)
      const right = getValue(b)
      if (typeof left === 'number' && typeof right === 'number') {
        return sort.dir === 'asc' ? left - right : right - left
      }
      const result = String(left).localeCompare(String(right), 'ru')
      return sort.dir === 'asc' ? result : -result
    })
  }, [columns, rows, sort])

  const pageSelected = selected ?? new Set<string>()
  const allSelected = sorted.length > 0 && sorted.every((row) => pageSelected.has(rowKey(row)))

  const toggleSort = (column: DataColumn<T>) => {
    if (column.sortValue === undefined || onSortChange === undefined) return
    if (sort?.id !== column.id) onSortChange({ id: column.id, dir: 'asc' })
    else if (sort.dir === 'asc') onSortChange({ id: column.id, dir: 'desc' })
    else onSortChange(null)
  }

  const toggleAll = () => {
    if (onSelectedChange === undefined) return
    const next = new Set(pageSelected)
    for (const row of sorted) {
      const key = rowKey(row)
      if (allSelected) next.delete(key)
      else next.add(key)
    }
    onSelectedChange(next)
  }

  const toggleRow = (key: string) => {
    if (onSelectedChange === undefined) return
    const next = new Set(pageSelected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onSelectedChange(next)
  }

  return (
    <section className="panel">
      <div className="adm-table">
        {toolbar !== undefined && <div className="adm-table__toolbar">{toolbar}</div>}

        {loading ? (
          <TableSkeleton columns={Math.min(columns.length + (selectable ? 1 : 0), 5)} />
        ) : sorted.length === 0 ? (
          (empty ?? <div className="adm-table__empty">Нет данных</div>)
        ) : (
          <div className="adm-table__wrap">
            <table>
              <thead>
                <tr>
                  {selectable && (
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        aria-label="Выбрать все строки на странице"
                        onChange={toggleAll}
                      />
                    </th>
                  )}
                  {columns.map((column) => (
                    <th
                      key={column.id}
                      style={{ width: column.width, textAlign: column.align }}
                      aria-sort={
                        sort?.id === column.id ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
                      }
                    >
                      {column.sortValue !== undefined && onSortChange !== undefined ? (
                        <button type="button" onClick={() => toggleSort(column)}>
                          {column.header}
                          {sort?.id === column.id && <span className="adm-table__sort">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => {
                  const key = rowKey(row)
                  const isSelected = pageSelected.has(key)
                  return (
                    <tr key={key} className={isSelected ? 'is-selected' : undefined}>
                      {selectable && (
                        <td>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label="Выбрать строку"
                            onChange={() => toggleRow(key)}
                          />
                        </td>
                      )}
                      {columns.map((column) => (
                        <td key={column.id} style={{ textAlign: column.align }}>
                          {column.cell(row)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {onPageChange !== undefined && (
          <div className="adm-table__pagination">
            <span>
              стр. {page + 1} · {pageSize} на страницу{total !== undefined ? ` · всего ${total}` : ''}
            </span>
            <div className="acts">
              <button
                type="button"
                className="adm-icon-btn"
                aria-label="Предыдущая страница"
                disabled={page === 0 || loading}
                onClick={() => onPageChange(Math.max(0, page - 1))}
              >
                ←
              </button>
              <button
                type="button"
                className="adm-icon-btn"
                aria-label="Следующая страница"
                disabled={!hasMore || loading}
                onClick={() => onPageChange(page + 1)}
              >
                →
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

