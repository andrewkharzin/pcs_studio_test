import { EmptyState, Panel } from '@nocturne/ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useProject } from '@/features/project/store'

interface SchemeResponse {
  svg: string
}

export function Component() {
  const derived = useProject((s) => s.derived)
  const name = useProject((s) => s.model.params.name)
  const phases = useProject((s) => s.model.params.phases)
  const [svg, setSvg] = useState('')
  const timer = useRef<number | undefined>(undefined)

  const worker = useMemo(
    () => new Worker(new URL('../../workers/scheme.worker.ts', import.meta.url), { type: 'module' }),
    [],
  )

  useEffect(() => {
    const onMessage = (event: MessageEvent<SchemeResponse>) => setSvg(event.data.svg)
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [worker])

  useEffect(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      worker.postMessage({ model: derived, width: 860, theme: 'dark', title: name, phases })
    }, 120)
    return () => window.clearTimeout(timer.current)
  }, [derived, worker, name, phases])

  useEffect(() => () => worker.terminate(), [worker])

  return (
    <Panel title="Однолинейная схема" subtitle="web worker · @nocturne/core/render">
      {derived.circuits.length === 0 ? (
        <EmptyState title="Нет групп" description="Схема появится после создания групп." />
      ) : svg === '' ? (
        <p className="sm">Рендер в воркере…</p>
      ) : (
        <div dangerouslySetInnerHTML={{ __html: svg }} />
      )}
    </Panel>
  )
}
