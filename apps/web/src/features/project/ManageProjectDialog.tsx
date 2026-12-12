import type { ProjectRow } from '@nocturne/schema'
import { Button, Hint, Tag } from '@nocturne/ui'
import { useEffect, useId, useState } from 'react'
import type { ProjectStatus } from '@/entities/projects/api'
import './project.css'

const STATUS_OPTIONS: ReadonlyArray<{ value: ProjectStatus; label: string }> = [
  { value: 'draft', label: 'Черновик' },
  { value: 'review', label: 'На проверке' },
  { value: 'approved', label: 'Согласован' },
  { value: 'archived', label: 'Архив' },
]

interface ManageProjectDialogProps {
  project: ProjectRow
  busy: boolean
  error: string | null
  onClose: () => void
  onRename: (name: string) => void
  onStatus: (status: ProjectStatus) => void
  onDuplicate: (name: string) => void
  onDelete: () => void
}

/** Карточка управления проектом: переименование, статус, копия, архив и удаление */
export function ManageProjectDialog({
  project,
  busy,
  error,
  onClose,
  onRename,
  onStatus,
  onDuplicate,
  onDelete,
}: ManageProjectDialogProps) {
  const titleId = useId()
  const [name, setName] = useState(project.name)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [status, setStatus] = useState<ProjectStatus>((project.status as ProjectStatus) ?? 'draft')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const trimmed = name.trim()
  const changed = trimmed.length > 0 && trimmed !== project.name
  const archived = status === 'archived'

  function applyStatus(next: ProjectStatus) {
    setStatus(next)
    onStatus(next)
  }

  return (
    <div
      className="dlg"
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dlg__panel dlg__panel--manage" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="dlg__head">
          <span className="eyeb">Управление проектом</span>
          <h2 id={titleId} className="dsp">
            {project.name}
          </h2>
          <div className="dlg__manage-meta">
            <Tag tone="or">{project.object_type}</Tag>
            <span className="mono">ревизия r{project.revision}</span>
            <span className="sm">обновлён {new Date(project.updated_at).toLocaleString('ru-RU')}</span>
          </div>
        </header>

        <div className="dlg__body">
          <section className="dlg__section">
            <span className="fl">Название</span>
            <div className="dlg__inline">
              <input
                type="text"
                value={name}
                maxLength={160}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && changed && !busy) onRename(trimmed)
                }}
              />
              <Button variant="ghost" size="sm" disabled={busy || !changed} onClick={() => onRename(trimmed)}>
                Переименовать
              </Button>
            </div>
          </section>

          <section className="dlg__section">
            <span className="fl">Статус жизненного цикла</span>
            <div className="chips">
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`chip${status === option.value ? ' on' : ''}`}
                  aria-pressed={status === option.value}
                  disabled={busy}
                  onClick={() => applyStatus(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="dlg__section">
            <span className="fl">Действия</span>
            <div className="dlg__manage-actions">
              <div>
                <b>Дублировать</b>
                <span className="xs">Создать копию структуры и компоновки с чистой ревизией.</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => onDuplicate(`${project.name} — копия`)}
                >
                  Создать копию
                </Button>
              </div>
              <div>
                <b>{archived ? 'Вернуть из архива' : 'Архивировать'}</b>
                <span className="xs">
                  {archived
                    ? 'Вернуть проект в работу со статусом «Черновик».'
                    : 'Скрыть из активного портфеля, сохранив все данные.'}
                </span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => applyStatus(archived ? 'draft' : 'archived')}>
                  {archived ? 'Вернуть в работу' : 'В архив'}
                </Button>
              </div>
            </div>
          </section>

          <section className="dlg__section dlg__section--danger">
            <span className="fl">Опасная зона</span>
            {confirmDelete ? (
              <div className="dlg__confirm">
                <p>
                  Удалить проект «{project.name}»? Он исчезнет из списка, история ревизий сохранится в архиве БД.
                </p>
                <div className="acts">
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
                    Отмена
                  </Button>
                  <Button variant="danger" size="sm" disabled={busy} onClick={onDelete}>
                    Удалить окончательно
                  </Button>
                </div>
              </div>
            ) : (
              <div className="dlg__inline">
                <span className="sm">Мягкое удаление: проект уходит из рабочего списка.</span>
                <Button variant="danger" size="sm" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Удалить проект
                </Button>
              </div>
            )}
          </section>

          {error !== null && <Hint tone="warn">{error}</Hint>}
        </div>

        <footer className="dlg__foot">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Закрыть
          </Button>
        </footer>
      </div>
    </div>
  )
}
