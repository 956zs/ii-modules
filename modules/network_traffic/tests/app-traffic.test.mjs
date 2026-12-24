import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

async function loadLogic() {
  const source = await readFile(new URL('../AppTrafficLogic.js', import.meta.url), 'utf8')
  const context = vm.createContext({})
  vm.runInContext(
    `${source}\nglobalThis.api = { restoreAccounting, ranking, pruneAccounting, drainResolvedPending, finalizePending, pktzTimestampMs, pktzCandidates, pktzCommand, parsePktzLine, commitPktzBatch, excludedTrafficEndpoint, parseSsSockets, commitSsSample, appName, programName, parsePsNames, psNamesCommand, appAccountingSchema, nethogsCommand, localAddresses, nethogsOutgrown, parseNethogsLine, commitNethogsBatch, migrateStatsPeriod }`,
    context,
  )
  return context.api
}

async function loadConfigLogic() {
  const source = await readFile(new URL('../ConfigLogic.js', import.meta.url), 'utf8')
  const context = vm.createContext({})
  vm.runInContext(`${source}\nglobalThis.api = { isConfig, prepareConfig, mergeConfigChanges, decodeSettingIntent }`, context)
  return context.api
}

const configDefaults = {
  updateInterval: 2000,
  excludeRegex: '^lo$',
  displayMode: 'auto',
  autoStackMaxWidth: 1920,
  stackedShowIcons: true,
  statsPeriod: 'today',
  statsPeriodSchema: 1,
  appMonitoring: true,
  pingHost: 'auto',
  breatheThresholdKB: 1024,
  acctState: '',
  appAcctState: '',
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function sum(rows) {
  return rows.reduce((total, row) => ({ rx: total.rx + row.rx, tx: total.tx + row.tx }), { rx: 0, tx: 0 })
}

test('persisted day, month, and boot totals expire at their boundaries', async () => {
  const logic = await loadLogic()
  const stored = JSON.stringify({
    v: 2,
    bootId: 'current-boot',
    apps: [{
      n: 'browser', dk: '2026-07-27', drx: 1000, dtx: 200,
      mk: '2026-06', mrx: 5000, mtx: 700, brx: 9000, btx: 1100,
    }],
  })
  const now = new Date(2026, 6, 28, 12, 0, 0)
  const acct = plain(logic.restoreAccounting(stored, 'current-boot', now))

  assert.deepEqual(plain(logic.ranking(acct, 'today', now)), [])
  assert.deepEqual(plain(logic.ranking(acct, 'month', now)), [])
  assert.deepEqual(plain(logic.ranking(acct, 'boot', now)), [
    { name: 'browser', rx: 9000, tx: 1100 },
  ])
})

test('malformed and empty persisted accounting restore safely', async () => {
  const logic = await loadLogic()
  const now = new Date(2026, 6, 28, 12, 0, 0)
  assert.deepEqual(plain(logic.restoreAccounting('', 'boot', now)), {})
  assert.deepEqual(plain(logic.restoreAccounting('{bad', 'boot', now)), {})
  assert.deepEqual(plain(logic.restoreAccounting('{"apps":{}}', 'boot', now)), {})
  assert.deepEqual(plain(logic.ranking(null, 'today', now)), [])

  const damaged = JSON.stringify({
    v: 2,
    bootId: 'boot',
    apps: [
      { n: 'bad', dk: '2026-07-28', drx: null, dtx: -1, mk: '2026-07', mrx: 'NaN', mtx: null, brx: null, btx: -2 },
      { n: '', drx: 10 },
      null,
    ],
  })
  assert.deepEqual(plain(logic.restoreAccounting(damaged, 'boot', now)), {
    bad: { dk: '2026-07-28', drx: 0, dtx: 0, mk: '2026-07', mrx: 0, mtx: 0, brx: 0, btx: 0 },
  })
})

test('per-app accounting from schema 1 and unknown schemas is discarded on restore', async () => {
  const logic = await loadLogic()
  const now = new Date(2026, 6, 28, 12, 0, 0)
  const apps = [{
    n: 'browser', dk: '2026-07-28', drx: 900, dtx: 90,
    mk: '2026-07', mrx: 5000, mtx: 500, brx: 900, btx: 90,
  }]
  assert.equal(logic.appAccountingSchema(), 2)
  for (const v of [undefined, 1, 3, '2']) {
    assert.deepEqual(plain(logic.restoreAccounting(JSON.stringify({ v, bootId: 'boot', apps }), 'boot', now)), {})
  }
  assert.deepEqual(Object.keys(plain(logic.restoreAccounting(JSON.stringify({ v: 2, bootId: 'boot', apps }), 'boot', now))), ['browser'])
})

test('restore clamps a current day into its month when the stored month key is stale', async () => {
  const logic = await loadLogic()
  const now = new Date(2026, 6, 28, 12, 0, 0)
  const stored = JSON.stringify({
    v: 2,
    bootId: 'boot',
    apps: [{
      n: 'browser', dk: '2026-07-28', drx: 900, dtx: 90,
      mk: '2026-06', mrx: 5000, mtx: 500, brx: 900, btx: 90,
    }],
  })

  assert.deepEqual(plain(logic.restoreAccounting(stored, 'boot', now)), {
    browser: {
      dk: '2026-07-28', drx: 900, dtx: 90,
      mk: '2026-07', mrx: 900, mtx: 90, brx: 900, btx: 90,
    },
  })
})

test('pktz RFC3339Nano timestamps normalize to millisecond frame time', async () => {
  const logic = await loadLogic()
  assert.equal(logic.pktzTimestampMs('2026-07-29T00:06:22.956315598Z'), 1785283582956)
  assert.equal(logic.pktzTimestampMs('2026-07-29T00:06:22Z'), 1785283582000)
  assert.equal(logic.pktzTimestampMs(''), -1)
  assert.equal(logic.pktzTimestampMs('2026-07-29 00:06:22Z'), -1)
})

test('pktz command requests the stable NDJSON stream', async () => {
  const logic = await loadLogic()
  assert.deepEqual(plain(logic.pktzCandidates('/home/tester')), [
    'pktz',
    '/home/tester/go/bin/pktz',
    '/home/tester/.local/bin/pktz',
  ])
  assert.deepEqual(plain(logic.pktzCandidates('')), ['pktz'])
  assert.deepEqual(plain(logic.pktzCommand('/tmp/pktz')), ['/tmp/pktz', '--log'])
})

test('pktz cumulative NDJSON accounts every byte since pktz started exactly once', async () => {
  const logic = await loadLogic()
  const trace = await readFile(new URL('./fixtures/pktz-process.ndjson', import.meta.url), 'utf8')
  const names = { 25186: 'spotify', 31415: 'udp-client' }
  let batch = []
  let timestamp = ''
  let state = { lastCum: {}, connCum: {} }
  const total = {}
  const commit = elapsed => {
    state = logic.commitPktzBatch(batch, state.lastCum, state.connCum, elapsed, names, {})
    for (const row of plain(state.accounting)) {
      total[row.name] = total[row.name] ?? { rx: 0, tx: 0 }
      total[row.name].rx += row.rx
      total[row.name].tx += row.tx
    }
    batch = []
  }

  for (const line of trace.split('\n')) {
    const parsed = logic.parsePktzLine(line)
    if (!parsed) continue
    if (timestamp !== '' && parsed.ts !== timestamp) commit(0)
    timestamp = parsed.ts
    batch.push(parsed)
  }
  commit(0.5)

  // Final cumulative counters: nothing lost to a first-sight baseline.
  assert.deepEqual(total, {
    spotify: { rx: 2200, tx: 400 },
    'udp-client': { rx: 500, tx: 150 },
  })
  assert.deepEqual(plain(state.rates), [
    { name: 'spotify', down: 2400, up: 400 },
    { name: 'udp-client', down: 800, up: 200 },
  ])
})

test('pktz PID baselines survive skipped frames so a returning PID is not counted twice', async () => {
  const logic = await loadLogic()
  const names = { 1: 'one', 2: 'two' }
  let state = logic.commitPktzBatch([
    { pid: '1', comm: 'one', rx: 100, tx: 10 },
    { pid: '2', comm: 'two', rx: 200, tx: 20 },
  ], {}, {}, 0, names, {})
  assert.deepEqual(plain(state.accounting), [
    { name: 'one', rx: 100, tx: 10 },
    { name: 'two', rx: 200, tx: 20 },
  ])
  state = logic.commitPktzBatch([
    { pid: '1', comm: 'one', rx: 150, tx: 15 },
  ], state.lastCum, {}, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'one', rx: 50, tx: 5 }])
  assert.deepEqual(plain(state.lastCum), {
    1: { rx: 150, tx: 15, comm: 'one' },
    2: { rx: 200, tx: 20, comm: 'two' },
  })

  state = logic.commitPktzBatch([
    { pid: '2', comm: 'two', rx: 260, tx: 30 },
  ], state.lastCum, {}, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'two', rx: 60, tx: 10 }])
})

