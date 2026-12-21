import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../BatteryLogic.qml', import.meta.url), 'utf8')

function extractFunction(name) {
  const start = source.search(new RegExp(`function ${name}\\(`))
  assert.notEqual(start, -1, `${name}: not found`)
  let depth = 0
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1)
  }
  assert.fail(`${name}: unbalanced braces`)
}

const CODE = ['r1', 'r2', 'loadFromBlob', 'flush', 'windowStats', 'computeStats', 'updateViews']
  .map(extractFunction)
  .join('\n')

// A BatteryLogic instance as the bar or stock popup (reader) or the window slot (owner) runs it.
function instance({ sampling, histState }) {
  const context = {
    store: { histState },
    sampling,
    histReady: false,
    dirty: false,
    sparkSec: 3 * 3600,
    raw: [],
    hourly: [],
    daily: [],
    sessions: [],
    health: [],
    hourAcc: null,
    dayAcc: null,
    sess: null,
  }
  context.root = context
  vm.createContext(context)
  vm.runInContext(CODE, context)
  context.loadFromBlob()
  return context
}

const plain = (value) => JSON.parse(JSON.stringify(value))
const now = Math.floor(Date.now() / 1000)
const DAY = { t: now - 3600, n: 40, mn: 58, mx: 91, sum: 2960, wSum: 312, wN: 40, chg: 1800, awake: 15600, dis: 31, disSec: 13800 }
const blob = (cur) =>
  JSON.stringify({
    v: 1,
    raw: [[now - 60, 64, 7.2, 0]],
    hourly: [],
    daily: [[now - 86400, 21, 89, 57, 7.9, 0, 65, 25200]],
    sessions: [],
    health: [],
    cur,
  })

test('a reader shows the drain of the day in progress', () => {
  const reader = instance({ sampling: false, histState: blob({ h: null, d: DAY, s: null }) })
  assert.deepEqual(plain(reader.stats.today), { dis: 31, rate: 8.1, avgW: 7.8, chgH: 0.5 })
})

test('a reader and the owner derive the same views from one blob', () => {
  const histState = blob({ h: null, d: DAY, s: null })
  const reader = instance({ sampling: false, histState })
  const owner = instance({ sampling: true, histState })
  for (const view of ['stats', 'bandDays', 'spark', 'dayCurve'])
    assert.deepEqual(plain(reader[view]), plain(owner[view]), view)
})

test('a reader never writes the history it loaded', () => {
  const histState = blob({ h: null, d: DAY, s: null })
  const reader = instance({ sampling: false, histState })
  reader.dirty = true
  reader.flush()
  assert.equal(reader.store.histState, histState)
})

test('no day in progress, an empty blob and a broken blob read as zero', () => {
  for (const histState of [blob({ h: null, d: null, s: null }), blob(undefined), '', '{broken']) {
    const reader = instance({ sampling: false, histState })
    assert.deepEqual(plain(reader.stats.today), { dis: 0, rate: 0, avgW: 0, chgH: 0 })
  }
})
