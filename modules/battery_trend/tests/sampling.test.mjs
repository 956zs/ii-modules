import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8')
const source = await read('BatteryLogic.qml')
const STATE = { Unknown: 0, Charging: 1, Discharging: 2, Empty: 3, FullyCharged: 4, PendingCharge: 5, PendingDischarge: 6 }

// The code after "name:" at one indentation: the rest of the line and the deeper lines below it.
function valuesOf(text, indent, name) {
  const pad = ' '.repeat(indent)
  return [...text.matchAll(new RegExp(`^${pad}${name}:(.*(?:\n(?:${pad} .*|(?=\n)))*(?:\n${pad}[}\\]].*)?)`, 'gm'))].map((m) => m[1])
}
const evaluated = (code) => (code.trimStart().startsWith('{') ? `(() => ${code}\n)()` : `(${code}\n)`)

const functions = source.match(/^ {4}function .*\}$|^ {4}function [^]*?^ {4}\}/gm).join('\n')
const properties = [...source.matchAll(/^ {4}(readonly )?property \w+ (\w+):/gm)].map(([, readonly, name]) => ({
  name,
  readonly: Boolean(readonly),
  code: valuesOf(source, 4, `(?:readonly )?property \\w+ ${name}`)[0],
}))
const timers = source.match(/^ {4}Timer \{\n[^]*?^ {4}\}/gm)
const timerCode = (part) => `(() => {${valuesOf(timers.find((timer) => timer.includes(part)), 8, 'onTriggered')[0]}\n})()`
const onStateChanged = source.match(/function onStateChanged\(\) (\{[^]*?^ {8}\})/m)[1]
const sysFile = source.match(/^ {4}component SysFile[^]*?^ {4}\}/m)[0]

// Runs BatteryLogic.qml's own code. Files behave like Quickshell's FileView: reload() returns at once, text() keeps
// the old content until the read ends, and a reload() while the same file is being read does nothing.
function instance({ sampling, battery, state = STATE.Discharging, percentage = 0.9, intervalSec = 60 }) {
  const self = { clock: new Date(2026, 11, 20, 9, 0, 0).getTime(), battery, writes: [], queue: [], changes: [] }
  const dev = { state, percentage, isLaptopBattery: true, changeRate: 9, timeToEmpty: 7200, timeToFull: 0 }
  const root = vm.createContext({
    UPowerDeviceState: STATE,
    FileViewError: { FileNotFound: 1, Unknown: 2 },
    UPower: { displayDevice: dev },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [self.clock])) }
      static now() { return self.clock }
    },
  })
  root.root = root
  self.root = root
  const run = (code) => vm.runInContext(code, root)

  const files = []
  for (const [, id, name] of source.matchAll(/SysFile \{ id: (\w+);.*"\/(\w+)" \}/g)) {
    const file = {
      name,
      missing: false,
      reading: false,
      content: '',
      get path() { return root.batDir ? `${root.batDir}/${name}` : '' },
      text: () => file.content,
      reload() {
        if (file.reading) return
        file.reading = true
        self.queue.push(file)
      },
    }
    root.file = file
    file.loaded = run(`with (file) (function () {${valuesOf(sysFile, 8, 'onLoaded')[0]}\n})`)
    file.failed = run(`with (file) (${valuesOf(sysFile, 8, 'onLoadFailed')[0]}\n)`)
    root[id] = file
    files.push(file)
  }

  run(functions)
  const changed = {}
  for (const [, name] of source.matchAll(/^ {4}on(\w+)Changed:/gm))
    changed[name[0].toLowerCase() + name.slice(1)] = run(`(function () {${valuesOf(source, 4, `on${name}Changed`)[0]}\n})`)
  for (const { name, readonly, code } of properties) {
    if (readonly) {
      Object.defineProperty(root, name, { get: run(`(() => ${evaluated(code)})`) })
      continue
    }
    let current = run(evaluated(code))
    Object.defineProperty(root, name, {
      get: () => current,
      set(next) {
        if (next === current) return
        current = next
        self.changes.push([name, next])
        changed[name]?.()
      },
    })
  }
  Object.assign(root, { batteryName: 'BAT1', sampling, intervalSec })
  root.store = {
    set histState(blob) { self.writes.push({ at: self.clock, blob }) },
  }

  self.usePath = (path) => {
    for (const file of self.queue.splice(0)) file.reading = false
    root.batDir = path
    if (path) files.forEach((file) => file.reload())
  }
  self.endReads = (count = Infinity) => {
    while (self.queue.length > 0 && count-- > 0) {
      const file = self.queue.shift()
      const content = self.battery[file.name]
      file.content = typeof content === 'number' ? String(content) : ''
      if (typeof content === 'number') file.loaded()
      else file.failed(content === undefined ? 1 : 2)
      file.reading = false
    }
  }
  self.sampleTimer = () => run(timerCode('root.intervalSec'))
  self.flushTimer = () => run(timerCode('60000'))
  self.sample = () => {
    self.sampleTimer()
    self.endReads()
  }
  self.minutes = (count, before = () => {}) => {
    for (let i = 0; i < count; i++) {
      self.clock += 60e3
      before()
      self.sample()
    }
  }
  self.setState = (next, reads) => {
    const before = root.chargeClass
    dev.state = next
    if (root.chargeClass !== before) changed.chargeClass?.()
    run(`(() => ${onStateChanged})()`)
    self.endReads(reads)
  }
  self.open = () => {
    root.fastPoll = true
    run(timerCode('root.fastPoll'))
  }
  self.close = () => (root.fastPoll = false)

  self.usePath('/sys/class/power_supply/BAT1')
  root.histReady = true
  return self
}

