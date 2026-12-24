import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

const loader = new URL('../ConfigLoader.qml', import.meta.url)
const skip = spawnSync('qs', ['--version']).error ? 'needs qs' : false

// `cfg` is the loader of the accountant, `page` the one of the settings page. The history
// is saved a set time after `cfg` hears of the change made on the page.
const shell = `import QtQuick
import Quickshell
import Quickshell.Io
import qs.mod.battery_trend
ShellRoot {
    ConfigLoader { id: cfg; owner: true }
    ConfigLoader { id: page }
    Timer {
        id: save
        property string history
        onTriggered: {
            cfg.options.histState = history;
            history = "";
        }
    }
    Connections {
        target: cfg
        function onFileChanged() {
            if (save.history !== "" && !save.running)
                save.start();
        }
    }
    IpcHandler {
        target: "test"
        function ready(): bool { return cfg.ready && page.ready }
        function change(seconds: int, ms: int, history: string): void {
            save.interval = ms;
            save.history = history;
            page.options.samplingIntervalSec = seconds;
        }
        function seen(): string {
            return JSON.stringify([cfg, page].map(({ options }) => [options.samplingIntervalSec, options.histState]));
        }
    }
}`

test('a settings change and the history saved right after it are both kept', { skip }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'battery-config-'))
  const path = (name) => join(root, name)
  for (const dir of ['modules/common', 'mod/battery_trend', 'conf/modules', 'run'])
    await mkdir(path(dir), { recursive: true, mode: 0o700 })
  await writeFile(path('shell.qml'), shell)
  await writeFile(path('modules/common/Directories.qml'),
    'pragma Singleton\nimport Quickshell\nSingleton { property string shellConfig: Quickshell.env("CONF") }')
  await copyFile(loader, path('mod/battery_trend/ConfigLoader.qml'))
  const env = {
    HOME: root, CONF: path('conf'), LANG: 'C.UTF-8', PATH: process.env.PATH, QT_QPA_PLATFORM: 'offscreen',
    XDG_RUNTIME_DIR: path('run'), XDG_CONFIG_HOME: root, XDG_CACHE_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
  }
  const child = spawn('qs', ['-p', root], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (log += data))
  const ended = new Promise((resolve) => child.on('exit', resolve))
  const call = (...args) =>
    spawnSync('qs', ['-p', root, 'ipc', '--any-display', 'call', 'test', ...args.map(String)], { env, encoding: 'utf8' }).stdout.trim()
  try {
    for (const end = Date.now() + 10000; call('ready') !== 'true'; await sleep(50))
      assert.ok(Date.now() < end, `the shell did not start\n${log.slice(0, 3000)}`)
    await sleep(300)
    let seconds = 60
    for (const ms of [20, 50, 80]) {
      const expected = [++seconds, `history ${ms}`]
      call('change', seconds, ms, expected[1])
      await sleep(500)
      const { samplingIntervalSec, histState } = JSON.parse(await readFile(path('conf/modules/battery_trend.json'), 'utf8'))
      assert.deepEqual([samplingIntervalSec, histState], expected, `the file, saved after ${ms} ms`)
      assert.deepEqual(JSON.parse(call('seen')), [expected, expected], `both loaders, saved after ${ms} ms`)
    }
  } finally {
    child.kill()
    await ended
    await rm(root, { recursive: true, force: true })
  }
})
