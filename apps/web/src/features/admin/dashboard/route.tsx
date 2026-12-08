import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useEffect, useMemo, useState } from 'react'
import { NavLink } from 'react-router-dom'
import type { ImportBatchRow } from '@nocturne/schema'
import { fetchAdminOrgs, fetchAdminUsers, type AdminOrg, type AdminUser } from '@/entities/admin/api'
import { countCanonical, describeCatalogError, fetchBatches, fetchModerationQueue } from '@/entities/catalog/canonical'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { ADMIN_ACTIONS, ADMIN_NAV } from '../shell/admin-nav'
import { AdminIcon } from '../shell/icons'
import { ActivityChart } from '../ui/ActivityChart'
import { Skeleton, TableSkeleton } from '../ui/Feedback'
import { MetricCard } from '../ui/MetricCard'
import { PageHeader } from '../ui/PageHeader'
import '../shell/admin-shell.css'

const DAYS = 14

interface Snapshot {
  users: AdminUser[]
  orgs: AdminOrg[]
  canonical: { total: number; active: number }
  queue: number
  batches: ImportBatchRow[]
}

function dayKey(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10)
}

/** Ряд по дням за последние N дней: для спарклайнов и графика активности */
function dailySeries(dates: readonly string[], days = DAYS): { labels: string[]; values: number[] } {
  const labels: string[] = []
  const values: number[] = []
  const today = new Date()

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setDate(today.getDate() - offset)
    const key = date.toISOString().slice(0, 10)
    labels.push(`${date.getDate()}.${String(date.getMonth() + 1).padStart(2, '0')}`)
    values.push(dates.filter((value) => dayKey(value) === key).length)
  }

  return { labels, values }
}

function growth(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100
  return ((current - previous) / previous) * 100
}

/**
 * Дашборд админки: KPI (пользователи, организации, эталон, модерация), график активности
 * и последние события. Данные — существующие RPC/представления, без новых зависимостей.
 */
export function Component() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void Promise.all([
      fetchAdminUsers('', 200, 0).catch(() => [] as AdminUser[]),
      fetchAdminOrgs().catch(() => [] as AdminOrg[]),
      countCanonical().catch(() => ({ total: 0, active: 0 })),
      fetchModerationQueue(200).catch(() => []),
      fetchBatches(50).catch(() => [] as ImportBatchRow[]),
    ])
      .then(([users, orgs, canonical, queue, batches]) => {
        if (cancelled) return
        setSnapshot({ users, orgs, canonical, queue: queue.length, batches })
        setError(null)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeCatalogError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const usersSeries = useMemo(() => dailySeries((snapshot?.users ?? []).map((user) => user.createdAt)), [snapshot])
  const importsSeries = useMemo(() => dailySeries((snapshot?.batches ?? []).map((batch) => batch.created_at)), [snapshot])

  const usersGrowth = useMemo(() => {
    const half = Math.floor(DAYS / 2)
    const recent = usersSeries.values.slice(half).reduce((sum, value) => sum + value, 0)
    const previous = usersSeries.values.slice(0, half).reduce((sum, value) => sum + value, 0)
    return growth(recent, previous)
  }, [usersSeries])

  const recent = useMemo(() => {
    if (snapshot === null) return []
    const users = snapshot.users.slice(0, 5).map((user) => ({
      id: `user-${user.userId}`,
      kind: 'Пользователь',
      title: user.email,
      detail: user.isBlocked ? 'заблокирован' : user.isConfirmed ? 'активен' : 'email не подтверждён',
      at: user.createdAt,
    }))
    const imports = snapshot.batches.slice(0, 5).map((batch) => ({
      id: `batch-${batch.id}`,
      kind: 'Импорт',
      title: `${batch.brand_code ?? '—'} · ${batch.file_name ?? 'прайс'}`,
      detail: `${batch.rows_imported}/${batch.rows_total} · ${batch.status}`,
      at: batch.created_at,
    }))
    return [...users, ...imports].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7)
  }, [snapshot])

  const loading = isSupabaseConfigured && snapshot === null

  return (
    <div className="adm-page">
      <PageHeader
        eyebrow="Консоль платформы"
        title="Дашборд"
        description="Сводка по SaaS: пользователи и организации, эталонный каталог, очередь модерации и импорты прайсов."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>
              Обновить
            </Button>
            <NavLink to="/app/admin/catalog">
              <Button size="sm">Открыть каталог</Button>
            </NavLink>
          </>
        }
      />

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: цифры появятся после настройки Supabase — интерфейс админки доступен для проверки.
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}

      <div className="adm-metrics">
        <MetricCard
          label="Пользователи"
          value={snapshot?.users.length ?? '—'}
          hint={`новых за ${DAYS} дней: ${usersSeries.values.reduce((sum, value) => sum + value, 0)}`}
          delta={usersGrowth}
          spark={usersSeries.values}
        />
        <MetricCard
          label="Организации"
          value={snapshot?.orgs.length ?? '—'}
          hint={snapshot === null ? undefined : `участников: ${snapshot.orgs.reduce((sum, org) => sum + org.members, 0)}`}
        />
        <MetricCard
          label="Эталон"
          value={snapshot === null ? '—' : `${snapshot.canonical.active}/${snapshot.canonical.total}`}
          hint="опубликовано / всего"
        />
        <MetricCard
          label="Очередь модерации"
          value={snapshot?.queue ?? '—'}
          hint={snapshot !== null && snapshot.queue > 0 ? 'есть компоненты на проверке' : 'очередь пуста'}
        />
      </div>

      <Panel
        title="Активность"
        subtitle={`последние ${DAYS} дней`}
        actions={<Tag tone="info">пользователи · импорты</Tag>}
      >
        {loading ? (
          <Skeleton height={200} />
        ) : (
          <ActivityChart
            labels={usersSeries.labels}
            series={[
              { label: 'Новые пользователи', color: 'var(--or)', values: usersSeries.values, area: true },
              { label: 'Импорты прайсов', color: 'var(--info)', values: importsSeries.values },
            ]}
          />
        )}
      </Panel>

      <div className="grid2">
        <Panel title="Последние события" subtitle="пользователи и импорты">
          {loading ? (
            <TableSkeleton rows={5} columns={2} />
          ) : recent.length === 0 ? (
            <p className="sm">Событий пока нет.</p>
          ) : (
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>Тип</th>
                    <th>Событие</th>
                    <th>Когда</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((event) => (
                    <tr key={event.id}>
                      <td>
                        <Tag tone={event.kind === 'Импорт' ? 'info' : 'default'}>{event.kind}</Tag>
                      </td>
                      <td>
                        <div className="adm-user">
                          <b>{event.title}</b>
                          <span>{event.detail}</span>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 11 }}>
                        {new Date(event.at).toLocaleString('ru-RU')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Быстрые действия" subtitle="частые задачи">
          <div className="stack">
            {ADMIN_ACTIONS.map((action) => (
              <NavLink key={action.id} to={action.to} className="adm-side__link">
                <AdminIcon name={action.icon} />
                <span>{action.label}</span>
              </NavLink>
            ))}
            <hr style={{ border: 0, borderTop: '1px solid var(--line2)', margin: '6px 0' }} />
            {ADMIN_NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className="adm-side__link">
                <AdminIcon name={item.icon} />
                <span>{item.label}</span>
                {item.shortcut !== undefined && <span className="adm-side__badge">{item.shortcut}</span>}
              </NavLink>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}

