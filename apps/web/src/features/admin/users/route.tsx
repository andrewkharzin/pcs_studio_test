import { Button, Hint, Tag, type TagTone } from '@nocturne/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ORG_ROLES,
  ORG_ROLE_LABEL,
  describeAdminError,
  fetchAdminOrgs,
  fetchAdminUsers,
  removeMembership,
  setMembershipRole,
  setUserBlocked,
  type AdminOrg,
  type AdminUser,
  type OrgRole,
} from '@/entities/admin/api'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { AdminIcon } from '../shell/icons'
import { DataTable, type DataColumn, type SortState } from '../ui/DataTable'
import { AdminEmptyState, TableSkeleton } from '../ui/Feedback'
import { PageHeader } from '../ui/PageHeader'
import '../shell/admin-shell.css'

const PAGE_SIZE = 25

type StatusFilter = 'all' | 'active' | 'blocked' | 'unconfirmed'

const STATUS_LABEL: Record<StatusFilter, string> = {
  all: 'Все статусы',
  active: 'Активные',
  blocked: 'Заблокированные',
  unconfirmed: 'Email не подтверждён',
}

function statusOf(user: AdminUser): StatusFilter {
  if (user.isBlocked) return 'blocked'
  return user.isConfirmed ? 'active' : 'unconfirmed'
}

function toneOf(user: AdminUser): TagTone {
  if (user.isBlocked) return 'err'
  return user.isConfirmed ? 'ok' : 'warn'
}

function parseSort(raw: string | null): SortState {
  if (raw === null) return { id: 'created', dir: 'desc' }
  const [id, dir] = raw.split(':')
  return { id: id === 'email' ? 'email' : 'created', dir: dir === 'asc' ? 'asc' : 'desc' }
}

function serializeSort(sort: SortState): string {
  return `${sort.id}:${sort.dir}`
}

interface UsersSnapshot {
  query: string
  page: number
  reloadKey: number
  rows: AdminUser[]
}

