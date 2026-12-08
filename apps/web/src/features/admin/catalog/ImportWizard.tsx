import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Json } from '@nocturne/schema'
import { createImportBatch, describeCatalogError, fetchBrands, parseRowsInput, saveMapping } from '@/entities/catalog/canonical'
import { stageRows, transformStaging } from '@/entities/catalog/staging'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { StagingQueue } from './StagingQueue'

const SAMPLE = `Артикул;Наименование;Категория;In;Icn;Ширина, мм;Полюса;Цена
EKF-AV6-10B;AV-6 1P 10A (B) 6kA;Автомат;10;6;18;1P;120
EKF-AV6-16C;AV-6 1P 16A (C) 6kA;Автомат;16;6;18;1P;130
EKF-RCD-40;УЗО 40А 30мА 2P тип A;УЗО;40;;36;2P;4300`

interface FieldSpec {
  key: string
  label: string
  aliases: readonly string[]
  unit?: string
}

/** Поля канона и подсказки, по каким колонкам их узнавать */
const FIELD_SPECS: readonly FieldSpec[] = [
  { key: 'sku', label: 'Артикул', aliases: ['артикул', 'sku', 'article', 'код'] },
  { key: 'name', label: 'Наименование', aliases: ['наименование', 'название', 'name', 'описание'] },
  { key: 'category', label: 'Категория', aliases: ['категория', 'тип', 'category', 'группа'] },
  { key: 'rated_current_a', label: 'Ток, А', aliases: ['in', 'ток', 'номинал', 'current'], unit: 'ratedCurrentA' },
  { key: 'rated_voltage_v', label: 'Напряжение, В', aliases: ['un', 'напряжение', 'voltage'], unit: 'ratedVoltageV' },
  { key: 'breaking_capacity_ka', label: 'кА', aliases: ['icn', 'ка', 'отключающая'], unit: 'breakingCapacityKa' },
  { key: 'width_modules', label: 'Модули DIN', aliases: ['ширина', 'модул', 'width', 'modules'], unit: 'widthModules' },
  { key: 'poles', label: 'Полюса', aliases: ['полюс', 'poles'] },
  { key: 'diff_ma', label: 'Уставка, мА', aliases: ['уставка', 'диф', 'iδn', 'ma'], unit: 'diffMa' },
  { key: 'price', label: 'Цена прайса', aliases: ['цена', 'price', 'стоимость'] },
]

const UNIT_OPTIONS: Readonly<Record<string, string[]>> = {
  ratedCurrentA: ['A', 'kA', 'mA'],
  ratedVoltageV: ['V', 'kV'],
  breakingCapacityKa: ['kA', 'A'],
  widthModules: ['modules', 'mm', 'inch'],
  diffMa: ['mA', 'A'],
}

function guessColumn(columns: string[], aliases: readonly string[]): string {
  const found = columns.find((column) => {
    const lower = column.toLowerCase()
    return aliases.some((alias) => lower.includes(alias))
  })
  return found ?? ''
}

/**
 * Мастер импорта (SUBPART02): файл → маппинг колонок (drag&drop) → staging → очередь валидации.
 * Тяжёлая нормализация живёт в БД, React отвечает только за настройку правил и разбор ошибок.
 */