const bat = (pct, watts, extra) => ({
  charge_now: pct * 50000, charge_full: 5e6, charge_full_design: 6e6,
  current_now: (watts / 12) * 1e6, voltage_now: 12e6, cycle_count: 200, ...extra,
})
const near = (actual, expected, by, message) =>
  assert.ok(Math.abs(actual - expected) <= by, `${message}: ${actual}, expected about ${expected}`)

test('charge lost while suspended is not booked as drain in use', () => {
  const owner = instance({ sampling: true, battery: bat(90, 6) })
  const inUse = () => (owner.battery.charge_now -= 5e6 * 0.1 / 60) // 10 %/h
  owner.endReads()
  owner.sample()
  owner.minutes(60, inUse)
  owner.clock += 2 * 3600e3
  owner.battery.charge_now -= 5e6 * 0.08
  owner.minutes(60, inUse)
  const { raw, dayAcc } = owner.root
  const gap = raw.findIndex((s, i) => i > 0 && s[0] - raw[i - 1][0] > 300)
  near(raw[gap - 1][1] - raw[gap][1], 8.2, 0.15, 'drop across the gap')
  near(dayAcc.dis, 20, 0.3, 'drain today')
  near(dayAcc.dis / (dayAcc.disSec / 3600), 10, 0.2, 'drain per hour')
})

test('a popup shows the battery as it is once the reads end', () => {
  const reader = instance({ sampling: false, battery: bat(80, 6) })
  reader.endReads()
  reader.battery = bat(40, 24)
  reader.open()
  reader.endReads()
  assert.equal(reader.root.pct, 40)
  assert.equal(reader.root.smoothW, 24)
})

test('a closed popup leaves no old numbers on the bar', () => {
  const reader = instance({ sampling: false, battery: bat(40, 24), percentage: 0.9 })
  reader.open()
  reader.endReads()
  reader.close()
  assert.equal(reader.root.pct, 90, 'closed after the reads')
  reader.open()
  reader.endReads(3)
  reader.close()
  reader.endReads()
  assert.equal(reader.root.pct, 90, 'closed during the reads')
  reader.battery = bat(40, 6)
  reader.open()
  reader.endReads()
  assert.equal(reader.root.pct, 40, 'opened again')
  assert.equal(reader.root.smoothW, 6, 'power when opened again')
})

test('opening and closing the panel keeps the percentage and the power average of the sampler', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6) })
  owner.sample()
  const numbers = () => [owner.root.pctSys, owner.root.smoothW]
  owner.open()
  assert.deepEqual(numbers(), [80, 6], 'opened')
  owner.close()
  assert.deepEqual(numbers(), [80, 6], 'closed')
})

test('health and the time estimate are there when a popup opens, without a flash of old numbers', () => {
  const reader = instance({ sampling: false, battery: bat(80, 6) })
  reader.endReads()
  const now = reader.clock / 1000
  reader.root.raw = Array.from({ length: 20 }, (_, i) => [now - (20 - i) * 60, 92 - i * 0.1, 6, 0])
  reader.battery = bat(40, 24)
  reader.changes.length = 0
  reader.open()
  near(reader.root.healthPct, 83.3, 0.1, 'health')
  assert.equal(reader.root.cycles, 200)
  assert.ok(reader.root.estSec > 0, 'estimate')
  reader.endReads()
  assert.deepEqual(reader.changes.filter(([name]) => name === 'pctSys'), [['pctSys', 40]])
})

test('with the battery path known, the first sample is the battery\'s and stores the health of the day', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6), percentage: 0.9 })
  owner.sample()
  assert.equal(owner.root.raw[0][1], 80)
  assert.deepEqual(Array.from(owner.root.health[0]).slice(1), [83.3, 200])
})

