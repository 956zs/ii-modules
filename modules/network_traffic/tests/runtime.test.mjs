import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

// Runs the module's own QML in a private Quickshell without a screen. The stock parts and tools are stand-ins.
const module = process.env.NT_MODULE ?? fileURLToPath(new URL('..', import.meta.url))
const has = tool => !spawnSync(tool, ['--version']).error
const options = { concurrency: true, skip: has('qs') ? false : 'needs qs' }

const stock = {
  'modules/common/Config.qml': `pragma Singleton
import Quickshell
Singleton { property var options: ({ bar: { vertical: false, tooltips: { clickToShow: false } } }) }`,
  'modules/common/Directories.qml': `pragma Singleton
import Quickshell
Singleton { property string shellConfig: Quickshell.env("CONF") }`,
  'modules/common/Appearance.qml': `pragma Singleton
import Quickshell
Singleton {
    property var colors: ({ colPrimary: "red", colTertiary: "blue", colOnLayer1: "white", colOnLayer1Inactive: "gray", colOnSurfaceVariant: "gray" })
    property var sizes: ({ baseBarHeight: 40 })
    property var font: ({ family: { main: "Sans" }, pixelSize: { smallest: 10, smaller: 12, small: 14, normal: 16, large: 18 } })
}`,
  'modules/common/functions/ColorUtils.qml': 'pragma Singleton\nimport Quickshell\nSingleton { function transparentize(color) { return color } }',
  'modules/common/widgets/StyledText.qml': 'import QtQuick\nText {}',
  'modules/common/widgets/MaterialSymbol.qml': 'import QtQuick\nText { property real fill; property real iconSize; property bool animateChange }',
  'modules/ii/bar/BarGroup.qml': 'import QtQuick\nItem { property bool vertical: false; width: 200; height: 40 }',
  // As in the stock file, \`active\` is a binding of a LazyLoader; Pointer stands for the mouse.
  'modules/ii/bar/StyledPopup.qml': `import QtQuick
import Quickshell
LazyLoader {
    id: root
    property Item hoverTarget
    default property Item contentItem
    active: hoverTarget && Pointer.over
    component: Item { children: [root.contentItem] }
}`,
  'modules/ii/bar/Pointer.qml': 'pragma Singleton\nimport Quickshell\nSingleton { property bool over: false }',
  'modules/ii/bar/StyledPopupValueRow.qml': 'import QtQuick\nItem { property string icon; property string label; property string value }',
  'services/Translation.qml': 'pragma Singleton\nimport Quickshell\nSingleton { function tr(text) { return text } }',
  'services/Network.qml': `pragma Singleton
import Quickshell
Singleton { property string materialSymbol: "wifi"; property string networkName: "demo"; property int updates: 0; function update() { updates++ } }`,
}