test('pktz parser rejects malformed records and a shrunk counter is credited from zero', async () => {
  const logic = await loadLogic()
  assert.equal(logic.parsePktzLine(null), null)
  assert.equal(logic.parsePktzLine(''), null)
  assert.equal(logic.parsePktzLine('{bad'), null)
  assert.equal(logic.parsePktzLine('{"type":"conn","pid":1}'), null)
  assert.equal(logic.parsePktzLine('{"type":"process","ts":"bad","pid":1,"comm":"app","rx_bps":1,"tx_bps":2,"rx_bytes":1,"tx_bytes":2,"conns":1}'), null)
  assert.equal(logic.parsePktzLine('{"type":"process","ts":"t","pid":0,"comm":"app","rx_bytes":1,"tx_bytes":2}'), null)
  assert.equal(logic.parsePktzLine('{"type":"process","ts":"t","pid":1,"comm":"","rx_bytes":1,"tx_bytes":2}'), null)
  assert.equal(logic.parsePktzLine('{"type":"process","ts":"t","pid":1,"comm":"app","rx_bytes":-1,"tx_bytes":2}'), null)

  const names = { 42: 'app' }
  const first = logic.parsePktzLine('{"type":"process","ts":"2026-07-29T00:00:00Z","pid":42,"comm":"app","rx_bps":1,"tx_bps":2,"rx_bytes":1000,"tx_bytes":500,"conns":1}')
  let state = logic.commitPktzBatch([first], {}, {}, 0, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 1000, tx: 500 }])

  // An LRU-evicted kernel counter is recreated at zero: its new value is new
  // traffic, never a negative delta.
  const shrunk = logic.parsePktzLine('{"type":"process","ts":"2026-07-29T00:00:00.5Z","pid":42,"comm":"app","rx_bps":999999,"tx_bps":999999,"rx_bytes":20,"tx_bytes":10,"conns":1}')
  state = logic.commitPktzBatch([shrunk], state.lastCum, {}, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 20, tx: 10 }])
  assert.deepEqual(plain(state.rates), [{ name: 'app', down: 40, up: 20 }])

  const resumed = logic.parsePktzLine('{"type":"process","ts":"2026-07-29T00:00:01.5Z","pid":42,"comm":"app","rx_bps":999999,"tx_bps":999999,"rx_bytes":50,"tx_bytes":20,"conns":1}')
  state = logic.commitPktzBatch([resumed], state.lastCum, {}, 1, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 30, tx: 10 }])
  assert.deepEqual(plain(state.rates), [{ name: 'app', down: 30, up: 10 }])
})

test('pktz names come from ps and fall back to the truncated comm when the process is gone', async () => {
  const logic = await loadLogic()
  const entry = { pid: '7', comm: 'laptop-monitor-', rx: 300, tx: 900 }
  let state = logic.commitPktzBatch([entry], {}, {}, 0, {}, {})
  assert.deepEqual(plain(state.accounting), [])
  assert.deepEqual(plain(state.unresolvedPids), ['7'])
  assert.deepEqual(plain(state.pendingDelta), { 7: { pid: '7', rx: 300, tx: 900, fallback: 'laptop-monitor-' } })

  const resolved = plain(logic.drainResolvedPending(state.pendingDelta, { 7: 'laptop-monitor-agent' }, ['7'], '__unattributed_process'))
  assert.deepEqual(resolved.accounting, [{ name: 'laptop-monitor-agent', rx: 300, tx: 900 }])
  assert.deepEqual(resolved.pendingDelta, {})

  const exited = plain(logic.drainResolvedPending(state.pendingDelta, {}, ['7'], '__unattributed_process'))
  assert.deepEqual(exited.accounting, [{ name: 'laptop-monitor-', rx: 300, tx: 900 }])

  // A frame without the PID settles its parked bytes under the comm.
  state = logic.commitPktzBatch([], state.lastCum, {}, 0.5, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: 'laptop-monitor-', rx: 300, tx: 900 }])
  assert.deepEqual(plain(state.pendingDelta), {})
})

test('pktz drops a resolved name when the PID execs into another program', async () => {
  const logic = await loadLogic()
  let state = logic.commitPktzBatch([{ pid: '9', comm: 'bash', rx: 10, tx: 10 }], {}, {}, 0, { 9: 'bash' }, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'bash', rx: 10, tx: 10 }])
  state = logic.commitPktzBatch([{ pid: '9', comm: 'curl', rx: 70, tx: 20 }], state.lastCum, {}, 0.5, state.commByPid, {})
  assert.deepEqual(plain(state.accounting), [])
  assert.deepEqual(plain(state.commByPid), {})
  assert.deepEqual(plain(state.unresolvedPids), ['9'])
  assert.deepEqual(plain(state.pendingDelta), { 9: { pid: '9', rx: 60, tx: 10, fallback: 'curl' } })
})

test('pktz conn records parse for TCP with state and UDP without, rejecting malformed ones', async () => {
  const logic = await loadLogic()
  const tcp = logic.parsePktzLine('{"type":"conn","ts":"2026-08-24T00:00:00Z","pid":7,"comm":"app","src_ip":"192.168.0.2","src_port":50000,"dst_ip":"1.2.3.4","dst_port":443,"proto":"TCP","state":"ESTABLISHED","rx_bps":0,"tx_bps":0,"rx_bytes":10,"tx_bytes":20}')
  assert.deepEqual(plain(tcp), { kind: 'conn', ts: '2026-08-24T00:00:00Z', pid: '7', comm: 'app', src: '192.168.0.2', sport: 50000, dst: '1.2.3.4', dport: 443, proto: 'TCP', rx: 10, tx: 20 })
  const udp = logic.parsePktzLine('{"type":"conn","ts":"2026-08-24T00:00:00Z","pid":7,"comm":"app","src_ip":"192.168.0.2","src_port":50001,"dst_ip":"8.8.8.8","dst_port":53,"proto":"UDP","rx_bps":0,"tx_bps":0,"rx_bytes":1,"tx_bytes":2}')
  assert.equal(udp.kind, 'conn')
  assert.equal(udp.proto, 'UDP')
  assert.equal(logic.parsePktzLine('{"type":"conn","ts":"2026-08-24T00:00:00Z","pid":7,"comm":"app","src_ip":"","src_port":1,"dst_ip":"1.2.3.4","dst_port":2,"proto":"TCP","rx_bps":0,"tx_bps":0,"rx_bytes":1,"tx_bytes":2}'), null)
  assert.equal(logic.parsePktzLine('{"type":"conn","ts":"2026-08-24T00:00:00Z","pid":7,"comm":"app","src_ip":"1.2.3.4","src_port":-1,"dst_ip":"1.2.3.4","dst_port":2,"proto":"TCP","rx_bps":0,"tx_bps":0,"rx_bytes":1,"tx_bytes":2}'), null)
  assert.equal(logic.parsePktzLine('{"type":"conn","ts":"2026-08-24T00:00:00Z","pid":7,"comm":"app","src_ip":"1.2.3.4","src_port":1,"dst_ip":"1.2.3.4","dst_port":2,"proto":"","rx_bps":0,"tx_bps":0,"rx_bytes":1,"tx_bytes":2}'), null)
})

test('excluded endpoints cover loopback, mapped loopback, and tailscale ranges only', async () => {
  const logic = await loadLogic()
  assert.equal(logic.excludedTrafficEndpoint('127.0.0.1'), true)
  assert.equal(logic.excludedTrafficEndpoint('127.8.9.10'), true)
  assert.equal(logic.excludedTrafficEndpoint('::1'), true)
  assert.equal(logic.excludedTrafficEndpoint('::ffff:127.0.0.1'), true)
  assert.equal(logic.excludedTrafficEndpoint('100.64.0.1'), true)
  assert.equal(logic.excludedTrafficEndpoint('100.127.255.254'), true)
  assert.equal(logic.excludedTrafficEndpoint('fd7a:115c:a1e0::1234'), true)
  assert.equal(logic.excludedTrafficEndpoint('100.63.255.255'), false)
  assert.equal(logic.excludedTrafficEndpoint('100.128.0.1'), false)
  assert.equal(logic.excludedTrafficEndpoint('192.168.0.131'), false)
  assert.equal(logic.excludedTrafficEndpoint('8.8.8.8'), false)
  assert.equal(logic.excludedTrafficEndpoint(''), false)
  assert.equal(logic.excludedTrafficEndpoint(null), false)
})

