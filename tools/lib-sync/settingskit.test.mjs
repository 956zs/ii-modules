import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const kit = readFileSync(new URL('../../lib/SettingsKit.qml', import.meta.url), 'utf8')

// One function of the Number row, with `number` and `spin` as given.
function part(name, number, spin = {}) {
  const at = kit.indexOf(`${name}: `) + name.length + 2
  const end = kit.indexOf('\n            }', at) + '\n            }'.length
  return new Function('number', 'spin', `return ${kit.slice(at, end)}`)(number, spin)
}

test('a number is shown in its unit', () => {
  const shown = (value, number) => part('textFromValue', { from: 0, factor: 1, unit: '', ...number })(value)
  assert.equal(shown(12, {}), '12')
  assert.equal(shown(85, { unit: '%' }), '85%')
  assert.equal(shown(1920, { unit: 'px' }), '1920 px')
  assert.equal(shown(2000, { unit: 's', factor: 1000 }), '2 s')
  assert.equal(shown(500, { unit: 's', factor: 1000 }), '0.5 s')
  assert.equal(shown(0, {}), '0')
})

test('a difference has its sign, zero has none', () => {
  const shown = value => part('textFromValue', { from: -4, factor: 1, unit: 'px' })(value)
  assert.deepEqual([-2, 0, 3].map(shown), ['-2 px', '0 px', '+3 px'])
})

test('what is typed is read with or without the unit; nonsense keeps the value', () => {
  const read = (text, factor = 1000) => part('valueFromText', { factor }, { value: 2000 })(text)
  assert.equal(read('3.5'), 3500)
  assert.equal(read('1,5 s'), 1500)
  assert.equal(read(' 2 s '), 2000)
  assert.equal(read('+3 px', 1), 3)
  assert.equal(read('-2 px', 1), -2)
  for (const text of ['', 'abc', 's']) assert.equal(read(text), 2000)
})