const imports = `import QtQuick
import QtQuick.Window
import Quickshell
import Quickshell.Io
import qs.services
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets
import qs.modules.ii.bar
import qs.mod.network_traffic
`
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// `shell` is the QML of the shell, with an IpcHandler "test"; `bin` the tools it finds first.
async function withShell({ shell, bin = {}, files = {}, patch = {} }, body) {
  const root = mkdtempSync(join(tmpdir(), 'network-traffic-'))
  const put = (name, text, mode) => {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text, { mode })
  }
  for (const [name, text] of Object.entries(stock)) put(name, text)
  cpSync(module, join(root, 'mod/network_traffic'), { recursive: true, filter: path => !/\/(tests|translations)$/.test(path) })
  for (const [name, [from, to]] of Object.entries(patch)) {
    const path = join(root, 'mod/network_traffic', name)
    writeFileSync(path, readFileSync(path, 'utf8').replaceAll(from, found => to.replaceAll('$ROOT', root).replaceAll('$&', () => found)))
  }
  put('shell.qml', imports + shell)
  mkdirSync(join(root, 'run'), { mode: 0o700 })
  mkdirSync(join(root, 'conf/modules'), { recursive: true })
  mkdirSync(join(root, 'bin'))
  for (const [name, text] of Object.entries(files)) put(name, text)
  for (const [name, text] of Object.entries(bin)) put(`bin/${name}`, text, 0o755)
  const env = {
    HOME: root, ROOT: root, CONF: join(root, 'conf'), LANG: 'C.UTF-8', PATH: `${join(root, 'bin')}:${process.env.PATH}`,
    XDG_RUNTIME_DIR: join(root, 'run'), XDG_CONFIG_HOME: root, XDG_CACHE_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
    QT_QPA_PLATFORM: 'offscreen',
  }
  const child = spawn('qs', ['-p', root], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  const box = {
    root,
    pid: child.pid,
    log: '',
    path: name => join(root, name),
    read: name => existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : '',
    replace: (name, text) => { put(name + '.new', text); renameSync(join(root, name + '.new'), join(root, name)) },
    sh: (script, ...args) => {
      const out = spawnSync('sh', ['-c', script, 'sh', ...args], { env, encoding: 'utf8' })
      assert.equal(out.status, 0, out.stderr)
    },
    call: (name, ...args) => spawnSync('qs', ['-p', root, 'ipc', '--any-display', 'call', 'test', name, ...args], { env, encoding: 'utf8' }).stdout.trim(),
    state: () => { try { return JSON.parse(box.call('state')) } catch { return {} } },
    until: async (what, check, ms = 10000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
        const found = check()
        if (found) return found
      }
      assert.fail(`${what} did not happen\n${box.call('state')}\n${box.log.slice(0, 3000)}`)
    },
  }
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { box.log += data })
  try {
    await body(box)
  } finally {
    child.kill()
    await new Promise(resolve => child.exitCode !== null || child.signalCode ? resolve() : child.on('exit', resolve))
    rmSync(root, { recursive: true, force: true })
  }
}

const file = 'conf/modules/network_traffic.json'
const stored = {
  updateInterval: 2000, excludeRegex: '^lo$', displayMode: 'stacked', autoStackMaxWidth: 2560, stackedShowIcons: true,
  statsPeriod: 'month', statsPeriodSchema: 1, appMonitoring: true, pingHost: 'auto', breatheThresholdKB: 2048,
  acctState: '{"v":1,"month":{"rx":9}}', appAcctState: '{"v":2,"apps":[{"n":"demo"}]}', later: 'a key of a newer version',
}

