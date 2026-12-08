import { Button, Pill, Tag } from '@nocturne/ui'
import { useCallback, useEffect, useState } from 'react'
import {
  approveProposal,
  describeCollabError,
  fetchProposals,
  rejectProposal,
  type ProjectAccess,
  type ProjectProposal,
} from '@/entities/collab/api'
import { fetchProject } from '@/entities/projects/api'
import { modelFromRow, modelFromSnapshot } from '@/features/project/persist'
import { useProject } from '@/features/project/store'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { useProjectRealtime } from './useProjectRealtime'
import './collab.css'

interface ProposalBannerProps {
  projectId: string | null
  access: ProjectAccess
}

/**
 * Плашка «Предложена правка» в студии.
 *
 * Администратор видит предложение, может примерить его на проект (превью подменяет
 * модель и блокирует запись), утвердить — конфигурация целиком становится новой,
 * при этом состояние до утверждения сохраняется в БД для отката.
 */
export function ProposalBanner({ projectId, access }: ProposalBannerProps) {
  const preview = useProject((s) => s.preview)
  const startPreview = useProject((s) => s.startPreview)
  const stopPreview = useProject((s) => s.stopPreview)
  const load = useProject((s) => s.load)
  const [proposals, setProposals] = useState<ProjectProposal[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    if (projectId === null || !isSupabaseConfigured) return
    void fetchProposals(projectId)
      .then((rows) => setProposals(rows))
      .catch((cause: unknown) => setError(describeCollabError(cause)))
  }, [projectId])

  useEffect(refresh, [refresh])
  useProjectRealtime(projectId, { onProposals: refresh })

  const pending = proposals.filter((proposal) => proposal.status === 'pending')
  const active = preview === null ? null : (proposals.find((proposal) => proposal.id === preview.proposalId) ?? null)
  const target = preview === null ? (pending[0] ?? null) : active

  /** Перечитываем проект из БД: после утверждения/отката ревизия уже новая */
  const reloadProject = useCallback(async () => {
    if (projectId === null) return
    const row = await fetchProject(projectId)
    if (row !== null) load(modelFromRow(row))
  }, [load, projectId])

  const showPreview = useCallback(
    (proposal: ProjectProposal) => {
      const model = modelFromSnapshot({
        id: projectId ?? 'preview',
        params: proposal.params,
        layout: proposal.layout,
        revision: proposal.baseRevision,
      })
      startPreview({
        proposalId: proposal.id,
        title: proposal.title,
        model,
        revision: proposal.baseRevision,
      })
    },
    [projectId, startPreview],
  )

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

  if (!isSupabaseConfigured || projectId === null) return null
  if (preview === null && pending.length === 0) return null

  return (
    <div className={`col-banner${preview !== null ? ' col-banner--preview' : ''}`} role="status" aria-live="polite">
      <div className="col-banner__txt">
        <Pill tone="warn">{preview !== null ? 'Просмотр правки' : 'Предложена правка'}</Pill>
        <b>{preview !== null ? preview.title : `${pending.length} предложени${pending.length === 1 ? 'е' : 'я'}`}</b>
        {target !== null && (
          <span className="col-banner__meta">
            {target.authorEmail ?? 'участник'} · {new Date(target.createdAt).toLocaleString('ru-RU')} · ревизия{' '}
            {target.baseRevision}
            {target.summary !== '' ? ` · ${target.summary}` : ''}
          </span>
        )}
        {error !== null && <span className="col-banner__err">{error}</span>}
      </div>

      <div className="col-banner__acts">
        {preview === null ? (
          <>
            {target !== null && (
              <Button variant="ghost" size="sm" onClick={() => showPreview(target)}>
                Показать конфигурацию
              </Button>
            )}
            {access.canApprove && target !== null && (
              <>
                <Button
                  variant="ok"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() =>
                    void run('approve', async () => {
                      await approveProposal(target.id)
                      await reloadProject()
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
                    void run('reject', async () => {
                      const note = window.prompt('Причина отклонения правки (необязательно):') ?? ''
                      await rejectProposal(target.id, note)
                    })
                  }
                >
                  Отклонить
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            {access.canApprove && active !== null && (
              <Button
                variant="ok"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run('approve', async () => {
                    await approveProposal(active.id)
                    stopPreview()
                    await reloadProject()
                  })
                }
              >
                Утвердить правку
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                stopPreview()
                setError(null)
              }}
            >
              Выйти из просмотра
            </Button>
            <Tag tone="warn">запись заблокирована</Tag>
          </>
        )}
      </div>
    </div>
  )
}

