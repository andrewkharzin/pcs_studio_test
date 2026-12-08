import { Button, EmptyState, Hint, Panel, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CatalogCategoryRow, EffectiveComponentRow, UserComponentRow } from '@nocturne/schema'
import { componentProblems, clientPrice, mergeComponent, parseNumeric, type ComponentSpec } from '@nocturne/core'
import {
  deleteUserComponent,
  describeCatalogError,
  fetchCanonical,
  fetchCategories,
  fetchEffective,
  fetchUserComponents,
  problemsOf,
  STATUS_LABEL,
  STATUS_TONE,
  submitUserComponent,
  type CanonicalComponentRow,
} from '@/entities/catalog/canonical'
import { fetchPrimaryOrgId } from '@/entities/projects/api'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import './catalog.css'

interface FormState {
  id: string | null
  baseId: string
  sku: string
  name: string
  category: string
  manufacturer: string
  current: string
  voltage: string
  ka: string
  width: string
  poles: string
  diff: string
  price: string
  share: boolean
}

const EMPTY_FORM: FormState = {
  id: null,
  baseId: '',
  sku: '',
  name: '',
  category: 'breaker',
  manufacturer: '',
  current: '',
  voltage: '230',
  ka: '6',
  width: '1',
  poles: '1',
  diff: '',
  price: '0',
  share: false,
}

function specOf(form: FormState): ComponentSpec {
  return {
    category: form.category,
    ratedCurrentA: parseNumeric(form.current),
    ratedVoltageV: parseNumeric(form.voltage),
    breakingCapacityKa: parseNumeric(form.ka),
    widthModules: parseNumeric(form.width),
    poles: parseNumeric(form.poles),
    diffMa: parseNumeric(form.diff),
    price: parseNumeric(form.price),
  }
}

function specOfCanonical(row: CanonicalComponentRow | undefined): ComponentSpec | null {
  if (row === undefined) return null
  return {
    category: row.category,
    ratedCurrentA: row.rated_current_a,
    ratedVoltageV: row.rated_voltage_v,
    breakingCapacityKa: row.breaking_capacity_ka,
    widthModules: row.width_modules,
    poles: row.poles,
    diffMa: row.diff_ma,
    price: row.price,
  }
}

/**
 * Номенклатура организации (feat02): эффективный каталог (эталон + свои оверрайды)
 * и подача собственных компонентов с валидацией до отправки на модерацию.
 */
