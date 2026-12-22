import { useEffect, useMemo, useRef, useState } from 'react'
import type { BarWidget } from '@/components/bar-widgets'
import { DevelopGuide, InstallGuide, PatchGuide } from '@/components/guide'
import { Hero } from '@/components/hero'
import { ModuleDialog } from '@/components/module-dialog'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { Store } from '@/components/store'
import { TryBar } from '@/components/try-bar'
import { sortModules } from '@/content/modules'
import { useCatalog } from '@/hooks/use-catalog'
import { useRegistry } from '@/hooks/use-registry'
import { versionState, withReleasedFacts } from '@/lib/catalog'
import { useI18n } from '@/lib/i18n'
import { useModuleRoute } from '@/lib/module-route'
import { OpenModuleContext } from '@/lib/open-module'

function App() {
  const { t } = useI18n()
  const registry = useRegistry()
  const catalog = useCatalog()
  const modules = useMemo(
    () =>
      registry.status === 'success'
        ? sortModules(registry.modules).map((module) => withReleasedFacts(module, catalog))
        : [],
    [registry, catalog],
  )
  const versions = useMemo(
    () => Object.fromEntries(modules.map((module) => [module.id, versionState(module, catalog)])),
    [modules, catalog],
  )
  const { openId, open, close } = useModuleRoute()
  const openModule = modules.find((module) => module.id === openId)

  const [widget, setWidget] = useState<BarWidget>(() =>
    window.matchMedia('(max-width: 640px)').matches ? 'memory_center' : 'network_traffic',
  )
  const hero = useRef<HTMLElement>(null)
  const [heroInView, setHeroInView] = useState(true)
  useEffect(() => {
    if (!hero.current) return
    const observer = new IntersectionObserver(([entry]) => setHeroInView(entry.intersectionRatio > 0.8), {
      threshold: [0.8],
    })
    observer.observe(hero.current)
    return () => observer.disconnect()
  }, [])

  return (
    <OpenModuleContext value={open}>
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <SiteHeader modules={modules} heroInView={heroInView} active={widget} onActive={setWidget} />
      <main id="main" tabIndex={-1}>
        <Hero ref={hero} modules={modules} active={widget} onActive={setWidget} />
        <Store modules={modules} status={registry.status} />
        <TryBar modules={modules} versions={versions} />
        <InstallGuide />
        <PatchGuide modules={modules} />
        <DevelopGuide />
      </main>
      <SiteFooter />
      {openModule ? (
        <ModuleDialog
          key={openModule.id}
          module={openModule}
          version={versions[openModule.id]}
          onClose={close}
        />
      ) : null}
    </OpenModuleContext>
  )
}

export default App
