/**
 * Дефолтные тексты главной страницы.
 *
 * Страница рендерится из БД (`core.site_blocks`), но если Supabase не подключён
 * или блок ещё не заведён, берутся эти значения — лендинг не «мигает» пустотой.
 */

export interface SiteBlock {
  slug: string
  section: string
  label: string
  body: string
  accent: string | null
  position: number
  isPublished: boolean
}

export const SITE_SECTIONS: Readonly<Record<string, string>> = {
  hero: 'Первый экран',
  framework: 'Каркас студии',
}

export const DEFAULT_SITE_BLOCKS: ReadonlyArray<SiteBlock> = [
  {
    slug: 'landing.hero.eyebrow',
    section: 'hero',
    label: 'Надзаголовок героя',
    body: 'Модуль студии · Щитовой CAD v3',
    accent: null,
    position: 10,
    isPublished: true,
  },
  {
    slug: 'landing.hero.title',
    section: 'hero',
    label: 'Заголовок героя',
    body: 'Объект, щит и',
    accent: 'проводники',
    position: 20,
    isPublished: true,
  },
  {
    slug: 'landing.hero.lead',
    section: 'hero',
    label: 'Лид героя',
    body: 'Этажи, помещения и потребители дают модель нагрузок. Группы, аппараты и кабель считаются автоматически, монтаж на DIN-рейках виден до последнего НШВИ, защиты проверяются симулятором.',
    accent: null,
    position: 30,
    isPublished: true,
  },
  {
    slug: 'landing.hero.cta.primary',
    section: 'hero',
    label: 'Кнопка «Открыть студию»',
    body: 'Открыть студию',
    accent: null,
    position: 40,
    isPublished: true,
  },
  {
    slug: 'landing.hero.cta.secondary',
    section: 'hero',
    label: 'Кнопка «Войти»',
    body: 'Войти',
    accent: null,
    position: 50,
    isPublished: true,
  },
  {
    slug: 'landing.framework.panel',
    section: 'framework',
    label: 'Панель «Что внутри каркаса»',
    body: 'Что внутри каркаса',
    accent: 'структура по implement_plan.txt',
    position: 110,
    isPublished: true,
  },
  {
    slug: 'landing.framework.core',
    section: 'framework',
    label: 'Карточка @nocturne/core',
    body: 'Чистое расчётное ядро: подбор автоматов, ΔU, баланс фаз, симулятор, SVG-однолинейка. Общее для браузера, воркера и Edge Functions.',
    accent: '@nocturne/core',
    position: 120,
    isPublished: true,
  },
  {
    slug: 'landing.framework.ui',
    section: 'framework',
    label: 'Карточка @nocturne/ui',
    body: 'Дизайн-токены и компоненты студии: палитра из ui_template.html, панели, KPI, теги, подсказки, тема шапки и меню.',
    accent: '@nocturne/ui',
    position: 130,
    isPublished: true,
  },
  {
    slug: 'landing.framework.schema',
    section: 'framework',
    label: 'Карточка @nocturne/schema',
    body: 'Zod-схемы ввода и типы БД для supabase-js. Миграции подключаются отдельным этапом.',
    accent: '@nocturne/schema',
    position: 140,
    isPublished: true,
  },
]

/** Дефолт по slug — для кнопки «вернуть как было» в админке */
export function getDefaultBlock(slug: string): SiteBlock | undefined {
  return DEFAULT_SITE_BLOCKS.find((block) => block.slug === slug)
}
