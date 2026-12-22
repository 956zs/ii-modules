// Builds catalog.json, the store data for the shell and this site. Facts about a module come from
// the manifest inside its released package; wording and pictures come from src/content.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { moduleFromManifest } from './module-catalog.mjs'

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PALETTES_DIR = path.resolve(SITE_DIR, '..', 'tools', 'previews', 'palettes')
const PALETTES = ['dune', 'tea', 'ice', 'tulip']
const SITE_URL = 'https://ii.n1cat.xyz'
const MAX_UNPACKED = 64 * 1024 * 1024
const BLOCK = 512

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function tarText(header, start, end) {
  const field = header.subarray(start, end)
  const stop = field.indexOf(0)
  return field.subarray(0, stop === -1 ? field.length : stop).toString('utf8')
}

/** The module.json inside a .iimod package (a gzipped tar with one `<id>/` folder). */
export function readPackageManifest(bytes, id) {
  const wanted = `${id}/module.json`
  let archive
  try {
    archive = gunzipSync(bytes, { maxOutputLength: MAX_UNPACKED })
  } catch (error) {
    throw new Error(`${id}: package is not a readable archive (${error.message})`)
  }
  for (let offset = 0; offset + BLOCK <= archive.length; ) {
    const header = archive.subarray(offset, offset + BLOCK)
    if (header.every((byte) => byte === 0)) break
    const size = Number.parseInt(tarText(header, 124, 136).trim() || '0', 8)
    if (!Number.isSafeInteger(size) || size < 0) throw new Error(`${id}: package has a bad entry size`)
    const start = offset + BLOCK
    const kind = String.fromCharCode(header[156])
    if ((kind === '0' || kind === '\0') && tarText(header, 0, 100) === wanted) {
      if (start + size > archive.length) throw new Error(`${id}: package is cut short`)
      try {
        return JSON.parse(archive.subarray(start, start + size).toString('utf8'))
      } catch (error) {
        throw new Error(`${id}: module.json in the package is not valid JSON (${error.message})`)
      }
    }
    offset = start + Math.ceil(size / BLOCK) * BLOCK
  }
  throw new Error(`${id}: package has no module.json`)
}

const inEveryLocale = (text) => (text?.en_US ? { ...text, zh_TW: text.zh_TW || text.en_US } : text)

/**
 * One release must not keep all others off the site. A module without a zh_TW name shows its
 * English one; one the store cannot show at all is left out. Both are reported.
 */
function presentable(entry, warn) {
  const read = (manifest) => ({
    ...entry,
    facts: moduleFromManifest(manifest, entry.id, `${entry.id} package`),
  })
  try {
    return [read(entry.manifest)]
  } catch (error) {
    const { name, description } = entry.manifest ?? {}
    try {
      const shown = read({ ...entry.manifest, name: inEveryLocale(name), description: inEveryLocale(description) })
      warn(`::warning::catalog.json shows ${entry.id} ${entry.version} in English: ${error.message}`)
      return [shown]
    } catch {
      warn(`::warning::catalog.json leaves out ${entry.id} ${entry.version}: ${error.message}`)
      return []
    }
  }
}

const nonEmpty = (record) => Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined))

/**
 * @param entries  released modules: { id, version, url, sha256, size, manifest }
 * @param store    src/content/store.json
 * @param sizes    src/content/previews.json
 * @param accents  palette name -> primary colour
 * @param hashOf   (locale, palette, picture) -> sha256 of the file
 * @param warn     told about modules that are left out
 */
export async function buildCatalog({ entries, store, sizes, accents, hashOf, warn = console.warn }) {
  const order = Object.keys(store.modules)
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length)
  const pictures = new Set()
  const modules = entries
    .flatMap((entry) => presentable(entry, warn))
    .sort((a, b) => rank(a.id) - rank(b.id) || (a.id < b.id ? -1 : 1))
    .map(({ id, version, url, sha256: digest, size, manifest, facts }) => {
      if (facts.sourceVersion !== version) {
        throw new Error(`${id}: package says ${facts.sourceVersion}, its release says ${version}`)
      }
      const copy = Object.hasOwn(store.modules, id) ? store.modules[id] : null
      for (const name of [...(copy?.shots ?? []), ...(copy?.pill ? [copy.pill] : [])]) pictures.add(name)
      return nonEmpty({
        id,
        name: facts.name,
        about: copy?.about ?? facts.description,
        where: copy?.where,
        category: copy?.category,
        icon: copy?.icon,
        version,
        url,
        sha256: digest,
        size,
        authors: facts.authors,
        license: facts.license,
        slots: manifest.slots,
        settings: typeof manifest.entries?.settings === 'string',
        capabilities: facts.capabilities,
        requires: {
          modules: facts.requires.modules ?? [],
          system: facts.requires.system ?? [],
        },
        patches: facts.patchedFiles,
        repo: facts.repo,
        docs: Object.fromEntries(Object.entries(facts.docs).map(([locale, href]) => [locale, `${SITE_URL}${href}`])),
        shots: copy?.shots ?? [],
        pill: copy?.pill,
      })
    })

  const previews = {}
  for (const name of [...pictures].sort()) {
    if (!Object.hasOwn(sizes, name)) throw new Error(`picture ${name} has no size in previews.json`)
    previews[name] = {}
    for (const [locale, [width, height]] of Object.entries(sizes[name])) {
      const files = {}
      for (const palette of Object.keys(accents)) {
        files[palette] = {
          url: `previews/${locale}/${palette}/${name}.webp`,
          sha256: await hashOf(locale, palette, name),
        }
      }
      previews[name][locale] = { width, height, files }
    }
  }
  return {
    catalogVersion: 1,
    index: 'index.json',
    categories: store.categories,
    palettes: accents,
    modules,
    previews,
  }
}

const json = async (file) => JSON.parse(await readFile(file, 'utf8'))

/** Loads the site's own content and builds the catalog for a set of released packages. */
export async function projectCatalog(entries, { siteDir = SITE_DIR, palettesDir = PALETTES_DIR } = {}) {
  const [store, sizes] = await Promise.all([
    json(path.join(siteDir, 'src', 'content', 'store.json')),
    json(path.join(siteDir, 'src', 'content', 'previews.json')),
  ])
  const accents = Object.fromEntries(
    await Promise.all(
      PALETTES.map(async (name) => {
        const palette = await json(path.join(palettesDir, `${name}.json`))
        if (!/^#[0-9a-f]{6}$/i.test(palette.primary)) throw new Error(`palette ${name} has no primary colour`)
        return [name, palette.primary.toLowerCase()]
      }),
    ),
  )
  return buildCatalog({
    entries,
    store,
    sizes,
    accents,
    hashOf: async (locale, palette, name) =>
      sha256(await readFile(path.join(siteDir, 'public', 'previews', locale, palette, `${name}.webp`))),
  })
}
