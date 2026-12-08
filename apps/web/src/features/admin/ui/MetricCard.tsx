/** Полилиния для спарклайна: тот же масштаб, что у MetricCard */
function sparkPath(values: readonly number[], width = 120, height = 26): string {
  if (values.length === 0) return ''
  const max = Math.max(...values, 1)
  const step = values.length > 1 ? width / (values.length - 1) : width
  return values
    .map((value, index) => {
      const x = index * step
      const y = height - (value / max) * (height - 2) - 1
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}

export interface MetricCardProps {
  label: string
  value: string | number
  hint?: string
  /** Изменение в процентах: положительное — рост (зелёный), отрицательное — падение */
  delta?: number
  /** Ряд значений для спарклайна */
  spark?: number[]
}

/** KPI-карточка дашборда: label, value, delta ±%, спарклайн */
export function MetricCard({ label, value, hint, delta, spark }: MetricCardProps) {
  return (
    <div className="adm-metric">
      <span className="adm-metric__label">{label}</span>
      <div className="adm-metric__row">
        <b className="adm-metric__value">{value}</b>
        {delta !== undefined && Number.isFinite(delta) && (
          <span className={`adm-metric__delta ${delta >= 0 ? 'up' : 'down'}`}>
            {delta >= 0 ? '+' : ''}
            {delta.toFixed(1)}%
          </span>
        )}
      </div>
      {spark !== undefined && spark.length > 1 && (
        <svg className="adm-spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true">
          <path d={sparkPath(spark)} fill="none" stroke="var(--or)" strokeWidth={1.6} strokeLinejoin="round" />
        </svg>
      )}
      {hint !== undefined && <span className="adm-metric__hint">{hint}</span>}
    </div>
  )
}
