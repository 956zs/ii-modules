import { useEffect, useState } from 'react'
import { parseCatalog, type CatalogState } from '@/lib/catalog'

/** The deploy writes catalog.json; a local build has none and uses the live one. */
const SOURCES = [`${import.meta.env.BASE_URL}catalog.json`, 'https://ii.n1cat.xyz/catalog.json']

async function loadCatalog() {
  let failure: unknown
  for (const source of SOURCES) {
    try {
      const response = await fetch(source, { cache: 'no-cache' })
      if (!response.ok) throw new Error(`${source} ${response.status}`)
      return parseCatalog(await response.json())
    } catch (error) {
      failure = error
    }
  }
  throw failure
}

export function useCatalog(): CatalogState {
  const [state, setState] = useState<CatalogState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    loadCatalog()
      .then((released) => {
        if (!cancelled) setState({ status: 'success', released })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  return state
}
