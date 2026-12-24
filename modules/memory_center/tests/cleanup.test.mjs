import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../Actions.qml', import.meta.url), 'utf8')

function braced(from) {
  let depth = 0
  for (let i = from; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return source.slice(from, i + 1)
  }
  assert.fail('unbalanced braces')
}
const functionBody = name => braced(source.indexOf('{', source.indexOf(`function ${name}(`)))
const objectBody = id => braced(source.lastIndexOf('{', source.indexOf(`id: ${id}\n`)))

// --- the scripts that run as root ------------------------------------------

function scriptOf(name) {
  const context = { run: (action, cmd) => { context.cmd = cmd } }
  for (const [, key, literal] of source.matchAll(/property string (\w+Script): (`[^`]*`)/g))
    context[key] = vm.runInNewContext(literal)
  vm.runInNewContext(functionBody(name), context)
  return context.cmd
}

// Stand-ins for the tools, over a text file in the kernel's /proc/swaps format: blanks and
// backslashes in names are octal. As on older kernels, a device without a priority gets the
// next negative number, and the numbers below a device that is turned off move up; newer ones
// give each such device -1. A device with a systemd unit is taken apart when it is turned off,
// as zram-generator does.
const STAND_IN = String.raw`#!${process.execPath}
const fs = require('node:fs')
const { state, fstab, units, failOff, failOn, slow, killed } = JSON.parse(process.env.LAB)
const tool = require('node:path').basename(process.argv[1])
const args = process.argv.slice(2)
const target = args.at(-1)
fs.appendFileSync(state + '/calls', JSON.stringify([tool, ...args]) + '\n')
const encode = p => p.replace(/[ \t\n\\]/g, c => '\\' + c.charCodeAt(0).toString(8).padStart(3, '0'))
const decode = p => p.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
const [head, ...lines] = fs.readFileSync(state + '/swaps', 'utf8').trimEnd().split('\n')
let rows = lines.map(l => l.split(/\s+/))
const isOn = path => rows.some(r => r[0] === encode(path))
const save = () => fs.writeFileSync(state + '/swaps', [head, ...rows.map(([name, ...rest]) =>
  name + ' '.repeat(Math.max(1, 40 - name.length)) + rest.join('\t'))].join('\n') + '\n')
const fail = (text, code) => { process.stderr.write(tool + ': ' + text + '\n'); return code }
const unitOf = path => Object.keys(units).find(u => units[u].device === path)
const torn = path => fs.existsSync(state + '/torn-' + unitOf(path))

function off(path) {
  if (!isOn(path)) return fail(path + ': swapoff failed: No such file or directory', 4)
  if (failOff.includes(path)) return fail(path + ': swapoff failed: Cannot allocate memory', 2)
  const row = rows.find(r => r[0] === encode(path))
  rows = rows.filter(r => r !== row)
  for (const r of rows) if (+row[4] < 0 && +r[4] < +row[4]) r[4] = String(+r[4] + 1)
  if (unitOf(path)) fs.writeFileSync(state + '/torn-' + unitOf(path), '')
  save()
  return 0
}

function on(path, prio) {
  if (isOn(path)) return fail(path + ': swapon failed: Device or resource busy', 255)
  if (failOn.includes(path) || torn(path)) return fail(path + ': read swap header failed', 255)
  rows.push([encode(path), 'file', '1000', '0', String(prio ?? -1 - rows.filter(r => +r[4] < 0).length)])
  save()
  return 0
}

const run = {
  findmnt: () => fstab[target] === undefined ? 1 : (console.log(fstab[target]), 0),
  'systemd-escape': () => (console.log(target.slice(1).replaceAll('/', '-') + '.swap'), 0),
  systemctl() {
    if (!units[target]) return fail('Unit ' + target + ' not found.', 5)
    fs.rmSync(state + '/torn-' + target, { force: true })
    return on(units[target].device, units[target].priority)
  },
  swapon() {
    if (target === '-a')
      return Object.keys(fstab).filter(p => !isOn(p)).map(p => on(p, fstab[p].match(/pri=(\d+)/)?.[1])).find(Boolean) ?? 0
    return on(target, args.includes('-p') ? args[args.indexOf('-p') + 1] : undefined)
  },
  sync: () => 0,
  swapoff: () => target === '-a' ? (rows.map(r => off(decode(r[0]))).some(Boolean) ? 64 : 0) : off(target),
}
if (tool === 'sync' || tool === 'swapoff') {
  fs.writeFileSync(state + '/meminfo', 'MemTotal: 9 kB\nMemFree: 9 kB\nSwapTotal: 9 kB\nSwapFree: 9 kB\n')
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, slow)
}
process.exitCode = run[tool]()
if (killed && tool === 'swapoff') process.kill(process.pid, 'SIGKILL')
`

const encode = p => p.replace(/[ \t\n\\]/g, c => '\\' + c.charCodeAt(0).toString(8).padStart(3, '0'))
const decode = p => p.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))

// PATH holds the stand-ins and a few text tools: no script under test can reach real swap.
async function lab(t, name, { swaps = {}, shell = 'sh', whileRunning, ...options } = {}) {
  const state = await mkdtemp(join(tmpdir(), 'memory-center-'))
  t.after(() => rm(state, { recursive: true, force: true }))
  const file = path => join(state, path)
  await writeFile(file('stand-in'), STAND_IN, { mode: 0o755 })
  for (const tool of ['findmnt', 'swapoff', 'swapon', 'sync', 'systemctl', 'systemd-escape'])
    await symlink(file('stand-in'), file(tool))
  for (const tool of ['awk', 'cut', 'grep', 'sed', 'sort', 'tail']) await symlink(`/usr/bin/${tool}`, file(tool))
  await writeFile(file('swaps'), 'Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n' + Object.entries(swaps)
    .map(([path, prio]) => `${encode(path).padEnd(39)} file\t\t1000\t\t500\t\t${prio}\n`).join(''))
  await writeFile(file('meminfo'), 'MemTotal:  16000 kB\nMemFree:   3000 kB\nSwapCached: 7 kB\nSwapTotal: 8000 kB\nSwapFree:  6500 kB\n')

  const script = scriptOf(name).replace(/\/proc\/(?:sys\/vm\/)?(swaps|meminfo|drop_caches)\b/g, (_, path) => file(path))
  assert.doesNotMatch(script, /\/proc\//)
  const child = spawn(`/bin/${shell}`, ['-c', script], {
    cwd: state,
    env: {
      PATH: state,
      LAB: JSON.stringify({ state, fstab: {}, units: {}, failOff: [], failOn: [], slow: 0, killed: false, ...options }),
    },
  })
  const out = { stdout: '', stderr: '' }
  for (const stream of ['stdout', 'stderr']) child[stream].on('data', d => { out[stream] += d })
  whileRunning?.(child)
  const code = await new Promise(resolve => child.on('close', resolve))
  const text = path => readFile(file(path), 'utf8').catch(() => '')
  return {
    ...out,
    code,
    swaps: Object.fromEntries((await text('swaps')).trimEnd().split('\n').slice(1).map(line => {
      const [path, , , , prio] = line.split(/\s+/)
      return [decode(path), Number(prio)]
    })),
    calls: (await text('calls')).split('\n').filter(Boolean).map(line => JSON.parse(line)),
    dropped: await text('drop_caches'),
    files: await readdir(state),
  }
}

// zram from zram-generator with a priority, a swap file from fstab without one.
const LAPTOP = {
  swaps: { '/swapfile': -1, '/dev/zram0': 100 },
  fstab: { '/swapfile': 'sw' },
  units: { 'dev-zram0.swap': { device: '/dev/zram0', priority: 100 } },
}

test('compact swap brings back swap that is not in fstab', async t => {
  const r = await lab(t, 'trimSwap', LAPTOP)
  assert.deepEqual(r.swaps, LAPTOP.swaps)
  assert.equal(r.calls.filter(([tool]) => tool === 'swapoff').length, 2)
  assert.equal(r.code, 0)
  assert.equal(r.stderr, '')
})

test('compact swap brings back zram that has no systemd unit', async t => {
  const r = await lab(t, 'trimSwap', { ...LAPTOP, units: {} })
  assert.deepEqual(r.swaps, LAPTOP.swaps)
  assert.equal(r.code, 0)
  assert.equal(r.stderr, '')
})

for (const stuck of Object.keys(LAPTOP.swaps)) {
  test(`compact swap: ${stuck} cannot be turned off, the rest comes back and it says so`, async t => {
    const r = await lab(t, 'trimSwap', { ...LAPTOP, failOff: [stuck] })
    assert.deepEqual(r.swaps, LAPTOP.swaps)
    assert.equal(r.code, 1)
    assert.equal(r.stderr, `swapoff: ${stuck}: swapoff failed: Cannot allocate memory\n`)
  })
}

test('compact swap: a device that does not come back is an error, the others still come back', async t => {
  const swaps = { '/dev/zram0': 100, '/a': 50, '/swapfile': -1 }
  const r = await lab(t, 'trimSwap', { ...LAPTOP, swaps, failOn: ['/dev/zram0'] })
  assert.deepEqual(r.swaps, { '/a': 50, '/swapfile': -1 })
  assert.equal(r.code, 1)
  assert.equal(r.stderr, 'swapon: /dev/zram0: read swap header failed\n')
})

test('compact swap handles every name /proc/swaps can hold', async t => {
  const swaps = {
    '/my swap/2 files': 40,
    '/swap 5': 30,
    '/tab\tand\nline': 20,
    '/back\\040slash\\': 10,
    '/swap*': 9,
    '/$(touch pwned) `touch pwned` "\'; touch pwned #': 8,
    [`/${'long '.repeat(12)}name`]: 7,
  }
  const r = await lab(t, 'trimSwap', { swaps })
  assert.deepEqual(r.swaps, swaps)
  assert.equal(r.stderr, '')
  assert.equal(r.code, 0)
  assert.ok(!r.files.includes('pwned'))
})

test('compact swap does not take one device for another with a similar name', async t => {
  const swaps = { '/mnt/swapfile': 5, '/swapfile': 4, '/swapfile2': 3, '/swap.1': 2, '/swapX1': 1 }
  const r = await lab(t, 'trimSwap', { swaps, failOff: ['/mnt/swapfile', '/swapfile2', '/swapX1'] })
  assert.deepEqual(r.swaps, swaps)
  assert.equal(r.code, 1)
})

test('compact swap keeps the order of devices without a priority of their own', async t => {
  const swaps = { '/c': -3, '/a': -1, '/b': -2, '/z': 100 }
  const r = await lab(t, 'trimSwap', { swaps, fstab: { '/c': 'sw', '/b': 'sw' } })
  assert.deepEqual(r.swaps, swaps)
  assert.equal(r.code, 0)
})

test('compact swap: the priority in use wins over fstab, the discard option is kept', async t => {
  const swaps = { '/a': 50, '/b': -1, '/c': 7 }
  const fstab = { '/a': 'sw,pri=3,nofail', '/b': 'defaults,discard', '/c': 'discard=once,pri=7', '/off': 'sw' }
  const r = await lab(t, 'trimSwap', { swaps, fstab })
  assert.deepEqual(r.swaps, swaps)
  assert.deepEqual(r.calls.filter(([tool]) => tool === 'swapon'), [
    ['swapon', '-p', '50', '--', '/a'],
    ['swapon', '-p', '7', '-o', 'discard=once', '--', '/c'],
    ['swapon', '-o', 'discard', '--', '/b'],
  ])
})

test('compact swap finishes when it is told to stop or the shell goes away', async t => {
  for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) {
    const r = await lab(t, 'trimSwap', {
      ...LAPTOP, slow: 200, whileRunning: child => child.stdout.once('data', () => child.kill(signal)),
    })
    assert.deepEqual(r.swaps, LAPTOP.swaps, signal)
    assert.equal(r.code, 0, signal)
  }
  // bash and dash report a killed swapoff on stderr, which nobody reads any more.
  const r = await lab(t, 'trimSwap', {
    ...LAPTOP, shell: 'bash', killed: true, slow: 100,
    whileRunning: child => child.stdout.once('data', () => { child.stdout.destroy(); child.stderr.destroy() }),
  })
  assert.deepEqual(r.swaps, LAPTOP.swaps)
  assert.equal(r.calls.filter(([tool]) => tool === 'swapoff').length, 2)
  assert.equal(r.code, 1)
})

test('both scripts print the value from before they change anything', async t => {
  assert.equal((await lab(t, 'trimSwap', LAPTOP)).stdout, '1500\n')
  const cache = await lab(t, 'dropCaches')
  assert.equal(cache.stdout, '3000\n')
  assert.equal(cache.dropped, '3\n')
  assert.deepEqual(cache.calls, [['sync']])
  assert.equal(cache.code, 0)
})

// pkexec shows the command line in its password prompt. From more than 80 characters it keeps
// the first 38 and the last 37.
function prompt(name, sh) {
  const line = `${sh} -c ${scriptOf(name)}`
  return line.length > 80 ? `${line.slice(0, 38)} ... ${line.slice(-37)}` : line
}

test('the password prompt says in one line what is about to happen', () => {
  assert.equal(prompt('trimSwap', '/usr/bin/sh'),
    '/usr/bin/sh -c # Turn each swap device ...  off, then on again with its priority')
  assert.equal(prompt('dropCaches', '/usr/bin/sh'),
    '/usr/bin/sh -c # Drop all clean caches ... sync;echo 3 >/proc/sys/vm/drop_caches')
  for (const name of ['trimSwap', 'dropCaches'])
    assert.doesNotMatch(prompt(name, '/bin/sh'), /\n/)
})

// --- what the panel makes of them ------------------------------------------

// The handlers of Actions.qml around a root object, with a log of what they started.
function panel(mem) {
  const started = []
  const root = {
    mem, phase: 'idle', lastAction: '', errorText: '', freedKb: 0, script: '', beforeVal: 0,
    triedSudo: false, pkexecStderr: '', sudoStderr: '',
  }
  const scope = {
    root,
    pkexecProc: { set running(on) { started.push('pkexec') } },
    sudoProc: { set running(on) { started.push('sudo') } },
    settleTimer: { start: () => started.push('settle') },
    failTimer: { start: () => started.push('fail') },
  }
  const compile = code => new Function(...Object.keys(scope), `with (root) { return ${code} }`)(...Object.values(scope))
  const part = (id, pattern) => objectBody(id).match(pattern)?.[1] ?? assert.fail(`${id}: no ${pattern}`)
  return {
    root,
    started,
    run: compile(`(action, cmd) => ${functionBody('run')}`),
    exited: compile(part('pkexecProc', /onExited: ([\s\S]*)\}$/)),
    printed: id => compile(`text => { ${part(id, /stdout: StdioCollector \{\s*onStreamFinished: (.*)/)} }`),
    settled: compile(`() => ${part('settleTimer', /onTriggered: ([\s\S]*)\}$/)}`),
  }
}

for (const id of ['pkexecProc', 'sudoProc']) {
  test(`the freed amount counts from the start of the script, not from the click (${id})`, () => {
    const cache = panel({ memFree: 1000, resample() { this.memFree = 9000 } })
    cache.run('cache', '')
    cache.printed(id)('5000\n')
    cache.settled()
    assert.equal(cache.root.freedKb, 4000)
    assert.equal(cache.root.phase, 'done')

    const swap = panel({ swapUsedKb: 9000, resample() { this.swapUsedKb = 1000 } })
    swap.run('swap', '')
    swap.printed(id)('7000\n')
    swap.settled()
    assert.equal(swap.root.freedKb, 6000)
  })
}

test('sudo is tried when pkexec could not run the script, never when the script failed', () => {
  const after = code => {
    const p = panel({})
    p.run('swap', '')
    p.exited(code, 0)
    return { started: p.started, phase: p.root.phase }
  }
  assert.deepEqual(after(0), { started: ['pkexec', 'settle'], phase: 'running' })
  assert.deepEqual(after(1), { started: ['pkexec', 'fail'], phase: 'running' })
  assert.deepEqual(after(126), { started: ['pkexec'], phase: 'idle' })
  assert.deepEqual(after(127), { started: ['pkexec', 'sudo'], phase: 'running' })
})
