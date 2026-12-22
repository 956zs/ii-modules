// The Modules page in Settings: what it decides, what it says, and what it
// must not do. Rendering is checked by hand in an isolated shell.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const assets = new URL('../assets/', import.meta.url)
const read = name => readFile(new URL(name, assets), 'utf8')
const storeFiles = (await readdir(new URL('store/', assets))).sort()
const sources = Object.fromEntries(await Promise.all(
  ['ModulesConfig.qml', ...storeFiles.map(name => `store/${name}`)].map(async name => [name, await read(name)]),
))
const qml = Object.entries(sources).filter(([name]) => name.endsWith('.qml'))

// QML's JavaScript engine has none of these; calls to them only fail at run time.
const ABSENT = 'for (const name of ["flatMap", "flat", "at", "findLast", "findLastIndex", "toSorted"]) delete Array.prototype[name];'
  + 'for (const name of ["replaceAll", "at", "matchAll"]) delete String.prototype[name];'
  + 'delete Object.fromEntries;'

function load(name, exports) {
  const context = vm.createContext({})
  vm.runInContext(ABSENT, context)
  const body = sources[name].replace(/^\.pragma library$/m, '')
  vm.runInContext(`${body}\nglobalThis.api = { ${exports} }`, context)
  // Results cross back as plain values of this realm.
  return Object.fromEntries(Object.entries(context.api).map(([key, value]) =>
    [key, typeof value === 'function' ? (...args) => plain(value(...args)) : plain(value)]))
}
const plain = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value))

const logic = load('store/logic.js', 'matches, localized, isFlippable, onBar, isNewer, newPatches, dependents, '
  + 'parsePageMap, pageOf, setPageEntry, pagesInUse, parseOrderList, orderedBarIds, reorderPage, shifted, dropIndex')
const strings = load('store/strings.js', 'zh_TW, zh_CN, lookup, fill')

test('search matches any text, ignores case and surrounding space', () => {
  assert.equal(logic.matches('網路', ['network_traffic', '網路流量']), true)
  assert.equal(logic.matches('  NETWORK_ ', ['network_traffic']), true)
  assert.equal(logic.matches('battery', ['network_traffic', '網路流量']), false)
  assert.equal(logic.matches('', []), true)
  assert.equal(logic.matches(null, ['x']), true)
  assert.equal(logic.matches('x', null), false)
  assert.equal(logic.matches('x', [null, 4]), false)
})

test('text falls back to a sibling language, then English, then the fallback', () => {
  const name = { en_US: 'Traffic', zh_TW: '流量' }
  assert.equal(logic.localized(name, 'zh_TW'), '流量')
  assert.equal(logic.localized(name, 'zh_CN'), '流量')
  assert.equal(logic.localized(name, 'ja_JP'), 'Traffic')
  assert.equal(logic.localized({ zh_TW: '流量' }, 'ja_JP', 'id'), 'id')
  assert.equal(logic.localized(null, 'zh_TW', 'id'), 'id')
  assert.equal(logic.localized('junk', undefined), '')
})

test('only enabled and disabled modules can be switched', () => {
  assert.equal(logic.isFlippable({ state: 'enabled' }), true)
  assert.equal(logic.isFlippable({ state: 'disabled' }), true)
  assert.equal(logic.isFlippable({ state: 'incompatible' }), false)
  assert.equal(logic.isFlippable(null), false)
  assert.equal(logic.onBar({ slots: ['window', 'bar'] }), true)
  assert.equal(logic.onBar({ slots: 'bar' }), false)
  assert.equal(logic.onBar(null), false)
})

test('an update is only offered for a newer version', () => {
  const newer = [['1.2.0', '1.1.9'], ['1.10.0', '1.9.0'], ['2.0.0', '1.99.99'], ['1.0.0', '1.0.0-rc.1'],
    ['1.0.0-rc.2', '1.0.0-rc.1'], ['1.0.0-rc.10', '1.0.0-rc.9'], ['1.0.0-beta', '1.0.0-1'], ['1.0.0-rc.1', '1.0.0-rc']]
  for (const [offered, installed] of newer) {
    assert.equal(logic.isNewer(offered, installed), true, `${offered} > ${installed}`)
    assert.equal(logic.isNewer(installed, offered), false, `${installed} < ${offered}`)
  }
  assert.equal(logic.isNewer('1.0.0', '1.0.0'), false)
  assert.equal(logic.isNewer('1.0.0+b', '1.0.0+a'), false)
  for (const junk of [undefined, null, '', '1.0', 'latest'])
    assert.equal(logic.isNewer(junk, '1.0.0') || logic.isNewer('1.0.0', junk), false)
})

