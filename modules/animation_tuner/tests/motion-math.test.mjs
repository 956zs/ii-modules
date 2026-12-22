import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

async function loadMath() {
  const source = await readFile(new URL('../MotionMath.js', import.meta.url), 'utf8')
  const context = vm.createContext({})
  vm.runInContext(
    `${source}\nglobalThis.api = { tokenCatalog, defaultDocument, parseDocument, validateDocument, effectiveToken, sampleBezier, migrateDocument,
      SPEEDS, FEELS, motionOf, withMotion, withSpeed, withFeel, speedOf, feelOf, sameCurve, formatCurve, parseCurve, withPoint }`,
    context,
  )
  return context.api
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

test('catalog freezes the eight writable stock animation tokens and their contracts', async () => {
  const math = await loadMath()
  const catalog = plain(math.tokenCatalog())

  assert.deepEqual(catalog.map(token => token.id), [
    'elementMove',
    'elementMoveSmall',
    'elementMoveEnter',
    'elementMoveExit',
    'elementMoveFast',
    'elementResize',
    'clickBounce',
    'scroll',
  ])
  assert.deepEqual(catalog.map(token => token.factory), [
    'number', 'number', 'number', 'number', 'number-color', 'number', 'number', 'none',
  ])
  assert.deepEqual(catalog.map(token => token.delayCoverage), [
    'preview', 'preview', 'preview', 'preview', 'preview', 'preview', 'preview', 'preview',
  ])
})

test('default document is an empty versioned override set', async () => {
  const math = await loadMath()

  assert.deepEqual(plain(math.defaultDocument()), {
    schemaVersion: 1,
    reducedMotion: false,
    overrides: {},
    springLab: {
      mass: 1,
      spring: 2.5,
      damping: 0.3,
      epsilon: 0.01,
      velocity: 0,
      modulus: 0,
      delayMs: 0,
    },
    customPresets: [],
  })
})

test('malformed, null, empty, and future documents fail closed', async () => {
  const math = await loadMath()

  for (const source of ['', '{bad', 'null', '[]', '{"schemaVersion":2}']) {
    const parsed = plain(math.parseDocument(source))
    assert.equal(parsed.ok, false, source)
    assert.deepEqual(parsed.document, plain(math.defaultDocument()))
    assert.ok(parsed.errors.length > 0)
  }
})

test('valid overrides preserve unknown future token records but apply only known tokens', async () => {
  const math = await loadMath()
  const source = JSON.stringify({
    schemaVersion: 1,
    reducedMotion: false,
    overrides: {
      elementMove: {
        enabled: true,
        easingKind: 'bezier',
        durationMs: 480,
        delayMs: 20,
        velocity: 700,
        bezierCurve: [0.38, 1.21, 0.22, 1, 1, 1],
      },
      futureToken: { enabled: true, durationMs: 123 },
    },
    springLab: { mass: 1, spring: 3, damping: 0.25, epsilon: 0.01, velocity: 0, modulus: 0, delayMs: 0 },
    customPresets: [],
  })

  const parsed = plain(math.parseDocument(source))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.document.overrides.futureToken.durationMs, 123)
  assert.deepEqual(parsed.applicableTokens, ['elementMove'])
})

test('single and multi-segment Bezier curves validate and sample known points', async () => {
  const math = await loadMath()
  const linear = [1 / 3, 1 / 3, 2 / 3, 2 / 3, 1, 1]
  const twoSegment = [0.1, 0, 0.2, 0.2, 0.5, 0.5, 0.7, 0.8, 0.9, 1, 1, 1]

  assert.deepEqual(plain(math.validateDocument({
    ...plain(math.defaultDocument()),
    overrides: {
      elementMove: { enabled: true, easingKind: 'bezier', durationMs: 500, delayMs: 0, velocity: 650, bezierCurve: linear },
      elementResize: { enabled: true, easingKind: 'bezier', durationMs: 300, delayMs: 0, velocity: 650, bezierCurve: twoSegment },
    },
  })).errors, [])
  assert.deepEqual(plain(math.sampleBezier(linear, 2)), [
    { x: 0, y: 0 },
    { x: 0.5, y: 0.5 },
    { x: 1, y: 1 },
  ])
  assert.deepEqual(plain(math.sampleBezier(twoSegment, 4)).map(point => point.x), [0, 0.25, 0.5, 0.75, 1])
})