test('loopback conn deltas are carved out of pktz process deltas', async () => {
  const logic = await loadLogic()
  const names = { 9: 'proxy' }
  const conn = (rx, tx) => ({ kind: 'conn', pid: '9', comm: 'proxy', src: '127.0.0.1', sport: 4000, dst: '127.0.0.1', dport: 5000, proto: 'TCP', rx, tx })
  const wan = (rx, tx) => ({ kind: 'conn', pid: '9', comm: 'proxy', src: '192.168.0.2', sport: 4001, dst: '1.2.3.4', dport: 443, proto: 'TCP', rx, tx })
  let state = logic.commitPktzBatch([
    { pid: '9', comm: 'proxy', rx: 1000, tx: 1000 }, conn(600, 600), wan(400, 400),
  ], {}, {}, 0, names, {})
  // First sight: full process counter minus the full loopback conn counter.
  assert.deepEqual(plain(state.accounting), [{ name: 'proxy', rx: 400, tx: 400 }])

  state = logic.commitPktzBatch([
    { pid: '9', comm: 'proxy', rx: 1500, tx: 1400 }, conn(900, 850), wan(600, 550),
  ], state.lastCum, state.connCum, 0.5, names, {})
  // process delta rx 500 minus loopback conn delta 300 = 200; tx 400-250=150.
  assert.deepEqual(plain(state.accounting), [{ name: 'proxy', rx: 200, tx: 150 }])
  assert.deepEqual(plain(state.rates), [{ name: 'proxy', down: 400, up: 300 }])
})

test('a first-sighted loopback conn on an established process subtracts its full bytes', async () => {
  const logic = await loadLogic()
  const names = { 9: 'proxy' }
  let state = logic.commitPktzBatch([
    { pid: '9', comm: 'proxy', rx: 100, tx: 100 },
  ], {}, {}, 0, names, {})
  state = logic.commitPktzBatch([
    { pid: '9', comm: 'proxy', rx: 400, tx: 400 },
    { kind: 'conn', pid: '9', comm: 'proxy', src: '127.0.0.1', sport: 1, dst: '127.0.0.1', dport: 2, proto: 'TCP', rx: 250, tx: 300 },
  ], state.lastCum, state.connCum, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'proxy', rx: 50, tx: 0 }])
})

test('excluded conn subtraction clamps at zero and conn counter shrink resets its baseline', async () => {
  const logic = await loadLogic()
  const names = { 3: 'app' }
  const lo = (rx, tx) => ({ kind: 'conn', pid: '3', comm: 'app', src: '::1', sport: 1, dst: '::1', dport: 2, proto: 'TCP', rx, tx })
  let state = logic.commitPktzBatch([
    { pid: '3', comm: 'app', rx: 100, tx: 100 }, lo(90, 90),
  ], {}, {}, 0, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 10, tx: 10 }])
  // Oversubtraction (conn eviction return) clamps instead of going negative.
  state = logic.commitPktzBatch([
    { pid: '3', comm: 'app', rx: 150, tx: 150 },
    { kind: 'conn', pid: '3', comm: 'app', src: '::1', sport: 9, dst: '::1', dport: 8, proto: 'TCP', rx: 400, tx: 400 },
  ], state.lastCum, state.connCum, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [])

  // Conn counter shrink: fresh baseline, no subtraction, process delta intact.
  state = logic.commitPktzBatch([
    { pid: '3', comm: 'app', rx: 260, tx: 260 },
    { kind: 'conn', pid: '3', comm: 'app', src: '::1', sport: 9, dst: '::1', dport: 8, proto: 'TCP', rx: 5, tx: 5 },
  ], state.lastCum, state.connCum, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 110, tx: 110 }])
})

test('processes without conn coverage keep their full process deltas', async () => {
  const logic = await loadLogic()
  const names = { 5: 'daemon' }
  let state = logic.commitPktzBatch([
    { pid: '5', comm: 'daemon', rx: 10, tx: 10 },
  ], {}, {}, 0, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'daemon', rx: 10, tx: 10 }])
  state = logic.commitPktzBatch([
    { pid: '5', comm: 'daemon', rx: 40, tx: 25 },
  ], state.lastCum, state.connCum, 0.5, names, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'daemon', rx: 30, tx: 15 }])
})

test('ss sockets skip loopback and tailscale endpoints and are keyed per socket', async () => {
  const logic = await loadLogic()
  const text = [
    'ESTAB 0 0 192.168.0.131:54070 101.91.134.222:443 users:(("chrome",pid=1,fd=9))',
    '\t cubic wscale:8,7 bytes_sent:1000 bytes_received:5000',
    'ESTAB 0 0 127.0.0.1:6463 127.0.0.1:39572 users:(("Discord",pid=2,fd=3))',
    '\t cubic bytes_sent:7777 bytes_received:8888',
    'ESTAB 0 0 [::1]:8080 [::1]:9090 users:(("proxy",pid=3,fd=4))',
    '\t cubic bytes_sent:100 bytes_received:100',
    'ESTAB 0 0 100.64.0.5:1111 100.64.0.9:2222 users:(("tsapp",pid=4,fd=5))',
    '\t cubic bytes_sent:50 bytes_received:60',
    'ESTAB 0 0 192.168.0.131:50000 8.8.8.8:443 users:(("chrome",pid=1,fd=10))',
    '\t cubic bytes_sent:200 bytes_received:300',
  ].join('\n')
  assert.deepEqual(plain(logic.parseSsSockets(text)), {
    '1|192.168.0.131:54070|101.91.134.222:443': { name: 'chrome', rx: 5000, tx: 1000 },
    '1|192.168.0.131:50000|8.8.8.8:443': { name: 'chrome', rx: 300, tx: 200 },
  })
  assert.deepEqual(plain(logic.parseSsSockets('')), {})
  assert.deepEqual(plain(logic.parseSsSockets(null)), {})
})

test('ss samples baseline existing sockets and credit sockets opened between polls in full', async () => {
  const logic = await loadLogic()
  const first = {
    a: { name: 'chrome', rx: 5000, tx: 1000 },
    b: { name: 'chrome', rx: 300, tx: 200 },
  }
  assert.deepEqual(plain(logic.commitSsSample(null, first, 2)), { accounting: [], rates: [] })

  // Socket b closed and c opened: the name-level sum would shrink and hide c.
  const second = {
    a: { name: 'chrome', rx: 5400, tx: 1100 },
    c: { name: 'chrome', rx: 800, tx: 100 },
  }
  const result = plain(logic.commitSsSample(first, second, 2))
  assert.deepEqual(result.accounting, [{ name: 'chrome', rx: 1200, tx: 200 }])
  assert.deepEqual(result.rates, [{ name: 'chrome', down: 600, up: 100 }])
  assert.deepEqual(plain(logic.commitSsSample(second, second, 2)), { accounting: [], rates: [] })
})

test('collector requests TCP and UDP cumulative bytes', async () => {
  const logic = await loadLogic()
  const command = plain(logic.nethogsCommand(2))
  assert.deepEqual(command.slice(0, 5), ['stdbuf', '-oL', 'nethogs', '-t', '-C'])
  assert.deepEqual(command.slice(5), ['-v', '2', '-d', '2'])
})

test('local addresses come from the kernel tables without IPv6 loopback and link-local ones', async () => {
  const logic = await loadLogic()
  // Main and Local both list a trie; only /32 host LOCAL leaves are own addresses.
  const fibTrie = [
    'Main:',
    '  +-- 0.0.0.0/0 3 0 5',
    '     |-- 0.0.0.0',
    '        /0 universe UNICAST',
    '     +-- 192.0.2.0/24 2 0 2',
    '        |-- 192.0.2.0',
    '           /24 link UNICAST',
    '     |-- 198.51.100.7',
    '        /32 link UNICAST',
    'Local:',
    '     +-- 127.0.0.0/8 2 0 2',
    '        |-- 127.0.0.0',
    '           /8 host LOCAL',
    '        |-- 127.0.0.1',
    '           /32 host LOCAL',
    '     +-- 192.0.2.0/24 2 0 2',
    '        |-- 192.0.2.10',
    '           /32 host LOCAL',
    '        |-- 192.0.2.77',
    '           /32 host LOCAL',
    '        |-- 192.0.2.255',
    '           /32 link BROADCAST',
  ].join('\n')
  const inet6 = [
    '00000000000000000000000000000001 01 80 10 80       lo',
    'fe800000000000000000000000000001 02 40 20 80    wlan0',
    '20010db8000000000000000000000001 02 40 00 80    wlan0',
    'fd000000000000000000000000000001 03 40 00 80     tun0',
    '',
  ].join('\n')
  assert.deepEqual(plain(logic.localAddresses(fibTrie, inet6)), [
    '192.0.2.0 subnet', '127.0.0.1', '192.0.2.10', '192.0.2.77',
    '20010db8000000000000000000000001 wlan0', 'fd000000000000000000000000000001 tun0',
  ])
  assert.deepEqual(plain(logic.localAddresses(fibTrie.split('Local:')[0], inet6.split('\n').slice(0, 2).join('\n'))), ['192.0.2.0 subnet'])
  for (const nothing of ['', null, undefined])
    assert.deepEqual(plain(logic.localAddresses(nothing, nothing)), [])
})

