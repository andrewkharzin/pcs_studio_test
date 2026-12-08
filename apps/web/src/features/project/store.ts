import { buildModel, createEmptyModel, type ModelDerived, type ProjectModel } from '@nocturne/core'
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
import { create } from 'zustand'
import { bindProject, queuePersist, queueSync, setPersistPaused } from './sync'

enablePatches()

const initialModel = createEmptyModel()

/**
 * Режим записи проекта:
 *  - `direct`   — правки сразу сохраняются в БД (owner/admin/engineer организации);
 *  - `proposal` — правки копятся локально и уходят администратору на утверждение
 *                 (приглашённый редактор);
 *  - `readonly` — только просмотр (viewer, монтажник во время осмотра, превью правки).
 */
export type WriteMode = 'direct' | 'proposal' | 'readonly'

/** Просмотр предложенной правки: текущая модель временно подменяется предложенной */
export interface ProposalPreview {
  proposalId: string
  title: string
  baseModel: ProjectModel
  baseRevision: number
  /** Режим записи, который был до входа в превью — восстанавливается при выходе */
  baseWriteMode: WriteMode
}

export interface ProjectState {
  model: ProjectModel
  derived: ModelDerived
  revision: number
  dirty: boolean
  projectId: string | null
  history: Patch[][]
  future: Patch[][]
  writeMode: WriteMode
  preview: ProposalPreview | null
  load: (model: ProjectModel) => void
  mutate: (recipe: (draft: ProjectModel) => void) => void
  setWriteMode: (mode: WriteMode) => void
  startPreview: (input: { proposalId: string; title: string; model: ProjectModel; revision: number }) => void
  stopPreview: () => void
  markSaved: (revision?: number) => void
  undo: () => void
  redo: () => void
}

/** Пауза записи: в proposal/readonly и во время превью в БД ничего не уходит */
function applyPersist(mode: WriteMode, preview: ProposalPreview | null): void {
  setPersistPaused(mode !== 'direct' || preview !== null)
}

function emitReadonlyBlock(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('nocturne:readonly-block'))
}

export const useProject = create<ProjectState>((set, get) => ({
  model: initialModel,
  derived: buildModel(initialModel),
  revision: 1,
  dirty: false,
  projectId: null,
  history: [],
  future: [],
  writeMode: 'direct',
  preview: null,

  load: (model) => {
    bindProject(model.id)
    setPersistPaused(false)
    applyPersist(get().writeMode, null)
    set({
      model,
      derived: buildModel(model),
      revision: model.revision,
      dirty: false,
      projectId: model.id,
      history: [],
      future: [],
      preview: null,
    })
  },

  setWriteMode: (mode) => {
    const preview = get().preview
    // Во время превью правки запись остаётся заблокированной при любом обновлении прав
    const next = preview !== null ? 'readonly' : mode
    set({ writeMode: next })
    applyPersist(next, preview)
  },

  startPreview: (input) => {
    const state = get()
    set({
      preview: {
        proposalId: input.proposalId,
        title: input.title,
        baseModel: state.model,
        baseRevision: state.model.revision,
        baseWriteMode: state.writeMode,
      },
      model: input.model,
      derived: buildModel(input.model),
      revision: input.revision,
      dirty: false,
      writeMode: 'readonly',
      history: [],
      future: [],
    })
    setPersistPaused(true)
  },

  stopPreview: () => {
    const preview = get().preview
    if (preview === null) return
    set({
      preview: null,
      model: preview.baseModel,
      derived: buildModel(preview.baseModel),
      revision: preview.baseRevision,
      dirty: false,
      writeMode: preview.baseWriteMode,
      history: [],
      future: [],
    })
    applyPersist(preview.baseWriteMode, null)
  },

  mutate: (recipe) => {
    if (get().writeMode === 'readonly') {
      emitReadonlyBlock()
      return
    }
    const [next, patches, inverse] = produceWithPatches(get().model, recipe)
    if (patches.length === 0) return
    set({
      model: next,
      derived: buildModel(next), // синхронно, ~1–3 мс
      history: [...get().history.slice(-49), inverse],
      future: [],
      dirty: true,
    })
    queueSync(patches)
    queuePersist(next) // дебаунс 600 мс → projects.params + projects.layout
  },

  markSaved: (revision) => {
    set((state) => ({ dirty: false, revision: revision ?? state.revision + 1 }))
  },

  undo: () => {
    if (get().writeMode === 'readonly') {
      emitReadonlyBlock()
      return
    }
    const inverse = get().history.at(-1)
    if (!inverse) return
    const [next, , forward] = produceWithPatches(get().model, (draft) => {
      applyPatches(draft, inverse)
    })
    set({
      model: next,
      derived: buildModel(next),
      history: get().history.slice(0, -1),
      future: [...get().future, forward],
      dirty: true,
    })
    queueSync(inverse)
    queuePersist(next)
  },

  redo: () => {
    if (get().writeMode === 'readonly') {
      emitReadonlyBlock()
      return
    }
    const forward = get().future.at(-1)
    if (!forward) return
    const [next, , inverse] = produceWithPatches(get().model, (draft) => {
      applyPatches(draft, forward)
    })
    set({
      model: next,
      derived: buildModel(next),
      future: get().future.slice(0, -1),
      history: [...get().history, inverse],
      dirty: true,
    })
    queueSync(forward)
    queuePersist(next)
  },
}))

