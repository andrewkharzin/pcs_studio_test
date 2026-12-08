import { Button, EmptyState, Hint, Panel, Pill, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  addComment,
  approveProposal,
  describeCollabError,
  fetchCollaborators,
  fetchComments,
  fetchProposals,
  inviteCollaborator,
  PROJECT_ROLE_HINT,
  PROJECT_ROLE_LABEL,
  PROJECT_ROLES,
  PROPOSAL_STATUS_LABEL,
  rejectProposal,
  resolvePhotoUrl,
  revokeCollaborator,
  rollbackProposal,
  setCollaboratorRole,
  setCommentResolved,
  uploadCommentPhoto,
  type ProjectAccess,
  type ProjectCollaborator,
  type ProjectComment,
  type ProjectProposal,
  type ProjectRole,
} from '@/entities/collab/api'
import { fetchProject } from '@/entities/projects/api'
import { modelFromRow, modelFromSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { SubmitProposalDialog } from './SubmitProposalDialog'
import { useProjectAccess } from './useProjectAccess'
import { useProjectRealtime } from './useProjectRealtime'
import './collab.css'

const STATUS_TONE: Record<ProjectProposal['status'], 'warn' | 'ok' | 'err' | 'default'> = {
  pending: 'warn',
  approved: 'ok',
  rejected: 'err',
  rolled_back: 'default',
}

function CollaboratorRow({
  person,
  canManage,
  busy,
  onRun,
}: {
  person: ProjectCollaborator
  canManage: boolean
  busy: boolean
  onRun: (key: string, action: () => Promise<void>) => void
}) {
  const statusLabel =
    person.status === 'active'
      ? 'принял приглашение'
      : person.status === 'revoked'
        ? 'доступ отозван'
        : 'приглашение отправлено'

  return (
    <div className="col-person">
      <div className="col-person__mail">
        <b>{person.email}</b>
        <span>{statusLabel}</span>
      </div>
      <Tag tone={person.status === 'revoked' ? 'err' : person.status === 'active' ? 'ok' : 'warn'}>
        {PROJECT_ROLE_LABEL[person.role]}
      </Tag>
      {canManage && (
        <div className="col-person__acts">
          <select
            value={person.role}
            disabled={busy || person.status === 'revoked'}
            aria-label={`Роль ${person.email}`}
            onChange={(event) =>
              onRun(`role:${person.id}`, () => setCollaboratorRole(person.id, event.target.value as ProjectRole))
            }
          >
            {PROJECT_ROLES.map((role) => (
              <option key={role} value={role}>
                {PROJECT_ROLE_LABEL[role]}
              </option>
            ))}
          </select>
          <Button
            variant="danger"
            size="sm"
            disabled={busy || person.status === 'revoked'}
            onClick={() => {
              if (window.confirm(`Отозвать доступ ${person.email} к проекту?`)) {
                onRun(`revoke:${person.id}`, () => revokeCollaborator(person.id))
              }
            }}
          >
            Отозвать
          </Button>
        </div>
      )}
    </div>
  )
}

function CollaboratorsPanel({
  projectId,
  access,
  reload,
}: {
  projectId: string
  access: ProjectAccess
  reload: () => void
}) {
  const [people, setPeople] = useState<ProjectCollaborator[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ProjectRole>('viewer')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchCollaborators(projectId)
      .then((rows) => setPeople(rows))
      .catch((cause: unknown) => setError(describeCollabError(cause)))
  }, [projectId])

  useEffect(refresh, [refresh])
  useProjectRealtime(projectId, { onCollaborators: refresh })

  const run = useCallback(
    async (key: string, action: () => Promise<void>) => {
      setBusy(key)
      try {
        await action()
        setError(null)
        refresh()
        reload()
      } catch (cause: unknown) {
        setError(describeCollabError(cause))
      } finally {
        setBusy(null)
      }
    },
    [refresh, reload],
  )

  return (
    <Panel
      title="Участники проекта"
      subtitle={`${people.filter((person) => person.status !== 'revoked').length} с доступом`}
      actions={
        <Tag tone={access.canApprove ? 'ok' : 'warn'}>
          {access.canApprove ? 'управление доступно' : 'только просмотр'}
        </Tag>
      }
    >
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: приглашения работают после настройки Supabase и миграции <code>0017</code>.
        </Hint>
      )}

      {access.canApprove && isSupabaseConfigured && (
        <div className="col-invite">
          <label className="col-field col-field--grow">
            <span>Почта участника</span>
            <input
              type="email"
              value={email}
              placeholder="montazh@example.ru"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="col-field">
            <span>Роль</span>
            <select value={role} onChange={(event) => setRole(event.target.value as ProjectRole)}>
              {PROJECT_ROLES.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_ROLE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            disabled={busy !== null || email.trim() === ''}
            onClick={() =>
              void run('invite', async () => {
                await inviteCollaborator(projectId, email.trim(), role)
                setEmail('')
              })
            }
          >
            Пригласить
          </Button>
        </div>
      )}

      {access.canApprove && <p className="sm" style={{ marginTop: 0 }}>{PROJECT_ROLE_HINT[role]}</p>}

      {error !== null && <Hint tone="warn">{error}</Hint>}

      {people.length === 0 ? (
        <EmptyState
          title="Приглашённых пока нет"
          description="Добавьте проектировщика для правок и монтажника для диалога по сборке щита."
        />
      ) : (
        <div className="col-people">
          {people.map((person) => (
            <CollaboratorRow
              key={person.id}
              person={person}
              canManage={access.canApprove}
              busy={busy !== null}
              onRun={run}
            />
          ))}
        </div>
      )}
    </Panel>
  )
}

