import { buildModel, createDemoModel } from '@nocturne/core'
import { Button, Kpi, KpiRow, Logo, Panel, Tag } from '@nocturne/ui'
import { Link } from 'react-router-dom'
import { ProfileMenu } from '@/app/shell/ProfileMenu'
import type { SiteBlock } from '@/entities/site/defaults'
import { useSiteBlocks } from '@/entities/site/useSiteBlocks'
import { useAuth } from '@/features/auth/authStore'
import { formatArea, formatKw, formatMeters } from '@/shared/lib/format'

const demo = createDemoModel('landing')
const derived = buildModel(demo)

/** Слоты карточек «каркаса»: тексты правятся в админке (core.site_blocks) */
const FRAMEWORK_CARDS = ['landing.framework.core', 'landing.framework.ui', 'landing.framework.schema'] as const

export function Landing() {
  const site = useSiteBlocks()
  const status = useAuth((s) => s.status)
  const viewer = useAuth((s) => s.viewer)

  const eyebrow = site.get('landing.hero.eyebrow')
  const title = site.get('landing.hero.title')
  const lead = site.get('landing.hero.lead')
  const ctaPrimary = site.get('landing.hero.cta.primary')
  const ctaSecondary = site.get('landing.hero.cta.secondary')
  const frameworkPanel = site.get('landing.framework.panel')
  const cards = FRAMEWORK_CARDS.map((slug) => site.get(slug)).filter(
    (block): block is SiteBlock => block !== undefined && block.isPublished,
  )

  return (
    <>
      <div className="amb" aria-hidden="true" />
      <div className="bp" aria-hidden="true" />
      <header className="hd">
        <div className="wrap">
          <Logo />
          <nav className="nav" aria-label="Навигация лендинга">
            <Link to="/app" className="tab on">
              Студия
            </Link>
            {status !== 'authed' && (
              <Link to="/login" className="tab">
                Вход
              </Link>
            )}
          </nav>
          <div className="hact">
            <Tag tone="or">v3 · SaaS</Tag>
            {status === 'authed' && viewer !== null && <ProfileMenu viewer={viewer} />}
          </div>
        </div>
      </header>

      <main className="wrap">
        <section className="hero">
          <div className="hgrid">
            <div>
              <span className="eyeb">{eyebrow?.body ?? 'Модуль студии · Щитовой CAD v3'}</span>
              <h1 className="dsp" style={{ margin: '14px 0' }}>
                {title?.body ?? 'Объект, щит и'}
                {title?.accent ? (
                  <>
                    {' '}
                    <span className="or">{title.accent}</span>
                  </>
                ) : null}
              </h1>
              <p className="lead">{lead?.body}</p>
              <div className="acts" style={{ marginTop: 20 }}>
                <Link to="/app">
                  <Button>{ctaPrimary?.body ?? 'Открыть студию'}</Button>
                </Link>
                <Link to="/login">
                  <Button variant="ghost">{ctaSecondary?.body ?? 'Войти'}</Button>
                </Link>
              </div>
            </div>
            <KpiRow>
              <Kpi label="Площадь объекта" value={formatArea(derived.areaM2)} hint={`${derived.rooms} помещений`} />
              <Kpi label="Установленная мощность" value={formatKw(derived.installedKw)} hint={`${derived.consumers} потребителей`} />
              <Kpi label="Расчётная (с Ku)" value={formatKw(derived.calculatedKw)} hint={`Ku ${demo.params.demandFactor}`} />
              <Kpi label="Кабель по трассам" value={formatMeters(derived.cableLengthM)} hint={`${derived.circuits.length} групп`} />
            </KpiRow>
          </div>
        </section>

        <div className="hazard" />

        <section className="pad">
          {frameworkPanel?.isPublished !== false && cards.length > 0 && (
            <Panel
              title={frameworkPanel?.body ?? 'Что внутри каркаса'}
              subtitle={frameworkPanel?.accent ?? undefined}
            >
              <div className="grid3">
                {cards.map((card) => (
                  <div key={card.slug}>
                    {card.accent !== null && card.accent !== '' && <Tag tone="info">{card.accent}</Tag>}
                    <p className="sm" style={{ marginTop: 8 }}>
                      {card.body}
                    </p>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </section>
      </main>
    </>
  )
}
