import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const moduleRoot = new URL('../', import.meta.url)

async function loadFit() {
  const source = (await readFile(new URL('Fit.js', moduleRoot), 'utf8')).replace(/^\.pragma library\s*/m, '')
  const context = {}
  vm.createContext(context)
  vm.runInContext(source, context)
  return context
}

// Runs the initial values and refit() of FitController.qml on a plain object.
// As in QML, an initial value is a binding until something is assigned.
async function barFactory() {
  const Fit = await loadFit()
  const source = await readFile(new URL('FitController.qml', moduleRoot), 'utf8')
  const refit = source.match(/\n {4}(function refit\(\) \{\n[\s\S]*?\n {4}\})\n/)[1]
  return (overrides = {}) => {
    const root = {
      barWidth: 0,
      sideMax: 360,
      leftMin: 280,
      trayFoldable: true,
      middle: { width: 994 },
      leftSide: { width: 360 },
      rightSide: { width: 360 },
      rightContent: { implicitWidth: 290 },
      rightRow: { implicitWidth: 581 },
      tray: { adaptiveBarFoldUnit: 35, adaptiveBarOverflowOverhead: 0, adaptiveBarFolded: 0, pinnedItems: ['a', 'b', 'c'] },
      ...overrides,
    }
    const scope = vm.createContext({ root, Fit })
    for (const name of ['last', 'fold', 'side', 'overflow']) {
      const binding = source.match(new RegExp(`\\n {4}(?:readonly )?property \\w+ ${name}: (.+)\\n`))?.[1]
      if (binding === undefined)
        continue
      Object.defineProperty(root, name, {
        configurable: true,
        get: () => vm.runInContext(binding, scope),
        set: (value) => Object.defineProperty(root, name, { value, writable: true }),
      })
    }
    root.refit = vm.runInContext(`(${refit})`, scope)
    return root
  }
}

function applied({ fold, side, overflow }) {
  return { fold, side, overflow }
}

const stock = { fold: 0, side: 360, overflow: 0 }
const fitted = { fold: 3, side: 347, overflow: 0 }

test('the first bar starts at the stock layout and is fitted by refit', async () => {
  const build = await barFactory()
  const bar = build({ barWidth: 1920 })
  assert.deepEqual(applied(bar), stock)
  bar.refit()
  assert.deepEqual(applied(bar), fitted)
})

test('a rebuilt bar has the last fit as soon as it is sized', async () => {
  const build = await barFactory()
  build({ barWidth: 1920 }).refit()

  const bar = build()
  bar.barWidth = 1920
  assert.deepEqual(applied(bar), fitted)
  // The tray already folds three icons, so the row is 105 px narrower.
  bar.tray.adaptiveBarFolded = 3
  bar.rightRow.implicitWidth = 476
  bar.refit()
  assert.deepEqual(applied(bar), fitted)
})

test('a refit before the bar is sized does not lose the last fit', async () => {
  const build = await barFactory()
  build({ barWidth: 1920 }).refit()

  const bar = build()
  bar.refit()
  assert.deepEqual(applied(bar), stock)
  bar.barWidth = 1920
  assert.deepEqual(applied(bar), fitted)
})

test('a rebuilt bar that still overflows is clipped from the start', async () => {
  const build = await barFactory()
  build({ barWidth: 1920, rightRow: { implicitWidth: 700 } }).refit()
  assert.deepEqual(applied(build({ barWidth: 1920 })), { fold: 3, side: 290, overflow: 62 })
})

test('every bar width keeps its own fit', async () => {
  const build = await barFactory()
  build({ barWidth: 1920 }).refit()
  build({ barWidth: 2560 }).refit()
  assert.deepEqual(applied(build({ barWidth: 1920 })), fitted)
  assert.deepEqual(applied(build({ barWidth: 2560 })), stock)
  assert.deepEqual(applied(build({ barWidth: 1536 })), stock)
})

test('the last fit never exceeds a lowered width cap', async () => {
  const build = await barFactory()
  build({ barWidth: 1920 }).refit()
  assert.deepEqual(applied(build({ barWidth: 1920, sideMax: 300 })), { fold: 3, side: 300, overflow: 0 })
})
