import { createContext, useCallback, useContext, useState } from 'react'
import { flushSync } from 'react-dom'

export const WALLPAPERS = ['dune', 'tea', 'ice', 'tulip'] as const
export type Wallpaper = (typeof WALLPAPERS)[number]

// index.html reads the same key before the first paint.
const STORAGE_KEY = 'iimp-wallpaper'
const PRELOAD_LIMIT_MS = 1500

function isWallpaper(value: unknown): value is Wallpaper {
  return (WALLPAPERS as readonly unknown[]).includes(value)
}

function initialWallpaper(): Wallpaper {
  const current = document.documentElement.dataset.wallpaper
  return isWallpaper(current) ? current : 'dune'
}

/** Decodes the next palette's pictures so the reveal never shows a blank. */
async function preload(from: Wallpaper, to: Wallpaper) {
  const urls = new Set<string>()
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-themed]')) {
    const box = img.getBoundingClientRect()
    if (box.width === 0 || box.bottom < 0 || box.top > window.innerHeight) continue
    urls.add((img.currentSrc || img.src).replace(`/${from}`, `/${to}`))
  }
  const decoded = Array.from(urls, (url) => {
    const next = new Image()
    next.src = url
    return next.decode().catch(() => undefined)
  })
  await Promise.race([
    Promise.all(decoded),
    new Promise((resolve) => window.setTimeout(resolve, PRELOAD_LIMIT_MS)),
  ])
}

interface ThemeValue {
  wallpaper: Wallpaper
  /** `origin` is where the new colours spread from, in viewport pixels. */
  setWallpaper: (next: Wallpaper, origin?: { x: number; y: number }) => void
}

const ThemeContext = createContext<ThemeValue | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [wallpaper, setState] = useState<Wallpaper>(initialWallpaper)

  const setWallpaper = useCallback<ThemeValue['setWallpaper']>(
    (next, origin) => {
      if (next === wallpaper) return
      const root = document.documentElement
      const apply = () => {
        root.dataset.wallpaper = next
        flushSync(() => setState(next))
      }
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // Storage unavailable: the choice lasts for this visit only.
      }
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      void preload(wallpaper, next).then(() => {
        if (still || !document.startViewTransition) {
          apply()
          return
        }
        root.style.setProperty('--reveal-x', `${origin?.x ?? window.innerWidth / 2}px`)
        root.style.setProperty('--reveal-y', `${origin?.y ?? window.innerHeight / 2}px`)
        document.startViewTransition(apply)
      })
    },
    [wallpaper],
  )

  return <ThemeContext.Provider value={{ wallpaper, setWallpaper }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used within <ThemeProvider>')
  return value
}
