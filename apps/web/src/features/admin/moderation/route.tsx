import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { UserComponentRow } from '@nocturne/schema'
import { fetchAdminOrgs } from '@/entities/admin/api'
import {
  describeCatalogError,
  fetchModerationQueue,
  moderateComponent,
  problemsOf,
  STATUS_LABEL,
  STATUS_TONE,
  type ModerationDecision,
} from '@/entities/catalog/canonical'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import '../catalog/catalog.css'

type Filter = 'queue' | 'all'

/**
 * Контур Б админки: модерация компонентов организаций (feat02).
 *
 * Одобренный компонент остаётся приватным, пока организация не дала согласие
 * (`share_requested`) — тогда модератор может опубликовать его в общую библиотеку.
 */
export function Component() {
  const [rows, setRows] = useState<UserComponentRow[]>([])
  const [orgNames, setOrgNames] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<Filter>('queue')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchModerationQueue(100)
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((cause: unknown) => setError(describeCatalogError(cause)))
  }, [])

  useEffect(() => {
    load()
    if (!isSupabaseConfigured) return
    void fetchAdminOrgs()
      .then((orgs) => setOrgNames(Object.fromEntries(orgs.map((org) => [org.orgId, org.name]))))
      .catch(() => undefined)
  }, [load])

  const visible = useMemo(
    () => (filter === 'queue' ? rows.filter((row) => row.status === 'pending' || row.status === 'draft') : rows),
    [filter, rows],
  )

  const run = async (row: UserComponentRow, decision: ModerationDecision, publish = false) => {
    setBusy(row.id)
    try {
      let note: string | null = null
      if (decision === 'reject') {
        note = window.prompt('Причина отклонения (увидит организация):') ?? ''
      }
      await moderateComponent({ componentId: row.id, decision, note, publish })
      setNotice(
        decision === 'approve'
          ? publish
            ? 'Компонент одобрен и опубликован в общую библиотеку'
            : 'Компонент одобрен в библиотеке организации'
          : decision === 'reject'
            ? 'Компонент отклонён'
            : 'Компонент отправлен в архив',
      )
      setError(null)
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyeb">Контур Б · модерация</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Компоненты организаций
          </h1>
        </div>
        <div className="acts">
          <div className="adm-steps" style={{ marginBottom: 0 }}>
            <button type="button" className={filter === 'queue' ? 'on' : ''} onClick={() => setFilter('queue')}>
              Очередь
            </button>
            <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
              Все
            </button>
          </div>
          <Button variant="ghost" size="sm" onClick={load}>
            Обновить
          </Button>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: модерация доступна после настройки Supabase (миграция <code>0018</code>).
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}

      <Panel
        title="Очередь на проверку"
        subtitle={`${visible.length} компонентов`}
        actions={<Tag tone="info">validate → moderate → publish</Tag>}
      >
        {visible.length === 0 ? (
          <EmptyState
            title="Очередь пуста"
            description="Компоненты организаций попадают сюда после подачи в разделе «Номенклатура»."
          />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Компонент</th>
                  <th>Организация</th>
                  <th>Параметры</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const problems = problemsOf(row.problems)
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="adm-user">
                          <b>{row.name}</b>
                          <span>
                            {row.sku}
                            {row.base_component_id !== null ? ' · оверрайд эталона' : ' · своя позиция'}
                          </span>
                        </div>
                      </td>
                      <td className="xs">{orgNames[row.org_id] ?? row.org_id.slice(0, 8)}</td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        {row.rated_current_a ?? '—'} А · {row.breaking_capacity_ka ?? '—'} кА · {row.width_modules ?? '—'}M
                        {row.diff_ma !== null ? ` · ${row.diff_ma} мА` : ''}
                        {problems.length > 0 && (
                          <div className="adm-report__row" style={{ marginTop: 6 }}>
                            {problems.join('; ')}
                          </div>
                        )}
                      </td>
                      <td>
                        <Tag tone={STATUS_TONE[row.status] ?? 'default'}>{STATUS_LABEL[row.status] ?? row.status}</Tag>
                        {row.share_requested && (
                          <div style={{ marginTop: 6 }}>
                            <Tag tone="info">просит в общую</Tag>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="acts" style={{ justifyContent: 'flex-start' }}>
                          <Button
                            variant="ok"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => void run(row, 'approve', false)}
                          >
                            Одобрить
                          </Button>
                          {row.share_requested && (
                            <Button size="sm" disabled={busy !== null} onClick={() => void run(row, 'approve', true)}>
                              Одобрить + в общую
                            </Button>
                          )}
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => void run(row, 'reject')}
                          >
                            Отклонить
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => void run(row, 'archive')}
                          >
                            В архив
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