describe('settings file', options, () => {
  // `arm` holds changes that are made as soon as the shell hears of a changed file.
  const shell = `ShellRoot {
    id: shell
    property var armed: ({})
    ConfigLoader { id: cfg; owner: true; onRelinquishing: options.appAcctState = "last totals" }
    ConfigLoader { id: reader }
    Connections {
        target: cfg
        function onFileChanged() {
            const changes = shell.armed;
            shell.armed = {};
            for (const key in changes) {
                if (key === "acctState")
                    cfg.options.acctState = changes[key];
                else if (key === "owner")
                    cfg.owner = false;
                else if (key === "reload")
                    Quickshell.reload(true);
                else
                    cfg.requestSerializedSetting(key, JSON.stringify(changes[key]));
            }
        }
    }
    IpcHandler {
        target: "test"
        function arm(changes: string): void { shell.armed = JSON.parse(changes) }
        function set(key: string, value: string): void { cfg.requestSerializedSetting(key, value) }
        function total(value: string): void { cfg.options.acctState = value }
        function state(): string {
            const shown = options => ({ displayMode: options.displayMode, pingHost: options.pingHost, breatheThresholdKB: options.breatheThresholdKB, acctState: options.acctState });
            return JSON.stringify({ ready: cfg.ownerReady, waiting: Object.keys(shell.armed).length, owner: shown(cfg.options), reader: shown(reader.options) });
        }
    }
}`
  const start = { shell, files: { [file]: JSON.stringify(stored) } }
  const edits = {
    'cat new > file': 'cat "$1" > "$2"',
    'jq . new > file': has('jq') && 'jq . "$1" > "$2"',
    'rm file; cp new file': 'rm "$2"; cp "$1" "$2"',
    'two writes': '{ head -c 60 "$1"; sleep 0.02; tail -c +61 "$1"; } > "$2"',
    'a command that answers late': '{ sleep 0.4; cat "$1"; } > "$2"',
    'mv new file': 'mv "$1" "$2"',
  }
  const json = box => { try { return JSON.parse(box.read(file)) } catch { return null } }

  for (const [name, script] of Object.entries(edits)) {
    test(`${name}: the edit, the history and changes made meanwhile are kept`, { skip: script ? false : 'needs jq' }, () => withShell(start, async box => {
      await box.until('the first load', () => box.state().ready)
      for (let value = 3000; value < 3004; value++) {
        const now = json(box)
        writeFileSync(box.path('new'), JSON.stringify({ ...now, breatheThresholdKB: value }, null, 2))
        const changes = value % 2 ? { displayMode: 'horizontal', pingHost: `host-${value}`, acctState: `total ${value}` } : {}
        box.call('arm', JSON.stringify(changes))
        box.sh(script, box.path('new'), box.path(file))
        await box.until('the edit', () => { const { owner, reader } = box.state(); return [owner, reader].every(options => options?.breatheThresholdKB === value) })
        await sleep(200)
        const expected = { ...now, breatheThresholdKB: value, ...changes }
        assert.deepEqual(json(box), expected)
        const { displayMode, pingHost, breatheThresholdKB, acctState } = expected
        const state = box.state()
        assert.equal(state.waiting, 0)
        assert.deepEqual(state.owner, { displayMode, pingHost, breatheThresholdKB, acctState })
        assert.deepEqual(state.reader, state.owner)
      }
      assert.equal(json(box).later, stored.later)
      assert.equal(json(box).appAcctState, stored.appAcctState)
    }))
  }

  test('an empty or broken file gets its last content back, not the defaults', () => withShell(start, async box => {
    await box.until('the first load', () => box.state().ready)
    for (const broken of ['', '{"displayMode":"auto",}', '[]']) {
      writeFileSync(box.path(file), broken)
      await box.until(`"${broken}" is replaced`, () => json(box)?.displayMode)
      assert.deepEqual(json(box), stored)
    }
    writeFileSync(box.path(file), '')
    box.call('total', 'counted meanwhile')
    await box.until('the total is saved', () => json(box)?.acctState === 'counted meanwhile')
    assert.deepEqual(json(box), { ...stored, acctState: 'counted meanwhile' })
  }))

  test('a missing file gets the defaults', () => withShell({ shell }, async box => {
    await box.until('the first load', () => box.state().ready)
    assert.equal(json(box).displayMode, 'auto')
    assert.equal(json(box).acctState, '')
    // The new file is news to its own watcher, so a change right after it can wait for a reload.
    box.call('set', 'displayMode', '"stacked"')
    await box.until('the change in the file', () => json(box).displayMode === 'stacked', 1000)
    await sleep(300)
    assert.deepEqual([json(box).displayMode, box.state().owner.displayMode], ['stacked', 'stacked'])
  }))

  test('changes that wait for a reload are written before the owner stops', async () => {
    for (const stop of ['owner', 'reload']) {
      await withShell(start, async box => {
        await box.until('the first load', () => box.state().ready)
        box.call('arm', JSON.stringify({ pingHost: 'last-host', acctState: 'last total', [stop]: true }))
        box.call('set', 'displayMode', '"horizontal"')
        await sleep(600)
        assert.deepEqual(json(box), {
          ...stored, displayMode: 'horizontal', pingHost: 'last-host', acctState: 'last total',
          ...(stop === 'owner' ? { appAcctState: 'last totals' } : {}),
        }, stop)
      })
    }
  })
})

