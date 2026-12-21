import { useCallback, useEffect, useState } from 'react'

const PREFIX = '#m/'

/** Element id of the module's entry in the store, so its link has a target. */
export function moduleAnchor(id: string): string {
  return `${PREFIX}${id}`.slice(1)
}

export function moduleHref(id: string): string {
  return `${PREFIX}${id}`
}

export function moduleIdFromHash(hash: string): string | null {
  if (!hash.startsWith(PREFIX)) return null
  const id = hash.slice(PREFIX.length)
  return /^[a-z][a-z0-9_]*$/.test(id) ? id : null
}

/** The open module lives in the URL, so a detail view can be linked and Back closes it. */
export function useModuleRoute() {
  const [openId, setOpenId] = useState(() => moduleIdFromHash(window.location.hash))

  useEffect(() => {
    const sync = () => setOpenId(moduleIdFromHash(window.location.hash))
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  const open = useCallback((id: string) => {
    window.history.pushState({ module: true }, '', moduleHref(id))
    setOpenId(id)
  }, [])

  const close = useCallback(() => {
    if ((window.history.state as { module?: boolean } | null)?.module) {
      window.history.back()
      return
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setOpenId(null)
  }, [])

  return { openId, open, close }
}
