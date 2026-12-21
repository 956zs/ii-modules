import { useState } from 'react'
import { Shot } from '@/components/picture'
import { Phrases } from '@/components/phrases'
import { CATEGORIES, moduleContent, type Category } from '@/content/modules'
import { useI18n } from '@/lib/i18n'
import { moduleAnchor } from '@/lib/module-route'
import { useModuleLink } from '@/lib/open-module'
import type { RegistryModule } from '@/lib/types'

export function Store({
  modules,
  status,
}: {
  modules: RegistryModule[]
  status: 'loading' | 'success' | 'error'
}) {
  const { t, locale } = useI18n()
  const moduleLink = useModuleLink()
  const [category, setCategory] = useState<Category | null>(null)

  const shown = modules.filter((module) => !category || moduleContent(module.id)?.category === category)
  const pictured = shown.filter((module) => moduleContent(module.id)?.shots.length)
  const plain = shown.filter((module) => !moduleContent(module.id)?.shots.length)

  return (
    <section className="section store" id="modules">
      <div className="wrap">
        <div className="store__head">
          <h2>
            <Phrases text={t.storeTitle} />
          </h2>
          <p className="lead">{t.storeLead}</p>
          <div className="chips" role="group" aria-label={t.filterLabel}>
            {[null, ...CATEGORIES].map((entry) => (
              <button
                key={entry ?? 'all'}
                type="button"
                className="chip"
                aria-pressed={category === entry}
                onClick={() => setCategory(entry)}
              >
                {entry ? t.categories[entry] : t.categoryAll}
              </button>
            ))}
          </div>
        </div>

        {status === 'loading' ? <p className="lead">{t.loadingModules}</p> : null}
        {status === 'error' ? (
          <div className="notice" role="alert">
            <h3>{t.registryErrorTitle}</h3>
            <p>{t.registryErrorDescription}</p>
            <button type="button" className="btn btn--tonal" onClick={() => window.location.reload()}>
              {t.reload}
            </button>
          </div>
        ) : null}

        {pictured.length ? (
          <ul className="cards">
            {pictured.map((module) => {
              const content = moduleContent(module.id)!
              const [shot] = content.shots
              return (
                <li key={module.id} id={moduleAnchor(module.id)}>
                  <a className="card" data-id={module.id} {...moduleLink(module.id)}>
                    <span className="card__stage">
                      <Shot name={shot} eager priority="low" />
                    </span>
                    <span className="card__text">
                      <span className="card__name">{module.name[locale]}</span>
                      <span className="card__tag">{content.tag[locale]}</span>
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        ) : null}

        {plain.length ? (
          <>
            <h3 className="plain-title">{t.plainTitle}</h3>
            <ul className="rows">
              {plain.map((module) => (
                <li key={module.id} id={moduleAnchor(module.id)}>
                  <a className="row" {...moduleLink(module.id)}>
                    <span className="card__name">{module.name[locale]}</span>
                    <span className="card__tag">
                      {moduleContent(module.id)?.tag[locale] ?? module.description[locale]}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </section>
  )
}