describe('system traffic', options, () => {
  // The counter grows between ticks. Each tick is logged with what the file holds at that moment.
  const shell = `ShellRoot {
    property real last: 0
    function counter(): real {
        device.reload();
        return Number(device.text().match(/eth0: (\\d+)/)[1]);
    }
    FileView { id: device; path: Quickshell.env("ROOT") + "/netdev"; preload: false; blockAllReads: true; blockWrites: true }
    Timer { interval: 70; running: true; repeat: true; onTriggered: device.setText("eth0: " + (counter() + 1000) + " 0 0 0 0 0 0 0 500") }
    ConfigLoader { id: cfg; owner: true; onRelinquishing: traffic.flushAccounting() }
    TrafficLogic {
        id: traffic
        updateInterval: 200
        store: cfg.options
        storeReady: cfg.ready
        writer: cfg.ownerReady
        onUpHistoryChanged: {
            const n = upHistory.length;
            if (!n)
                return;
            const file = counter();
            console.log("tick", JSON.stringify({ n, file, total: totalRx, today: todayRx, counting: acctReady, speed: downSpeed, moved: n > 1 && file > last }));
            last = file;
            // The other bar's last reading is older than this one.
            if (cfg.owner && other.item?.counting && other.item.total < totalRx)
                cfg.owner = false;
        }
    }
    // The bar of a second monitor.
    LazyLoader {
        id: other
        component: Item {
            readonly property bool counting: logic.acctReady
            readonly property real total: logic.totalRx
            ConfigLoader { id: otherCfg; owner: !cfg.owner; onRelinquishing: logic.flushAccounting() }
            TrafficLogic {
                id: logic
                updateInterval: 1000
                store: otherCfg.options
                storeReady: otherCfg.ready
                writer: otherCfg.ownerReady
                onUpHistoryChanged: if (writer) console.log("other", JSON.stringify({ total: totalRx, today: todayRx }))
            }
        }
    }
    IpcHandler {
        target: "test"
        function reload(): void { Quickshell.reload(true) }
        function plug(): void { other.active = true }
        function midnight(): void { traffic.curDayKey = traffic.curMonthKey = "the last one" }
    }
}`
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const saved = {
    v: 1, counters: { rx: 5e9, tx: 0 }, month: { k: month, rx: 9e6, tx: 0 },
    day: { k: `${month}-${String(now.getDate()).padStart(2, '0')}`, rx: 7e6, tx: 0 },
  }
  const start = {
    shell, patch: { 'TrafficLogic.qml': ['/proc/net/dev', '$ROOT/netdev'] },
    files: { [file]: JSON.stringify({ ...stored, acctState: JSON.stringify(saved) }), netdev: 'eth0: 5000400000 0 0 0 0 0 0 0 500' },
  }
  const ticks = (box, bar = 'tick') => [...box.log.matchAll(new RegExp(`${bar} (\\{.*?\\})`, 'g'))].map(found => JSON.parse(found[1]))
  const accounting = box => JSON.parse(JSON.parse(box.read(file)).acctState)

  test('each tick shows the counters of that moment, and a start and a reload count every byte once', () => withShell(start, async box => {
    await box.until('ticks', () => ticks(box).some(tick => tick.n === 5))
    const before = ticks(box).length
    box.call('reload')
    await box.until('ticks after the reload', () => ticks(box).slice(before).some(tick => tick.n === 5))
    assert.ok(ticks(box).at(-1).counting)
    for (const tick of ticks(box)) {
      assert.equal(tick.total, tick.file)
      assert.equal(tick.speed > 0, tick.moved)
      assert.ok(tick.speed < 1e6, `${tick.speed}`)
      if (tick.counting) assert.equal(tick.today - tick.total, 7e6 - 5e9)
    }
    const { day, counters } = accounting(box)
    assert.ok(counters.rx > 5000400000)
    assert.equal(day.rx - counters.rx, 7e6 - 5e9)
  }))

  test('the save at the start of a day and month holds the counters its totals include', () => withShell(start, async box => {
    await box.until('counting', () => ticks(box).some(tick => tick.n === 3 && tick.counting))
    box.call('midnight')
    const tick = await box.until('the new day', () => ticks(box).find(tick => tick.counting && tick.today < 1e6))
    const { day, month, counters } = await box.until('the save', () => accounting(box).day.rx < 1e6 && accounting(box))
    assert.ok(day.rx > 0)
    assert.equal(day.rx, tick.today)
    assert.equal(month.rx, tick.today)
    assert.equal(counters.rx, tick.total)
  }))

  test('when the bar of another monitor takes over, every byte still counts once', () => withShell(start, async box => {
    await box.until('counting', () => ticks(box).some(tick => tick.n === 3 && tick.counting))
    box.call('plug')
    await box.until('ticks of the new writer', () => ticks(box, 'other').length === 3)
    for (const tick of ticks(box, 'other')) assert.equal(tick.today - tick.total, 7e6 - 5e9)
    const { day, counters } = accounting(box)
    assert.equal(counters.rx, ticks(box, 'other')[0].total)
    assert.equal(day.rx - counters.rx, 7e6 - 5e9)
  }))
})