test('nethogs is renewed for its output or its memory, at most once a minute', async () => {
  const logic = await loadLogic()
  const status = kb => () => `Name:\tnethogs\nVmHWM:\t  999999 kB\nVmRSS:\t  ${kb} kB\nRssAnon:\t  999999 kB\n`
  const unread = () => assert.fail('the status file is read without need')
  assert.equal(logic.nethogsOutgrown(60000, 200, status(131072)), false)
  assert.equal(logic.nethogsOutgrown(60000, 201, unread), true)
  assert.equal(logic.nethogsOutgrown(60000, 20, status(131073)), true)
  assert.equal(logic.nethogsOutgrown(59999, 20, unread), false)
  assert.equal(logic.nethogsOutgrown(59999, 5000, unread), false)
  assert.equal(logic.nethogsOutgrown(-5000, 5000, unread), false, 'the clock was set back')
  for (const nothing of ['', null, undefined])
    assert.equal(logic.nethogsOutgrown(60000, 20, () => nothing), false)
  assert.equal(logic.nethogsOutgrown(undefined, 5000, unread), false)
})

test('nethogs trace accounts every reported byte exactly once', async () => {
  const logic = await loadLogic()
  const trace = await readFile(new URL('./fixtures/nethogs-v2.trace', import.meta.url), 'utf8')
  let batch = []
  let lastCum = {}
  let pendingDelta = {}
  let result = null
  let refresh = 0
  const total = {}

  for (const line of trace.split('\n')) {
    const parsed = logic.parseNethogsLine(line)
    if (!parsed) continue
    if (parsed.refresh) {
      result = logic.commitNethogsBatch(batch, lastCum, refresh === 0 ? 0 : 2, { 303: 'electron-app' }, pendingDelta)
      lastCum = result.lastCum
      pendingDelta = result.pendingDelta
      for (const row of plain(result.accounting)) {
        total[row.name] = total[row.name] ?? { rx: 0, tx: 0 }
        total[row.name].rx += row.rx
        total[row.name].tx += row.tx
      }
      batch = []
      refresh++
    } else {
      batch.push(parsed)
    }
  }

  // nethogs counters start at zero with nethogs, so the final counters are the
  // exact totals; nothing is lost to a first-sight baseline.
  assert.deepEqual(total, {
    browser: { rx: 3500, tx: 1800 },
    'udp-client': { rx: 4200, tx: 700 },
    'electron-app': { rx: 440, tx: 160 },
  })
  assert.deepEqual(plain(pendingDelta), {})
  assert.deepEqual(plain(result.rates), [
    { name: 'udp-client', down: 600, up: 100 },
    { name: 'browser', down: 450, up: 200 },
    { name: 'electron-app', down: 120, up: 30 },
  ])
})

test('a short-lived process seen in a single refresh is fully credited', async () => {
  const logic = await loadLogic()
  let state = logic.commitNethogsBatch([
    logic.parseNethogsLine('/usr/bin/app/1/1000\t10\t20'),
  ], {}, 0, {}, {})
  state = logic.commitNethogsBatch([
    logic.parseNethogsLine('/usr/bin/app/1/1000\t10\t20'),
    logic.parseNethogsLine('/usr/bin/curl/2/1000\t49940\t8075820'),
  ], state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: 'curl', rx: 8075820, tx: 49940 }])
})

test('empty, null, boundary, and malformed input are handled deterministically', async () => {
  const logic = await loadLogic()
  assert.equal(logic.parseNethogsLine(null), null)
  assert.equal(logic.parseNethogsLine(''), null)
  assert.deepEqual(plain(logic.parseNethogsLine('Refreshing:')), { refresh: true })
  assert.equal(logic.parseNethogsLine('not a nethogs row'), null)
  assert.equal(logic.parseNethogsLine('/usr/bin/app/1/1000\tNaN\t12'), null)
  assert.equal(logic.parseNethogsLine('/usr/bin/app/1/1000\t-1\t12'), null)
  assert.equal(logic.parseNethogsLine('unknown SCTP/0/0\t10\t20'), null)
  assert.equal(logic.parseNethogsLine('unknown UDP/1/0\t10\t20'), null)
  assert.deepEqual(plain(logic.parseNethogsLine('unknown TCP/0/0\t10\t20')), {
    cmdline: '__unattributed_tcp', pid: '0', rx: 20, tx: 10,
  })
})

test('unknown TCP and UDP use independent cumulative deltas and preserve direction', async () => {
  const logic = await loadLogic()
  const first = [
    logic.parseNethogsLine('unknown TCP/0/0\t100\t500'),
    logic.parseNethogsLine('unknown UDP/0/0\t300\t900'),
  ]
  let state = logic.commitNethogsBatch(first, {}, 0, {}, {})

  const second = [
    logic.parseNethogsLine('unknown TCP/0/0\t140\t620'),
    logic.parseNethogsLine('unknown UDP/0/0\t500\t2100'),
  ]
  state = logic.commitNethogsBatch(second, state.lastCum, 2, {}, state.pendingDelta)

  assert.deepEqual(plain(state.accounting), [
    { name: '__unattributed_tcp', rx: 120, tx: 40 },
    { name: '__unattributed_udp', rx: 1200, tx: 200 },
  ])
  assert.deepEqual(plain(state.rates), [
    { name: '__unattributed_udp', down: 600, up: 100 },
    { name: '__unattributed_tcp', down: 60, up: 20 },
  ])
})

test('Spotify trace keeps unattributed QUIC bytes without assigning them to Spotify', async () => {
  const logic = await loadLogic()
  const first = [
    logic.parseNethogsLine('/opt/spotify/spotify/25186/1000\t100\t200'),
    logic.parseNethogsLine('unknown UDP/0/0\t300\t900'),
  ]
  let state = logic.commitNethogsBatch(first, {}, 0, {}, {})

  const second = [
    logic.parseNethogsLine('/opt/spotify/spotify/25186/1000\t160\t440'),
    logic.parseNethogsLine('unknown UDP/0/0\t500\t2100'),
  ]
  state = logic.commitNethogsBatch(second, state.lastCum, 2, {}, state.pendingDelta)

  assert.deepEqual(plain(state.accounting), [
    { name: 'spotify', rx: 240, tx: 60 },
    { name: '__unattributed_udp', rx: 1200, tx: 200 },
  ])
  assert.deepEqual(sum(plain(state.accounting)), { rx: 1440, tx: 260 })
})

test('stats period migration uses stored schema presence and preserves deliberate boot', async () => {
  const logic = await loadLogic()
  assert.deepEqual(plain(logic.migrateStatsPeriod('{"statsPeriod":"boot"}', 'boot', 1)), {
    statsPeriod: 'today', statsPeriodSchema: 1,
  })
  assert.deepEqual(plain(logic.migrateStatsPeriod('{"statsPeriod":"boot","statsPeriodSchema":1}', 'boot', 1)), {
    statsPeriod: 'boot', statsPeriodSchema: 1,
  })
  assert.deepEqual(plain(logic.migrateStatsPeriod('', '', undefined)), {
    statsPeriod: 'today', statsPeriodSchema: 1,
  })
  assert.deepEqual(plain(logic.migrateStatsPeriod('{bad', null, -1)), {
    statsPeriod: 'today', statsPeriodSchema: 1,
  })
  assert.deepEqual(plain(logic.migrateStatsPeriod('{"statsPeriod":"week","statsPeriodSchema":2}', 'today', 1)), {
    statsPeriod: 'week', statsPeriodSchema: 2,
  })
})

test('settings changes merge against latest disk accounting instead of a stale adapter snapshot', async () => {
  const logic = await loadConfigLogic()
  const latest = JSON.stringify({
    ...configDefaults,
    pingHost: 'old.example',
    acctState: 'acct-new',
    appAcctState: 'apps-new',
  })
  const result = plain(logic.mergeConfigChanges(
    latest,
    { pingHost: 'new.example', acctState: 'acct-old' },
    false,
  ))

  assert.equal(result.changed, true)
  assert.deepEqual(JSON.parse(result.serialized), {
    ...configDefaults,
    pingHost: 'new.example',
    acctState: 'acct-new',
    appAcctState: 'apps-new',
  })
})