test('Bezier validation rejects malformed, nonfinite, unordered, and incomplete curves', async () => {
  const math = await loadMath()
  const badCurves = [
    [],
    [0.2, 0, 0.8, 1, 0.9, 1],
    [1.2, 0, 0.8, 1, 1, 1],
    [0.2, 0, Number.NaN, 1, 1, 1],
    [0.2, -3, 0.8, 1, 1, 1],
    [0.2, 0, 0.8, 4, 1, 1],
    [0.1, 0, 0.4, 0.5, 0.5, 0.5, 0.4, 0.5, 0.8, 1, 1, 1],
  ]

  for (const bezierCurve of badCurves) {
    const result = plain(math.validateDocument({
      ...plain(math.defaultDocument()),
      overrides: {
        elementMove: { enabled: true, easingKind: 'bezier', durationMs: 500, delayMs: 0, velocity: 650, bezierCurve },
      },
    }))
    assert.ok(result.errors.length > 0, JSON.stringify(bezierCurve))
  }
})

test('numeric boundaries accept supported values and reject unsafe values', async () => {
  const math = await loadMath()
  const base = plain(math.defaultDocument())
  const good = {
    ...base,
    overrides: {
      elementMove: {
        enabled: true,
        easingKind: 'bezier',
        durationMs: 0,
        delayMs: 5000,
        velocity: 10000,
        bezierCurve: [0, -2, 1, 3, 1, 1],
      },
    },
    springLab: { mass: 0.01, spring: 5, damping: 1, epsilon: 0.0001, velocity: 10000, modulus: 360, delayMs: 5000 },
  }
  assert.deepEqual(plain(math.validateDocument(good)).errors, [])

  const invalidValues = [-1, Number.NaN, Number.POSITIVE_INFINITY, '200']
  for (const durationMs of invalidValues) {
    const result = plain(math.validateDocument({
      ...base,
      overrides: {
        elementMove: { enabled: true, easingKind: 'bezier', durationMs, delayMs: 0, velocity: 650, bezierCurve: [0.2, 0, 0, 1, 1, 1] },
      },
    }))
    assert.ok(result.errors.length > 0)
  }
})

test('reduced motion produces zero effective duration and delay without mutating saved values', async () => {
  const math = await loadMath()
  const override = {
    enabled: true,
    easingKind: 'bezier',
    durationMs: 480,
    delayMs: 30,
    velocity: 700,
    bezierCurve: [0.38, 1.21, 0.22, 1, 1, 1],
  }
  const document = {
    ...plain(math.defaultDocument()),
    reducedMotion: true,
    overrides: { elementMove: override },
  }

  assert.deepEqual(plain(math.effectiveToken(document, 'elementMove')), {
    ...override,
    durationMs: 0,
    delayMs: 0,
  })
  const unconfigured = plain(math.effectiveToken(document, 'elementMoveFast'))
  assert.equal(unconfigured.enabled, true)
  assert.equal(unconfigured.durationMs, 0)
  assert.equal(unconfigured.delayMs, 0)
  assert.deepEqual(unconfigured.bezierCurve, [0.34, 0.8, 0.34, 1, 1, 1])
  assert.equal(document.overrides.elementMove.durationMs, 480)
  assert.equal(document.overrides.elementMove.delayMs, 30)
})

test('custom presets are validated as named finite Bezier curves', async () => {
  const math = await loadMath()
  const valid = {
    ...plain(math.defaultDocument()),
    customPresets: [{ name: 'My curve', bezierCurve: [0.2, 0, 0.8, 1, 1, 1] }],
  }
  assert.deepEqual(plain(math.validateDocument(valid)).errors, [])

  for (const preset of [
    { name: '', bezierCurve: [0.2, 0, 0.8, 1, 1, 1] },
    { name: 'x'.repeat(41), bezierCurve: [0.2, 0, 0.8, 1, 1, 1] },
    { name: 'Broken', bezierCurve: [0.2, 0, 0.8, 1, 0.9, 1] },
    { name: 'NaN', bezierCurve: [0.2, 0, Number.NaN, 1, 1, 1] },
  ]) {
    const result = plain(math.validateDocument({
      ...plain(math.defaultDocument()),
      customPresets: [preset],
    }))
    assert.ok(result.errors.length > 0)
  }
})