describe('interfaces', options, () => {
  const shell = `ShellRoot {
    QtObject { id: file; property string acctState }
    TrafficLogic { id: traffic; updateInterval: 100; store: file }
    IpcHandler {
        target: "test"
        function load(saved: string): void { file.acctState = saved; traffic.acctReady = false; traffic.storeReady = true }
        function state(): string { return JSON.stringify({ rx: traffic.totalRx, tx: traffic.totalTx, saved: file.acctState }) }
    }
}`
  const line = (name, rx, tx) => `${name}: ${rx} 0 0 0 0 0 0 0 ${tx}\n`
  const start = {
    shell, patch: { 'TrafficLogic.qml': [/\/proc\/net\/dev|\/sys\/class/g, '$ROOT$&'] },
    files: {
      'proc/net/dev': line('lo', 7, 7) + line('wlan0', 1000, 100) + line('office', 900, 90),
      'sys/class/net/wlan0/uevent': 'DEVTYPE=wlan\nINTERFACE=wlan0\n',
      'sys/class/net/office/uevent': 'DEVTYPE=wireguard\nINTERFACE=office\n',
      'sys/class/net/home/uevent': 'DEVTYPE=wireguard\nINTERFACE=home\n',
    },
  }

  test('a WireGuard interface is not counted, whatever its name and whenever it appears', () => withShell(start, async box => {
    const { rx, tx } = await box.until('a reading', () => { const now = box.state(); return now.rx > 0 && now })
    assert.deepEqual({ rx, tx }, { rx: 1000, tx: 100 })
    // Cables have no DEVTYPE and may have no file at all.
    box.replace('proc/net/dev', line('wlan0', 1000, 100) + line('home', 5e9, 5e9) + line('eth0', 30, 3))
    await box.until('the cable', () => box.state().rx === 1030)
    assert.equal(box.state().tx, 103)
    box.replace('proc/net/dev', line('wlan0', 1500, 100) + line('office', 1400, 90) + line('home', 6e9, 6e9))
    await box.until('the last reading', () => box.state().rx === 1500)
    // The same name again with no other new interface in between, but not the same type.
    for (const [type, expected] of [['DEVTYPE=tun', 1530], ['DEVTYPE=wireguard', 1500], ['', 1530]]) {
      box.replace('proc/net/dev', line('wlan0', 1501, 100))
      await box.until('it goes away', () => box.state().rx === 1501)
      box.replace('sys/class/net/home/uevent', type + '\nINTERFACE=home\n')
      box.replace('proc/net/dev', line('wlan0', 1500, 100) + line('home', 30, 3))
      await box.until(type || 'no type', () => box.state().rx === expected)
    }
    assert.doesNotMatch(box.log, /WARN.*(TrafficLogic|uevent)/)
  }))

  test('traffic since the last save counts once, also when 1.9.0 saved it with WireGuard included', () => withShell(start, async box => {
    await box.until('a reading', () => box.state().rx > 0)
    const now = new Date()
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const total = { rx: 7000, tx: 700 }
    const day = { k: `${month}-${String(now.getDate()).padStart(2, '0')}`, ...total }
    // Now: 1000 and 100 on the link, 900 and 90 more on WireGuard.
    for (const [saved, rx, tx] of [
      [{ counters: { rx: 940, tx: 95 } }, 7060, 705],
      [{ sample: { rx: 1840, tx: 185 } }, 7060, 705],
      [{ sample: { rx: 5000, tx: 500 } }, 7000, 700],
      [{}, 7000, 700],
    ]) {
      box.call('load', JSON.stringify({ v: 1, day, month: { k: month, ...total }, ...saved }))
      const state = await box.until('the save', () => { const state = JSON.parse(box.state().saved); return state.counters?.rx === 1000 && state })
      // 1.9.0 would take the new counters for its own and count all of WireGuard as new.
      assert.deepEqual(state, { v: 1, day: { ...day, rx, tx }, month: { k: month, rx, tx }, counters: { rx: 1000, tx: 100 } })
    }
  }))
})