test('only an owner can merge accounting changes while settings remain writable', async () => {
  const logic = await loadConfigLogic()
  const latest = JSON.stringify({ ...configDefaults, acctState: 'owner-acct', appAcctState: 'owner-apps' })
  const secondary = plain(logic.mergeConfigChanges(
    latest,
    { displayMode: 'stacked', acctState: 'stale-acct', appAcctState: 'stale-apps' },
    false,
  ))
  assert.deepEqual(JSON.parse(secondary.serialized), {
    ...configDefaults,
    displayMode: 'stacked',
    acctState: 'owner-acct',
    appAcctState: 'owner-apps',
  })
  const owner = plain(logic.mergeConfigChanges(latest, { acctState: 'next-acct' }, true))
  assert.equal(JSON.parse(owner.serialized).acctState, 'next-acct')
})

test('future schema fields survive load, materialization, and later settings writes', async () => {
  const logic = await loadConfigLogic()
  const futureRaw = JSON.stringify({
    statsPeriod: 'week', statsPeriodSchema: 3,
    futureMode: { rollingDays: 7 }, acctState: 'acct-current',
  })
  const prepared = plain(logic.prepareConfig(futureRaw, configDefaults, true, 1))
  assert.equal(prepared.futureSchema, true)
  assert.equal(prepared.shouldWrite, false)
  assert.equal(prepared.serialized, futureRaw)
  assert.equal(prepared.values.statsPeriod, 'week')
  assert.equal(prepared.values.updateInterval, 2000)

  const changed = plain(logic.mergeConfigChanges(futureRaw, { pingHost: 'dns.example' }, false))
  assert.deepEqual(JSON.parse(changed.serialized), {
    statsPeriod: 'week', statsPeriodSchema: 3,
    futureMode: { rollingDays: 7 }, acctState: 'acct-current', pingHost: 'dns.example',
  })
})

test('only a JSON object counts as a readable config', async () => {
  const logic = await loadConfigLogic()
  for (const readable of ['{}', ' {"displayMode":"auto"}\n', JSON.stringify(configDefaults)])
    assert.equal(logic.isConfig(readable), true, readable)
  for (const broken of ['', '{', '{"displayMode":"au', '{"a":1,}', 'null', '[]', '3', undefined, null])
    assert.equal(logic.isConfig(broken), false, String(broken))
})

test('config preparation handles empty and malformed input safely', async () => {
  const logic = await loadConfigLogic()
  for (const serialized of ['', '{bad', 'null', '[]']) {
    const prepared = plain(logic.prepareConfig(serialized, configDefaults, false, 1))
    assert.equal(prepared.futureSchema, false)
    assert.equal(prepared.shouldWrite, false)
    assert.deepEqual(prepared.values, configDefaults)
  }
  const ignored = plain(logic.mergeConfigChanges('{bad', { acctState: 'not-owner' }, false))
  assert.equal(ignored.changed, false)
  assert.deepEqual(JSON.parse(ignored.serialized), {})
})

test('legacy boot default migrates before owner write without removing boot selection', async () => {
  const configSource = await readFile(new URL('../ConfigLoader.qml', import.meta.url), 'utf8')
  const barSource = await readFile(new URL('../bar.qml', import.meta.url), 'utf8')

  assert.match(configSource, /property string statsPeriod: "today"/)
  assert.match(configSource, /property int statsPeriodSchema: 1/)
  assert.match(configSource, /property bool materializing: true/)
  const fileChangedBody = configSource.match(/onFileChanged: \{([\s\S]*?)\n    \}/)?.[1] ?? ''
  assert.match(fileChangedBody, /root\.reloadDelay\.restart\(\)/)
  assert.doesNotMatch(fileChangedBody, /ready = false|reload\(\)|materializing/)
  assert.doesNotMatch(configSource, /writeAdapter\(\)/)
  assert.match(configSource, /ConfigLogic\.prepareConfig\([^\n]*root\.defaults, root\.owner, 1\)/)
  assert.match(configSource, /if \(root\.owner \|\| root\.ownerReady\)\s+root\.setText\(prepared\.serialized\)/)
  assert.match(barSource, /cfg\.options\.statsPeriod === "boot"[\s\S]*\? cfg\.options\.statsPeriod : "today"/)
  const migrationBody = configSource.match(/function migrateStatsPeriod\(\) \{([\s\S]*?)\n    \}/)?.[1] ?? ''
  assert.doesNotMatch(migrationBody, /acctState\s*=/)
  assert.doesNotMatch(migrationBody, /appAcctState\s*=/)
})

test('setting intents accept only the public typed allowlist and exact boundaries', async () => {
  const logic = await loadConfigLogic()
  const accepted = [
    ['displayMode', '"auto"', 'auto'],
    ['displayMode', '"stacked"', 'stacked'],
    ['displayMode', '"horizontal"', 'horizontal'],
    ['autoStackMaxWidth', '800', 800],
    ['autoStackMaxWidth', '7680', 7680],
    ['stackedShowIcons', 'false', false],
    ['statsPeriod', '"boot"', 'boot'],
    ['statsPeriod', '"today"', 'today'],
    ['statsPeriod', '"month"', 'month'],
    ['appMonitoring', 'true', true],
    ['updateInterval', '500', 500],
    ['updateInterval', '10000', 10000],
    ['breatheThresholdKB', '64', 64],
    ['breatheThresholdKB', '65536', 65536],
    ['pingHost', '"auto"', 'auto'],
    ['pingHost', '"2001:db8::1"', '2001:db8::1'],
  ]
  for (const [key, serialized, value] of accepted) {
    assert.deepEqual(plain(logic.decodeSettingIntent(key, serialized)), {
      accepted: true, key, value,
    })
  }

  const rejected = [
    [null, 'true'], ['', 'true'], ['displayMode', null], ['acctState', '"stale"'],
    ['appAcctState', '"stale"'], ['statsPeriodSchema', '2'],
    ['displayMode', '"wide"'], ['displayMode', 'null'],
    ['autoStackMaxWidth', '799'], ['autoStackMaxWidth', '7681'],
    ['autoStackMaxWidth', '800.5'], ['stackedShowIcons', '"false"'],
    ['statsPeriod', '"week"'], ['appMonitoring', '1'],
    ['updateInterval', '499'], ['updateInterval', '10001'],
    ['breatheThresholdKB', '63'], ['breatheThresholdKB', '65537'],
    ['pingHost', '""'], ['pingHost', '"bad\\nhost"'],
    ['pingHost', JSON.stringify('x'.repeat(256))], ['pingHost', '{bad'],
  ]
  for (const [key, serialized] of rejected)
    assert.deepEqual(plain(logic.decodeSettingIntent(key, serialized)), { accepted: false })
})

