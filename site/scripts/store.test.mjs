import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'
import vm from 'node:vm'
import { loadModuleCatalog } from './module-catalog.mjs'

const site = new URL('../', import.meta.url)
const previews = JSON.parse(await readFile(new URL('src/content/previews.json', site), 'utf8'))

async function load(path, names, globals = {}) {
  const source = await readFile(new URL(path, site), 'utf8')
  const body = ts
    .transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
    })
    .outputText.replace(/^import .*$/gm, '')
    .replaceAll('export ', '')
  const context = vm.createContext({ ...globals })
  vm.runInContext(`${body}; globalThis.loaded = { ${names.join(', ')} }`, context)
  return context.loaded
}

const store = JSON.parse(await readFile(new URL('src/content/store.json', site), 'utf8'))

const loadContent = () =>
  load('src/content/modules.ts', ['MODULE_CONTENT', 'CATEGORIES', 'moduleContent', 'sortModules'], { previews, store })

test('module links round-trip and reject anything that is not a module id', async () => {
  const { moduleHref, moduleAnchor, moduleIdFromHash } = await load('src/lib/module-route.ts', [
    'moduleHref',
    'moduleAnchor',
    'moduleIdFromHash',
  ])
  assert.equal(moduleHref('battery_trend'), '#m/battery_trend')
  assert.equal(moduleAnchor('battery_trend'), 'm/battery_trend')
  assert.equal(moduleIdFromHash(moduleHref('battery_trend')), 'battery_trend')
  for (const hash of ['', '#', '#m/', '#modules', '#m/Bad', '#m/a b', '#m/../x', '#m/<b>', '#x/battery_trend']) {
    assert.equal(moduleIdFromHash(hash), null, hash)
  }
})

test('sortModules follows the store order and keeps unlisted modules last', async () => {
  const { sortModules } = await loadContent()
  const ids = (list) => Array.from(sortModules(list.map((id) => ({ id }))), (entry) => entry.id)
  assert.deepEqual(ids(['zeta', 'idle_modes', 'alpha', 'network_traffic']), [
    'network_traffic',
    'idle_modes',
    'zeta',
    'alpha',
  ])
  assert.deepEqual(ids([]), [])
})

test('moduleContent ignores names inherited from Object', async () => {
  const { moduleContent } = await loadContent()
  assert.equal(moduleContent('constructor'), undefined)
  assert.equal(moduleContent('missing'), undefined)
})

test('store copy covers exactly the first-party modules, in every language', async () => {
  const { MODULE_CONTENT, CATEGORIES } = await loadContent()
  const catalog = await loadModuleCatalog()
  assert.deepEqual(Object.keys(MODULE_CONTENT).sort(), Array.from(catalog, (module) => module.id).sort())
  for (const [id, content] of Object.entries(MODULE_CONTENT)) {
    assert.ok(CATEGORIES.includes(content.category), id)
    assert.match(content.icon, /^[a-z0-9_]+$/, id)
    for (const field of ['about', 'where']) {
      for (const locale of ['zh_TW', 'zh_CN', 'en_US']) assert.ok(content[field][locale].trim(), `${id}.${field}.${locale}`)
    }
  }
})

test('every preview exists in each language and wallpaper', async () => {
  const { MODULE_CONTENT } = await loadContent()
  const used = Object.values(MODULE_CONTENT).flatMap(({ shots, pill }) => [...shots, ...(pill ? [pill] : [])])
  for (const name of used) assert.ok(Object.hasOwn(previews, name), name)
  const files = Object.entries(previews).flatMap(([name, sizes]) =>
    Object.keys(sizes).flatMap((locale) =>
      ['dune', 'tea', 'ice', 'tulip'].map((palette) => `public/previews/${locale}/${palette}/${name}.webp`),
    ),
  )
  await Promise.all(files.map((file) => access(new URL(file, site))))
})
