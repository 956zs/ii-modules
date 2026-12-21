import { useEffect, useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { BarWidgets, type BarWidget } from '@/components/bar-widgets'
import { useCurrentSection } from '@/hooks/use-current-section'
import { docsUrl, useI18n } from '@/lib/i18n'
import type { RegistryModule } from '@/lib/types'
import { REPO_URL } from '@/lib/urls'

/** Official GitHub mark (Simple Icons); lucide 1.x no longer ships brand icons. */
function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  )
}

const SECTIONS = ['modules', 'try', 'install'] as const

/** The page's navigation is the desktop's bar, with the module widgets in it. */
export function SiteHeader({
  modules,
  heroInView,
  active,
  onActive,
}: {
  modules: RegistryModule[]
  heroInView: boolean
  active: BarWidget
  onActive: (id: BarWidget) => void
}) {
  const { t, locale, toggleLocale } = useI18n()
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const section = useCurrentSection(SECTIONS)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      menuButton.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  const links = [
    { href: '#modules', label: t.navModules },
    { href: '#try', label: t.navTry },
    { href: '#install', label: t.navInstall },
    { href: docsUrl(locale), label: t.navDocs },
  ]

  return (
    <header className="header" data-hero={heroInView ? 'in' : 'out'}>
      <div className="wrap">
        <div className="header__bar">
          <a href="#top" className="wordmark">
            ii-modules
          </a>
          <nav className="header__nav" aria-label={t.mainNav}>
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={link.href === `#${section}` ? 'true' : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="header__widgets">
            <BarWidgets modules={modules} active={active} onActive={onActive} />
          </div>
          <a className="btn btn--tonal btn--sm header__install" href="#install">
            {t.installIimod}
          </a>
          <button type="button" className="text-btn" onClick={toggleLocale} aria-label={t.switchLanguage}>
            {t.languageToggleLabel}
          </button>
          <a
            className="icon-btn header__github"
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={t.sourceOnGitHub}
          >
            <GitHubIcon />
          </a>
          <button
            ref={menuButton}
            type="button"
            className="icon-btn header__menu"
            aria-label={open ? t.closeMenu : t.menu}
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen((current) => !current)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
        <nav id="menu" className="menu" aria-label={t.menu} hidden={!open}>
          {[...links, { href: REPO_URL, label: t.sourceOnGitHub }].map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
}