/** Ячейка «Организации и роли»: смена роли, исключение, добавление в другую организацию */
function OrgsCell({
  user,
  orgs,
  busy,
  onRun,
}: {
  user: AdminUser
  orgs: AdminOrg[]
  busy: boolean
  onRun: (key: string, action: () => Promise<void>) => void
}) {
  const [addOrg, setAddOrg] = useState('')
  const [addRole, setAddRole] = useState<OrgRole>('engineer')

  const joined = new Set(user.orgs.map((org) => org.orgId))
  const available = orgs.filter((org) => !joined.has(org.orgId))
  const targetOrg = addOrg !== '' ? addOrg : (available[0]?.orgId ?? '')

  return (
    <div style={{ display: 'grid', gap: 6, minWidth: 210 }}>
      {user.orgs.map((org) => (
        <div key={org.orgId} className="adm-mem" style={{ marginBottom: 0 }}>
          <span className="adm-mem__name" title={org.slug}>
            {org.name}
          </span>
          <select
            value={org.role}
            disabled={busy}
            aria-label={`Роль ${user.email} в организации ${org.name}`}
            onChange={(event) =>
              onRun(`${user.userId}:${org.orgId}`, () =>
                setMembershipRole(org.orgId, user.userId, event.target.value as OrgRole),
              )
            }
          >
            {ORG_ROLES.map((value) => (
              <option key={value} value={value}>
                {ORG_ROLE_LABEL[value]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="adm-mem__del"
            disabled={busy}
            title="Исключить из организации"
            aria-label={`Исключить ${user.email} из организации ${org.name}`}
            onClick={() => {
              if (window.confirm(`Исключить ${user.email} из организации «${org.name}»?`)) {
                onRun(`${user.userId}:${org.orgId}`, () => removeMembership(org.orgId, user.userId))
              }
            }}
          >
            ×
          </button>
        </div>
      ))}

      {available.length === 0 ? (
        <span className="xs">{orgs.length === 0 ? 'организаций пока нет' : 'во всех организациях'}</span>
      ) : (
        <div className="adm-add" style={{ marginTop: 0 }}>
          <select
            value={targetOrg}
            disabled={busy}
            aria-label="Организация для добавления"
            onChange={(event) => setAddOrg(event.target.value)}
          >
            {available.map((org) => (
              <option key={org.orgId} value={org.orgId}>
                {org.name}
              </option>
            ))}
          </select>
          <select
            value={addRole}
            disabled={busy}
            aria-label="Роль в организации"
            onChange={(event) => setAddRole(event.target.value as OrgRole)}
          >
            {ORG_ROLES.map((value) => (
              <option key={value} value={value}>
                {ORG_ROLE_LABEL[value]}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || targetOrg === ''}
            onClick={() => onRun(`${user.userId}:add`, () => setMembershipRole(targetOrg, user.userId, addRole))}
          >
            Добавить
          </Button>
        </div>
      )}
    </div>
  )
}


/**
 * Пользователи SaaS: DataTable с сортировкой, фильтром статуса, пагинацией, выбором строк
 * и массовыми действиями. Состояние (q/page/status/sort) — в URL, поэтому ссылку можно
 * отправить коллеге (аналог nuqs — useSearchParams из react-router).
 */
export function Component() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const page = Math.max(0, Number(params.get('page') ?? '0') || 0)
  const status = (params.get('status') ?? 'all') as StatusFilter
  const sort = parseSort(params.get('sort'))

  const [snapshot, setSnapshot] = useState<UsersSnapshot | null>(null)
  const [orgs, setOrgs] = useState<AdminOrg[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set<string>())
  const searchTimer = useRef<ReturnType<typeof window.setTimeout> | undefined>(undefined)

  const patchParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params)
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key)
        else next.set(key, value)
      }
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  // Дебаунс поиска: не дёргаем RPC на каждую букву, а пишем в URL через 350 мс
  const scheduleSearch = useCallback(
    (value: string) => {
      if (searchTimer.current !== undefined) window.clearTimeout(searchTimer.current)
      searchTimer.current = window.setTimeout(() => {
        patchParams({ q: value.trim() === '' ? null : value.trim(), page: null })
      }, 350)
    },
    [patchParams],
  )

  useEffect(() => () => {
    if (searchTimer.current !== undefined) window.clearTimeout(searchTimer.current)
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void fetchAdminUsers(query, PAGE_SIZE, page * PAGE_SIZE)
      .then((rows) => {
        if (cancelled) return
        setSnapshot({ query, page, reloadKey, rows })
        setError(null)
        setSelected(new Set<string>())
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setSnapshot({ query, page, reloadKey, rows: [] })
        setError(describeAdminError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [query, page, reloadKey])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    void fetchAdminOrgs()
      .then((rows) => {
        if (!cancelled) setOrgs(rows)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const loading =
    isSupabaseConfigured &&
    (snapshot === null || snapshot.query !== query || snapshot.page !== page || snapshot.reloadKey !== reloadKey)

  const allRows = snapshot?.rows ?? []
  const rows = status === 'all' ? allRows : allRows.filter((user) => statusOf(user) === status)

  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    setPending(key)
    try {
      await action()
      setError(null)
      setReloadKey((value) => value + 1)
    } catch (cause: unknown) {
      setError(describeAdminError(cause))
    } finally {
      setPending(null)
    }
  }, [])

  const bulkBlock = (blocked: boolean) => {
    const targets = rows.filter((user) => selected.has(user.userId) && user.isBlocked !== blocked)
    if (targets.length === 0) return
    const verb = blocked ? 'Заблокировать' : 'Разблокировать'
    if (!window.confirm(`${verb} ${targets.length} пользовател(я/ей)?`)) return

    void run('bulk', async () => {
      for (const user of targets) await setUserBlocked(user.userId, blocked)
    })
  }


  const columns: ReadonlyArray<DataColumn<AdminUser>> = [
    {
      id: 'email',
      header: 'Пользователь',
      sortValue: (user) => user.email.toLowerCase(),
      cell: (user) => (
        <div className="adm-user">
          <b>{user.email}</b>
          <span>{user.userId}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Статус',
      cell: (user) => (
        <>
          <Tag tone={toneOf(user)}>
            {user.isBlocked ? 'Заблокирован' : user.isConfirmed ? 'Активен' : 'Не подтверждён'}
          </Tag>
          <div className="xs" style={{ marginTop: 4 }}>
            {user.lastSignInAt === null ? 'ещё не входил' : `вход ${new Date(user.lastSignInAt).toLocaleString('ru-RU')}`}
          </div>
        </>
      ),
    },
    {
      id: 'orgs',
      header: 'Организации и роли',
      cell: (user) => <OrgsCell user={user} orgs={orgs} busy={pending !== null} onRun={run} />,
    },
    {
      id: 'created',
      header: 'Создан',
      sortValue: (user) => user.createdAt,
      align: 'right',
      cell: (user) => (
        <span className="mono" style={{ fontSize: 11 }}>
          {new Date(user.createdAt).toLocaleDateString('ru-RU')}
        </span>
      ),
    },
    {
      id: 'access',
      header: 'Доступ',
      align: 'right',
      cell: (user) => (
        <Button
          size="sm"
          variant={user.isBlocked ? 'ok' : 'danger'}
          disabled={pending !== null}
          onClick={() => {
            const question = user.isBlocked
              ? `Разблокировать вход для ${user.email}?`
              : `Заблокировать вход для ${user.email}? Пользователь не сможет войти в сервис.`
            if (window.confirm(question)) {
              void run(`${user.userId}:block`, () => setUserBlocked(user.userId, !user.isBlocked))
            }
          }}
        >
          {user.isBlocked ? 'Разблокировать' : 'Блокировать'}
        </Button>
      ),
    },
  ]

  return (
    <div className="adm-page">
      <PageHeader
        eyebrow="Доступ"
        title="Пользователи"
        description="Учётные записи SaaS, роли в организациях и блокировка входа. Поиск и фильтры сохраняются в адресе страницы."
        actions={
          <Button variant="ghost" size="sm" disabled={loading} onClick={() => setReloadKey((value) => value + 1)}>
            Обновить
          </Button>
        }
      />

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: Supabase не настроен, список пуст. Укажите <code>VITE_SUPABASE_URL</code> и{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> и примените миграцию <code>0015</code>.
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(user) => user.userId}
        loading={loading}
        selectable
        selected={selected}
        onSelectedChange={setSelected}
        sort={sort}
        onSortChange={(next) => patchParams({ sort: next === null ? null : serializeSort(next), page: null })}
        page={page}
        pageSize={PAGE_SIZE}
        hasMore={allRows.length === PAGE_SIZE}
        onPageChange={(next) => patchParams({ page: next === 0 ? null : String(next) })}
        toolbar={
          <>
            <input
              key={query}
              type="search"
              defaultValue={query}
              placeholder="Поиск по email"
              aria-label="Поиск пользователя по email"
              onChange={(event) => scheduleSearch(event.target.value)}
            />
            <select
              value={status}
              aria-label="Фильтр по статусу"
              onChange={(event) =>
                patchParams({ status: event.target.value === 'all' ? null : event.target.value, page: null })
              }
            >
              {(Object.keys(STATUS_LABEL) as StatusFilter[]).map((value) => (
                <option key={value} value={value}>
                  {STATUS_LABEL[value]}
                </option>
              ))}
            </select>
            {selected.size > 0 && (
              <>
                <Button variant="danger" size="sm" disabled={pending !== null} onClick={() => bulkBlock(true)}>
                  Заблокировать ({selected.size})
                </Button>
                <Button variant="ok" size="sm" disabled={pending !== null} onClick={() => bulkBlock(false)}>
                  Разблокировать
                </Button>
              </>
            )}
            <span className="adm-table__count">
              <AdminIcon name="users" size={12} style={{ display: 'inline', marginRight: 6 }} />
              {rows.length} на странице
            </span>
          </>
        }
        empty={
          loading ? (
            <TableSkeleton rows={4} columns={3} />
          ) : (
            <AdminEmptyState
              title={query === '' ? 'Пользователи не найдены' : 'Ничего не найдено'}
              description={
                query === ''
                  ? 'Примените миграцию 0015 — RPC админки появятся в БД, и список заполнится.'
                  : 'Измените поисковый запрос или сбросьте фильтр статуса.'
              }
              action={
                <Button variant="ghost" size="sm" onClick={() => patchParams({ q: null, status: null, page: null })}>
                  Сбросить фильтры
                </Button>
              }
            />
          )
        }
      />
    </div>
  )
}

