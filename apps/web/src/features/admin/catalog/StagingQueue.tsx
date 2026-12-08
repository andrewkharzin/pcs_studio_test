import { Button, EmptyState, Hint, Panel, Tag, type TagTone } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
import type { BaseSuggestionRow, ImportStagingRow } from '@nocturne/schema'
import { parseNumeric } from '@nocturne/core'
import { describeCatalogError, publishComponents, problemsOf } from '@/entities/catalog/canonical'
import {
  acceptStaging,
  attachStagingRow,
  fetchStaging,
  rejectStagingRow,
  suggestBase,
  updateStagingRow,
} from '@/entities/catalog/staging'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

const STATUS_TONE: Record<string, TagTone> = {
  new: 'default',
  parsed: 'ok',
  needs_review: 'warn',
  accepted: 'info',
  rejected: 'err',
}

const STATUS_LABEL: Record<string, string> = {
  new: 'новая',
  parsed: 'разобрана',
  needs_review: 'нужна проверка',
  accepted: 'принята',
  rejected: 'отклонена',
}

type EditableField = 'sku' | 'name' | 'category' | 'current' | 'ka' | 'width' | 'poles' | 'diff' | 'price'

const EDIT_FIELDS: ReadonlyArray<{ key: EditableField; label: string }> = [
  { key: 'sku', label: 'Артикул' },
  { key: 'name', label: 'Наименование' },
  { key: 'current', label: 'Ток, А' },
  { key: 'ka', label: 'кА' },
  { key: 'width', label: 'Модули' },
  { key: 'poles', label: 'Полюса' },
  { key: 'diff', label: 'мА' },
  { key: 'price', label: 'Цена прайса' },
]

function parsedString(row: ImportStagingRow, key: EditableField): string {
  const source = (row.edited ?? row.parsed) as Record<string, unknown>
  const value = source[key]
  if (value === null || value === undefined) return ''
  return String(value)
}

/**
 * Очередь валидации (SUBPART02, этап 2): сырая строка, разобранные поля, замечания,
 * подсказки «на что похоже» и ручные правки. Приём — отдельной кнопкой (accept_staging).
 */