test('files a battery lacks and reads that fail do not stop the sampling', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6, { cycle_count: undefined }) })
  owner.sample()
  owner.minutes(1, () => (owner.battery = bat(79, 6, { charge_now: 'EIO', current_now: 'EIO' })))
  owner.minutes(1, () => (owner.battery = bat(78, 6)))
  assert.deepEqual(Array.from(owner.root.raw, (s) => s[1]), [80, 80, 78])
})

test('a new battery path during a read does not stop the sampling', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6) })
  owner.sampleTimer()
  owner.endReads(4)
  owner.usePath('')
  owner.usePath('/sys/class/power_supply/BAT0')
  owner.endReads()
  owner.minutes(2)
  assert.deepEqual(Array.from(owner.root.raw, (s) => s[1]), [80, 80])
})

test('without a sysfs battery the samples are UPower\'s', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6), percentage: 0.43 })
  owner.usePath('')
  owner.sampleTimer()
  assert.deepEqual(Array.from(owner.root.raw[0]).slice(1), [43, 9, 0])
})

test('only Charging counts as charging, and only FullyCharged as full', () => {
  const { root } = instance({ sampling: false, battery: bat(80, 6) })
  const seen = Object.fromEntries(Object.entries(STATE).map(([name, state]) => {
    root.UPower.displayDevice.state = state
    return [name, [root.chargeClass, root.full]]
  }))
  assert.deepEqual(seen, {
    Unknown: [2, false], Charging: [1, false], Discharging: [0, false], Empty: [0, false],
    FullyCharged: [2, true], PendingCharge: [2, false], PendingDischarge: [0, false],
  })
})

test('an hour held at the charge limit is not charge time and does not end the session', () => {
  const owner = instance({ sampling: true, battery: bat(80, 0), state: STATE.Charging })
  owner.sample()
  owner.setState(STATE.PendingCharge)
  owner.minutes(60)
  owner.root.updateViews()
  assert.equal(owner.root.stats.today.chgH, 0)
  assert.equal(owner.root.raw.at(-1)[3], 2)
  assert.equal(owner.root.sessions.length, 0)
})

test('the power average starts again when the charger is plugged or unplugged', () => {
  const owner = instance({ sampling: true, battery: bat(80, 60), state: STATE.Charging })
  owner.sample()
  owner.minutes(5)
  owner.clock += 5e3
  owner.battery = bat(80, 24)
  owner.setState(STATE.Discharging)
  assert.equal(owner.root.raw.at(-1)[2], 24, 'unplugged')
  owner.minutes(1, () => (owner.battery = bat(80, 34)))
  assert.equal(owner.root.raw.at(-1)[2], 27, 'averaged on battery')
  owner.root.updateViews()
  assert.equal(owner.root.stats.today.avgW, 25.5)
  owner.clock += 5e3
  owner.battery = bat(80, 50)
  owner.setState(STATE.Charging)
  assert.equal(owner.root.raw.at(-1)[2], 50, 'plugged in')
})

test('a timed write contains the sample taken in the same moment', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6) })
  owner.sample()
  owner.writes.length = 0
  owner.minutes(3, owner.flushTimer)
  assert.equal(owner.writes.length, 3)
  for (const { at, blob } of owner.writes) assert.equal(JSON.parse(blob).raw.at(-1)[0], at / 1000)
})

test('a short interval still writes once a minute', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6), intervalSec: 15 })
  owner.sample()
  owner.writes.length = 0
  for (let second = 15; second <= 600; second += 15) {
    owner.clock += 15e3
    if (second % 60 === 0) owner.flushTimer()
    owner.sample()
  }
  assert.equal(owner.writes.length, 10)
})

test('the stored history keeps its shape', () => {
  const owner = instance({ sampling: true, battery: bat(80, 6) })
  owner.sample()
  owner.minutes(1, owner.flushTimer)
  const blob = JSON.parse(owner.writes.at(-1).blob)
  assert.deepEqual(Object.keys(blob), ['v', 'raw', 'hourly', 'daily', 'sessions', 'health', 'cur'])
  assert.deepEqual(blob.raw.at(-1), [owner.clock / 1000, 80, 6, 0])
  assert.deepEqual(Object.keys(blob.cur.d), ['t', 'n', 'mn', 'mx', 'sum', 'wSum', 'wN', 'chg', 'awake', 'dis', 'disSec'])
})

const Translation = { tr: (key) => key }
const header = valuesOf(await read('DetailPanel.qml'), 28, 'text').find((code) => code.includes('Charging · %1'))
const arg = 'String.prototype.arg = function (value) { return this.replace("%1", value) }'
const headerText = (logic) => vm.runInNewContext(`${arg}; ${evaluated(header)}`, { root: { logic }, Translation })

