import { useState } from 'react'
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

/**
 * Контур А админки: глобальный каталог (feat02).
 * Импорт → маппинг → нормализация → публикация, плюс очередь брака.
 */
export function Component() {
  const [step, setStep] = useState<Step>('canonical')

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
            className={step === item.id ? 'on' : ''}
            aria-pressed={step === item.id}
            onClick={() => setStep(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {step === 'canonical' && <CanonicalTable />}
      {step === 'mappings' && <MappingsPanel />}
      {step === 'wizard' && <ImportWizard />}
      {step === 'journal' && <ImportPanel />}
    </div>
  )
}
