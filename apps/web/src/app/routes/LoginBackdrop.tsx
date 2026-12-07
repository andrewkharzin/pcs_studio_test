/**
 * Анимированный слой экрана входа: однолинейная схема щита — вводная шина,
 * аппараты на DIN-рейке, отходящие линии и нагрузки с «бегущим» током.
 * Только декларативный SVG + CSS-анимации: без canvas, сторонних библиотек
 * и лишних рендеров React (слой статичен, анимирует его CSS).
 */

interface CircuitModule {
  x: number
  width: number
  tone: 'or' | 'info' | 'ok'
}

/** Аппараты, «надетые» на нижнюю DIN-рейку */
const DIN_MODULES: ReadonlyArray<CircuitModule> = [
  { x: 214, width: 44, tone: 'or' },
  { x: 262, width: 44, tone: 'or' },
  { x: 310, width: 64, tone: 'info' },
  { x: 378, width: 44, tone: 'or' },
  { x: 426, width: 88, tone: 'ok' },
  { x: 518, width: 44, tone: 'or' },
  { x: 566, width: 44, tone: 'or' },
  { x: 614, width: 132, tone: 'info' },
]

interface Feeder {
  x: number
  moduleY: number
  loadY: number
  /** Контур тока, который «бежит» по линии (null — линия без анимации) */
  flow: 'or' | 'info' | null
}

/** Отходящие линии: стояк, аппарат в разрыве и круг нагрузки */
const FEEDERS: ReadonlyArray<Feeder> = [
  { x: 320, moduleY: 392, loadY: 580, flow: 'or' },
  { x: 700, moduleY: 344, loadY: 492, flow: null },
  { x: 1040, moduleY: 304, loadY: 470, flow: 'info' },
]

/** Трасса линии с разрывом под аппарат */
function feederPath(feeder: Feeder): string {
  return `M${feeder.x} 240 V${feeder.moduleY - 6} M${feeder.x} ${feeder.moduleY + 34} V${feeder.loadY - 18}`
}

export function LoginBackdrop() {
  return (
    <>
      <div className="auth-bg__circuit" aria-hidden="true">
        <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" focusable="false">
          <defs>
            <linearGradient id="auth-bus" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#ff6b2c" stopOpacity="0" />
              <stop offset="0.3" stopColor="#ff8a3d" stopOpacity="0.9" />
              <stop offset="0.7" stopColor="#7db2ff" stopOpacity="0.9" />
              <stop offset="1" stopColor="#5b8cff" stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect className="auth-circuit__frame" x="96" y="150" width="1248" height="640" rx="22" />

          {/* Вводная шина и ток по ней */}
          <path className="auth-circuit__bus" d="M150 240 H1290" stroke="url(#auth-bus)" />
          <path className="auth-circuit__flow" d="M150 240 H1290" />

          {/* Секция ввода: счётчик и УЗИП слева от шины */}
          <path className="auth-circuit__trace" d="M150 240 V700" />
          <rect className="auth-circuit__module auth-circuit__module--wide" x="120" y="330" width="60" height="86" rx="8" />
          <rect className="auth-circuit__module auth-circuit__module--wide" x="120" y="446" width="60" height="86" rx="8" />

          {/* Отходящие линии: аппарат в разрыве, нагрузка на конце */}
          {FEEDERS.map((feeder) => (
            <g key={`feeder-${feeder.x}`}>
              <path className="auth-circuit__trace" d={feederPath(feeder)} />
              {feeder.flow !== null && (
                <path
                  className={
                    feeder.flow === 'info'
                      ? 'auth-circuit__flow auth-circuit__flow--alt'
                      : 'auth-circuit__flow'
                  }
                  d={feederPath(feeder)}
                />
              )}
              <rect
                className="auth-circuit__module"
                x={feeder.x - 22}
                y={feeder.moduleY}
                width="44"
                height="28"
                rx="5"
              />
              <rect className="auth-circuit__lever" x={feeder.x - 12} y={feeder.moduleY + 9} width="24" height="10" rx="3" />
              <circle className="auth-circuit__node" cx={feeder.x} cy={feeder.loadY} r="14" />
              <circle className="auth-circuit__dot" cx={feeder.x} cy={feeder.loadY} r="4" />
            </g>
          ))}

          {/* Нижняя DIN-рейка с модулями */}
          <path className="auth-circuit__bus auth-circuit__bus--rail" d="M150 762 H1290" />
          {DIN_MODULES.map((item) => (
            <rect
              key={`din-${item.x}`}
              className={`auth-circuit__module auth-circuit__module--din auth-circuit__module--${item.tone}`}
              x={item.x}
              y="708"
              width={item.width}
              height="52"
              rx="4"
            />
          ))}
        </svg>
      </div>
      <span className="auth-bg__scan" aria-hidden="true" />
    </>
  )
}
