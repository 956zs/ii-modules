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

// The scripts of the stage, run against stand-ins for its objects.
async function runStage(root = {}) {
  const source = await read('MotionStage.qml')
  const part = pattern => {
    const found = pattern.exec(source)
    assert.ok(found, `${pattern} is in the stage`)
    return found[1]
  }
  Object.assign(root, {
    drawn: true, step: 0, stepsLeft: 36, playSteps: 36, pressed: false, played: 0, asked: 0,
    order: ['scroll'], motions: { scroll: { durationMs: 400 }, clickBounce: { durationMs: 400 } },
    steps: { scroll: () => root.played++, clickBounce: () => root.pressed = !root.pressed },
    Window: { window: { update: () => root.asked++ } },
  })
  root.inPanel = JSON.parse(part(/readonly property list<string> inPanel: (.*)/))
  const clock = { running: true, restart() { this.running = true } }
  const context = vm.createContext({ root, clock })
  const run = code => vm.runInContext(code, context)
  for (const name of ['advance', 'replay'])
    root[name] = run(`(${part(new RegExp(`\\n    (function ${name}\\(\\) {[\\s\\S]*?\\n    })`))})`)
  Object.defineProperty(root, 'resting', { get: run(`(() => ${part(/readonly property bool resting: (.*)/)})`) })
  const tick = part(/\n        onTriggered: (.*)/)
  return {
    root, clock,
    seen: run(`(() => ${part(/readonly property bool seen: ({[\s\S]*?\n    })/)})`),
    tick: () => { clock.running = false; run(tick) },
    frame: run(`(${part(/target: root\.Window\.window\s+enabled: !root\.drawn\s+(function onFrameSwapped\(\) {[\s\S]*?\n        })/)})`),
    hover: run(`(hovered => { ${part(/onHoveredChanged: (if [\s\S]*?\n        })/)} })`),
    change: run(`(() => { ${part(/\n    onMotionsChanged: (if [\s\S]*?\n    })/)} })`),
    appear: run(`(() => { ${part(/\n    onSeenChanged: (.*)/)} })`),
    choose: run(`(() => ${part(/\n    onOnlyChanged: ({[\s\S]*?\n    })/)})`),
  }
}

test('the stage plays only where the page is scrolled to it', async () => {
  const flick = { height: 700, contentY: 0 }
  const content = { y: 0, parent: flick }
  const page = { y: 60, parent: content }
  const { root, clock, seen, choose } = await runStage({ y: 10, height: 190, visible: true, parent: page })

  assert.equal(seen(), true)
  content.y = -259
  assert.equal(seen(), true, 'one pixel shows at the top')
  content.y = -260
  assert.equal(seen(), false, 'above the view')
  page.y = 200
  assert.equal(seen(), true, 'pushed back into view without a scroll')
  content.y = 489
  assert.equal(seen(), true, 'one pixel shows at the bottom')
  content.y = 490
  assert.equal(seen(), false, 'below the view')

  content.parent = null
  assert.equal(seen(), true, 'nothing to scroll')
  root.visible = false
  assert.equal(seen(), false)

  assert.match(await read('MotionStage.qml'), /id: clock\s+interval: 300\s+running: root\.seen\n/)
  for (const on of [false, true]) {
    root.seen = on
    clock.running = false
    choose()
    assert.equal(clock.running, on, 'another motion was chosen')
  }
})

test('the stage waits for a step to be drawn before it plays the next', async () => {
  const { root, clock, tick, frame } = await runStage({ seen: true })

  tick()
  assert.deepEqual([root.played, root.asked, clock.running], [1, 1, true])
  tick()
  assert.deepEqual([root.played, root.asked, clock.running], [1, 1, false], 'a window that draws nothing')
  frame()
  assert.equal(clock.running, true)
  tick()
  assert.equal(root.played, 2)

  tick()
  root.seen = false
  frame()
  assert.deepEqual([root.drawn, clock.running], [true, false], 'scrolled away in the meantime')
})

test('the stage rests after four rounds and plays again when there is something to see', async () => {
  const order = ['scroll', 'clickBounce', 'clickBounce', 'scroll', 'scroll', 'scroll', 'scroll', 'scroll', 'scroll']
  const { root, clock, tick, frame, hover, change, appear, choose } = await runStage({ seen: true })
  root.order = order
  const play = () => {
    let steps = 0
    for (; clock.running && steps < 100; steps++) { tick(); frame() }
    return steps
  }
  assert.equal(play(), 36)
  assert.deepEqual([root.resting, root.step, root.pressed], [true, 0, false])

  hover(false)
  assert.equal(clock.running, false, 'the pointer left')
  for (const [why, start] of Object.entries({ hover: () => hover(true), change, choose })) {
    clock.interval = 1650
    start()
    assert.equal(clock.running, true, why)
    assert.ok(clock.interval <= 300, `${why} does not wait out the last step`)
    assert.equal(play(), 36, why)
  }
  // A change in the middle of a round: play the round to its end.
  hover(true)
  tick(); frame(); tick(); frame()
  assert.equal(root.pressed, true)
  change()
  assert.equal(play(), 36 + 7)
  assert.deepEqual([root.step, root.pressed], [0, false])

  // Scrolled back into view: the clock starts by itself, with all its rounds.
  appear()
  assert.equal(root.stepsLeft, 36)
  root.stepsLeft = 0
  root.seen = false
  hover(true)
  assert.equal(clock.running, false, 'nothing plays out of view')
})

test('a motion inside the panel plays with the panel open, all others start with it closed', async () => {
  const { root, choose } = await runStage({ seen: true })
  for (const only of ['elementMove', 'elementMoveFast', 'clickBounce', 'elementResize', 'elementMoveEnter', 'scroll', '']) {
    root.only = only
    choose()
    assert.equal(root.panelOpen, ['elementMoveFast', 'elementResize', 'scroll'].includes(only), only)
  }
  // A binding on `only` still has its last value while onOnlyChanged runs.
  assert.doesNotMatch(await read('MotionStage.qml'), /property bool \w+: .*root\.only/)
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