function ProposalsPanel({
  projectId,
  access,
  onProjectChanged,
}: {
  projectId: string
  access: ProjectAccess
  onProjectChanged: () => Promise<void>
}) {
  const startPreview = useProject((s) => s.startPreview)
  const [proposals, setProposals] = useState<ProjectProposal[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState(false)

  const refresh = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchProposals(projectId)
      .then((rows) => setProposals(rows))
      .catch((cause: unknown) => setError(describeCollabError(cause)))
  }, [projectId])

  useEffect(refresh, [refresh])
  useProjectRealtime(projectId, { onProposals: refresh })

  const run = useCallback(
    async (key: string, action: () => Promise<void>) => {
      setBusy(key)
      try {
        await action()
        setError(null)
        refresh()
      } catch (cause: unknown) {
        setError(describeCollabError(cause))
      } finally {
        setBusy(null)
      }
    },
    [refresh],
  )

  const preview = (proposal: ProjectProposal) => {
    startPreview({
      proposalId: proposal.id,
      title: proposal.title,
      model: modelFromSnapshot({
        id: projectId,
        params: proposal.params,
        layout: proposal.layout,
        revision: proposal.baseRevision,
      }),
      revision: proposal.baseRevision,
    })
  }

  const pendingCount = proposals.filter((proposal) => proposal.status === 'pending').length

  return (
    <Panel
      title="Предложенные правки"
      subtitle={`${pendingCount} на утверждении · ${proposals.length} всего`}
      actions={
        access.canPropose ? (
          <Button variant="ghost" size="sm" onClick={() => setDialog(true)}>
            Предложить правку
          </Button>
        ) : (
          <Tag tone="default">роль без правок</Tag>
        )
      }
    >
      {error !== null && <Hint tone="warn">{error}</Hint>}

      {!isSupabaseConfigured ? (
        <Hint tone="warn">
          Локальный режим: предложения правок и утверждение доступны после настройки Supabase (миграция{' '}
          <code>0017</code>).
        </Hint>
      ) : proposals.length === 0 ? (
        <EmptyState
          title="Правок нет"
          description="Приглашённый редактор готовит конфигурацию и отправляет её на утверждение — здесь появится очередь."
        />
      ) : (
        <div className="col-proposals">
          {proposals.map((proposal) => (
            <article key={proposal.id} className="col-proposal">
              <div className="col-proposal__head">
                <b>{proposal.title}</b>
                <Tag tone={STATUS_TONE[proposal.status]}>{PROPOSAL_STATUS_LABEL[proposal.status]}</Tag>
                <span className="col-proposal__meta">
                  {proposal.authorEmail ?? 'участник'} · {new Date(proposal.createdAt).toLocaleString('ru-RU')} · ревизия{' '}
                  {proposal.baseRevision}
                  {proposal.appliedRevision !== null ? ` → ${proposal.appliedRevision}` : ''}
                </span>
              </div>

              {proposal.summary !== '' && <p className="col-proposal__summary">{proposal.summary}</p>}
              {proposal.reviewNote !== null && proposal.reviewNote !== '' && (
                <p className="col-proposal__summary">Комментарий администратора: {proposal.reviewNote}</p>
              )}

              <div className="col-proposal__acts">
                <Button variant="ghost" size="sm" onClick={() => preview(proposal)}>
                  Показать в студии
                </Button>

                {access.canApprove && proposal.status === 'pending' && (
                  <>
                    <Button
                      variant="ok"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(`approve:${proposal.id}`, async () => {
                          await approveProposal(proposal.id)
                          await onProjectChanged()
                        })
                      }
                    >
                      Утвердить
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(`reject:${proposal.id}`, async () => {
                          const note = window.prompt('Причина отклонения правки (необязательно):') ?? ''
                          await rejectProposal(proposal.id, note)
                        })
                      }
                    >
                      Отклонить
                    </Button>
                  </>
                )}

                {access.canApprove && proposal.status === 'approved' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => {
                      if (window.confirm('Откатить проект к состоянию до утверждения этой правки?')) {
                        void run(`rollback:${proposal.id}`, async () => {
                          await rollbackProposal(proposal.id)
                          await onProjectChanged()
                        })
                      }
                    }}
                  >
                    Откатить
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {dialog && <SubmitProposalDialog projectId={projectId} onClose={() => setDialog(false)} onSubmitted={refresh} />}
    </Panel>
  )
}

function CommentPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void resolvePhotoUrl(path).then((next) => {
      if (!cancelled) setUrl(next)
    })
    return () => {
      cancelled = true
    }
  }, [path])

  if (url === null) return <span className="col-composer__hint">Фото загружается…</span>
  return <img className="col-msg__photo" src={url} alt="Фото выполненных работ" loading="lazy" />
}

