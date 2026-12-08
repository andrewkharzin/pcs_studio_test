import { Button } from '@nocturne/ui'
import type { Json } from '@nocturne/schema'
import { useState } from 'react'
import { describeCollabError, submitProposal } from '@/entities/collab/api'
import { toSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import './collab.css'

interface SubmitProposalDialogProps {
  projectId: string
  onClose: () => void
  onSubmitted?: () => void
}

/**
 * «Предложить правку»: приглашённый редактор отправляет текущую конфигурацию
 * администратору. В БД уходит полный снапшот params+layout; проект не меняется,
 * пока правку не утвердят.
 */
export function SubmitProposalDialog({ projectId, onClose, onSubmitted }: SubmitProposalDialogProps) {
  const model = useProject((s) => s.model)
  const revision = useProject((s) => s.revision)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!isSupabaseConfigured) {
      setError('Supabase не настроен: предложение правки недоступно.')
      return
    }
    setBusy(true)
    try {
      const snapshot = toSnapshot(model)
      await submitProposal({
        projectId,
        title: title.trim() === '' ? `Правка от ${new Date().toLocaleString('ru-RU')}` : title.trim(),
        summary: summary.trim(),
        layout: snapshot.layout as unknown as Json,
        params: snapshot.params as unknown as Json,
        baseRevision: revision,
      })
      setError(null)
      onSubmitted?.()
      onClose()
    } catch (cause: unknown) {
      setError(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="col-dlg" role="dialog" aria-modal="true" aria-label="Предложить правку">
      <div className="col-dlg__panel">
        <h2>Предложить правку</h2>
        <p className="sm" style={{ margin: 0 }}>
          Конфигурация щита и объекта уйдёт администратору проекта на утверждение. Текущий проект не изменится до
          утверждения — можно продолжать готовить правки.
        </p>

        <label className="col-field">
          <span>Название правки</span>
          <input
            value={title}
            maxLength={160}
            placeholder="Например: замена вводного автомата и УЗО кухни"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <label className="col-field">
          <span>Что изменено</span>
          <textarea
            value={summary}
            maxLength={2000}
            placeholder="Кратко: какие группы, аппараты и кабели затронуты и почему"
            onChange={(event) => setSummary(event.target.value)}
          />
        </label>

        <span className="col-composer__hint">
          Ревизия проекта: {revision} · аппаратов: {model.devices.length} · групп: {model.circuits.length}
        </span>

        {error !== null && <span className="col-banner__err">{error}</span>}

        <div className="col-dlg__foot">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button size="sm" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Отправляем…' : 'Отправить на утверждение'}
          </Button>
        </div>
      </div>
    </div>
  )
}