test('settings and secondary bars send intents while only the primary owner writes config', async () => {
  const settingsSource = await readFile(new URL('../settings.qml', import.meta.url), 'utf8')
  const senderSource = await readFile(new URL('../ConfigRequest.qml', import.meta.url), 'utf8')
  const configSource = await readFile(new URL('../ConfigLoader.qml', import.meta.url), 'utf8')
  const barSource = await readFile(new URL('../bar.qml', import.meta.url), 'utf8')

  assert.doesNotMatch(settingsSource, /cfg\.options\.[A-Za-z]+\s*=(?!=)/)
  assert.match(settingsSource, /ConfigRequest\s*\{\s*id:\s*configRequest/)
  for (const key of ['displayMode', 'autoStackMaxWidth', 'stackedShowIcons',
    'appMonitoring', 'updateInterval', 'breatheThresholdKB', 'pingHost']) {
    assert.match(settingsSource, new RegExp(`configRequest\\.send\\("${key}"`))
  }

  assert.match(senderSource, /command:\s*request === null \? \[\] : \[[\s\S]*"qs", "-c", "ii", "ipc", "--any-display", "call",/)
  assert.match(senderSource, /"network_traffic", "setSetting"/)
  assert.doesNotMatch(senderSource, /\["sh",\s*"-c"/)
  assert.match(senderSource, /const next = root\.queue\.filter\(request => request\.key !== key\)/)
  assert.match(senderSource, /property int maxAttempts:\s*8/)
  assert.match(senderSource, /if \(exitCode !== 0 && request\.attempts < root\.maxAttempts\)/)

  assert.match(configSource, /function queueChange\(key, value\) \{[\s\S]*!root\.ownerReady/)
  assert.match(configSource, /function requestSerializedSetting\(key, serializedValue\)/)
  assert.match(configSource, /ConfigLogic\.decodeSettingIntent\(key, serializedValue\)/)
  assert.match(configSource, /if \(!root\.ownerReady \|\| !intent\.accepted\)\s*return false/)

  assert.match(barSource, /IpcHandler\s*\{[\s\S]*enabled:\s*cfg\.ownerReady[\s\S]*target:\s*cfg\.ownerReady \? "network_traffic"/)
  assert.match(barSource, /network_traffic_reader_/)
  assert.match(barSource, /function setSetting\(key:\s*string, serializedValue:\s*string\):\s*void/)
  assert.match(barSource, /cfg\.requestSerializedSetting\(key, serializedValue\)/)
  assert.match(barSource, /function requestSetting\(key, value\)/)
  assert.match(barSource, /configRequest\.send\(key, value\)/)
  assert.doesNotMatch(barSource, /cfg\.options\.statsPeriod\s*=(?!=)/)
})

test('multi-monitor bars elect one accounting writer and keep readers read-only', async () => {
  const barSource = await readFile(new URL('../bar.qml', import.meta.url), 'utf8')
  const appSource = await readFile(new URL('../AppTraffic.qml', import.meta.url), 'utf8')
  const trafficSource = await readFile(new URL('../TrafficLogic.qml', import.meta.url), 'utf8')
  const configSource = await readFile(new URL('../ConfigLoader.qml', import.meta.url), 'utf8')

  assert.match(barSource, /readonly property bool isPrimary:[\s\S]*Quickshell\.screens[\s\S]*name === screens\[0\]\.name/)
  assert.match(barSource, /ConfigLoader \{[\s\S]*?id: cfg[\s\S]*?owner: root\.isPrimary[\s\S]*?onRelinquishing:[\s\S]*?appTraffic\.flushAcct\(\)[\s\S]*?logic\.flushAccounting\(\)[\s\S]*?\}/)
  assert.match(barSource, /TrafficLogic[\s\S]*writer: cfg\.ownerReady/)
  assert.match(barSource, /AppTraffic[\s\S]*active: cfg\.ownerReady[\s\S]*writer: cfg\.ownerReady/)
  assert.match(appSource, /property bool writer: true/)
  assert.match(appSource, /if \(!writer \|\| !store \|\| !acctLoaded\) return/)
  assert.match(appSource, /onAppAcctStateChanged[\s\S]*!root\.writer[\s\S]*root\.loadAccounting\(\)/)
  assert.match(appSource, /onWriterChanged:[\s\S]*if \(writer && acctLoaded && storeReady\) loadAccounting\(\)/)
  assert.match(trafficSource, /property bool writer: true/)
  assert.match(trafficSource, /if \(!writer \|\| !store \|\| !acctReady\) return/)
  assert.match(trafficSource, /onAcctStateChanged[\s\S]*!root\.writer[\s\S]*root\.loadStoredAccounting\(\)/)
  assert.match(trafficSource, /onWriterChanged: if \(writer\) acctReady = false$/m)
  assert.match(configSource, /blockWrites: true/)
  assert.match(configSource, /atomicWrites: true/)
  assert.match(configSource, /signal relinquishing(?:\(\))?/)
  assert.match(configSource, /property bool acquiringOwner: false/)
  assert.match(configSource, /onLoaded:[\s\S]*const acquiring = root\.acquiringOwner;[\s\S]*root\.acquiringOwner = false;[\s\S]*root\.ownerReady = true/)
  assert.match(configSource, /onOwnerChanged:[\s\S]*root\.acquiringOwner = true[\s\S]*reloadDelay\.restart\(\)/)
  assert.match(configSource, /^import QtQuick$/m)
  assert.match(configSource, /property Timer reloadDelay: Timer \{\s*interval: root\.owner \? 100 : 0\s[\s\S]*?root\.reload\(\);[\s\S]*?root\.text\(\)/)
  assert.match(configSource, /ConfigLogic\.mergeConfigChanges\([\s\S]*latest, changes, root\.owner \|\| root\.ownerReady\)/)
  assert.match(configSource, /root\.reload\(\);[\s\S]*const latest = root\.text\(\)/)
})

test('pktz falls back through nethogs to ss without concurrent collectors', async () => {
  const source = await readFile(new URL('../AppTraffic.qml', import.meta.url), 'utf8')
  assert.match(source, /function startPktz\(\)/)
  assert.doesNotMatch(source, /pktzStarted/)
  assert.match(source, /readonly property var pktzCandidates: AppTrafficLogic\.pktzCandidates\(Quickshell\.env\("HOME"\) \?\? ""\)/)
  assert.match(source, /command: AppTrafficLogic\.pktzCommand\(root\.pktzCandidates\[root\.pktzCandidateIndex\]\)/)
  assert.match(source, /function startNethogsFallback\(\)[\s\S]*pktz\.running = false/)
  assert.match(source, /pktzStopping = pktzStopping \|\| pktz\.running/)
  assert.doesNotMatch(source, /pktzFrameTimer/)
  assert.match(source, /if \(root\.pktzTimestamp !== "" && record\.ts !== root\.pktzTimestamp\)\s*root\.commitPktzBatch\(root\.pktzTimestamp\)/)
  assert.match(source, /onRead: data => \{\s*if \(root\.pktzStopping\) return/)
  assert.match(source, /onRunningChanged:[\s\S]*pktzStartFailure\.restart\(\)/)
  assert.match(source, /id:\s*pktzStartFailure[\s\S]*interval:\s*0[\s\S]*root\.pktzCandidateIndex \+ 1 < root\.pktzCandidates\.length[\s\S]*root\.pktzCandidateIndex\+\+[\s\S]*root\.startPktz\(\)[\s\S]*root\.startNethogsFallback\(\)/)
  assert.match(source, /onExited:[\s\S]*pktzStartFailure\.stop\(\)[\s\S]*root\.startNethogsFallback\(\)/)
  assert.match(source, /function startSsFallback\(\)[\s\S]*nethogs\.running = false/)
  assert.match(source, /source = "pktz"/)
})

test('inactive and fallback lifecycle guards prevent late callbacks and concurrent collectors', async () => {
  const source = await readFile(new URL('../AppTraffic.qml', import.meta.url), 'utf8')
  assert.match(source, /else \{[\s\S]*startupTimeout\.stop\(\)[\s\S]*nethogs\.running = false[\s\S]*ssTimer\.stop\(\)[\s\S]*ssProc\.running = false/)
  assert.match(source, /function startSsFallback\(\) \{[\s\S]*if \(!root\.active\) return[\s\S]*startupTimeout\.stop\(\)[\s\S]*nethogs\.running = false/)
  assert.match(source, /onTriggered: \{\s*if \(!root\.active\) return;/)
  assert.match(source, /onRead: data => \{\s*if \(!root\.active \|\| root\.nethogsStopping \|\| root\.source === "ss"\) return;/)
  assert.match(source, /ssStopping = ssStopping \|\| ssProc\.running/)
  assert.match(source, /nethogsStopping = nethogsStopping \|\| nethogs\.running/)
  assert.match(source, /onStreamFinished: \{\s*if \(root\.active && root\.source === "ss"\)/)
  assert.match(source, /const requestedStop = root\.nethogsStopping[\s\S]*if \(root\.fallbackPending\)[\s\S]*else if \(requestedStop && root\.source === "starting"[\s\S]*root\.startPktz\(\)[\s\S]*else \{[\s\S]*root\.startSsFallback\(\)/)
})

test('popup labels pktz as a best-effort estimate in every user-facing surface', async () => {
  const popupSource = await readFile(new URL('../TrafficPopup.qml', import.meta.url), 'utf8')
  const settingsSource = await readFile(new URL('../settings.qml', import.meta.url), 'utf8')
  const manifest = JSON.parse(await readFile(new URL('../module.json', import.meta.url), 'utf8'))
  const zhTW = JSON.parse(await readFile(new URL('../translations/zh_TW.json', import.meta.url), 'utf8'))
  const zhCN = JSON.parse(await readFile(new URL('../translations/zh_CN.json', import.meta.url), 'utf8'))

  assert.match(popupSource, /Translation\.tr\("eBPF estimate"\)/)
  assert.match(settingsSource, /Translation\.tr\("Estimated; uses more battery"\)/)
  assert.match(manifest.description.en_US, /best-effort pktz eBPF payload estimate/)
  assert.match(manifest.description.zh_TW, /盡力估算/)
  assert.equal(zhTW['eBPF estimate'], 'eBPF 估算')
  assert.equal(zhCN['eBPF estimate'], 'eBPF 估算')
})

test('popup translates unattributed sentinel labels in supported locales', async () => {
  const source = await readFile(new URL('../TrafficPopup.qml', import.meta.url), 'utf8')
  const zhTW = JSON.parse(await readFile(new URL('../translations/zh_TW.json', import.meta.url), 'utf8'))
  const zhCN = JSON.parse(await readFile(new URL('../translations/zh_CN.json', import.meta.url), 'utf8'))
  assert.match(source, /name === "__unattributed_udp"[\s\S]*Translation\.tr\("Unattributed UDP"\)/)
  assert.match(source, /name === "__unattributed_tcp"[\s\S]*Translation\.tr\("Unattributed TCP"\)/)
  assert.equal(zhTW['Unattributed UDP'], '未歸屬 UDP')
  assert.equal(zhTW['Unattributed TCP'], '未歸屬 TCP')
  assert.equal(zhCN['Unattributed UDP'], '未归属 UDP')
  assert.equal(zhCN['Unattributed TCP'], '未归属 TCP')
})

test('a nethogs row that vanished and returned counts its restarted counter in full', async () => {
  const logic = await loadLogic()
  const baseline = [{ cmdline: '/usr/bin/app', pid: '42', rx: 1000, tx: 500 }]
  let state = logic.commitNethogsBatch(baseline, {}, 0, {}, {})
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 1000, tx: 500 }])

  // A row comes back with a counter that started at zero, so it holds only new
  // bytes.
  state = logic.commitNethogsBatch([], state.lastCum, 2, {}, state.pendingDelta)
  const recreated = [{ cmdline: '/usr/bin/app', pid: '42', rx: 4000, tx: 2500 }]
  state = logic.commitNethogsBatch(recreated, state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 4000, tx: 2500 }])
})

test('pruning rolls an expired Other bucket into the current day and month', async () => {
  const logic = await loadLogic()
  const now = new Date(2026, 7, 1, 12, 0, 0)
  const acct = {
    __other: {
      dk: '2026-07-31', drx: 900, dtx: 90,
      mk: '2026-07', mrx: 5000, mtx: 500,
      brx: 8000, btx: 800,
    },
  }
  for (let index = 0; index < 31; index++) {
    acct[`app-${index}`] = {
      dk: '2026-08-01', drx: index + 1, dtx: 0,
      mk: '2026-08', mrx: index + 1, mtx: 0,
      brx: index + 1, btx: 0,
    }
  }

  const pruned = plain(logic.pruneAccounting(acct, '__other', 30, now))
  assert.deepEqual(pruned.__other, {
    dk: '2026-08-01', drx: 1, dtx: 0,
    mk: '2026-08', mrx: 1, mtx: 0,
    brx: 8001, btx: 800,
  })
  assert.deepEqual(plain(logic.ranking(pruned, 'month', now)).find(row => row.name === '__other'), {
    name: '__other', rx: 1, tx: 0,
  })
})

test('pruning keeps unattributed identities outside the named-app limit', async () => {
  const logic = await loadLogic()
  const now = new Date(2026, 7, 1, 12, 0, 0)
  const acct = {
    __unattributed_udp: {
      dk: '2026-08-01', drx: 500, dtx: 50,
      mk: '2026-08', mrx: 500, mtx: 50,
      brx: 500, btx: 50,
    },
  }
  for (let index = 0; index < 31; index++) {
    acct[`app-${index}`] = {
      dk: '2026-08-01', drx: index + 1, dtx: 0,
      mk: '2026-08', mrx: index + 1, mtx: 0,
      brx: index + 1, btx: 0,
    }
  }

  const pruned = plain(logic.pruneAccounting(acct, '__other', 30, now))
  assert.deepEqual(pruned.__unattributed_udp, acct.__unattributed_udp)
  assert.equal(Object.keys(pruned).filter(name => name.startsWith('app-')).length, 30)
  assert.ok(pruned.__other)
})

test('PID disappearance conserves unresolved deltas and clears stale comm names', async () => {
  const logic = await loadLogic()
  const entry = [{ cmdline: '/proc/self/exe', pid: '77', rx: 10, tx: 20 }]
  let state = logic.commitNethogsBatch(entry, {}, 0, {}, {})
  assert.deepEqual(plain(state.pendingDelta), {
    '/proc/self/exe/77': { pid: '77', rx: 10, tx: 20 },
  })
  state = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '77', rx: 110, tx: 70 }],
    state.lastCum, 2, {}, state.pendingDelta,
  )
  assert.deepEqual(plain(state.pendingDelta), {
    '/proc/self/exe/77': { pid: '77', rx: 110, tx: 70 },
  })

  state = logic.commitNethogsBatch([], state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.pendingDelta), {})
  assert.deepEqual(plain(state.accounting), [
    { name: '__unattributed_process', rx: 110, tx: 70 },
  ])
  assert.deepEqual(plain(state.activePids), [])

  let reused = logic.commitNethogsBatch(entry, state.lastCum, 2, { 77: 'old-process' }, state.pendingDelta)
  assert.deepEqual(plain(reused.accounting), [])
  assert.deepEqual(plain(reused.commByPid), {})
  assert.deepEqual(plain(reused.unresolvedPids), ['77'])

  reused = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '77', rx: 30, tx: 30 }],
    reused.lastCum, 2, reused.commByPid, reused.pendingDelta,
  )
  assert.deepEqual(plain(reused.accounting), [])
  assert.deepEqual(plain(reused.pendingDelta), {
    '/proc/self/exe/77': { pid: '77', rx: 30, tx: 30 },
  })
})

test('an active unresolved PID remains queued while a previous ps query is busy', async () => {
  const logic = await loadLogic()
  const first = [{ cmdline: '/proc/self/exe', pid: '77', rx: 10, tx: 20 }]
  let state = logic.commitNethogsBatch(first, {}, 0, {}, {})
  state = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '77', rx: 110, tx: 70 }],
    state.lastCum,
    2,
    {},
    state.pendingDelta,
  )
  assert.deepEqual(plain(state.unresolvedPids), ['77'])

  state = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '77', rx: 110, tx: 70 }],
    state.lastCum,
    2,
    {},
    state.pendingDelta,
  )
  assert.deepEqual(plain(state.unresolvedPids), ['77'])
})

