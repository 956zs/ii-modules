import type { LocalizedString } from '@/lib/types'
import previews from './previews.json'
import store from './store.json'

/**
 * Store copy for the first-party modules. `module.json` rejects unknown
 * fields, so the short wording, category, icon and picture list live in
 * `store.json`; `catalog.json`, which the shell reads, is built from the same
 * file. A module without an entry still shows up, with its manifest name and
 * description.
 */

export type Category = keyof typeof store.categories
export const CATEGORIES = Object.keys(store.categories) as readonly Category[]

export type PreviewName = keyof typeof previews

type Text = Pick<LocalizedString, 'zh_TW' | 'en_US'>

export interface ModuleContent {
  category: Category
  /** Material Symbols name, for places without a picture. */
  icon: string
  /** One short line: what the picture does not say. */
  about: Text
  /** Where it shows up on the desktop. */
  where: Text
  /** Previews, the card's picture first. */
  shots: readonly PreviewName[]
  /** Its widget in the bar, when it has one. */
  pill?: PreviewName
}

export const CATEGORY_NAMES: Readonly<Record<Category, Text>> = store.categories

export const MODULE_CONTENT = store.modules as unknown as Readonly<Record<string, ModuleContent>>

/** Order of the store grid. Unlisted modules follow in registry order. */
export const MODULE_ORDER: readonly string[] = Object.keys(MODULE_CONTENT)

export function moduleContent(id: string): ModuleContent | undefined {
  return Object.hasOwn(MODULE_CONTENT, id) ? MODULE_CONTENT[id] : undefined
}

export function sortModules<T extends { id: string }>(modules: readonly T[]): T[] {
  const rank = (id: string) => {
    const index = MODULE_ORDER.indexOf(id)
    return index === -1 ? MODULE_ORDER.length : index
  }
  return [...modules].sort((a, b) => rank(a.id) - rank(b.id))
}
