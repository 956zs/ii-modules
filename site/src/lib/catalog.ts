import type { ModuleVersionInfo, RegistryModule, ReleasedModule, VersionState } from '@/lib/types'

const SEMVER = /^\d+\.\d+\.\d+(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string' && entry.trim() !== '')

function httpsUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function released(value: unknown): ReleasedModule | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  const { id, version, sha256, patches, capabilities, requires } = value
  const url = httpsUrl(value.url)
  if (typeof version !== 'string' || !SEMVER.test(version)) return null
  if (!url || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null
  if (!isStrings(patches) || !isStrings(capabilities) || !isRecord(requires)) return null
  return { id, version, url, sha256, patches, capabilities, requires }
}

/**
 * Reads `catalog.json`, the store data the shell uses too. Unknown fields are
 * fine; an entry this page cannot trust is left out, an unknown version of the
 * format is refused.
 */
export function parseCatalog(json: unknown): ReadonlyMap<string, ReleasedModule> {
  if (!isRecord(json) || json.catalogVersion !== 1 || !Array.isArray(json.modules)) {
    throw new Error('catalog.json has an unsupported schema')
  }
  return new Map(
    json.modules
      .map(released)
      .filter((entry) => entry !== null)
      .map((entry) => [entry.id, entry]),
  )
}

export type CatalogState =
  | { status: 'loading' }
  | { status: 'success'; released: ReadonlyMap<string, ReleasedModule> }
  | { status: 'error' }

/** What the page may offer for a module: its release, never its source version. */
export function versionState(module: RegistryModule, catalog: CatalogState): VersionState {
  if (catalog.status !== 'success') return { status: catalog.status }
  const entry = catalog.released.get(module.id)
  if (!entry) return { status: 'waiting' }
  const data: ModuleVersionInfo = { version: entry.version, url: entry.url, sha256: entry.sha256 }
  return { status: entry.version === module.sourceVersion ? 'success' : 'waiting', data }
}

/** The facts shown next to an install command are those of the package it installs. */
export function withReleasedFacts(module: RegistryModule, catalog: CatalogState): RegistryModule {
  const entry = catalog.status === 'success' ? catalog.released.get(module.id) : undefined
  if (!entry) return module
  return {
    ...module,
    tierB: entry.patches.length > 0,
    patchedFiles: entry.patches,
    capabilities: entry.capabilities,
    requires: entry.requires,
  }
}
