import { Button, EmptyState, Hint, Panel, Pill, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { describeCollabError, fetchEvents, type ProjectEvent } from '@/entities/collab/api'
import { useProjectAccess } from '@/features/collab/useProjectAccess'
import { useProjectRealtime } from '@/features/collab/useProjectRealtime'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import './journal.css'

type Filter = 'key' | 'all' | 'edits' | 'montage'

const FILTERS: ReadonlyArray<{ id: Filter; label: string; hint: string }> = [
  { id: 'key', label: 'Ключевые', hint: 'Приглашения, правки, утверждения и монтаж — без каждого автосохранения' },
  { id: 'all', label: 'Все события', hint: 'Полный журнал, включая ревизии снапшотов' },
  { id: 'edits', label: 'Правки', hint: 'Предложения, утверждения, откаты и ревизии' },
  { id: 'montage', label: 'Монтаж', hint: 'Комментарии, фото работ и приглашения участников' },
]

const SEVERITY_TONE: Record<ProjectEvent['severity'], 'ok' | 'warn' | 'err' | 'default'> = {
  ok: 'ok',
  warn: 'warn',
  err: 'err',
  info: 'default',
}

function matches(event: ProjectEvent, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'edits':
      return event.kind.startsWith('proposal.') || event.kind === 'project.saved'
    case 'montage':
      return event.kind.startsWith('comment.') || event.kind.startsWith('collaborator.')
    default:
      return event.kind !== 'project.saved'
  }
}

/** CSV для проектной документации: время, тип, важность, автор, сообщение */
function toCsv(events: readonly ProjectEvent[]): string {
  const escape = (value: string): string => `"${value.replace(/"/g, '""')}"`
  const rows = events.map((event) =>
    [
      new Date(event.createdAt).toLocaleString('ru-RU'),
      event.kind,
      event.severity,
      event.actorEmail ?? '',
      event.message,
    ]
      .map(escape)
      .join(';'),
  )
  return ['Время;Тип;Важность;Автор;Событие', ...rows].join('\r\n')
}

export function Component() {
  const { projectId } = useParams<{ projectId: string }>()
  const { access } = useProjectAccess(projectId ?? null)
  const [events, setEvents] = useState<ProjectEvent[]>([])
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('key')

  const refresh = useCallback(() => {
    if (projectId === undefined || !isSupabaseConfigured) return
    void fetchEvents(projectId)
      .then((rows) => {
        setEvents(rows)
        setError(null)
      })
      .catch((cause: unknown) => setError(describeCollabError(cause)))
      .finally(() => setLoading(false))
  }, [projectId])

  useEffect(() => {
    refresh()
  }, [refresh])

  useProjectRealtime(projectId ?? null, { onEvents: refresh })

  const visible = useMemo(() => events.filter((event) => matches(event, filter)), [events, filter])
  const activeFilter = FILTERS.find((item) => item.id === filter) ?? FILTERS[0]

  const download = () => {
    const blob = new Blob([`\uFEFF${toCsv(visible)}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `journal-${projectId ?? 'project'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="jrn">
      <div className="row-between jrn__head">
        <div>
          <span className="eyeb">Документация</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Журнал работ
          </h1>
        </div>
        <div className="acts">
          {access.canView ? <Pill tone="ok">журнал доступен</Pill> : <Pill tone="warn">нет доступа</Pill>}
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>
            Обновить
          </Button>
          <Button variant="ghost" size="sm" disabled={visible.length === 0} onClick={download}>
            Скачать CSV
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            Печать
          </Button>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: журнал пишется в БД после настройки Supabase (миграция <code>0017</code>).
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}

      <div className="jrn__filters">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`jrn__chip${filter === item.id ? ' on' : ''}`}
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
        <span className="jrn__hint">{activeFilter.hint}</span>
      </div>

      <Panel
        title="Ход работ"
        subtitle={loading ? 'загрузка…' : `${visible.length} записей`}
        actions={<Tag tone="info">{activeFilter.label.toLowerCase()}</Tag>}
      >
        {visible.length === 0 ? (
          <EmptyState
            title={loading ? 'Загружаем журнал…' : 'Записей нет'}
            description="События появятся, когда участники начнут приглашать коллег, предлагать правки и комментировать монтаж."
          />
        ) : (
          <ol className="jrn__list">
            {visible.map((event) => (
              <li key={event.id} className={`jrn__item jrn__item--${event.severity}`}>
                <time className="jrn__time" dateTime={event.createdAt}>
                  {new Date(event.createdAt).toLocaleString('ru-RU')}
                </time>
                <div className="jrn__body">
                  <div className="jrn__message">{event.message}</div>
                  <div className="jrn__meta">
                    <Tag tone={SEVERITY_TONE[event.severity]}>{event.kind}</Tag>
                    <span>{event.actorEmail ?? 'система'}</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  )
}
