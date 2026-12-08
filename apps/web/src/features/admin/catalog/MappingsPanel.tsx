import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
import type { ManufacturerMappingRow } from '@nocturne/schema'
import { UNIT_LABEL, type UnitField } from '@nocturne/core'
import {
  deleteMapping,
  describeCatalogError,
  fetchBrands,
  fetchMappings,
  saveMapping,
} from '@/entities/catalog/canonical'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

interface FieldSpec {
  key: string
  label: string
  unit?: UnitField
}

/** Поля канона, которые сопоставляются с колонками файла производителя */
const CANON_FIELDS: readonly FieldSpec[] = [
  { key: 'sku', label: 'Артикул' },
  { key: 'name', label: 'Наименование' },
  { key: 'category', label: 'Категория' },
  { key: 'rated_current_a', label: 'Номинальный ток', unit: 'ratedCurrentA' },
  { key: 'rated_voltage_v', label: 'Напряжение', unit: 'ratedVoltageV' },
  { key: 'breaking_capacity_ka', label: 'Отключающая способность', unit: 'breakingCapacityKa' },
  { key: 'width_modules', label: 'Ширина (модули DIN)', unit: 'widthModules' },
  { key: 'poles', label: 'Полюса' },
  { key: 'diff_ma', label: 'Уставка УЗО', unit: 'diffMa' },
  { key: 'price', label: 'Цена' },
]

const UNIT_OPTIONS: Readonly<Record<UnitField, string[]>> = {
  ratedCurrentA: ['A', 'kA', 'mA'],
  ratedVoltageV: ['V', 'kV'],
  breakingCapacityKa: ['kA', 'A'],
  widthModules: ['modules', 'mm', 'inch'],
  diffMa: ['mA', 'A'],
}

interface EditState {
  id: string | null
  brand: string
  name: string
  fields: Record<string, string>
  units: Record<string, string>
  options: string
}

const EMPTY_EDIT: EditState = {
  id: null,
  brand: '',
  name: '',
  fields: {},
  units: {},
  options: '{"default_category":"breaker"}',
}

