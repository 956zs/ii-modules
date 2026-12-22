import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const moduleRoot = new URL('../', import.meta.url)

async function read(name) {
  return readFile(new URL(name, moduleRoot), 'utf8')
}

test('every choice is saved at once, checked first, and can be undone', async () => {
  const source = await read('settings.qml')
  const save = source.slice(source.indexOf('function save('), source.indexOf('function undo('))
  const undo = source.slice(source.indexOf('function undo('), source.indexOf('function change('))

  assert.match(source, /ConfigLoader\s*{[\s\S]*?writable:\s*true/)
  assert.ok(save.indexOf('MotionMath.validateDocument(next).ok') < save.indexOf('cfg.commit(serialized)'))
  assert.match(save, /root\.past = root\.past\.concat\(\[before\]\)/)
  assert.match(undo, /if \(root\.past\.length === 0\) return/)
  assert.match(undo, /cfg\.commit\(before\)/)
  assert.doesNotMatch(source, /Translation\.tr\("(?:Apply|Revert)"\)/)
})

test('a file changed by something else is read again, the own write is not', async () => {
  const source = await read('settings.qml')

  assert.match(source, /onDocumentJsonChanged: if \(ready && documentJson !== root\.savedJson\) root\.load\(documentJson\)/)
  const save = source.slice(source.indexOf('function save('), source.indexOf('function undo('))
  assert.ok(save.indexOf('root.savedJson = serialized') < save.indexOf('cfg.commit(serialized)'))
})

test('dragging only previews; the value is saved on release', async () => {
  const [settings, editor] = await Promise.all([read('settings.qml'), read('BezierEditor.qml')])

  assert.match(settings, /onCurveEdited: curve => root\.draft = /)
  assert.match(settings, /onCurveSettled: curve => root\.save\(/)
  assert.match(settings, /onPressedChanged: if \(!pressed\) root\.save\(root\.draft\)/)
  assert.match(editor, /onActiveTranslationChanged: if \(active\) root\.curveEdited\(/)
  assert.match(editor, /root\.dragging = false\s+root\.curveSettled\(/)
})

test('every motion on offer has a name, a symbol and a part on the stage', async () => {
  const [math, stage, sources] = await Promise.all([read('MotionMath.js'), read('MotionStage.qml'), read('i18n.sources.json')])
  const context = vm.createContext({})
  vm.runInContext(`${math}\nglobalThis.shown = shownMotions()`, context)
  const shown = JSON.parse(JSON.stringify(context.shown))

  assert.equal(shown.length, 7)
  assert.ok(!shown.some(motion => motion.id === 'elementMoveExit'))
  assert.ok(shown.every(motion => motion.symbol !== ''))
  assert.deepEqual(JSON.parse(sources).declarations.map(one => one.sources), [shown.map(motion => motion.label).sort()])
  for (const { id } of shown) assert.match(stage, new RegExp(`${id}: \\(\\) => `), id)
})

test('the stage rests while nobody sees it', async () => {
  assert.match(await read('MotionStage.qml'), /Timer\s*{\s*id: clock[\s\S]*?running: root\.visible/)
})

test('the curve can be changed by pointer, keyboard and numbers', async () => {
  const source = await read('BezierEditor.qml')

  assert.match(source, /onAvailableChanged:[\s\S]*requestPaint\(\)/)
  assert.match(source, /DragHandler\s*{/)
  assert.match(source, /Keys\.onPressed/)
  assert.match(source, /Accessible\.name: Translation\.tr\("Curve as numbers"\)/)
  assert.match(source, /MotionMath\.parseCurve\(text\)/)
  // A new model on every move would destroy the handle under the pointer.
  assert.match(source, /model: root\.pointModel\(\)\.length/)
})

test('colours come from the theme', async () => {
  for (const name of (await readdir(moduleRoot)).filter(name => name.endsWith('.qml')))
    assert.doesNotMatch(await read(name), /(?:[cC]olor|colBackground\w*):\s*"(?:#|black|white)/, name)
})