function DialoguePanel({ projectId, access }: { projectId: string; access: ProjectAccess }) {
  const [comments, setComments] = useState<ProjectComment[]>([])
  const [body, setBody] = useState('')
  const [deviceTag, setDeviceTag] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    if (!isSupabaseConfigured) return
    void fetchComments(projectId)
      .then((rows) => setComments(rows))
      .catch((cause: unknown) => setError(describeCollabError(cause)))
  }, [projectId])

  useEffect(refresh, [refresh])
  useProjectRealtime(projectId, { onComments: refresh })

  const send = async () => {
    const text = body.trim()
    if (text === '') return
    setBusy(true)
    try {
      const photoPath = file !== null ? await uploadCommentPhoto(projectId, file) : null
      await addComment({
        projectId,
        body: text,
        deviceTag: deviceTag.trim() === '' ? null : deviceTag.trim(),
        photoPath,
      })
      setBody('')
      setDeviceTag('')
      setFile(null)
      setError(null)
      refresh()
    } catch (cause: unknown) {
      setError(describeCollabError(cause))
    } finally {
      setBusy(false)
    }
  }

  const toggleResolved = async (comment: ProjectComment) => {
    try {
      await setCommentResolved(comment.id, !comment.resolved)
      refresh()
    } catch (cause: unknown) {
      setError(describeCollabError(cause))
    }
  }

  const open = comments.filter((comment) => !comment.resolved).length

  return (
    <Panel
      title="Диалог по монтажу"
      subtitle={`${open} открытых · ${comments.length} сообщений`}
      actions={<Tag tone={open > 0 ? 'warn' : 'ok'}>{open > 0 ? 'есть вопросы' : 'всё закрыто'}</Tag>}
    >
      {!isSupabaseConfigured && (
        <Hint tone="warn">
          Локальный режим: диалог и фото работ доступны после настройки Supabase (бакет <code>project-photos</code>).
        </Hint>
      )}

      {error !== null && <Hint tone="warn">{error}</Hint>}

      {access.canComment ? (
        <div className="col-composer">
          <label className="col-field">
            <span>Сообщение инженеру</span>
            <textarea
              value={body}
              maxLength={4000}
              placeholder="Например: QF4 занял 3 модуля вместо 2, DIN-рейка закончилась — нужно решение"
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <div className="col-composer__row">
            <label className="col-field">
              <span>Аппарат</span>
              <input
                value={deviceTag}
                maxLength={24}
                placeholder="QF4"
                onChange={(event) => setDeviceTag(event.target.value)}
              />
            </label>
            <label className="col-field col-field--grow">
              <span>Фото работ (до 8 МБ)</span>
              <input
                type="file"
                accept="image/*"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <Button size="sm" disabled={busy || body.trim() === ''} onClick={() => void send()}>
              {busy ? 'Отправляем…' : 'Отправить'}
            </Button>
          </div>
        </div>
      ) : (
        <Hint>Роль «Просмотр» не предполагает комментариев — их добавляют инженер и монтажник.</Hint>
      )}

      {comments.length === 0 ? (
        <EmptyState title="Сообщений нет" description="Здесь появится переписка по монтажу: замечания, фото и решения." />
      ) : (
        <div className="col-chat" style={{ marginTop: 14 }}>
          {comments.map((comment) => (
            <article key={comment.id} className={`col-msg${comment.resolved ? ' col-msg--resolved' : ''}`}>
              <div className="col-msg__head">
                <b>{comment.authorEmail ?? 'участник'}</b>
                {comment.authorRole !== null && <Tag tone="default">{comment.authorRole}</Tag>}
                {comment.deviceTag !== null && <Tag tone="or">{comment.deviceTag}</Tag>}
                <span>{new Date(comment.createdAt).toLocaleString('ru-RU')}</span>
              </div>
              <div className="col-msg__body">{comment.body}</div>
              {comment.photoPath !== null && <CommentPhoto path={comment.photoPath} />}
              {access.canComment && (
                <div className="col-msg__acts">
                  <Button variant="ghost" size="sm" onClick={() => void toggleResolved(comment)}>
                    {comment.resolved ? 'Вернуть в работу' : 'Отметить решённым'}
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </Panel>
  )
}

const ROLE_TEXT: Record<string, string> = {
  admin: 'Администратор проекта',
  engineer: 'Инженер организации',
  editor: 'Правки с утверждением',
  installer: 'Монтажник',
  viewer: 'Только просмотр',
}

export function Component() {
  const { projectId } = useParams<{ projectId: string }>()
  const { access, loading, error, reload } = useProjectAccess(projectId ?? null)
  const load = useProject((s) => s.load)

  const onProjectChanged = useCallback(async () => {
    if (projectId === undefined) return
    const row = await fetchProject(projectId)
    if (row !== null) load(modelFromRow(row))
    reload()
  }, [projectId, load, reload])

  if (projectId === undefined) {
    return <Hint tone="warn">Проект не открыт: выберите объект в списке проектов.</Hint>
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyeb">Совместная работа</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Команда проекта
          </h1>
        </div>
        <div className="acts">
          {loading ? (
            <Pill tone="warn">проверяем права…</Pill>
          ) : (
            <Pill tone={access.canApprove ? 'ok' : 'warn'}>
              {access.projectRole === null ? 'нет доступа' : (ROLE_TEXT[access.projectRole] ?? access.projectRole)}
            </Pill>
          )}
        </div>
      </div>

      {error !== null && <Hint tone="warn">{error}</Hint>}

      <CollaboratorsPanel projectId={projectId} access={access} reload={reload} />
      <ProposalsPanel projectId={projectId} access={access} onProjectChanged={onProjectChanged} />
      <DialoguePanel projectId={projectId} access={access} />
    </div>
  )
}