test('legacy version zero migrates once and unknown future fields survive', async () => {
  const math = await loadMath()
  const legacy = {
    schemaVersion: 0,
    reduceMotion: true,
    tokens: { elementMoveFast: { enabled: true, durationMs: 160 } },
    futureField: { keep: true },
  }

  const migrated = plain(math.migrateDocument(legacy))
  assert.equal(migrated.schemaVersion, 1)
  assert.equal(migrated.reducedMotion, true)
  assert.equal(migrated.overrides.elementMoveFast.durationMs, 160)
  assert.equal(migrated.overrides.elementMoveFast.enabled, true)
  assert.equal(migrated.overrides.elementMoveFast.delayMs, 0)
  assert.deepEqual(migrated.overrides.elementMoveFast.bezierCurve, [0.34, 0.8, 0.34, 1, 1, 1])
  assert.deepEqual(migrated.futureField, { keep: true })
  assert.equal(plain(math.parseDocument(JSON.stringify(legacy))).ok, true)
})

test('default speed and feel leave no trace, whatever was chosen before', async () => {
  const math = await loadMath()
  const stock = math.defaultDocument()

  assert.equal(math.speedOf(stock), 'stock')
  assert.equal(math.feelOf(stock), 'stock')
  for (const speed of ['off', 'fast', 'slow']) {
    for (const feel of ['smooth', 'bouncy']) {
      const changed = math.withFeel(math.withSpeed(stock, speed), feel)
      assert.equal(math.speedOf(changed), speed)
      assert.equal(math.feelOf(changed), feel)
      assert.equal(math.validateDocument(changed).ok, true, `${speed} ${feel}`)
      assert.deepEqual(plain(math.withFeel(math.withSpeed(changed, 'stock'), 'stock')), plain(stock))
    }
  }
})

test('off stops every motion and gives the chosen values back afterwards', async () => {
  const math = await loadMath()
  const tuned = math.withMotion(math.defaultDocument(), 'elementMove', { durationMs: 900 })
  const off = math.withSpeed(tuned, 'off')

  for (const token of math.tokenCatalog()) assert.equal(math.effectiveToken(off, token.id).durationMs, 0)
  assert.equal(math.motionOf(off, 'elementMove').durationMs, 900)
})

test('one motion on its own is neither speed nor feel, and stock values are not stored', async () => {
  const math = await loadMath()
  const stock = math.defaultDocument()
  const longer = math.withMotion(stock, 'elementMove', { durationMs: 700 })

  assert.equal(math.speedOf(longer), '')
  assert.equal(math.feelOf(longer), 'stock')
  assert.deepEqual(Object.keys(longer.overrides), ['elementMove'])
  assert.equal(longer.overrides.elementMove.velocity, Math.round(650 * 500 / 700))
  assert.deepEqual(plain(stock), plain(math.defaultDocument()), 'the source document is left alone')
  assert.deepEqual(plain(math.withMotion(longer, 'elementMove', { durationMs: 500 })), plain(stock))
  assert.deepEqual(plain(math.withMotion(stock, 'futureToken', { durationMs: 5 })), plain(stock))

  const still = math.withMotion(stock, 'elementMove', { durationMs: -5 })
  assert.equal(still.overrides.elementMove.durationMs, 0)
  assert.equal(math.validateDocument(still).ok, true)
  assert.equal(math.validateDocument(math.withMotion(stock, 'clickBounce', { durationMs: 1e9 })).ok, true)
})

