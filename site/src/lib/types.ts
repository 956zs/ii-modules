export interface LocalizedString {
  en_US: string
  zh_TW: string
  [locale: string]: string | undefined
}

export interface RegistryModule {
  id: string
  name: LocalizedString
  description: LocalizedString
  sourceVersion: string
  authors: string[]
  license: string
  tierB: boolean
  /** Stock files the module edits; empty for slot-only modules. */
  patchedFiles: string[]
  capabilities: string[]
  requires: Record<string, unknown>
  origin: string
  repo: string
  docs: Pick<LocalizedString, 'en_US' | 'zh_TW'>
}

export interface Registry {
  modules: RegistryModule[]
}

export interface ModuleVersionInfo {
  version: string
  url: string
  sha256: string
}

/** A module as released: read from its package when the site is deployed. */
export interface ReleasedModule extends ModuleVersionInfo {
  id: string
  patches: string[]
  capabilities: string[]
  requires: Record<string, unknown>
}

export type VersionState =
  | { status: 'loading' }
  | { status: 'success'; data: ModuleVersionInfo }
  | { status: 'waiting'; data?: ModuleVersionInfo }
  | { status: 'error' }