/** Маппинги производителей: визуальный редактор «колонка файла → поле канона» */
export function MappingsPanel() {
  const [mappings, setMappings] = useState<ManufacturerMappingRow[]>([])
  const [brands, setBrands] = useState<Array<{ code: string; name: string }>>([])
  const [edit, setEdit] = useState<EditState>(EMPTY_EDIT)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchMappings()
      .then((rows) => {
        setMappings(rows)
        setError(null)
      })
      .catch((cause: unknown) => setError(describeCatalogError(cause)))
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    load()
    void fetchBrands()
      .then((rows) => {
        setBrands(rows)
        setEdit((state) => (state.brand === '' && rows[0] !== undefined ? { ...state, brand: rows[0].code } : state))
      })
      .catch(() => undefined)
  }, [load])

  const startEdit = (mapping: ManufacturerMappingRow) => {
    setEdit({
      id: mapping.id,
      brand: mapping.brand_code,
      name: mapping.name,
      fields: Object.fromEntries(
        Object.entries(mapping.fields as unknown as Record<string, unknown>).map(([key, value]) => [
          key,
          String(value ?? ''),
        ]),
      ),
      units: Object.fromEntries(
        Object.entries(mapping.units as unknown as Record<string, unknown>).map(([key, value]) => [
          key,
          String(value ?? ''),
        ]),
      ),
      options: JSON.stringify(mapping.options ?? {}, null, 2),
    })
    setNotice(null)
  }

  const submit = async () => {
    if (edit.brand === '' || edit.name.trim() === '') {
      setError('Укажите бренд и название правила')
      return
    }

    setBusy(true)
    try {
      let options: Record<string, unknown> = {}
      try {
        options = JSON.parse(edit.options === '' ? '{}' : edit.options) as Record<string, unknown>
      } catch {
        throw new Error('Параметры (options) — некорректный JSON')
      }

      await saveMapping({
        id: edit.id,
        brand: edit.brand,
        name: edit.name.trim(),
        fields: edit.fields,
        units: edit.units,
        options,
      })
      setNotice('Маппинг сохранён — можно импортировать прайс на вкладке «Импорт»')
      setError(null)
      setEdit((state) => ({ ...EMPTY_EDIT, brand: state.brand }))
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Маппинги производителей"
      subtitle={`${mappings.length} правил ETL`}
      actions={<Tag tone="info">канон → колонка файла</Tag>}
    >
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: маппинги доступны после настройки Supabase (миграция <code>0018</code>).
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}

      {mappings.length === 0 ? (
        <EmptyState title="Правил нет" description="Создайте маппинг для бренда — по нему импортируются прайсы." />
      ) : (
        <div className="stack" style={{ marginBottom: 16 }}>
          {mappings.map((mapping) => (
            <div key={mapping.id} className="row-between">
              <div>
                <b>{mapping.name}</b>{' '}
                <span className="xs">
                  {mapping.brand_code} · v{mapping.version} · полей:{' '}
                  {Object.keys(mapping.fields as unknown as Record<string, unknown>).length}
                </span>
              </div>
              <div className="acts">
                <Button variant="ghost" size="sm" onClick={() => startEdit(mapping)}>
                  Изменить
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Удалить маппинг «${mapping.name}»?`)) return
                    void (async () => {
                      setBusy(true)
                      try {
                        await deleteMapping(mapping.id)
                        load()
                      } catch (cause: unknown) {
                        setError(describeCatalogError(cause))
                      } finally {
                        setBusy(false)
                      }
                    })()
                  }}
                >
                  Удалить
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="adm-map">
        <div className="adm-map__head">
          <b>{edit.id === null ? 'Новый маппинг' : 'Правка маппинга'}</b>
          {edit.id !== null && (
            <Button variant="ghost" size="sm" onClick={() => setEdit({ ...EMPTY_EDIT, brand: edit.brand })}>
              Отменить
            </Button>
          )}
        </div>

        <div className="adm-map__cols">
          <label>
            Бренд
            <select value={edit.brand} onChange={(event) => setEdit({ ...edit, brand: event.target.value })}>
              <option value="">— выберите —</option>
              {brands.map((brand) => (
                <option key={brand.code} value={brand.code}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Название правила
            <input
              value={edit.name}
              placeholder="Например: ABB S201 (универсальный)"
              onChange={(event) => setEdit({ ...edit, name: event.target.value })}
            />
          </label>
        </div>

        <div className="adm-map__cols">
          {CANON_FIELDS.map((field) => (
            <label key={field.key}>
              {field.label}
              <input
                value={edit.fields[field.key] ?? ''}
                placeholder="колонка в файле"
                onChange={(event) =>
                  setEdit({ ...edit, fields: { ...edit.fields, [field.key]: event.target.value } })
                }
              />
              {field.unit !== undefined && (
                <select
                  value={edit.units[field.key] ?? ''}
                  aria-label={`Единица: ${field.label}`}
                  onChange={(event) => setEdit({ ...edit, units: { ...edit.units, [field.key]: event.target.value } })}
                >
                  <option value="">— единица источника —</option>
                  {UNIT_OPTIONS[field.unit].map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              )}
            </label>
          ))}
        </div>

        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
          Параметры (options): умолчания и карта категорий. Канонические единицы:{' '}
          {CANON_FIELDS.filter((field) => field.unit !== undefined)
            .map((field) => `${field.label} — ${UNIT_LABEL[field.unit as UnitField]}`)
            .join(', ')}
          <textarea
            className="adm-json"
            value={edit.options}
            spellCheck={false}
            onChange={(event) => setEdit({ ...edit, options: event.target.value })}
          />
        </label>

        <div className="acts">
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            {busy ? 'Сохраняем…' : edit.id === null ? 'Создать маппинг' : 'Сохранить маппинг'}
          </Button>
        </div>
      </div>
    </Panel>
  )
}

