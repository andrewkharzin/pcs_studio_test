import { Button, Hint, Panel, Tag } from '@nocturne/ui'
import { useEffect, useState } from 'react'
import { describeAdminError } from '@/entities/admin/api'
import { fetchSiteBlocks, updateSiteBlock } from '@/entities/site/api'
import { SITE_SECTIONS, getDefaultBlock, type SiteBlock } from '@/entities/site/defaults'
import { isSupabaseConfigured } from '@/shared/lib/supabase'

interface BlockDraft {
  body: string
  accent: string
  isPublished: boolean
}

function toDraft(block: SiteBlock): BlockDraft {
  return { body: block.body, accent: block.accent ?? '', isPublished: block.isPublished }
}

interface BlockEditorProps {
  block: SiteBlock
  disabled: boolean
  saving: boolean
  saved: boolean
  onSave: (slug: string, draft: BlockDraft) => void
}

function BlockEditor({ block, disabled, saving, saved, onSave }: BlockEditorProps) {
  const [draft, setDraft] = useState<BlockDraft>(() => toDraft(block))

  const fallback = getDefaultBlock(block.slug)
  const dirty =
    draft.body !== block.body ||
    draft.accent !== (block.accent ?? '') ||
    draft.isPublished !== block.isPublished

  function restoreDefault() {
    if (fallback !== undefined) setDraft(toDraft(fallback))
  }

  return (
    <div className="adm-block">
      <div className="adm-block__head">
        <div>
          <div className="adm-block__label">{block.label}</div>
          <div className="adm-block__slug">{block.slug}</div>
        </div>
        <div className="acts">
          {saved && <Tag tone="ok">сохранено</Tag>}
          <label className="sw">
            <input
              type="checkbox"
              checked={draft.isPublished}
              disabled={disabled}
              onChange={(event) => setDraft({ ...draft, isPublished: event.target.checked })}
            />
            <i />
            {draft.isPublished ? 'Опубликовано' : 'Скрыто'}
          </label>
        </div>
      </div>

      <div>
        <label className="fl" htmlFor={`${block.slug}-body`}>
          Текст
        </label>
        <textarea
          id={`${block.slug}-body`}
          value={draft.body}
          disabled={disabled}
          onChange={(event) => setDraft({ ...draft, body: event.target.value })}
        />
      </div>

      <div>
        <label className="fl" htmlFor={`${block.slug}-accent`}>
          Акцент
        </label>
        <input
          id={`${block.slug}-accent`}
          type="text"
          value={draft.accent}
          disabled={disabled}
          placeholder="подсвеченное слово, тег или подзаголовок"
          onChange={(event) => setDraft({ ...draft, accent: event.target.value })}
        />
      </div>

      <div className="adm-block__foot">
        <Button size="sm" disabled={disabled || saving || !dirty} onClick={() => onSave(block.slug, draft)}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled || fallback === undefined} onClick={restoreDefault}>
          Как в коде
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled || !dirty} onClick={() => setDraft(toDraft(block))}>
          Отменить
        </Button>
        <span className="adm-block__hint">правки попадают на главную сразу после публикации</span>
      </div>
    </div>
  )
}

export function Component() {
  const [source, setSource] = useState<{ key: number; blocks: SiteBlock[] } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [savingSlug, setSavingSlug] = useState<string | null>(null)
  const [savedSlug, setSavedSlug] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // loading выводим из состояния: снапшот не совпадает с текущей попыткой загрузки
  const loading = source === null || source.key !== reloadKey
  const blocks = source?.blocks ?? []

  useEffect(() => {
    let cancelled = false

    void fetchSiteBlocks()
      .then((rows) => {
        if (cancelled) return
        setSource({ key: reloadKey, blocks: rows })
        setError(null)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setSource((prev) => ({ key: reloadKey, blocks: prev?.blocks ?? [] }))
        setError(describeAdminError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  async function save(slug: string, draft: BlockDraft) {
    setSavingSlug(slug)
    setSavedSlug(null)
    try {
      await updateSiteBlock(slug, {
        body: draft.body,
        accent: draft.accent.trim() === '' ? null : draft.accent.trim(),
        isPublished: draft.isPublished,
      })
      setSavedSlug(slug)
      setError(null)
      setReloadKey((value) => value + 1)
    } catch (cause: unknown) {
      setError(describeAdminError(cause))
    } finally {
      setSavingSlug(null)
    }
  }

  const sections = Object.entries(SITE_SECTIONS).map(([key, title]) => ({
    key,
    title,
    blocks: blocks.filter((block) => block.section === key),
  }))

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 18 }}>
        <div>
          <span className="eyeb">Платформа · контент</span>
          <h1 className="dsp" style={{ marginTop: 10 }}>
            Главная страница
          </h1>
        </div>
        <Button variant="ghost" size="sm" disabled={loading} onClick={() => setReloadKey((value) => value + 1)}>
          Обновить
        </Button>
      </div>

      <Hint>
        Блоки читаются лендингом из <code>public.site_blocks</code>. Снятая публикация убирает блок с главной, текст
        остаётся в БД. HTML не храним: акцент — отдельное поле, поэтому вставить разметку в страницу нельзя.
      </Hint>

      {!isSupabaseConfigured && (
        <Hint tone="warn">Локальный режим: правки не сохраняются — нужен Supabase с миграцией 0015.</Hint>
      )}

      {error !== null && <Hint tone="warn">{error}</Hint>}

      <Panel title="Статические блоки" subtitle={loading ? 'загрузка…' : `${blocks.length} слотов`}>
        {blocks.length === 0 ? (
          <p className="sm">{loading ? 'Загружаем блоки…' : 'Блоки не найдены — проверьте миграцию 0015.'}</p>
        ) : (
          sections.map((section) => (
            <section key={section.key} className="adm-section">
              <div className="adm-section__title">{section.title}</div>
              {section.blocks.length === 0 ? (
                <p className="sm">Пусто — блоки этой секции ещё не заведены.</p>
              ) : (
                section.blocks.map((block) => (
                  <BlockEditor
                    key={`${block.slug}|${block.body}|${block.accent ?? ''}|${block.isPublished}`}
                    block={block}
                    disabled={savingSlug !== null}
                    saving={savingSlug === block.slug}
                    saved={savedSlug === block.slug}
                    onSave={(slug, draft) => void save(slug, draft)}
                  />
                ))
              )}
            </section>
          ))
        )}
      </Panel>
    </div>
  )
}
