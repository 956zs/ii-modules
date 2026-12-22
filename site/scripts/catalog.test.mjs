import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'
import vm from 'node:vm'
import { gzipSync } from 'node:zlib'
import { buildCatalog, projectCatalog, readPackageManifest } from './store-catalog.mjs'

function tarEntry(name, content, kind = '0') {
  const body = Buffer.from(content)
  const header = Buffer.alloc(512)
  header.write(name, 0)
  header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124)
  header.write(kind, 156)
  return Buffer.concat([header, body, Buffer.alloc((512 - (body.length % 512)) % 512)])
}

const pack = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]))

function manifest(overrides = {}) {
  return {
    id: 'sample',
    name: { en_US: 'Sample', zh_TW: '範例' },
    description: { en_US: 'Example.', zh_TW: '範例。' },
    version: '1.2.0',
    authors: ['Tester'],
    license: 'MIT',
    slots: ['bar'],
    capabilities: ['exec'],
    ...overrides,
  }
}

const entry = (overrides = {}) => ({
  id: 'sample',
  version: '1.2.0',
  url: 'https://github.com/example/repo/releases/download/x/sample-1.2.0.iimod',
  sha256: 'a'.repeat(64),
  size: 10,
  manifest: manifest(),
  ...overrides,
})

const store = {
  categories: { bar: { en_US: 'Bar', zh_TW: 'Bar' } },
  modules: {
    sample: {
      category: 'bar',
      icon: 'star',
      about: { en_US: 'Short.', zh_TW: '短。' },
      where: { en_US: 'Bar', zh_TW: 'Bar' },
      shots: ['sample-popup'],
      pill: 'sample-pill',
    },
  },
}
const sizes = { 'sample-popup': { en_US: [20, 10], zh_TW: [22, 10] }, 'sample-pill': { en_US: [5, 4], zh_TW: [6, 4] } }
const build = (entries, overrides = {}) =>
  buildCatalog({
    entries,
    store,
    sizes,
    accents: { dune: '#ffb782' },
    hashOf: async (...parts) => parts.join('-'),
    ...overrides,
  })

test('readPackageManifest finds the module manifest behind other entries', () => {
  const bytes = pack(
    tarEntry('sample/bar.qml', 'Item {}'.repeat(200)),
    tarEntry('sample/module.json', JSON.stringify(manifest())),
    tarEntry('integrity.json', '{}'),
  )
  assert.equal(readPackageManifest(bytes, 'sample').version, '1.2.0')
})

test('readPackageManifest names what is wrong with a package', () => {
  assert.throws(() => readPackageManifest(Buffer.from('abc'), 'sample'), /not a readable archive/)
  assert.throws(() => readPackageManifest(pack(tarEntry('other/module.json', '{}')), 'sample'), /no module\.json/)
  assert.throws(() => readPackageManifest(pack(tarEntry('sample/module.json', '{')), 'sample'), /not valid JSON/)
  assert.throws(() => readPackageManifest(pack(tarEntry('sample/module.json', '{}', '2')), 'sample'), /no module\.json/)
  assert.throws(() => readPackageManifest(pack(), 'sample'), /no module\.json/)
})

test('buildCatalog takes facts from the package and wording from the store', async () => {
  const catalog = await build([
    entry({
      manifest: manifest({
        patches: [{ file: 'a.qml' }, { file: 'a.qml' }, { file: 'b.qml' }],
        requires: { system: [{ bin: 'tool', hint: 'sudo pacman -S tool' }] },
        entries: { settings: 'settings.qml' },
      }),
    }),
  ])
  const [module] = catalog.modules
  assert.deepEqual(module.patches, ['a.qml', 'b.qml'])
  assert.deepEqual(module.requires, { modules: [], system: [{ bin: 'tool', hint: 'sudo pacman -S tool' }] })
  assert.equal(module.about.en_US, 'Short.')
  assert.equal(module.settings, true)
  assert.equal(module.docs.en_US, 'https://ii.n1cat.xyz/docs/en/modules/sample')
  assert.deepEqual(catalog.previews['sample-pill'].zh_TW, {
    width: 6,
    height: 4,
    files: { dune: { url: 'previews/zh_TW/dune/sample-pill.webp', sha256: 'zh_TW-dune-sample-pill' } },
  })
})

test('buildCatalog lists a module without store copy by its own description, last', async () => {
  const other = entry({ id: 'another', manifest: manifest({ id: 'another' }) })
  const catalog = await build([other, entry()])
  assert.deepEqual(catalog.modules.map(({ id }) => id), ['sample', 'another'])
  const [, listed] = catalog.modules
  assert.equal(listed.about.en_US, 'Example.')
  assert.deepEqual(listed.shots, [])
  assert.ok(!('category' in listed) && !('pill' in listed))
})