test('resolved names drain pending bytes immediately and vanished PIDs settle as unattributed', async () => {
  const logic = await loadLogic()
  const pending = {
    '/proc/self/exe/77': { pid: '77', rx: 100, tx: 50 },
    '/proc/self/exe/88': { pid: '88', rx: 30, tx: 10 },
    '/proc/self/exe/99': { pid: '99', rx: 5, tx: 5 },
  }
  const drained = plain(logic.drainResolvedPending(
    pending, { 77: 'resolved-app' }, ['77', '88'], '__unattributed_process',
  ))
  assert.deepEqual(drained.accounting, [
    { name: 'resolved-app', rx: 100, tx: 50 },
    { name: '__unattributed_process', rx: 30, tx: 10 },
  ])
  // 99 was not part of this query: it waits for its own.
  assert.deepEqual(drained.pendingDelta, { '/proc/self/exe/99': { pid: '99', rx: 5, tx: 5 } })
  assert.deepEqual(plain(logic.drainResolvedPending(null, null, null)), { pendingDelta: {}, accounting: [] })
})

test('QML isolates ps results by monitoring generation and entry lifecycle', async () => {
  const source = await readFile(new URL('../AppTraffic.qml', import.meta.url), 'utf8')
  assert.match(source, /property int monitoringGeneration:/)
  assert.match(source, /property int psQuerySerial:/)
  assert.match(source, /property bool psStopping:/)
  assert.match(source, /psProc\.running = false/)
  assert.match(source, /psProc\.pendingEntryIds = Object\.keys\(root\.pendingDelta\)/)
  assert.match(source, /psProc\.generation = root\.monitoringGeneration/)
  assert.match(source, /psProc\.querySerial = \+\+root\.psQuerySerial/)
  assert.match(source, /psProc\.generation !== root\.monitoringGeneration[\s\S]*psProc\.querySerial !== root\.psQuerySerial/)
  assert.match(source, /result\.activeEntryIds\.includes\(entryId\)/)
  assert.match(source, /root\.psStopping = true[\s\S]*psProc\.running = false/)
  assert.match(source, /AppTrafficLogic\.drainResolvedPending\(/)
  assert.match(source, /for \(const app of drained\.accounting\) root\.accumulate\(/)
})

test('nethogs counter shrink credits the restarted counter, never a negative delta', async () => {
  const logic = await loadLogic()
  const baseline = [{ cmdline: '/usr/bin/app', pid: '42', rx: 1000, tx: 500 }]
  let state = logic.commitNethogsBatch(baseline, {}, 0, {}, {})
  const shrunk = [{ cmdline: '/usr/bin/app', pid: '42', rx: 20, tx: 10 }]
  state = logic.commitNethogsBatch(shrunk, state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: 'app', rx: 20, tx: 10 }])
})

