import { Button, EmptyState, Hint, Panel, Pill, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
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

const PAGE_SIZE = 25

interface UserRowProps {
  user: AdminUser
  orgs: AdminOrg[]
  pending: string | null
  onRun: (key: string, action: () => Promise<void>) => void
}

function UserRow({ user, orgs, pending, onRun }: UserRowProps) {
  const [orgId, setOrgId] = useState('')
  const [role, setRole] = useState<OrgRole>('engineer')

  const joined = new Set(user.orgs.map((org) => org.orgId))
  const available = orgs.filter((org) => !joined.has(org.orgId))
  const selectedOrg = orgId !== '' ? orgId : (available[0]?.orgId ?? '')
  const busy = pending !== null

  return (
    <tr>
      <td>
        <div className="adm-user">
          <b>{user.email}</b>
          <span>{user.userId}</span>
        </div>
      </td>
      <td>
        {user.isBlocked ? (
          <Pill tone="err">Заблокирован</Pill>
        ) : user.isConfirmed ? (
          <Pill tone="ok">Активен</Pill>
        ) : (
          <Pill tone="warn">Email не подтверждён</Pill>
        )}
        <div className="xs" style={{ marginTop: 6 }}>
          {user.lastSignInAt === null
            ? 'ещё не входил'
            : `вход ${new Date(user.lastSignInAt).toLocaleString('ru-RU')}`}
        </div>
      </td>
      <td>
        {user.orgs.map((org) => (
          <div key={org.orgId} className="adm-mem">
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
                const question = `Исключить ${user.email} из организации «${org.name}»?`
                if (window.confirm(question)) {
                  onRun(`${user.userId}:${org.orgId}`, () => removeMembership(org.orgId, user.userId))
                }
              }}
            >
              ×
            </button>
          </div>
        ))}

        {available.length === 0 ? (
          <span className="xs">
            {orgs.length === 0 ? 'организаций пока нет' : 'участвует во всех организациях'}
          </span>
        ) : (
          <div className="adm-add">
            <select
              value={selectedOrg}
              disabled={busy}
              aria-label="Организация для добавления"
              onChange={(event) => setOrgId(event.target.value)}
            >
              {available.map((org) => (
                <option key={org.orgId} value={org.orgId}>
                  {org.name}
                </option>
              ))}
            </select>
            <select
              value={role}
              disabled={busy}
              aria-label="Роль в организации"
              onChange={(event) => setRole(event.target.value as OrgRole)}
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
              disabled={busy || selectedOrg === ''}
              onClick={() => onRun(`${user.userId}:add`, () => setMembershipRole(selectedOrg, user.userId, role))}
            >
              Добавить
            </Button>
          </div>
        )}
      </td>
      <td>
        <Button
          size="sm"
          variant={user.isBlocked ? 'ok' : 'danger'}
          disabled={busy}
          onClick={() => {
            const question = user.isBlocked
              ? `Разблокировать вход для ${user.email}?`
              : `Заблокировать вход для ${user.email}? Пользователь не сможет войти в сервис.`
            if (window.confirm(question)) {
              onRun(`${user.userId}:block`, () => setUserBlocked(user.userId, !user.isBlocked))
            }
          }}
        >
          {user.isBlocked ? 'Разблокировать' : 'Блокировать'}
        </Button>
      </td>
    </tr>
  )
}

interface UsersSnapshot {
  query: string
  limit: number
  reloadKey: number
  rows: AdminUser[]
}

export function Component() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [reloadKey, setReloadKey] = useState(0)
  const [snapshot, setSnapshot] = useState<UsersSnapshot | null>(null)
  const [orgs, setOrgs] = useState<AdminOrg[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)

  // loading выводим из состояния: снапшот не совпадает с текущим запросом
  const loading =
    isSupabaseConfigured &&
    (snapshot === null ||
      snapshot.query !== query ||
      snapshot.limit !== limit ||
      snapshot.reloadKey !== reloadKey)
  const users = snapshot?.rows ?? []

  // Дебаунс поиска: не дёргаем RPC на каждую букву
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim())
      setLimit(PAGE_SIZE)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void fetchAdminUsers(query, limit, 0)
      .then((rows) => {
        if (cancelled) return
        setSnapshot({ query, limit, reloadKey, rows })
        setError(null)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setSnapshot((prev) => ({ query, limit, reloadKey, rows: prev?.rows ?? [] }))
        setError(describeAdminError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [query, limit, reloadKey])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false

    void fetchAdminOrgs()
      .then((rows) => {
        if (!cancelled) setOrgs(rows)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAdminError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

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

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 18 }}>
        <div>
          <span className="eyeb">Платформа · доступ</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Пользователи SaaS
          </h1>
        </div>
        <div className="adm-toolbar">
          <input
            type="search"
            className="adm-search"
            value={search}
            placeholder="Поиск по email"
            aria-label="Поиск пользователя по email"
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button variant="ghost" size="sm" disabled={loading} onClick={() => setReloadKey((value) => value + 1)}>
            Обновить
          </Button>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: Supabase не настроен, поэтому список пуст. Укажите <code>VITE_SUPABASE_URL</code> и{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> и примените миграцию <code>0015</code> — управление включится само.
        </Hint>
      )}

      {error !== null && <Hint tone="warn">{error}</Hint>}

      <Panel
        title="Учётные записи"
        subtitle={loading ? 'загрузка…' : `${users.length} записей · ${orgs.length} организаций`}
        actions={
          <Tag tone={isSupabaseConfigured ? 'info' : 'warn'}>
            {isSupabaseConfigured ? 'RPC admin_*' : 'локально'}
          </Tag>
        }
      >
        {users.length === 0 ? (
          <EmptyState
            title={loading ? 'Загружаем пользователей…' : 'Пользователи не найдены'}
            description={
              loading
                ? 'Запрос к admin_list_users выполняется.'
                : 'Измените поисковый запрос или примените миграцию 0015 — RPC админки появятся в БД.'
            }
          />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Пользователь</th>
                  <th>Статус</th>
                  <th>Организации и роли</th>
                  <th>Доступ</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <UserRow key={user.userId} user={user} orgs={orgs} pending={pending} onRun={run} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {users.length >= limit && (
          <div style={{ marginTop: 14 }}>
            <Button variant="ghost" size="sm" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
              Показать ещё {PAGE_SIZE}
            </Button>
          </div>
        )}
      </Panel>
    </div>
  )
}
