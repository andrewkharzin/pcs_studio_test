export interface ChartSeries {
  label: string
  color: string
  values: readonly number[]
  /** Заливка под линией (только для первой серии) */
  area?: boolean
}

export interface ActivityChartProps {
  labels: readonly string[]
  series: readonly ChartSeries[]
  height?: number
}

const WIDTH = 640
const PAD_X = 26
const PAD_Y = 14

function linePath(values: readonly number[], max: number, height: number): string {
  if (values.length === 0) return ''
  const innerW = WIDTH - PAD_X * 2
  const innerH = height - PAD_Y * 2
  const step = values.length > 1 ? innerW / (values.length - 1) : innerW
  return values
    .map((value, index) => {
      const x = PAD_X + index * step
      const y = PAD_Y + innerH - (value / max) * innerH
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}

/**
 * График активности на чистом SVG (recharts не подключаем — правило «без новых зависимостей»).
 * Линии + заливка под первой серией, сетка по четвертям, подписи по краям.
 */
export function ActivityChart({ labels, series, height = 200 }: ActivityChartProps) {
  const max = Math.max(1, ...series.flatMap((item) => [...item.values]))
  const innerH = height - PAD_Y * 2
  const gridLines = [0, 1, 2, 3, 4].map((index) => PAD_Y + (innerH / 4) * index)

  return (
    <div>
      <svg
        className="adm-chart"
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`Активность: ${series.map((item) => item.label).join(', ')}`}
      >
        {gridLines.map((y, index) => (
          <line key={index} className="adm-chart__grid" x1={PAD_X} y1={y} x2={WIDTH - PAD_X} y2={y} />
        ))}

        {series.map((item, index) => {
          const path = linePath(item.values, max, height)
          if (path === '') return null
          const areaPath = `${path} L${WIDTH - PAD_X} ${PAD_Y + innerH} L${PAD_X} ${PAD_Y + innerH} Z`
          return (
            <g key={item.label}>
              {item.area === true && index === 0 && <path className="adm-chart__area" d={areaPath} />}
              <path
                className={index === 0 ? 'adm-chart__line' : 'adm-chart__line adm-chart__line--alt'}
                d={path}
                stroke={item.color}
              />
            </g>
          )
        })}

        {labels.map((label, index) => {
          const step = labels.length > 1 ? (WIDTH - PAD_X * 2) / (labels.length - 1) : 0
          if (index % Math.ceil(labels.length / 7) !== 0 && index !== labels.length - 1) return null
          return (
            <text key={`${label}-${index}`} className="adm-chart__label" x={PAD_X + index * step} y={height - 2} textAnchor="middle">
              {label}
            </text>
          )
        })}
      </svg>

      <div className="adm-chart__legend" style={{ marginTop: 8 }}>
        {series.map((item) => (
          <span key={item.label}>
            <i style={{ background: item.color }} />
            {item.label} · {item.values.reduce((sum, value) => sum + value, 0)}
          </span>
        ))}
      </div>
    </div>
  )
}