test('consent is asked for system files nobody agreed to yet', () => {
  const entry = { id: 'clock', patches: ['b.qml', 'a.qml'], along: [] }
  assert.deepEqual(logic.newPatches(entry, []), ['a.qml', 'b.qml'])
  // Agreed to by this module's own install, so an update does not ask again.
  assert.deepEqual(logic.newPatches(entry, [{ id: 'clock', patches: ['a.qml', 'b.qml'] }]), [])
  assert.deepEqual(logic.newPatches(entry, [{ id: 'clock', patches: ['a.qml'] }]), ['b.qml'])
  // Another module's consent does not cover this one.
  assert.deepEqual(logic.newPatches(entry, [{ id: 'other', patches: ['a.qml', 'b.qml'] }]), ['a.qml', 'b.qml'])
  // An index from an older iimod has no list.
  assert.deepEqual(logic.newPatches(entry, [{ id: 'clock' }]), ['a.qml', 'b.qml'])
  const pair = { id: 'child', patches: [], along: [{ id: 'base', patches: ['c.qml'] }, { id: 'none' }] }
  assert.deepEqual(logic.newPatches(pair, []), ['c.qml'])
  // Nor for one that comes along; only its own earlier version does.
  assert.deepEqual(logic.newPatches(pair, [{ id: 'other', patches: ['c.qml'] }]), ['c.qml'])
  assert.deepEqual(logic.newPatches(pair, [{ id: 'base', patches: ['c.qml'] }]), [])
  assert.deepEqual(logic.newPatches(null, null), [])
})

test('removal names every module that would stop working', () => {
  const modules = [{ id: 'base' }, { id: 'middle', needs: ['base'] }, { id: 'leaf', needs: ['middle'] },
    { id: 'loop', needs: ['leaf', 'loop'] }, { id: 'free', needs: [] }]
  assert.deepEqual(logic.dependents(modules, 'base'), ['middle', 'leaf', 'loop'])
  assert.deepEqual(logic.dependents(modules, 'free'), [])
  assert.deepEqual(logic.dependents([{ id: 'a', needs: ['b'] }, { id: 'b', needs: ['a'] }], 'a'), ['b'])
  assert.deepEqual(logic.dependents(null, 'a'), [])
})

test('bar page map stores non-main pages only and survives junk', () => {
  assert.deepEqual(logic.parsePageMap(''), {})
  assert.deepEqual(logic.parsePageMap('not json'), {})
  assert.deepEqual(logic.parsePageMap('[1]'), {})
  assert.equal(logic.pageOf('{"a":2}', 'a'), 2)
  for (const junk of ['{"a":-1}', '{"a":1.5}', '{"a":"x"}', '{}', null])
    assert.equal(logic.pageOf(junk, 'a'), 0)
  assert.equal(logic.setPageEntry('{}', 'a', 2), '{"a":2}')
  assert.equal(logic.setPageEntry('{"a":2,"b":1}', 'a', 0), '{"b":1}')
  assert.equal(logic.setPageEntry('{"b":1}', '', 3), '{"b":1}')
  assert.deepEqual(logic.pagesInUse('{"a":2,"b":1,"gone":7}', ['a', 'b', 'c']), [0, 1, 2])
  assert.deepEqual(logic.pagesInUse('{}', null), [])
})

test('bar order lists stored ids first and survives junk', () => {
  assert.deepEqual(logic.orderedBarIds('["c","a","gone","c"]', ['a', 'b', 'c']), ['c', 'a', 'b'])
  assert.deepEqual(logic.orderedBarIds('junk', ['a', 'b']), ['a', 'b'])
  assert.deepEqual(logic.orderedBarIds('["a"]', null), [])
  assert.deepEqual(logic.parseOrderList('{"a":1}'), [])
  assert.deepEqual(logic.parseOrderList('["a",4,"a","b"]'), ['a', 'b'])
})

