import { Button, EmptyState, Hint, Panel, Tag, type TagTone } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ImportBatchRow, Json, ManufacturerMappingRow } from '@nocturne/schema'
import {
  describeCatalogError,
  fetchBatches,
  fetchMappings,
  parseRowsInput,
  problemsOf,
  publishComponents,
  runImport,
  type ImportOutcome,
} from '@/entities/catalog/canonical'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

const SAMPLE = `Артикул;Наименование;Категория;In;Icn;Ширина, мм;Полюса;Цена
ABB-S203-C16;Автомат C16 3P;Автомат;16;6;54;3P;2400
ABB-F204-40-30;УЗО 40/30;УЗО;40;6;36;2P;4300`

const STATUS_TONE: Record<string, TagTone> = {
  queued: 'warn',
  running: 'warn',
  imported: 'info',
  published: 'ok',
  failed: 'err',
}

interface ReportRow {
  sku?: string
  problems?: unknown
}

function parseReport(report: Json): ReportRow[] {
  if (!Array.isArray(report)) return []
  const rows: ReportRow[] = []
  for (const item of report) {
    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      rows.push(item as unknown as ReportRow)
    }
  }
  return rows
}

/** Импорт прайса: строки (JSON/CSV) → маппинг → нормализованный эталон → публикация */
export function ImportPanel() {
  const [mappings, setMappings] = useState<ManufacturerMappingRow[]>([])
  const [batches, setBatches] = useState<ImportBatchRow[]>([])
  const [mappingId, setMappingId] = useState('')
  const [fileName, setFileName] = useState('price.csv')
  const [source, setSource] = useState('')
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchMappings()
      .then((rows) => {
        setMappings(rows)
        setMappingId((current) => (current === '' && rows[0] !== undefined ? rows[0].id : current))
      })
      .catch((cause: unknown) => setError(describeCatalogError(cause)))
    void fetchBatches(10)
      .then(setBatches)
      .catch(() => undefined)
  }, [])

  useEffect(load, [load])

  const selected = useMemo(() => mappings.find((item) => item.id === mappingId) ?? null, [mappingId, mappings])
  const preview = useMemo(() => {
    try {
      return parseRowsInput(source).length
    } catch {
      return 0
    }
  }, [source])

  const importRows = async () => {
    if (selected === null) {
      setError('Выберите маппинг производителя')
      return
    }

    setBusy(true)
    try {
      const rows = parseRowsInput(source)
      if (rows.length === 0) throw new Error('Нет строк для импорта: вставьте JSON-массив или CSV с заголовком')
      const result = await runImport({
        brand: selected.brand_code,
        mappingId: selected.id,
        fileName: fileName.trim() === '' ? 'price.csv' : fileName.trim(),
        rows,
      })
      setOutcome(result)
      setError(null)
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  const publish = async (batchId: string) => {
    setBusy(true)
    try {
      await publishComponents({ batchId })
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Импорт прайса"
      subtitle="один ETL-движок · правила в маппинге"
      actions={<Tag tone="info">канонические единицы</Tag>}
    >
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: импорт работает после настройки Supabase (миграция <code>0018</code>).
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}

      <div className="adm-map">
        <div className="adm-map__cols">
          <label>
            Маппинг
            <select value={mappingId} onChange={(event) => setMappingId(event.target.value)}>
              <option value="">— выберите —</option>
              {mappings.map((mapping) => (
                <option key={mapping.id} value={mapping.id}>
                  {mapping.brand_code} · {mapping.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Имя файла (для журнала)
            <input value={fileName} onChange={(event) => setFileName(event.target.value)} />
          </label>
        </div>

        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
          Строки прайса: JSON-массив объектов или CSV с заголовком (разделитель ; , или таб)
          <textarea
            className="adm-json"
            value={source}
            spellCheck={false}
            placeholder={SAMPLE}
            onChange={(event) => setSource(event.target.value)}
          />
        </label>

        <div className="acts">
          <span className="xs">строк к импорту: {preview}</span>
          <Button variant="ghost" size="sm" onClick={() => setSource(SAMPLE)}>
            Вставить пример
          </Button>
          <Button size="sm" disabled={busy || selected === null} onClick={() => void importRows()}>
            {busy ? 'Импортируем…' : 'Импортировать'}
          </Button>
        </div>
      </div>

      {outcome !== null && (
        <div style={{ marginTop: 14 }}>
          <Tag tone={outcome.invalid > 0 ? 'warn' : 'ok'}>
            загружено {outcome.imported} · брак {outcome.invalid}
          </Tag>{' '}
          <Button variant="ok" size="sm" disabled={busy} onClick={() => void publish(outcome.batchId)}>
            Опубликовать этот батч
          </Button>
          {outcome.invalid > 0 && (
            <div className="adm-report">
              {parseReport(outcome.report).map((row, index) => (
                <div key={`${row.sku ?? 'row'}-${index}`} className="adm-report__row">
                  <b>{row.sku ?? 'без артикула'}</b> — {problemsOf(row.problems as Json).join('; ')}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <span className="adm-section__title">Журнал импортов</span>
        {batches.length === 0 ? (
          <EmptyState title="Импортов ещё не было" description="Загрузите первый прайс — история появится здесь." />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Бренд / файл</th>
                  <th>Строки</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="mono" style={{ fontSize: 11.5 }}>
                      {new Date(batch.created_at).toLocaleString('ru-RU')}
                    </td>
                    <td>
                      {batch.brand_code ?? '—'} · {batch.file_name ?? '—'}
                    </td>
                    <td className="mono" style={{ fontSize: 11.5 }}>
                      {batch.rows_imported} / {batch.rows_total} · брак {batch.rows_invalid}
                    </td>
                    <td>
                      <Tag tone={STATUS_TONE[batch.status] ?? 'default'}>{batch.status}</Tag>
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy || batch.status !== 'imported'}
                        onClick={() => void publish(batch.id)}
                      >
                        Опубликовать
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  )
}

