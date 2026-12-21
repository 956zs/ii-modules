import { Shot } from '@/components/picture'
import { moduleContent, type PreviewName } from '@/content/modules'
import { useI18n } from '@/lib/i18n'
import { useModuleLink } from '@/lib/open-module'
import type { RegistryModule } from '@/lib/types'

/** Bar widgets with a popup, in the order they sit in the bar. */
export const BAR_WIDGETS = [
  'network_traffic',
  'memory_center',
  'battery_trend',
  'screentime',
  'osu_indicator',
] as const
export type BarWidget = (typeof BAR_WIDGETS)[number]

/**
 * The bar's right side as on the desktop: point at a widget and its popup hangs
 * below it, select it again (or the popup) to open the module.
 */
export function BarWidgets({
  modules,
  active,
  onActive,
}: {
  modules: RegistryModule[]
  active: BarWidget
  onActive: (id: BarWidget) => void
}) {
  const { t, locale } = useI18n()
  const moduleLink = useModuleLink()
  return (
    <div className="widgets" role="group" aria-label={t.barWidgets}>
      {BAR_WIDGETS.map((id) => {
        const module = modules.find((entry) => entry.id === id)
        const content = moduleContent(id)
        if (!module || !content?.pill) return null
        const name = module.name[locale]
        const link = moduleLink(id)
        const isActive = id === active
        return (
          <div className="widget" data-id={id} data-active={isActive || undefined} key={id}>
            <button
              type="button"
              className="widget__pill"
              aria-pressed={isActive}
              aria-label={t.showPreview(name)}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') onActive(id)
              }}
              onClick={(event) => (isActive ? link.onClick(event) : onActive(id))}
            >
              <Shot name={content.pill} eager />
            </button>
            {isActive ? (
              <a className="widget__popup" {...link} aria-label={t.openDetails(name)}>
                <Shot name={`${id}-popup` satisfies PreviewName} alt={t.previewAlt(name)} eager />
              </a>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