test('counter shrink clears cached PID identity and pending bytes before re-resolution', async () => {
  const logic = await loadLogic()
  const baseline = [{ cmdline: '/proc/self/exe', pid: '42', rx: 1000, tx: 500 }]
  let state = logic.commitNethogsBatch(baseline, {}, 0, { 42: 'old-app' }, {})
  state = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '42', rx: 20, tx: 10 }],
    state.lastCum, 2, { 42: 'old-app' },
    { '/proc/self/exe/42': { pid: '42', rx: 100, tx: 50 } },
  )
  assert.deepEqual(plain(state.accounting), [
    { name: '__unattributed_process', rx: 100, tx: 50 },
  ])
  assert.deepEqual(plain(state.commByPid), {})
  assert.deepEqual(plain(state.pendingDelta), {
    '/proc/self/exe/42': { pid: '42', rx: 20, tx: 10 },
  })

  state = logic.commitNethogsBatch(
    [{ cmdline: '/proc/self/exe', pid: '42', rx: 50, tx: 25 }],
    state.lastCum, 2, state.commByPid, state.pendingDelta,
  )
  assert.deepEqual(plain(state.accounting), [])
  assert.deepEqual(plain(state.pendingDelta), {
    '/proc/self/exe/42': { pid: '42', rx: 50, tx: 25 },
  })
  assert.deepEqual(plain(state.unresolvedPids), ['42'])
})

test('unattributed rows count from zero and a restarted counter is credited in full', async () => {
  const logic = await loadLogic()
  const baseline = [logic.parseNethogsLine('unknown UDP/0/0\t500\t1000')]
  let state = logic.commitNethogsBatch(baseline, {}, 0, {}, {})
  assert.deepEqual(plain(state.accounting), [{ name: '__unattributed_udp', rx: 1000, tx: 500 }])

  const shrunk = [logic.parseNethogsLine('unknown UDP/0/0\t20\t40')]
  state = logic.commitNethogsBatch(shrunk, state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: '__unattributed_udp', rx: 40, tx: 20 }])

  const resumed = [logic.parseNethogsLine('unknown UDP/0/0\t30\t70')]
  state = logic.commitNethogsBatch(resumed, state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [
    { name: '__unattributed_udp', rx: 30, tx: 10 },
  ])
})

test('unresolved executable deltas are credited once after comm resolution', async () => {
  const logic = await loadLogic()
  const first = [{ cmdline: '/proc/self/exe', pid: '77', rx: 10, tx: 20 }]
  let state = logic.commitNethogsBatch(first, {}, 0, {}, {})
  const second = [{ cmdline: '/proc/self/exe', pid: '77', rx: 110, tx: 70 }]
  state = logic.commitNethogsBatch(second, state.lastCum, 2, {}, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [])

  state = logic.commitNethogsBatch(second, state.lastCum, 2, { 77: 'resolved-app' }, state.pendingDelta)
  assert.deepEqual(plain(state.accounting), [{ name: 'resolved-app', rx: 110, tx: 70 }])
  assert.deepEqual(plain(state.pendingDelta), {})
})

test('app names come from the program, not the interpreter or a generic entry point', async () => {
  const logic = await loadLogic()
  const cases = [
    ['/usr/bin/laptop-monitor-agent', 'laptop-monitor-agent'],
    ['/opt/google/chrome/chrome --type=utility --lang=en-US', 'chrome'],
    ['/opt/komari/agent -e https://example.invalid', 'komari'],
    ['/usr/lib/geoclue-2.0/demos/agent', 'geoclue-2.0'],
    ['/home/u/.cache/uv/archive-v0/X/bin/python /home/u/.cache/uv/archive-v0/X/bin/semble serve', 'semble'],
    ['python3 -m http.server 80', 'http'],
    ['python3 -c print(1)', 'python3'],
    ['node /x/node_modules/@upstash/context7-mcp/dist/index.js', 'context7-mcp'],
    ['npm exec @upstash/context7-mcp', 'context7-mcp'],
    ['npx -y @scope/pkg@1.2.3', 'pkg'],
    ['uv run --with httpx tool.py', 'tool'],
    ['uvx ruff check', 'ruff'],
    ['java -jar /a/b/prismlauncher.jar', 'prismlauncher'],
    ['java -cp lib.jar org.example.EntryPoint', 'EntryPoint'],
    ['bash -c sleep 1', 'bash'],
    ['-bash', 'bash'],
    ['node', 'node'],
    ['C:\\Games\\osu!\\osu!.exe', 'osu!'],
    ['__unattributed_tcp', '__unattributed_tcp'],
  ]
  for (const [cmdline, name] of cases) assert.equal(logic.appName(cmdline), name, cmdline)
  for (const unresolvable of ['/proc/self/exe --type=renderer', 'exe', '', '   ', null, undefined, 42])
    assert.equal(logic.appName(unresolvable), null, String(unresolvable))
  assert.equal(logic.programName(''), '')
  assert.equal(logic.programName('/bin/agent'), 'agent')
})

test('ps name parsing prefers the command line and falls back to comm', async () => {
  const logic = await loadLogic()
  const text = [
    '  953 agent',
    ' 1913 Discord',
    ' 2559 laptop-monitor-',
    '--',
    '  953 /opt/komari/agent -e x',
    ' 1913 /proc/self/exe --type=utility',
    ' 2559 /usr/bin/laptop-monitor-agent',
  ].join('\n')
  assert.deepEqual(plain(logic.parsePsNames(text)), {
    953: 'komari',
    1913: 'Discord',
    2559: 'laptop-monitor-agent',
  })
  assert.deepEqual(plain(logic.parsePsNames('')), {})
  assert.deepEqual(plain(logic.parsePsNames(null)), {})
  assert.deepEqual(plain(logic.psNamesCommand(['953', 1913, '1;rm', ''])), [
    'sh', '-c', 'ps -o pid=,comm= -p "$1"; echo --; ps -ww -o pid=,args= -p "$1"', 'sh', '953,1913',
  ])
})

test('handoff finalization conserves unresolved bytes exactly once in an unattributed bucket', async () => {
  const logic = await loadLogic()
  const pending = {
    '/proc/self/exe/77': { pid: '77', rx: 100, tx: 50 },
    '/proc/self/exe/88': { pid: '88', rx: 30, tx: 10 },
  }
  const finalized = plain(logic.finalizePending(pending, { 77: 'resolved-app' }, '__unattributed_process'))
  assert.deepEqual(finalized.accounting, [
    { name: 'resolved-app', rx: 100, tx: 50 },
    { name: '__unattributed_process', rx: 30, tx: 10 },
  ])
  assert.deepEqual(finalized.pendingDelta, {})
  assert.deepEqual(sum(finalized.accounting), { rx: 130, tx: 60 })

  const repeated = plain(logic.finalizePending(finalized.pendingDelta, {}, '__unattributed_process'))
  assert.deepEqual(repeated.accounting, [])
  assert.deepEqual(repeated.pendingDelta, {})

  const malformed = plain(logic.finalizePending({
    null: null,
    negative: { pid: '1', rx: -1, tx: -2 },
    damaged: { pid: null, rx: 7, tx: 'bad' },
  }, null, ''))
  assert.deepEqual(malformed.accounting, [
    { name: '__unattributed_process', rx: 7, tx: 0 },
  ])
  assert.deepEqual(plain(logic.finalizePending(null, null, null).accounting), [])
})

test('QML finalizes pending bytes before inactive reset and ownership flush', async () => {
  const appSource = await readFile(new URL('../AppTraffic.qml', import.meta.url), 'utf8')
  const barSource = await readFile(new URL('../bar.qml', import.meta.url), 'utf8')
  assert.match(appSource, /function finalizePendingAccounting\(\)/)
  assert.doesNotMatch(appSource, /function finalizePendingAccounting\(\)[\s\S]*?commitPktzBatch\(root\.pktzTimestamp\)[\s\S]*?const finalized/)
  assert.match(appSource, /else \{[\s\S]*finalizePendingAccounting\(\)[\s\S]*pendingDelta = \{\}/)
  assert.match(barSource, /onRelinquishing: \{[\s\S]*appTraffic\.finalizePendingAccounting\(\)[\s\S]*appTraffic\.flushAcct\(\)/)
})
