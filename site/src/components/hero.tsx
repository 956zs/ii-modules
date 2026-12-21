import { BarWidgets, type BarWidget } from '@/components/bar-widgets'
import { WallpaperImage } from '@/components/picture'
import { WallpaperPicker } from '@/components/wallpaper-picker'
import { useI18n } from '@/lib/i18n'
import { useTheme } from '@/lib/theme'
import type { RegistryModule } from '@/lib/types'

export function Hero({
  ref,
  modules,
  active,
  onActive,
}: {
  ref: React.Ref<HTMLElement>
  modules: RegistryModule[]
  active: BarWidget
  onActive: (id: BarWidget) => void
}) {
  const { t } = useI18n()
  const { wallpaper } = useTheme()
  return (
    <section className="hero" id="top" ref={ref} data-enter>
      <WallpaperImage wallpaper={wallpaper} sizes="max(100vw, 160vh)" eager />
      <div className="wrap hero__wrap">
        <div className="hero__widgets">
          <BarWidgets modules={modules} active={active} onActive={onActive} />
        </div>
        <div className="hero__card">
          <h1>
            {t.heroTitle.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </h1>
          <p>{t.heroLead(modules.length || 13)}</p>
          <div className="actions">
            <a className="btn" href="#modules">
              {t.browseModules}
            </a>
            <a className="btn btn--tonal" href="#install">
              {t.installIimod}
            </a>
          </div>
        </div>
        <WallpaperPicker />
      </div>
    </section>
  )
}
