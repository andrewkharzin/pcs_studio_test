import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CanonicalComponentRow, CatalogCategoryRow } from '@nocturne/schema'
import {
  describeCatalogError,
  fetchCanonical,
  fetchCategories,
  fetchIssues,
  problemsOf,
  publishComponents,
  setComponentActive,
  type CatalogIssueRow,
} from '@/entities/catalog/canonical'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

const SOFT_LIMIT = 100

/** Эталонный каталог: поиск, публикация черновиков, снятие с публикации, очередь брака */
export function CanonicalTable() {
  const [categories, setCategories] = useState<CatalogCategoryRow[]>([])
  const [rows, setRows] = useState<CanonicalComponentRow[]>([])
  const [issues, setIssues] = useState<CatalogIssueRow[]>([])
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [withDrafts, setWithDrafts] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchCanonical({ category, search, onlyActive: !withDrafts, limit: SOFT_LIMIT })
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((cause: unknown) => setError(describeCatalogError(cause)))
  }, [category, search, withDrafts])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    void fetchCategories().then(setCategories).catch(() => undefined)
    void fetchIssues(30).then(setIssues).catch(() => undefined)
  }, [])

  const drafts = useMemo(() => rows.filter((row) => !row.is_active).map((row) => row.id), [rows])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    try {
      await action()
      setError(null)
      load()
      void fetchIssues(30).then(setIssues).catch(() => undefined)
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel
      title="Эталонный каталог"
      subtitle={`${rows.length} компонентов${withDrafts ? ' (с черновиками)' : ''}`}
      actions={
        <Button
          size="sm"
          disabled={busy !== null || drafts.length === 0}
          onClick={() => void run('publish', async () => void (await publishComponents({ ids: drafts })))}
        >
          Опубликовать черновики ({drafts.length})
        </Button>
      }
    >
      <div className="adm-canon__toolbar">
        <select value={category} aria-label="Категория" onChange={(event) => setCategory(event.target.value)}>
          <option value="">Все категории</option>
          {categories.map((item) => (
            <option key={item.code} value={item.code}>
              {item.title}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={search}
          placeholder="Поиск по SKU или названию"
          aria-label="Поиск по каталогу"
          onChange={(event) => setSearch(event.target.value)}
        />
        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={withDrafts} onChange={() => setWithDrafts((value) => !value)} />
          показывать черновики
        </label>
        <Button variant="ghost" size="sm" onClick={load}>
          Обновить
        </Button>
      </div>

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: эталон доступен после настройки Supabase и миграции <code>0018</code>.
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}

      {issues.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <span className="adm-section__title">Брак эталона · {issues.length}</span>
          <div className="adm-report">
            {issues.map((issue) => (
              <div key={issue.id} className="adm-report__row">
                <b>{issue.sku}</b> · {issue.name} — {problemsOf(issue.problems).join('; ')}
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          title="Компонентов нет"
          description="Загрузите прайс на вкладке «Импорт» — нормализованные позиции появятся здесь, а после публикации станут доступны организациям."
        />
      ) : (
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>Компонент</th>
                <th>Параметры</th>
                <th>Цена</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="adm-user">
                      <b>{row.name}</b>
                      <span>
                        {row.sku}
                        {row.manufacturer !== null ? ` · ${row.manufacturer}` : ''}
                      </span>
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: 11.5 }}>
                    {row.rated_current_a ?? '—'} А · {row.breaking_capacity_ka ?? '—'} кА · {row.width_modules ?? '—'}M
                    {row.diff_ma !== null ? ` · ${row.diff_ma} мА` : ''} · {row.category}
                  </td>
                  <td className="mono">{row.price} ₽</td>
                  <td>
                    <Tag tone={row.is_active ? 'ok' : 'warn'}>{row.is_active ? 'опубликован' : 'черновик'}</Tag>
                  </td>
                  <td>
                    <Button
                      variant={row.is_active ? 'ghost' : 'ok'}
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(row.id, async () =>
                          void (await (row.is_active
                            ? setComponentActive(row.id, false)
                            : publishComponents({ ids: [row.id] }))),
                        )
                      }
                    >
                      {row.is_active ? 'Снять' : 'Опубликовать'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