export function Component() {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [categories, setCategories] = useState<CatalogCategoryRow[]>([])
  const [effective, setEffective] = useState<EffectiveComponentRow[]>([])
  const [own, setOwn] = useState<UserComponentRow[]>([])
  const [canonical, setCanonical] = useState<CanonicalComponentRow[]>([])
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [discount, setDiscount] = useState('0')
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchCategories().then(setCategories).catch(() => undefined)
    void fetchCanonical({ limit: 150 })
      .then(setCanonical)
      .catch(() => undefined)

    void fetchPrimaryOrgId().then((id) => {
      setOrgId(id)
      if (id === null) return
      void fetchEffective(id, { category, search })
        .then((rows) => {
          setEffective(rows)
          setError(null)
        })
        .catch((cause: unknown) => setError(describeCatalogError(cause)))
      void fetchUserComponents(id)
        .then(setOwn)
        .catch(() => undefined)
    })
  }, [category, search])

  useEffect(load, [load])

  const baseRow = useMemo(() => canonical.find((row) => row.id === form.baseId), [canonical, form.baseId])
  const merged = useMemo(() => {
    const base = specOfCanonical(baseRow)
    const spec = specOf(form)
    return base === null ? spec : mergeComponent(base, spec)
  }, [baseRow, form])
  const problems = useMemo(() => componentProblems(merged), [merged])

  const submit = async () => {
    if (orgId === null) {
      setError('Организация не определена: создайте объект, чтобы появилась организация.')
      return
    }

    setBusy(true)
    try {
      await submitUserComponent({
        orgId,
        componentId: form.id,
        baseId: form.baseId === '' ? null : form.baseId,
        sku: form.sku.trim(),
        name: form.name.trim(),
        category: form.category,
        manufacturer: form.manufacturer.trim() === '' ? null : form.manufacturer.trim(),
        ratedCurrentA: parseNumeric(form.current),
        ratedVoltageV: parseNumeric(form.voltage),
        breakingCapacityKa: parseNumeric(form.ka),
        widthModules: parseNumeric(form.width),
        poles: parseNumeric(form.poles),
        diffMa: parseNumeric(form.diff),
        price: parseNumeric(form.price) ?? 0,
        customData: {},
        shareRequested: form.share,
      })
      setNotice(problems.length === 0 ? 'Компонент отправлен на модерацию' : 'Компонент сохранён как черновик — исправьте замечания')
      setError(null)
      setForm({ ...EMPTY_FORM, category: form.category })
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  const editOwn = (row: UserComponentRow) => {
    setForm({
      id: row.id,
      baseId: row.base_component_id ?? '',
      sku: row.sku,
      name: row.name,
      category: row.category,
      manufacturer: row.manufacturer ?? '',
      current: row.rated_current_a === null ? '' : String(row.rated_current_a),
      voltage: row.rated_voltage_v === null ? '' : String(row.rated_voltage_v),
      ka: row.breaking_capacity_ka === null ? '' : String(row.breaking_capacity_ka),
      width: row.width_modules === null ? '' : String(row.width_modules),
      poles: row.poles === null ? '' : String(row.poles),
      diff: row.diff_ma === null ? '' : String(row.diff_ma),
      price: String(row.price),
      share: row.share_requested,
    })
    setNotice(null)
  }

  const remove = async (row: UserComponentRow) => {
    if (!window.confirm(`Удалить компонент «${row.name}»?`)) return
    setBusy(true)
    try {
      await deleteUserComponent(row.id)
      load()
    } catch (cause: unknown) {
      setError(describeCatalogError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyeb">Номенклатура</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Каталог компонентов
          </h1>
        </div>
        <div className="acts">
          <Tag tone={orgId === null ? 'warn' : 'ok'}>{orgId === null ? 'организация не найдена' : 'эталон + свои'}</Tag>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: каталог доступен после настройки Supabase и миграции <code>0018</code>.
        </Hint>
      )}
      {error !== null && <Hint tone="warn">{error}</Hint>}
      {notice !== null && <Hint>{notice}</Hint>}

      <Panel
        title="Эффективный каталог"
        subtitle={`${effective.length} позиций · эталон + правки организации`}
        actions={<Tag tone="info">слияние для расчётов</Tag>}
      >
        <div className="cat-toolbar">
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
            placeholder="Поиск по названию или артикулу"
            aria-label="Поиск по каталогу"
            onChange={(event) => setSearch(event.target.value)}
          />
          <label className="xs" style={{ display: 'grid', gap: 4 }}>
            Скидка клиента, %
            <input
              value={discount}
              style={{ width: 90 }}
              aria-label="Скидка клиента, проценты"
              onChange={(event) => setDiscount(event.target.value)}
            />
          </label>
        </div>

        {effective.length === 0 ? (
          <EmptyState
            title="Каталог пуст"
            description="Платформенный администратор публикует эталонные позиции — они появятся здесь; свои компоненты добавляйте формой ниже."
          />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Компонент</th>
                  <th>Источник</th>
                  <th>Параметры</th>
                  <th>База / клиенту</th>
                  <th>Статус</th>
                </tr>
              </thead>
              <tbody>
                {effective.map((row) => (
                  <tr key={`${row.source}-${row.id}`}>
                    <td>
                      <div className="cat-user">
                        <b>{row.name}</b>
                        <span>{row.sku}</span>
                      </div>
                    </td>
                    <td>
                      <Tag tone={row.source === 'canonical' ? 'default' : 'info'}>
                        {row.source === 'canonical' ? 'эталон' : 'своя'}
                      </Tag>
                    </td>
                    <td className="mono" style={{ fontSize: 11.5 }}>
                      {row.rated_current_a ?? '—'} А · {row.breaking_capacity_ka ?? '—'} кА · {row.width_modules ?? '—'}M
                      {row.diff_ma !== null ? ` · ${row.diff_ma} мА` : ''}
                    </td>
                    <td className="mono" style={{ fontSize: 11.5 }}>
                      {row.price_base ?? '—'} ₽
                      <div className="xs">
                        клиенту{' '}
                        {clientPrice(row.price_base ?? row.price, {
                          vatRate: row.vat_rate,
                          discountPct: parseNumeric(discount) ?? 0,
                        })}{' '}
                        ₽
                      </div>
                    </td>
                    <td>
                      <Tag tone={STATUS_TONE[row.status] ?? 'default'}>
                        {STATUS_LABEL[row.status] ?? row.status}
                      </Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Свои компоненты"
        subtitle={`${own.length} позиций организации`}
        actions={
          <Tag tone={problems.length === 0 ? 'ok' : 'warn'}>
            {problems.length === 0 ? 'валидация пройдена' : `${problems.length} замечаний`}
          </Tag>
        }
      >
        <div className="cat-form">
          <label>
            База эталона (необязательно)
            <select
              value={form.baseId}
              onChange={(event) => {
                const row = canonical.find((item) => item.id === event.target.value)
                setForm({
                  ...form,
                  baseId: event.target.value,
                  category: row?.category ?? form.category,
                  name: row === undefined ? form.name : `${row.name} (наша замена)`,
                  sku: row === undefined ? form.sku : `${row.sku}-ORG`,
                  manufacturer: row?.manufacturer ?? form.manufacturer,
                })
              }}
            >
              <option value="">— своя позиция —</option>
              {canonical.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.sku}
                </option>
              ))}
            </select>
          </label>

          <label>
            Артикул
            <input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} />
          </label>

          <label>
            Наименование
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>

          <label>
            Категория
            <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {categories.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>

          <label>
            Номинальный ток, А
            <input value={form.current} onChange={(event) => setForm({ ...form, current: event.target.value })} />
          </label>

          <label>
            Отключающая способность, кА
            <input value={form.ka} onChange={(event) => setForm({ ...form, ka: event.target.value })} />
          </label>

          <label>
            Ширина, модули DIN
            <input value={form.width} onChange={(event) => setForm({ ...form, width: event.target.value })} />
          </label>

          <label>
            Полюсов
            <input value={form.poles} onChange={(event) => setForm({ ...form, poles: event.target.value })} />
          </label>

          <label>
            Уставка УЗО, мА
            <input value={form.diff} onChange={(event) => setForm({ ...form, diff: event.target.value })} />
          </label>

          <label>
            Цена, ₽
            <input value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} />
          </label>
        </div>

        <div className="row-between" style={{ marginTop: 12 }}>
          <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={form.share} onChange={() => setForm({ ...form, share: !form.share })} />
            можно предложить в общую библиотеку после модерации
          </label>
          <div className="acts">
            <Button variant="ghost" size="sm" onClick={() => setForm(EMPTY_FORM)} disabled={busy}>
              Сбросить
            </Button>
            <Button size="sm" disabled={busy} onClick={() => void submit()}>
              {busy ? 'Сохраняем…' : form.id === null ? 'Отправить на модерацию' : 'Сохранить правку'}
            </Button>
          </div>
        </div>

        {problems.length > 0 && (
          <div className="cat-report">
            {problems.map((problem) => (
              <div key={problem} className="adm-report__row">
                {problem}
              </div>
            ))}
          </div>
        )}

        <p className="xs" style={{ marginTop: 10 }}>
          Расчётное значение: {merged.ratedCurrentA ?? '—'} А · {merged.breakingCapacityKa ?? '—'} кА ·{' '}
          {merged.widthModules ?? '—'}M{merged.diffMa ? ` · ${merged.diffMa} мА` : ''} — физика эталона с вашими правками.
        </p>

        {own.length > 0 && (
          <div className="tw" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Компонент</th>
                  <th>Параметры</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {own.map((row) => {
                  const rowProblems = problemsOf(row.problems)
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="cat-user">
                          <b>{row.name}</b>
                          <span>
                            {row.sku}
                            {row.base_component_id !== null ? ' · оверрайд эталона' : ''}
                          </span>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        {row.rated_current_a ?? '—'} А · {row.breaking_capacity_ka ?? '—'} кА · {row.width_modules ?? '—'}M
                        {rowProblems.length > 0 && (
                          <div className="cat-report__row" style={{ marginTop: 6 }}>
                            {rowProblems.join('; ')}
                          </div>
                        )}
                      </td>
                      <td>
                        <Tag tone={STATUS_TONE[row.status] ?? 'default'}>{STATUS_LABEL[row.status] ?? row.status}</Tag>
                      </td>
                      <td>
                        <div className="acts" style={{ justifyContent: 'flex-start' }}>
                          <Button variant="ghost" size="sm" disabled={busy} onClick={() => editOwn(row)}>
                            Изменить
                          </Button>
                          <Button variant="danger" size="sm" disabled={busy} onClick={() => void remove(row)}>
                            Удалить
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