export function ImportWizard() {
  const [source, setSource] = useState('')
  const [rows, setRows] = useState<Json[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [brands, setBrands] = useState<Array<{ code: string; name: string }>>([])
  const [brand, setBrand] = useState('')
  const [mappingName, setMappingName] = useState('Прайс производителя')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [units, setUnits] = useState<Record<string, string>>({})
  const [priceMode, setPriceMode] = useState<'gross' | 'base'>('gross')
  const [vatRate, setVatRate] = useState('0.2')
  const [mappingId, setMappingId] = useState<string | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [stats, setStats] = useState<{ parsed: number; review: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    void fetchBrands()
      .then((list) => {
        setBrands(list)
        setBrand((current) => (current === '' && list[0] !== undefined ? list[0].code : current))
      })
      .catch(() => undefined)
  }, [])

  const preview = useMemo(() => rows.slice(0, 3), [rows])
  const mappedCount = useMemo(() => Object.values(fields).filter((value) => value !== '').length, [fields])

  const parseFile = useCallback(() => {
    try {
      const parsed = parseRowsInput(source)
      if (parsed.length === 0) {
        setError('Не удалось найти строки: нужен CSV с заголовком или JSON-массив')
        return
      }
      const keys = new Set<string>()
      for (const row of parsed.slice(0, 50)) {
        if (typeof row === 'object' && row !== null && !Array.isArray(row)) {
          Object.keys(row).forEach((key) => keys.add(key))
        }
      }
      const list = [...keys]
      setRows(parsed)
      setColumns(list)
      setFields(Object.fromEntries(FIELD_SPECS.map((spec) => [spec.key, guessColumn(list, spec.aliases)])))
      setError(null)
      setNotice(`Разобрано строк: ${parsed.length} · колонок: ${list.length}`)
      setBatchId(null)
      setStats(null)
    } catch {
      setError('Файл не разобран: проверьте формат CSV/JSON')
    }
  }, [source])

  const dropOn = (fieldKey: string, column: string) => {
    setFields((prev) => ({ ...prev, [fieldKey]: column }))
  }

  const upload = async () => {
    setBusy(true)
    setError(null)
    try {
      if (rows.length === 0) throw new Error('Сначала разберите файл')
      if (brand === '') throw new Error('Выберите бренд')

      const id = await saveMapping({
        id: mappingId,
        brand,
        name: mappingName.trim() === '' ? 'Прайс производителя' : mappingName.trim(),
        fields,
        units,
        options: { default_category: 'breaker', price_mode: priceMode, vat_rate: Number(vatRate) || 0.2 },
      })
      setMappingId(id)

      const batch = await createImportBatch({ brand, mapping: id, file: `${mappingName || 'price'}.csv` })
      setBatchId(batch)

      const staged = await stageRows(batch, rows, (done, total) => setProgress({ done, total }))
      setProgress(null)
      setNotice(`В staging загружено строк: ${staged}`)

      const result = await transformStaging(batch)
      setStats(result)
      setNotice(`Разобрано: ${result.parsed} · в очередь проверки: ${result.review}`)
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setSource('')
    setRows([])
    setColumns([])
    setFields({})
    setUnits({})
    setMappingId(null)
    setBatchId(null)
    setStats(null)
    setNotice(null)
    setError(null)
  }

  return (
    <div className="stack">
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: импорт работает после настройки Supabase (миграции <code>0018</code>, <code>0019</code>).
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}

      <Panel
        title="1. Файл и маппинг колонок"
        subtitle={`${rows.length} строк · ${mappedCount} полей сопоставлено`}
        actions={
          <Tag tone={mappedCount >= 4 ? 'ok' : 'warn'}>
            {mappedCount >= 4 ? 'маппинг готов' : 'перетащите колонки'}
          </Tag>
        }
      >
        <div className="adm-map">
          <div className="adm-map__cols">
            <label>
              Бренд
              <select value={brand} onChange={(event) => setBrand(event.target.value)}>
                <option value="">— выберите —</option>
                {brands.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Название правила
              <input value={mappingName} onChange={(event) => setMappingName(event.target.value)} />
            </label>
          </div>

          <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
            Содержимое прайса: CSV с заголовком (разделитель ; , таб) или JSON-массив объектов
            <textarea
              className="adm-json"
              value={source}
              spellCheck={false}
              placeholder={SAMPLE}
              onChange={(event) => setSource(event.target.value)}
            />
          </label>

          <div className="acts">
            <Button variant="ghost" size="sm" onClick={() => setSource(SAMPLE)}>
              Вставить пример
            </Button>
            <Button variant="ghost" size="sm" onClick={parseFile} disabled={source.trim() === ''}>
              Разобрать файл
            </Button>
          </div>
        </div>

        {columns.length > 0 && (
          <>
            <div className="adm-map" style={{ marginTop: 12 }}>
              <b className="xs">Колонки файла — перетащите в поле канона (или выберите в списке)</b>
              <div className="acts" style={{ flexWrap: 'wrap' }}>
                {columns.map((column) => (
                  <span
                    key={column}
                    className="sddv-chip"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', column)
                      event.dataTransfer.effectAllowed = 'copy'
                    }}
                    title="Перетащите на поле канона"
                  >
                    {column}
                  </span>
                ))}
              </div>
            </div>

            <div className="adm-map__cols" style={{ marginTop: 12 }}>
              {FIELD_SPECS.map((spec) => (
                <label
                  key={spec.key}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    const column = event.dataTransfer.getData('text/plain')
                    if (column !== '') dropOn(spec.key, column)
                  }}
                  style={{
                    border: '1px dashed var(--line)',
                    borderRadius: 10,
                    padding: 8,
                    background: fields[spec.key] !== '' ? 'rgba(79, 191, 139, 0.06)' : undefined,
                  }}
                >
                  {spec.label}
                  <input
                    value={fields[spec.key] ?? ''}
                    placeholder="колонка файла"
                    onChange={(event) => dropOn(spec.key, event.target.value)}
                  />
                  {spec.unit !== undefined && (
                    <select
                      value={units[spec.key] ?? ''}
                      aria-label={`Единица: ${spec.label}`}
                      onChange={(event) => setUnits((prev) => ({ ...prev, [spec.key]: event.target.value }))}
                    >
                      <option value="">— единица источника —</option>
                      {(UNIT_OPTIONS[spec.unit] ?? []).map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              ))}
            </div>
          </>
        )}

        {columns.length > 0 && (
          <>
            <div className="adm-map__cols" style={{ marginTop: 12 }}>
              <label>
                Цены в прайсе
                <select value={priceMode} onChange={(event) => setPriceMode(event.target.value as 'gross' | 'base')}>
                  <option value="gross">с НДС (вычтем ставку)</option>
                  <option value="base">базовые без НДС</option>
                </select>
              </label>
              <label>
                Ставка НДС
                <input value={vatRate} onChange={(event) => setVatRate(event.target.value)} />
              </label>
            </div>

            {preview.length > 0 && (
              <div className="tw" style={{ marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      {columns.slice(0, 8).map((column) => (
                        <th key={column}>{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row, index) => (
                      <tr key={index}>
                        {columns.slice(0, 8).map((column) => (
                          <td key={column} className="mono" style={{ fontSize: 11 }}>
                            {String((row as Record<string, unknown>)[column] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="acts" style={{ marginTop: 12 }}>
              <Button size="sm" disabled={busy || rows.length === 0} onClick={() => void upload()}>
                {busy ? 'Загружаем…' : `Сохранить маппинг и загрузить ${rows.length} строк в staging`}
              </Button>
              {progress !== null && (
                <span className="xs">
                  загружено {progress.done} из {progress.total}
                </span>
              )}
            </div>
          </>
        )}
      </Panel>

      {batchId !== null && (
        <>
          <Panel
            title="2. Staging и разбор"
            subtitle={
              stats === null
                ? 'строки загружены, разбор ещё не запускался'
                : `разобрано ${stats.parsed} · в проверку ${stats.review}`
            }
            actions={
              <div className="acts">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      setBusy(true)
                      try {
                        const result = await transformStaging(batchId)
                        setStats(result)
                        setNotice(`Разобрано: ${result.parsed} · в очередь проверки: ${result.review}`)
                      } catch (cause: unknown) {
                        setError(describeCatalogError(cause))
                      } finally {
                        setBusy(false)
                      }
                    })()
                  }}
                >
                  Разобрать заново
                </Button>
                <Button variant="ghost" size="sm" onClick={reset}>
                  Новый импорт
                </Button>
              </div>
            }
          >
            <Hint>
              Строки лежат в <code>catalog.import_staging</code> как есть: разбор, нормализация и поиск аналога идут в
              БД. Ниже — очередь валидации: спорные строки правятся руками, затем «Принять разобранные» переносит их в
              черновики эталона.
            </Hint>
          </Panel>

          <StagingQueue batchId={batchId} onAccepted={() => setNotice('Батч обновлён — проверьте черновики эталона')} />
        </>
      )}

      {rows.length === 0 && (
        <EmptyState
          title="Прайс не загружен"
          description="Вставьте CSV/JSON, разберите файл и сопоставьте колонки с полями канона — дальше строки уйдут в staging."
        />
      )}
    </div>
  )
}