test('the panel never shows 0 W between a plug change and the end of the reads', () => {
  const owner = instance({ sampling: true, battery: bat(80, 60), state: STATE.Charging })
  owner.sample()
  assert.equal(headerText(owner.root), 'Charging · 60.0 W')
  owner.clock += 5e3
  owner.battery = bat(80, 24)
  owner.setState(STATE.Discharging, 0)
  assert.equal(headerText(owner.root), 'Discharging · 9.0 W', 'UPower\'s power until the reads end')
  owner.endReads()
  assert.equal(headerText(owner.root), 'Discharging · 24.0 W')
})

test('the detail panel exists only while it is open', async () => {
  const main = await read('main.qml')
  const loader = main.match(/^ {4}LazyLoader \{\n[^]*?^ {4}\}/m)?.[0] ?? ''
  assert.match(loader, /^ {8}id: details\n {8}active: false\n {8}component: DetailPanel \{$/m)
  assert.match(loader, /onVisibleChanged: if \(!visible\) details\.active = false/)
  assert.equal(main.match(/DetailPanel \{/g).length, 1)
  assert.match(main, /fastPoll: details\.active\n/)
  // Hidden at first, it would draw its first frame before it knows its height.
  assert.match(await read('DetailPanel.qml'), /^ {4}visible: true$/m)
})

// main.qml's toggle(), and what the panel finds each time it is made.
async function panel(owner) {
  const toggle = (await read('main.qml')).match(/function toggle\(\): void (\{[^]*?^ {8}\})/m)[1]
  const made = []
  const details = {
    get active() { return owner.root.fastPoll },
    set active(on) {
      if (on) made.push({ points: owner.root.dayCurve.length, seconds: owner.root.estSec })
      owner.root.fastPoll = on
    },
  }
  const { Date } = owner.root
  return { made, press: () => vm.runInNewContext(toggle, { GlobalStates: {}, sampler: owner.root, details, Date }) }
}

test('the charts get their data before the panel is made and none while it is closed', async () => {
  const owner = instance({ sampling: true, battery: bat(80, 6) })
  const { made, press } = await panel(owner)
  const points = () => owner.root.dayCurve.length
  owner.sample()
  owner.minutes(3)
  assert.equal(points(), 0, 'not opened yet')
  press()
  owner.minutes(1)
  assert.equal(points(), 5, 'open')
  press()
  owner.minutes(2)
  assert.equal(points(), 5, 'closed')
  press()
  assert.deepEqual(made.map((panel) => panel.points), [4, 7])
})

test('the panel is made with the time estimate of that moment, and none is worked out while it is closed', async () => {
  for (const [intervalSec, later] of [[60, 8 * 3600], [405, 340]]) {
    const owner = instance({ sampling: true, battery: bat(80, 6), intervalSec })
    const { made, press } = await panel(owner)
    owner.sample()
    for (let i = 0; i < 10; i++) {
      owner.clock += intervalSec * 1e3
      owner.battery.charge_now -= 5e6 * 0.002
      owner.sample()
    }
    assert.equal(owner.root.estSec, -1, `${intervalSec} s, not opened yet`)
    press()
    press()
    owner.clock += later * 1e3
    press()
    assert.ok(made[0].seconds > 0, `${intervalSec} s, right after a sample`)
    assert.equal(made[1].seconds, -1, `${intervalSec} s, ${later} s after the last sample`)
  }
})

test('the popup and the panel name the state on AC', async () => {
  const popup = await read('BatteryPopup.qml')
  const stateLabel = popup.match(/^ {4}function stateLabel[^]*?^ {4}\}/m)[0]
  const label = (state) => {
    const logic = { available: true, fmtW: () => '', ...state }
    return [vm.runInNewContext(`${stateLabel}; stateLabel()`, { root: { logic }, Translation }), headerText(logic)]
  }
  assert.deepEqual(label({ charging: false, chargeClass: 2, full: true }), ['Full · on AC', 'Full · on AC'])
  assert.deepEqual(label({ charging: false, chargeClass: 2, full: false }), ['On AC · not charging', 'On AC · not charging'])
})

test('the bar does not start to read the history before its graph is on', async () => {
  const [code] = valuesOf(await read('bar.qml'), 12, 'storeReady')
  const ready = (ready, showBar) => vm.runInNewContext(evaluated(code), { cfg: { ready, options: { showBar } } })
  assert.deepEqual([ready(true, false), ready(false, true), ready(true, true)], [false, false, true])
})

test('chart labels name a font the canvas accepts', async () => {
  const Appearance = { font: { family: { main: 'Google Sans Flex' } } }
  for (const file of ['DayChart.qml', 'BandChart.qml', 'HealthChart.qml']) {
    const code = (await read(file)).match(/ctx\.font = (.*)/)[1]
    assert.equal(vm.runInNewContext(code, { Appearance }), '9px "Google Sans Flex", sans-serif', file)
  }
})