test('speed keeps curves, feel keeps durations, and both keep what this version does not know', async () => {
  const math = await loadMath()
  const document = math.withMotion(math.defaultDocument(), 'elementMove', { durationMs: 700, bezierCurve: [0, 0, 1, 1, 1, 1] })
  document.overrides.futureToken = { enabled: true, mystery: 1 }
  document.overrides.elementMove.delayMs = 40
  document.customPresets.push({ name: 'mine', bezierCurve: [0, 0, 1, 1, 1, 1] })

  const fast = math.withSpeed(document, 'fast')
  assert.equal(math.motionOf(fast, 'elementMove').durationMs, 300)
  assert.deepEqual(plain(math.motionOf(fast, 'elementMove').bezierCurve), [0, 0, 1, 1, 1, 1])
  const bouncy = math.withFeel(document, 'bouncy')
  assert.equal(math.motionOf(bouncy, 'elementMove').durationMs, 700)
  for (const next of [fast, bouncy]) {
    assert.deepEqual(plain(next.overrides.futureToken), { enabled: true, mystery: 1 })
    assert.equal(next.overrides.elementMove.delayMs, 40)
    assert.equal(next.customPresets.length, 1)
  }
})

test('a switched-off entry from an older version counts as stock', async () => {
  const math = await loadMath()
  const document = math.withMotion(math.defaultDocument(), 'elementMove', { durationMs: 900 })
  document.overrides.elementMove.enabled = false

  assert.equal(math.speedOf(document), 'stock')
  assert.equal(math.motionOf(document, 'elementMove').durationMs, 500)
})

test('only the bouncy feel goes further than stock does', async () => {
  const math = await loadMath()
  const peak = curve => Math.max(...math.sampleBezier(plain(curve), 200).map(point => point.y))

  for (const id of ['elementMove', 'elementMoveSmall', 'clickBounce']) {
    const stock = math.tokenCatalog().find(token => token.id === id).bezierCurve
    assert.ok(peak(math.FEELS.smooth[id]) <= 1, `smooth ${id}`)
    assert.ok(peak(math.FEELS.bouncy[id]) > peak(stock) + 0.03, `bouncy ${id}`)
  }
  for (const feel of Object.values(math.FEELS))
    for (const id of ['elementMoveFast', 'elementMoveExit', 'scroll']) assert.equal(feel[id], undefined)
})

test('curves are written and read as text, in CSS and Hyprland form too', async () => {
  const math = await loadMath()
  const two = math.tokenCatalog().find(token => token.id === 'elementResize').bezierCurve

  assert.equal(math.formatCurve([0.38, 1.21, 0.22, 1, 1, 1]), '0.38, 1.21, 0.22, 1, 1, 1')
  assert.ok(math.sameCurve(math.parseCurve(math.formatCurve(two)), two))
  assert.deepEqual(plain(math.parseCurve('cubic-bezier(0.2, 0, 0, 1)')), [0.2, 0, 0, 1, 1, 1])
  assert.deepEqual(plain(math.parseCurve(' 0.2 0 0 1 ')), [0.2, 0, 0, 1, 1, 1])
  for (const text of ['', null, 'ease', '1, 2', '0.2, 0, 0, 1, 1', '0.2, 0, 0, 9', '0.2, 0, 0, 1, 1, 0.5', '2, 0, 0, 1'])
    assert.equal(math.parseCurve(text), null, String(text))
  assert.equal(math.sameCurve([0, 0], undefined), false)
})

test('one more point leaves the curve as it was', async () => {
  const math = await loadMath()
  for (const curve of [[0.34, 1.56, 0.64, 1, 1, 1], [0, 0, 0, 1, 1, 1], math.tokenCatalog().find(token => token.id === 'elementResize').bezierCurve]) {
    const more = math.withPoint(curve)
    const errors = []
    math.validateDocument({ ...math.defaultDocument(), customPresets: [{ name: 'x', bezierCurve: more }] }).errors.forEach(error => errors.push(error))
    assert.deepEqual(errors, [])
    assert.equal(more.length, curve.length + 6)
    const before = math.sampleBezier(curve, 50)
    math.sampleBezier(more, 50).forEach((point, index) => assert.ok(Math.abs(point.y - before[index].y) < 0.002, `${curve} at ${point.x}`))
  }
})
