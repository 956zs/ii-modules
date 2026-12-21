import previews from '@/content/previews.json'
import type { PreviewName } from '@/content/modules'
import { useI18n } from '@/lib/i18n'
import { useTheme, type Wallpaper } from '@/lib/theme'

/** A module drawn by the module itself, in the page's language and colours. */
export function Shot({
  name,
  alt = '',
  className,
  eager = false,
  priority,
}: {
  name: PreviewName
  alt?: string
  className?: string
  eager?: boolean
  priority?: 'low'
}) {
  const { locale } = useI18n()
  const { wallpaper } = useTheme()
  const [width, height] = previews[name][locale]
  return (
    <img
      data-themed
      src={`/previews/${locale}/${wallpaper}/${name}.webp`}
      width={width}
      height={height}
      style={{ '--w': width, '--h': height } as React.CSSProperties}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={priority}
      decoding="async"
      draggable={false}
      className={className}
    />
  )
}

/** The wallpaper itself, filling its box. */
export function WallpaperImage({
  wallpaper,
  sizes = '100vw',
  eager = false,
  className = 'wallpaper',
}: {
  wallpaper: Wallpaper
  sizes?: string
  eager?: boolean
  className?: string
}) {
  const base = `/wallpapers/${wallpaper}`
  return (
    <img
      data-themed
      src={`${base}-1200.webp`}
      srcSet={`${base}-1200.webp 1200w, ${base}.webp ${wallpaper === 'tea' ? 2000 : 2400}w`}
      sizes={sizes}
      width={2400}
      height={1500}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      draggable={false}
      className={className}
    />
  )
}