describe('per-app collector', options, () => {
  const shell = `ShellRoot {
    id: shell
    property var sources: []
    QtObject { id: store; property string appAcctState }
    AppTraffic { id: traffic; active: true; updateInterval: 1000; store: store; storeReady: true; onSourceChanged: shell.sources = [...shell.sources, source] }
    IpcHandler {
        target: "test"
        function state(): string { return JSON.stringify({ sources: shell.sources, total: traffic.ranking("boot").find(app => app.name === "demo") }) }
    }
}`
  const addresses = (...list) => ['Local:', ...list.flatMap(ip => [`     |-- ${ip}`, '        /32 host LOCAL'])].join('\n') + '\n'
  const address6 = (ip, scope, device) => `${ip} 02 40 ${scope} 80 ${device}\n`
  const patch = { 'AppTraffic.qml': [/\/proc\/net\/(?=fib_trie|if_inet6)/g, '$ROOT/'] }
  const pktz = '#!/bin/sh\nexit 1\n'
  // Counters start at zero with each start; \`sent-<n>\` holds the last ones printed by start n.
  const nethogs = `#!/bin/sh
echo x >> "$ROOT/starts"
n=$(wc -l < "$ROOT/starts")
[ -e "$ROOT/offline" ] && exit 1
i=0
while :; do
  i=$((i + 1))
  printf '\\nRefreshing:\\n/usr/bin/demo/900001/1000\\t%d\\t%d\\n' $((i * 10)) $((i * 1000))
  [ -e "$ROOT/crowded" ] && [ $n = 1 ] && seq -f 'Unknown connection: 192.0.2.1:%g-192.0.2.2:443' 250
  echo $((i * 1000)) > "$ROOT/sent-$n"
  sleep 0.5
done
`
  const ss = '#!/bin/sh\necho x >> "$ROOT/polls"\n'
  const starts = box => box.read('starts').split('\n').length - 1
  const sent = box => [1, 2].reduce((sum, n) => sum + Number(box.read(`sent-${n}`)), 0)

  for (const [kind, changed] of Object.entries({
    IPv4: box => box.replace('fib_trie', addresses('192.0.2.77')),
    IPv6: box => box.replace('if_inet6', address6('2001:db8::1', '00', 'wlan0') + address6('2001:db8::77', '00', 'wlan0')),
  })) test(`a new ${kind} address starts a fresh nethogs, other changes do not, and every byte counts once`, () => withShell({
    shell, patch, bin: { pktz, nethogs, ss }, files: { fib_trie: addresses('192.0.2.10'), if_inet6: address6('2001:db8::1', '00', 'wlan0') },
  }, async box => {
    await box.until('nethogs', () => box.state().total?.rx > 0)
    box.replace('fib_trie', addresses())
    // A container joins.
    box.replace('if_inet6', address6('2001:db8::1', '00', 'wlan0') + address6('fe80::1', '20', 'veth1'))
    await sleep(2000)
    assert.equal(starts(box), 1)
    changed(box)
    await box.until('the second start', () => Number(box.read('sent-2')) >= 3000)
    const { sources, total } = box.state()
    assert.ok(total.rx <= sent(box) && total.rx >= sent(box) - 2000, `${total.rx} of ${sent(box)}`)
    assert.equal(total.tx * 100, total.rx)
    assert.deepEqual(sources, ['nethogs'])
    assert.equal(starts(box), 2)
    assert.equal(box.read('polls'), '')
  }))

  test('while no address is new, few snapshots read the tables, none parses them or wakes a worker thread', () => withShell({
    shell, bin: { pktz, nethogs, ss }, files: { fib_trie: addresses('192.0.2.10') },
    patch: { ...patch, 'AppTrafficLogic.js': [/function (localAddresses|nethogsOutgrown)\(.*{/g, '$& console.log(arguments.length === 2 ? "addresses parsed" : "size checked")'] },
  }, async box => {
    const workerWakeups = () => readdirSync(`/proc/${box.pid}/task`).reduce((sum, task) => {
      try {
        const status = readFileSync(`/proc/${box.pid}/task/${task}/status`, 'utf8')
        return sum + (/^Name:.*pooled/.test(status) && Number(status.match(/^voluntary_ctxt_switches:\s+(\d+)/m)[1]))
      } catch { return sum }
    }, 0)
    await box.until('nethogs', () => box.state().total?.rx >= 1000)
    const before = { sent: sent(box), wakeups: workerWakeups() }
    await box.until('more snapshots', () => sent(box) >= before.sent + 4000)
    assert.equal(workerWakeups(), before.wakeups)
    const count = text => box.log.split(text).length - 1
    assert.equal(count('addresses parsed'), 1)
    assert.ok(count('size checked') >= 1 && count('size checked') <= sent(box) / 3000, `${count('size checked')} checks`)
  }))

  test('ss hands back to nethogs once an interface comes up', () => withShell({
    shell, patch, bin: { pktz, nethogs, ss }, files: { fib_trie: addresses('192.0.2.10'), offline: '' },
  }, async box => {
    await box.until('ss', () => box.read('polls').length > 4)
    assert.equal(starts(box), 1)
    rmSync(box.path('offline'))
    box.replace('fib_trie', addresses('192.0.2.10') + '     |-- 192.0.2.0\n        /24 link UNICAST\n')
    await box.until('nethogs', () => box.state().total?.rx > 0)
    const polls = box.read('polls')
    await sleep(1500)
    assert.equal(box.read('polls'), polls)
    assert.equal(starts(box), 2)
    assert.deepEqual(box.state().sources, ['ss', 'starting', 'nethogs'])
  }))

  test('nethogs is started afresh when it prints too much, also lines the module drops', () => withShell({
    shell, bin: { pktz, nethogs, ss }, files: { fib_trie: addresses('192.0.2.10'), crowded: '' },
    patch: { ...patch, 'AppTrafficLogic.js': ['ageMs >= 60000', 'ageMs >= 2000'] },
  }, async box => {
    await box.until('the second start', () => Number(box.read('sent-2')) >= 6000)
    assert.ok(Number(box.read('sent-1')) >= 4000, 'not before its age')
    assert.equal(starts(box), 2)
    assert.deepEqual(box.state().sources, ['nethogs'])
  }))

  test('nethogs is started afresh when it holds too much memory', () => withShell({
    shell, bin: { pktz, nethogs, ss }, files: { fib_trie: addresses('192.0.2.10') },
    patch: { ...patch, 'AppTrafficLogic.js': [/60000|131072/g, '1000'] },
  }, async box => {
    await box.until('the second start', () => Number(box.read('sent-2')) >= 1000)
    assert.deepEqual(box.state().sources, ['nethogs'])
  }))
})

describe('bar and popup', options, () => {
  const shell = `ShellRoot {
    id: shell
    function find(item, test) {
        if (test(item))
            return item;
        for (const child of item.children) {
            const found = shell.find(child, test);
            if (found)
                return found;
        }
        return null;
    }
    readonly property var arrow: bar.item && find(bar.item, item => item.text === "arrow_downward" && item.speed !== undefined)
    Window {
        visible: true
        width: 300
        height: 40
        Row {
            id: page
            Loader { id: bar; source: Quickshell.shellPath("mod/network_traffic/bar.qml") }
        }
    }
    Timer { id: hide; onTriggered: page.enabled = false }
    IpcHandler {
        target: "test"
        function hover(over: bool): void { Pointer.over = over }
        function page(shown: bool): void { page.enabled = shown }
        function pageFor(ms: int): void { page.enabled = true; hide.interval = ms; hide.restart() }
        function drop(): void { bar.item.children[0].data.find(item => item.downSpeed !== undefined).downSpeed = 5 }
        function state(): string {
            const popup = bar.item.children[0].data.find(item => item.pingMs !== undefined);
            return JSON.stringify({
                ping: popup.pingMs, target: popup.pingTarget, updates: Network.updates,
                speed: shell.arrow.speed, opacity: shell.arrow.opacity,
                breathing: [...shell.arrow.data].find(item => item.loops !== undefined).running
            });
        }
    }
}`
  // Down is above the pulse threshold.
  const traffic = `import QtQuick
Item {
    property int updateInterval; property string excludeRegex; property var store; property bool storeReady; property bool writer
    property real downSpeed: 5e6; property real upSpeed: 0
    property real totalRx; property real totalTx; property real todayRx; property real todayTx; property real monthRx; property real monthTx
    property var downHistory: []; property var upHistory: []
    function format(value, full) { return String(value) }
    function formatTotal(value) { return String(value) }
    function flushAccounting() {}
}`
  const bin = {
    pktz: '#!/bin/sh\nexit 1\n',
    nethogs: '#!/bin/sh\nwhile echo; do sleep 0.5; done\n',
    ss: '#!/bin/sh\n',
    resolvectl: '#!/bin/sh\ncat "$ROOT/dns"\n',
    grep: '#!/bin/sh\n',
    ping: '#!/bin/sh\nfor host; do :; done\necho "$host" >> "$ROOT/pings"\necho "time=12.3 ms"\n',
  }
  const start = { shell, bin, files: { 'mod/network_traffic/TrafficLogic.qml': traffic, dns: 'Global: 192.0.2.53\n' } }

  test('each opening pings the DNS server of that moment, and nothing asks nmcli', () => withShell(start, async box => {
    await box.until('the bar', () => box.state().speed)
    for (const dns of ['192.0.2.53', '192.0.2.99']) {
      box.replace('dns', `Global: ${dns}\n`)
      box.replace('pings', '')
      box.call('hover', 'true')
      await box.until('the ping', () => box.state().ping === 12.3)
      assert.equal(box.state().target, dns)
      box.call('hover', 'false')
      await sleep(300)
      assert.equal(box.read('pings'), `${dns}\n`)
    }
    assert.equal(box.state().updates, 0)
  }))

  test('arrows stand still on a hidden bar page and are full again when it returns', () => withShell(start, async box => {
    await box.until('the pulse', () => box.state().breathing)
    box.call('page', 'false')
    // Early in a breath and late in it: 0.90 and 0.65 are the values of the curve at that moment.
    for (const [ms, low, high] of [[150, 0.75, 0.99], [900, 0.45, 0.85]]) {
      box.call('pageFor', String(ms))
      await box.until('the page is hidden again', () => !box.state().breathing)
      const { opacity } = box.state()
      assert.ok(opacity > low && opacity < high, `no jump while the page fades out: ${opacity} after ${ms} ms`)
      await sleep(200)
      assert.equal(box.state().opacity, opacity)
    }
    box.call('drop')
    box.call('page', 'true')
    assert.equal(box.state().opacity, 1)
    assert.equal(box.state().breathing, false)
  }))
})
