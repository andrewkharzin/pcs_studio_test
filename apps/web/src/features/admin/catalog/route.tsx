import { useSearchParams } from 'react-router-dom'
import { CanonicalTable } from './CanonicalTable'
import { ImportPanel } from './ImportPanel'
import { ImportWizard } from './ImportWizard'
import { MappingsPanel } from './MappingsPanel'
import './catalog.css'

type Step = 'canonical' | 'mappings' | 'wizard' | 'journal'

const STEPS: ReadonlyArray<{ id: Step; label: string }> = [
  { id: 'canonical', label: 'Эталонный каталог' },
  { id: 'mappings', label: 'Маппинги' },
  { id: 'wizard', label: 'Мастер импорта' },
  { id: 'journal', label: 'Журнал импорта' },
]

function isStep(value: string | null): value is Step {
  return value !== null && (['canonical', 'mappings', 'wizard', 'journal'] as const).includes(value as Step)
}

/**
 * Контур А админки: глобальный каталог (feat02).
 * Импорт → маппинг → нормализация → публикация, плюс очередь брака.
 * Шаг хранится в адресе (`?step=wizard`), чтобы на него можно было ссылаться из палитры.
 */
export function Component() {
  const [params, setParams] = useSearchParams()
  const stepParam = params.get('step')
  const currentStep: Step = isStep(stepParam) ? stepParam : 'canonical'

  const changeStep = (next: Step) => {
    const params = new URLSearchParams(window.location.search)
    params.set('step', next)
    setParams(params, { replace: true })
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyeb">Контур А · глобальный каталог</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Эталон и импорт
          </h1>
        </div>
      </div>

      <div className="adm-steps">
        {STEPS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={currentStep === item.id ? 'on' : ''}
            aria-pressed={currentStep === item.id}
            onClick={() => changeStep(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {currentStep === 'canonical' && <CanonicalTable />}
      {currentStep === 'mappings' && <MappingsPanel />}
      {currentStep === 'wizard' && <ImportWizard />}
      {currentStep === 'journal' && <ImportPanel />}
    </div>
  )
}
