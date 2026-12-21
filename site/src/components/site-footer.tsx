import { docsUrl, useI18n } from '@/lib/i18n'
import { REPO_URL, SPEC_URL } from '@/lib/urls'

export function SiteFooter() {
  const { t, locale } = useI18n()
  const docs = docsUrl(locale)
  const columns = [
    {
      title: t.footerSite,
      links: [
        { href: '#modules', label: t.navModules },
        { href: '#try', label: t.navTry },
        { href: '#install', label: t.navInstall },
      ],
    },
    {
      title: t.footerDocs,
      links: [
        { href: `${docs}guide/install`, label: t.docsInstall },
        { href: `${docs}guide/daily`, label: t.docsDaily },
        { href: `${docs}guide/develop`, label: t.docsDevelop },
        { href: `${docs}guide/publish`, label: t.docsPublish },
      ],
    },
    {
      title: 'GitHub',
      links: [
        { href: REPO_URL, label: t.footerRepo },
        { href: SPEC_URL, label: t.footerSpec },
      ],
    },
  ]
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer__top">
          <a href="#top" className="wordmark">
            ii-modules
          </a>
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <p className="footer__title">{column.title}</p>
              <ul>
                {column.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="footer__legal">
          <p>{t.footerLegal}</p>
          <p>
            <a className="link" href="/photo-credits.html">
              {t.footerPhotos}
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