export function StagingQueue({ batchId, onAccepted }: { batchId: string; onAccepted?: () => void }) {
  const [rows, setRows] = useState<ImportStagingRow[]>([])
  const [filter, setFilter] = useState<string>('needs_review')
  const [suggestions, setSuggestions] = useState<Record<string, BaseSuggestionRow[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchStaging(batchId, filter === 'all' ? null : filter, 200)
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((cause: unknown) => setError(describeCatalogError(cause)))
  }, [batchId, filter])

  useEffect(load, [load])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    try {
      await action()
      setError(null)
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(null)
    }
  }

  const save = (row: ImportStagingRow, key: EditableField, raw: string) => {
    const numeric = parseNumeric(raw)
    const patch: Record<string, unknown> =
      ['current', 'ka', 'width', 'poles', 'diff', 'price'].includes(key) ? { [key]: numeric } : { [key]: raw }
    void run(`${row.id}:${key}`, async () => {
      await updateStagingRow(row.id, patch)
    })
  }

  const askSuggestions = (row: ImportStagingRow) => {
    const source = (row.edited ?? row.parsed) as Record<string, unknown>
    void run(`${row.id}:suggest`, async () => {
      const list = await suggestBase({
        name: String(source.name ?? ''),
        sku: source.sku === undefined ? null : String(source.sku),
        category: source.category === undefined ? null : String(source.category),
        current: parseNumeric(source.current as string | number | null),
        poles: parseNumeric(source.poles as string | number | null),
        ka: parseNumeric(source.ka as string | number | null),
      })
      setSuggestions((prev) => ({ ...prev, [row.id]: list }))
    })
  }

  const accept = () => {
    void run('accept', async () => {
      const result = await acceptStaging(batchId)
      setNotice(`Перенесено в черновики эталона: ${result.imported} · пропущено: ${result.skipped}`)
      onAccepted?.()
    })
  }

  const publish = () => {
    void run('publish', async () => {
      const count = await publishComponents({ batchId })
      setNotice(`Опубликовано в общий каталог: ${count}`)
      onAccepted?.()
    })
  }

  return (
    <Panel
      title="Очередь валидации"
      subtitle={`${rows.length} строк · фильтр: ${filter === 'all' ? 'все' : (STATUS_LABEL[filter] ?? filter)}`}
      actions={
        <div className="acts">
          <Button variant="ok" size="sm" disabled={busy !== null} onClick={accept}>
            Принять разобранные
          </Button>
          <Button size="sm" disabled={busy !== null} onClick={publish}>
            Опубликовать батч
          </Button>
        </div>
      }
    >
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}

      <div className="adm-steps">
        {(['needs_review', 'parsed', 'accepted', 'rejected', 'all'] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={filter === status ? 'on' : ''}
            onClick={() => setFilter(status)}
          >
            {status === 'all' ? 'Все' : (STATUS_LABEL[status] ?? status)}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Строк нет" description="Смените фильтр или загрузите прайс в мастере импорта." />
      ) : (
        <div className="stack">
          {rows.map((row) => {
            const problems = problemsOf(row.problems)
            const list = suggestions[row.id] ?? []
            const locked = row.status === 'accepted' || row.status === 'rejected'
            return (
              <div key={row.id} className="adm-map" style={{ padding: 12 }}>
                <div className="adm-map__head">
                  <Tag tone={STATUS_TONE[row.status] ?? 'default'}>{STATUS_LABEL[row.status] ?? row.status}</Tag>
                  <span className="xs">
                    строка {row.row_index + 1}
                    {row.match_score !== null ? ` · похожесть ${Number(row.match_score).toFixed(2)}` : ''}
                    {row.matched_component_id !== null ? ' · привязано к эталону' : ''}
                  </span>
                  <span className="adm-canon__mono">
                    {JSON.stringify(row.raw).slice(0, 90)}
                    {JSON.stringify(row.raw).length > 90 ? '…' : ''}
                  </span>
                </div>

                <div className="adm-map__cols">
                  {EDIT_FIELDS.map((field) => (
                    <label key={field.key}>
                      {field.label}
                      <input
                        defaultValue={parsedString(row, field.key)}
                        disabled={busy !== null || locked}
                        onBlur={(event) => {
                          const value = event.target.value
                          if (value === parsedString(row, field.key)) return
                          save(row, field.key, value)
                        }}
                      />
                    </label>
                  ))}
                </div>

                {problems.length > 0 && (
                  <div className="adm-report">
                    {problems.map((problem) => (
                      <div key={problem} className="adm-report__row">
                        {problem}
                      </div>
                    ))}
                  </div>
                )}

                <div className="acts" style={{ flexWrap: 'wrap' }}>
                  <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => askSuggestions(row)}>
                    Найти аналог
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busy !== null || row.status === 'accepted'}
                    onClick={() => void run(`${row.id}:reject`, () => rejectStagingRow(row.id, 'отклонено в админке'))}
                  >
                    Отклонить
                  </Button>
                  {row.matched_component_id !== null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void run(`${row.id}:detach`, () => attachStagingRow(row.id, null))}
                    >
                      Снять привязку
                    </Button>
                  )}
                </div>

                {list.length > 0 && (
                  <div className="adm-report">
                    {list.map((item) => (
                      <div key={item.id} className="adm-report__row" style={{ borderColor: 'var(--line)' }}>
                        <b>{Number(item.score).toFixed(2)}</b> · {item.name}{' '}
                        <span className="xs">({item.sku})</span>{' '}
                        <Button
                          variant="ok"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void run(`${row.id}:attach`, () => attachStagingRow(row.id, item.id))}
                        >
                          Привязать
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

