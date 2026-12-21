import { useI18n } from '@/lib/i18n'
import { useTheme, WALLPAPERS } from '@/lib/theme'

export function WallpaperPicker() {
  const { t } = useI18n()
  const { wallpaper, setWallpaper } = useTheme()
  return (
    <div className="picker" role="group" aria-labelledby="picker-label">
      <span id="picker-label" className="picker__label">
        {t.wallpaperLegend}
      </span>
      {WALLPAPERS.map((id) => (
        <button
          key={id}
          type="button"
          className="picker__item"
          aria-pressed={id === wallpaper}
          aria-label={t.wallpaperNames[id]}
          title={t.wallpaperNames[id]}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            setWallpaper(id, { x: box.left + box.width / 2, y: box.top + box.height / 2 })
          }}
        >
          <img src={`/wallpapers/${id}-256.webp`} width={256} height={160} alt="" draggable={false} />
        </button>
      ))}
    </div>
  )
}