test('buildCatalog refuses a package that disagrees with its release, and a picture without a size', async () => {
  await assert.rejects(build([entry({ version: '1.3.0' })]), /package says 1\.2\.0, its release says 1\.3\.0/)
  await assert.rejects(build([entry()], { sizes: {} }), /has no size/)
})

test('one incomplete module does not stop the catalog', async () => {
  const warnings = []
  const english = { name: { en_US: 'Only English', zh_TW: '' }, description: { en_US: 'Text.' } }
  const untranslated = entry({ id: 'untranslated', manifest: manifest({ id: 'untranslated', ...english }) })
  const nameless = entry({ id: 'nameless', manifest: manifest({ id: 'nameless', name: {} }) })
  const stranger = entry({ id: 'stranger', manifest: null })
  const catalog = await build([untranslated, nameless, stranger, entry()], { warn: (line) => warnings.push(line) })
  assert.deepEqual(catalog.modules.map(({ id }) => id), ['sample', 'untranslated'])
  assert.deepEqual(catalog.modules[1].name, { en_US: 'Only English', zh_TW: 'Only English' })
  assert.equal(warnings.length, 3)
  assert.match(warnings[0], /^::warning::catalog\.json shows untranslated 1\.2\.0 in English: .*zh_TW/)
  assert.match(warnings[1], /leaves out nameless 1\.2\.0/)
  assert.match(warnings[2], /leaves out stranger/)
})

test('the real store content builds a catalog whose pictures all exist', async () => {
  const catalog = await projectCatalog([entry({ id: 'screentime', manifest: manifest({ id: 'screentime' }) })])
  assert.deepEqual(Object.keys(catalog.palettes), ['dune', 'tea', 'ice', 'tulip'])
  assert.deepEqual(Object.keys(catalog.previews), ['screentime-panel', 'screentime-pill', 'screentime-popup'])
  for (const { files } of Object.values(catalog.previews['screentime-pill'])) {
    for (const file of Object.values(files)) assert.match(file.sha256, /^[0-9a-f]{64}$/)
  }
})

async function loadReader() {
  const source = await readFile(new URL('../src/lib/catalog.ts', import.meta.url), 'utf8')
  const body = ts
    .transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } })
    .outputText.replaceAll('export ', '')
  const context = vm.createContext({ URL })
  vm.runInContext(`${body}; globalThis.reader = { parseCatalog, versionState, withReleasedFacts }`, context)
  return context.reader
}

test('the page reads the catalog this site builds', async () => {
  const { parseCatalog, versionState, withReleasedFacts } = await loadReader()
  const released = parseCatalog({ ...(await build([entry()])), added: 'later' })
  const catalog = { status: 'success', released }
  const module = { id: 'sample', sourceVersion: '1.2.0', tierB: true, patchedFiles: ['old.qml'], capabilities: [] }
  assert.equal(versionState(module, catalog).status, 'success')
  assert.equal(versionState({ ...module, sourceVersion: '1.3.0' }, catalog).status, 'waiting')
  assert.equal(versionState({ ...module, sourceVersion: '1.3.0' }, catalog).data.version, '1.2.0')
  const unreleased = versionState({ ...module, id: 'missing' }, catalog)
  assert.equal(unreleased.status, 'waiting')
  assert.equal(unreleased.data, undefined)
  assert.equal(versionState(module, { status: 'error' }).status, 'error')
  const shown = withReleasedFacts(module, catalog)
  assert.equal(shown.tierB, false)
  assert.equal(shown.patchedFiles.length, 0)
  assert.equal(withReleasedFacts(module, { status: 'loading' }), module)
})

test('the page refuses catalogs it does not know and entries it cannot trust', async () => {
  const { parseCatalog } = await loadReader()
  for (const value of [null, [], {}, { catalogVersion: 2, modules: [] }, { catalogVersion: 1, modules: {} }]) {
    assert.throws(() => parseCatalog(value), /unsupported schema/)
  }
  const [good] = (await build([entry()])).modules
  const bad = [
    { ...good, url: 'http://example.test/a.iimod' },
    { ...good, url: 'nonsense' },
    { ...good, version: '1.0.0-rc.1' },
    { ...good, sha256: 'abc' },
    { ...good, patches: [''] },
    null,
  ]
  assert.equal(parseCatalog({ catalogVersion: 1, modules: bad }).size, 0)
  assert.equal(parseCatalog({ catalogVersion: 1, modules: [...bad, good] }).size, 1)
})