test('arranging one page leaves the other pages and disabled modules alone', () => {
  // a and c share a page; b is on another one; d is disabled.
  assert.deepEqual(JSON.parse(logic.reorderPage('["a","b","c","d"]', ['a', 'b', 'c'], ['c', 'a'])), ['c', 'b', 'a', 'd'])
  assert.deepEqual(JSON.parse(logic.reorderPage('[]', ['a', 'b'], ['b', 'a', 'unknown'])), ['b', 'a'])
  assert.deepEqual(JSON.parse(logic.reorderPage('junk', ['a', 'b'], null)), ['a', 'b'])
  assert.deepEqual(logic.shifted(['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c'])
  assert.deepEqual(logic.shifted(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c'])
  assert.deepEqual(logic.shifted(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c'])
  assert.deepEqual(logic.shifted(['a'], 'x', 1), ['a'])
  assert.deepEqual(logic.shifted(null, 'x', 1), [])
})

test('a dragged module lands after those whose middle it has passed', () => {
  // Right to left: the first module is the rightmost one.
  assert.equal(logic.dropIndex(950, [900, 700, 500], true), 0)
  assert.equal(logic.dropIndex(600, [900, 700, 500], true), 2)
  assert.equal(logic.dropIndex(10, [900, 700, 500], true), 3)
  assert.equal(logic.dropIndex(600, [500, 700, 900], false), 1)
  assert.equal(logic.dropIndex(600, null, false), 0)
})

test('the page uses nothing QML does not have', () => {
  const absent = /\.(flatMap|flat|at|findLast|findLastIndex|toSorted|replaceAll|matchAll|fromEntries)\(|structuredClone|\bIntl\./
  for (const [name, source] of Object.entries(sources))
    assert.doesNotMatch(source.replace(/\/\/.*$/gm, ''), absent, name)
})

// The literals inside every tr(…) and the first argument of every say(…).
function wording() {
  const found = new Set()
  for (const [, source] of qml) {
    for (const call of source.matchAll(/\b(?:tr|say)\(/g)) {
      let depth = 1, end = call.index + call[0].length, quoted = false
      const start = end
      for (; depth > 0; end++) {
        const c = source[end]
        if (c === '"' && source[end - 1] !== '\\') quoted = !quoted
        else if (!quoted && '([{'.includes(c)) depth++
        else if (!quoted && ')]}'.includes(c)) depth--
        else if (!quoted && depth === 1 && c === ',') break
      }
      const argument = source.slice(start, end)
        .replace(/(===|!==)\s*"[^"]*"/g, '').replace(/includes\("[^"]*"\)/g, '')
      for (const literal of argument.matchAll(/"([^"]+)"/g)) found.add(literal[1])
    }
  }
  const rights = sources['store/ModuleDetail.qml'].match(/const rights = \{(.*)\};/)
  assert.ok(rights, 'the rights a module can ask for must stay in one table')
  for (const literal of rights[1].matchAll(/: "([^"]+)"/g)) found.add(literal[1])
  return found
}

test('every sentence of the page exists in both Chinese variants, and none is left over', () => {
  const used = wording()
  assert.ok(used.size > 60, `found only ${used.size} strings`)
  for (const [name, dict] of [['zh_TW', strings.zh_TW], ['zh_CN', strings.zh_CN]]) {
    assert.deepEqual([...used].filter(text => !dict[text]), [], `missing in ${name}`)
    assert.deepEqual(Object.keys(dict).filter(text => !used.has(text)), [], `unused in ${name}`)
    for (const [text, translated] of Object.entries(dict))
      assert.equal(translated.includes('%1'), text.includes('%1'), `${name}: ${text}`)
  }
})

test('names get the space Chinese text wants next to Latin', () => {
  assert.equal(strings.fill('安裝%1？', 'Bar 時鐘'), '安裝 Bar 時鐘？')
  assert.equal(strings.fill('安裝%1？', '網路流量'), '安裝網路流量？')
  assert.equal(strings.fill('已更新%1', 'osu! 遊玩指標'), '已更新 osu! 遊玩指標')
  assert.equal(strings.fill('%1已關閉', 'iimod'), 'iimod 已關閉')
  assert.equal(strings.fill('Install %1?', 'Bar Clock'), 'Install Bar Clock?')
  assert.equal(strings.fill('第 %1 頁', 2), '第 2 頁')
  assert.equal(strings.fill('no placeholder', 'x'), 'no placeholder')
  // A name is text, not a pattern.
  assert.equal(strings.fill('安裝%1？', '$& %1'), '安裝$& %1？')
  assert.equal(strings.lookup('en_US', 'Install'), null)
  assert.equal(strings.lookup('zh_HK', 'Install'), strings.zh_TW.Install)
  assert.equal(strings.lookup(undefined, 'Install'), null)
})

test('every store file is part of the host bundle', async () => {
  const host = await readFile(new URL('../src/hoststate.rs', import.meta.url), 'utf8')
  const listed = host.match(/store_assets!\[([\s\S]*?)\]/)
  assert.ok(listed)
  assert.deepEqual([...listed[1].matchAll(/"([^"]+)"/g)].map(match => match[1]).sort(), storeFiles)
  for (const [name, source] of Object.entries(sources))
    assert.match(source, /installed and owned by iimod\. DO NOT EDIT/, name)
})

test('operations go through iimod as separate arguments and outlive the window', () => {
  const model = sources['store/StoreModel.qml']
  assert.match(model, /command: \["setsid", "--fork", "--wait", "sh", "-c",/)
  assert.match(model, /exec "\$bin" --json --wait "\$@"/)
  assert.match(model, /"iimod", root\.program\]\.concat\(run\.args\)/)
  assert.match(model, /"--sha256", entry\.sha256/)
  assert.match(model, /Quickshell\.watchFiles = false/)
  const starters = qml.filter(([, source]) => /\bProcess \{|execDetached/.test(source)).map(([name]) => name)
  assert.deepEqual(starters, ['store/StoreModel.qml'])
})

test('the page agrees to the files it showed, never to all of them', () => {
  const model = sources['store/StoreModel.qml']
  assert.doesNotMatch(model, /"--allow-patches"/)
  assert.match(model, /"--allow-patches-to", agreed\.join\(","\)/)
  // Installs and updates all go through the one function that asks.
  for (const command of ['install', 'update'])
    assert.doesNotMatch(model, new RegExp(`start\\([^\\n]*\\["${command}"`))
})

test('removals name every module and an undo only takes what was added', () => {
  const model = sources['store/StoreModel.qml']
  assert.doesNotMatch(model, /--cascade/)
  assert.match(model, /const added = Array\.from\(data\?\.added \?\? \[\]\)\.reverse\(\)/)
  assert.match(model, /root\.uninstall\(added, /)
})

test('nothing runs before the index has named the program', () => {
  const model = sources['store/StoreModel.qml']
  const completed = model.slice(model.indexOf('Component.onCompleted'))
  assert.doesNotMatch(completed, /refresh|verify|spawn/)
  assert.equal(model.match(/root\.begin\(\)/g).length, 2, 'loaded and not loaded')
})

test('a module’s settings load on demand and never mix two versions', () => {
  const panel = sources['store/InstalledPanel.qml']
  assert.match(panel, /active: !!root\.module\?\.settings && !root\.outdated/)
  assert.match(panel, /Quickshell\.shellPath\(`mod\/\$\{root\.moduleId\}\/\$\{root\.module\.settings\}`\)/)
  assert.match(panel, /onLoaded: root\.store\.noteSettings\(root\.moduleId\)/)
  assert.match(panel, /root\.store\.reopenWindow\(\)/)
})

test('only web addresses are opened', () => {
  const opened = qml.filter(([, source]) => source.includes('openUrlExternally'))
  assert.deepEqual(opened.map(([name]) => name), ['store/ModuleDetail.qml'])
  assert.match(opened[0][1], /visible: \/\^https:\\\/\\\/\/\.test\(address\)/)
})
