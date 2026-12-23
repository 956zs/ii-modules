import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const bridge = read('AppletMenuBridge.qml')
const bluetoothEntry = read('AppletMenuEntry.qml')
const bluetoothMenu = read('AppletMenu.qml')
const wifiMenu = read('WifiAppletMenu.qml')

// The text from the first "{" after `start` up to the brace that closes it.
function block(source, start) {
  const from = source.indexOf(start)
  assert.notEqual(from, -1, `missing: ${start}`)
  const open = source.indexOf('{', from)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return source.slice(open, i + 1)
  }
  throw new Error(`unclosed: ${start}`)
}

function expression(source, pattern) {
  const match = source.match(pattern)
  assert.ok(match, `missing: ${pattern}`)
  return match[1]
}

const run = (body, scope) => new Function(...Object.keys(scope), body)(...Object.values(scope))
const evaluate = (code, scope) => run(`return (${code})`, scope)
const func = (source, name, args, scope = {}) =>
  evaluate(`function ${name}(${args}) ${block(source, `function ${name}(`)}`, scope)

const tr = (text) => {
  const value = new String(text)
  value.arg = (part) => text.replace('%1', part)
  return value
}
const entry = (text) => ({ text, isSeparator: false })

const bluetoothLabel = func(bluetoothMenu, 'normalLabel', 'text')
const displayLabel = (text) => String(func(bluetoothEntry, 'displayLabel', 'text', {
  normalLabel: func(bluetoothEntry, 'normalLabel', 'text'),
  Translation: { tr },
})(text))
const group = (labels) => run(block(bluetoothMenu, 'readonly property var grouped:'), {
  root: { normalLabel: bluetoothLabel },
  menuOpener: { children: { values: labels.map(entry) } },
})
const texts = (entries) => entries.map((item) => item.text)

test('Wi-Fi names keep their underscores', () => {
  const normalizedLabel = func(wifiMenu, 'normalizedLabel', 'text')

  assert.equal(normalizedLabel('ap_one'), 'ap_one')
  assert.equal(normalizedLabel('ap__two'), 'ap__two')
  assert.equal(normalizedLabel('a_'), 'a_')
  assert.equal(normalizedLabel('Edit Connections...'), 'Edit Connections…')
  assert.equal(normalizedLabel(''), '')
  assert.equal(normalizedLabel(null), '')
  assert.equal(normalizedLabel(undefined), '')
})

test('the Discoverable toggle stays and reads as on during the countdown', () => {
  const checked = expression(bluetoothEntry,
    /readonly property bool toggleChecked:\s*([\s\S]*?)\n\n/)

  for (const [label, on] of [
    ['Make Discoverable', false],
    ['Discoverable… 59s', true],
    ['Discoverable…', true],
    ['Make Undiscoverable', true],
  ]) {
    const grouped = group(['Turn Bluetooth Off', label])
    assert.equal(grouped.discoverable?.text, label)
    assert.deepEqual(grouped.more, [])
    assert.equal(evaluate(checked, { normalizedLabel: label }), on, label)
  }
})

test('every reconnect entry is listed and names its device', () => {
  const devices = ['Dev A', 'Dev B', 'Dev C', 'Dev D']
    .map((name) => `Audio and input profiles on ${name}`)
  const quickActions = (labels) => texts(run(
    block(bluetoothMenu, 'readonly property var quickActions:'), { grouped: group(labels) }))

  assert.deepEqual(quickActions(['Send Files to Device…', 'Reconnect to…', ...devices]),
    ['Send Files to Device…', 'Reconnect to…', ...devices])
  assert.deepEqual(quickActions(['Reconnect to…']), ['Reconnect to…'])
  assert.deepEqual(quickActions([]), [])
  assert.deepEqual(devices.map(displayLabel), devices)
})

test('the More page follows the applet while it is open', () => {
  const panel = { moreEntries: ['Plugins', 'Help'], semanticReady: true }
  const page = evaluate(block(bluetoothMenu, 'morePageComponent.createObject(null,'), {
    panel,
    Qt: { binding: (get) => ({ get }) },
  })
  assert.deepEqual(page.entries.get(), ['Plugins', 'Help'])
  assert.equal(page.fallbackMode.get(), false)

  panel.moreEntries = ['Plugins']
  panel.semanticReady = false
  assert.deepEqual(page.entries.get(), ['Plugins'])
  assert.equal(page.fallbackMode.get(), true)
})

test('a Bluetooth submenu page closes when its menu item goes away or gets another device', () => {
  const page = block(bluetoothMenu, 'component SubMenuPage:')
  const entryText = expression(page, /readonly property string entryText: (.*)\n/)
  const handler = expression(page, /onEntryTextChanged: (.*)\n/)
  const pops = (before, after, onTop = true) => {
    const subPage = {}
    let count = 0
    if (evaluate(entryText, { handle: before }) !== evaluate(entryText, { handle: after }))
      run(handler, { subPage, stackView: { currentItem: onTop ? subPage : {}, pop: () => count++ } })
    return count
  }
  const devA = entry('Audio Profiles for Dev A')

  assert.equal(pops(devA, entry('Audio Profiles for Dev B')), 1)
  assert.equal(pops(devA, null), 1)
  assert.equal(pops(devA, entry('Audio Profiles for Dev A')), 0)
  assert.equal(pops(devA, null, false), 0)
})

test('an open Wi-Fi submenu goes on with its successor after a menu rebuild', () => {
  const menuPage = block(wifiMenu, 'component MenuPage:')
  const handler = expression(menuPage, /onHandleChanged: (.*)\n/)
  const triggered = expression(block(menuPage, 'Timer {'), /onTriggered: (.*)\n/)
  const reattach = (entries, onTop = true) => {
    const page = { pageTitle: 'VPN Connections', handle: null }
    let pops = 0
    page.reattach = func(menuPage, 'reattach', '', {
      page,
      root: { displayLabel: (item) => item.text },
      stackView: { get: () => ({ entries }), currentItem: onTop ? page : {}, pop: () => pops++ },
    })
    let starts = 0
    run(handler, { isSubmenu: true, handle: page.handle, reattachTimer: { restart: () => starts++ } })
    assert.equal(starts, 1)
    run(triggered, { page })
    return { handle: page.handle, pops }
  }
  const vpn = { text: 'VPN Connections', hasChildren: true }

  assert.deepEqual(reattach([{ text: 'VPN Connections', hasChildren: false }, vpn]),
    { handle: vpn, pops: 0 })
  assert.deepEqual(reattach([{ text: 'Wi-Fi', hasChildren: false }]), { handle: null, pops: 1 })
  assert.deepEqual(reattach([], false), { handle: null, pops: 0 })

  const reattachTimer = { restart: () => assert.fail('nothing to look up') }
  run(handler, { isSubmenu: false, handle: null, reattachTimer })
  run(handler, { isSubmenu: true, handle: vpn, reattachTimer })
})

test('a menu has its final height before it is shown', () => {
  for (const [name, source] of [['Bluetooth', bluetoothMenu], ['Wi-Fi', wifiMenu]]) {
    const heights = []
    const root = {
      layoutReady: true,
      targetPanelHeight: 200,
      settledPanelHeight: 120,
      set visible(shown) { if (shown) heights.push(this.settledPanelHeight) },
      menuOpened() {},
    }
    const layout = () => { root.targetPanelHeight = 480 }
    let running = true
    func(source, 'open', '', {
      root,
      stackView: { currentItem: { ensurePolished: layout, settle: layout } },
      settleTimer: { stop: () => { running = false }, restart: () => { running = true } },
      Qt: { callLater() {} },
      menuOpened() {},
    })()
    assert.deepEqual(heights, [480], name)
    assert.equal(running, false, name)
  }
})

test('a menu is unloaded only while nobody uses it', () => {
  const timer = block(bridge, '    Timer {')
  const running = expression(timer, /running: (.*)\n/)
  const waits = (loadedMenu, containsMouse, focusWindow) =>
    evaluate(running, { root: { loadedMenu, containsMouse, focusWindow } })

  assert.equal(waits({}, false, null), true)
  assert.equal(waits({}, true, null), false)
  assert.equal(waits({}, false, {}), false)
  assert.equal(waits(null, false, null), false)

  const root = { menuRequested: true }
  run(expression(timer, /onTriggered: (.*)\n/), { root })
  assert.equal(root.menuRequested, false)
})

test('a changed network list keeps the rows that did not change', () => {
  assert.match(wifiMenu, /model:\s*ScriptModel\s*\{\s*values:\s*page\.entries\s*\}/)
})
