import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

// Runs the real bar.qml and OsuState.qml in a private Quickshell without a screen. The stock parts are stand-ins.
const module = process.env.OSU_MODULE ?? fileURLToPath(new URL('..', import.meta.url))
const hasQs = spawnSync('qs', ['--version']).status === 0

const files = {
  'modules/common/Config.qml': `pragma Singleton
import Quickshell
Singleton { property var options: ({ bar: { vertical: false, tooltips: { clickToShow: false } } }) }`,
  'modules/common/Appearance.qml': `pragma Singleton
import QtQuick
import Quickshell
Singleton {
    property var colors: ({ colPrimary: "#8888ff", colOnLayer1: "#ffffff", colOnLayer1Inactive: "#888888" })
    property var sizes: ({ baseBarHeight: 40 })
    property var font: ({ pixelSize: { small: 14 } })
    property var animation: ({ elementMoveFast: { colorAnimation: color, numberAnimation: number } })
    Component { id: color; ColorAnimation { duration: 200 } }
    Component { id: number; NumberAnimation { duration: 200; alwaysRunToEnd: true } }
}`,
  'modules/common/functions/ColorUtils.qml': `pragma Singleton
import Quickshell
Singleton { function mix(a, b, part) { return a } }`,
  'modules/common/widgets/StyledText.qml': 'import QtQuick\nText {}',
  'modules/ii/bar/BarGroup.qml': 'import QtQuick\nItem { property bool vertical: false }',
  'mod/osu_indicator/ConfigLoader.qml': `import QtQuick
Item {
    property bool owner
    property var options: ({ showWhenIdle: true, showWhenMenu: true, showTimer: true, approachAnimation: true, accent: "theme" })
}`,
  'mod/osu_indicator/OsuPopup.qml': 'import QtQuick\nItem { property Item hoverTarget; property var reader; property bool active: false }',
  // `page` and `popup` in the control file stand for the bar page being on screen and the open popup.
  'shell.qml': `import QtQuick
import QtQuick.Window
import Quickshell
import Quickshell.Io
// Only modules imported here are known to the files loaded later.
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets
import qs.modules.ii.bar
import qs.mod.osu_indicator
ShellRoot {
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
    Window {
        visible: true
        width: 300
        height: 40
        Row {
            id: page
            Loader { id: bar; source: Quickshell.shellPath("mod/osu_indicator/bar.qml") }
        }
    }
    FileView {
        path: Quickshell.env("CONTROL")
        watchChanges: true
        onFileChanged: reload()
        onLoaded: {
            const control = JSON.parse(text());
            page.enabled = control.page;
            shell.find(bar.item, i => i.reader !== undefined).active = control.popup;
        }
    }
    Timer {
        interval: 50
        repeat: true
        running: true
        onTriggered: {
            const osu = shell.find(bar.item, i => i.nowSecs !== undefined);
            const circle = shell.find(bar.item, i => i.border?.width === 1.5);
            console.log("PROBE " + JSON.stringify({
                state: osu.state,
                now: osu.nowSecs,
                page: page.enabled,
                popup: shell.find(bar.item, i => i.reader !== undefined).active,
                size: circle.scale,
                fade: circle.opacity,
                dot: shell.find(bar.item, i => i.width === 6).opacity
            }));
        }
    }
}`
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const distinct = (probes, key) => [...new Set(probes.map(p => p[key]))]

async function run(body) {
  const root = mkdtempSync(join(tmpdir(), 'osu-indicator-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  for (const name of ['bar.qml', 'OsuState.qml', 'OsuStateLogic.js'])
    copyFileSync(join(module, name), join(root, 'mod/osu_indicator', name))
  mkdirSync(join(root, 'run'), { mode: 0o700 })
  const put = (name, value) => {
    writeFileSync(join(root, name + '.new'), JSON.stringify(value))
    renameSync(join(root, name + '.new'), join(root, name))
  }
  const probes = []
  const shell = {
    log: '',
    state: (state, extra = {}) => {
      const now = Math.floor(Date.now() / 1000)
      put('run/osu-state.json', { state, since: now, cooldown_until: now + 600, beatmap: '', ...extra })
    },
    show: (page, popup = false) => put('control.json', { page, popup }),
    async until(what, condition) {
      for (const end = Date.now() + 10000; Date.now() < end; await sleep(20))
        if (probes.length && condition(probes.at(-1)))
          return
      assert.fail(`${what} did not happen: ${JSON.stringify(probes.at(-1))}\n${shell.log.slice(-2000)}`)
    },
    async watch(ms) {
      const from = probes.length
      await sleep(ms)
      return probes.slice(from)
    }
  }
  shell.show(true)
  const child = spawn('qs', ['-p', root], {
    env: {
      PATH: process.env.PATH, HOME: root, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: join(root, 'run'), CONTROL: join(root, 'control.json'),
      QT_QPA_PLATFORM: 'offscreen', QT_QUICK_BACKEND: 'software', QS_NO_RELOAD_POPUP: '1'
    }
  })
  const closed = new Promise(resolve => child.on('close', resolve))
  let rest = ''
  const read = chunk => {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      const at = line.indexOf('PROBE ')
      if (at < 0)
        shell.log += line + '\n'
      else
        probes.push(JSON.parse(line.slice(at + 6).replace(/\x1b\[[0-9;]*m/g, '')))
    }
  }
  child.stdout.setEncoding('utf8').on('data', read)
  child.stderr.setEncoding('utf8').on('data', chunk => { shell.log += chunk })
  try {
    await body(shell)
  } finally {
    child.kill()
    await closed
    rmSync(root, { recursive: true, force: true })
  }
}

describe('the running pill', { skip: hasQs ? false : 'qs is not installed', concurrency: true }, () => {
  test('playing: circle and clock rest while the bar page is away', () => run(async shell => {
    shell.state('playing')
    await shell.until('playing', p => p.state === 'playing')
    const shown = await shell.watch(1000)
    for (const key of ['size', 'fade'])
      assert.ok(distinct(shown, key).length > 5, `the circle's ${key} moves on screen`)

    shell.show(false)
    await shell.until('page away', p => !p.page)
    const away = await shell.watch(2500)
    for (const key of ['size', 'fade'])
      assert.equal(distinct(away, key).length, 1, `the circle's ${key} stands still`)
    assert.equal(distinct(away, 'now').length, 1, 'the clock stands still')

    shell.show(true)
    await shell.until('page back', p => p.page)
    const back = await shell.watch(1000)
    assert.ok(Date.now() / 1000 - back[0].now < 1.5, 'the time is right at once')
    for (const key of ['size', 'fade'])
      assert.ok(distinct(back, key).length > 5, `the circle's ${key} moves again`)
  }))

  test('a new state still arrives while the bar page is away', () => run(async shell => {
    shell.state('playing')
    await shell.until('playing', p => p.state === 'playing')
    shell.show(false)
    await shell.until('page away', p => !p.page)
    shell.state('menu')
    await shell.until('menu', p => p.state === 'menu')
  }))

  test('cooldown: the dot breathes on screen and rests while the bar page is away', () => run(async shell => {
    shell.state('cooldown')
    await shell.until('a dim dot', p => p.dot < 0.6)
    shell.show(false)
    await shell.until('page away', p => !p.page)
    await sleep(500)
    assert.deepEqual(distinct(await shell.watch(1500), 'dot'), [1])
    shell.show(true)
    await shell.until('a dim dot again', p => p.dot < 0.6)
  }))

  for (const [state, dot] of [['playing', 1], ['menu', 1], ['idle', 0]])
    test(`leaving cooldown for ${state} in mid-breath leaves the dot at ${dot}`, () => run(async shell => {
      shell.state('cooldown')
      await shell.until('a dim dot', p => p.dot < 0.6)
      shell.state(state)
      await shell.until(state, p => p.state === state)
      await sleep(600)
      assert.deepEqual(distinct(await shell.watch(500), 'dot'), [dot])
    }))

  test('the open popup counts every second in the menus, a closed one never', () => run(async shell => {
    shell.state('menu')
    await shell.until('menu', p => p.state === 'menu')
    await sleep(1500)
    assert.equal(distinct(await shell.watch(2200), 'now').length, 1)

    shell.show(true, true)
    await shell.until('popup open', p => p.popup)
    const open = await shell.watch(3500)
    assert.ok(Date.now() / 1000 - 3.5 - open[0].now < 0.5, 'the time is right at once')
    assert.ok(distinct(open, 'now').length >= 4)

    shell.show(true, false)
    await shell.until('popup closed', p => !p.popup)
    assert.equal(distinct(await shell.watch(2200), 'now').length, 1)
  }))

  test('a change is read twice, then the file is left alone', () => run(async shell => {
    await shell.until('start', p => p.state === 'off')
    shell.state('menu')
    await shell.until('menu', p => p.state === 'menu')
    assert.equal(distinct(await shell.watch(1800), 'now').length, 2)
    assert.equal(distinct(await shell.watch(5500), 'now').length, 1)
  }))

  test('a missing file is no error, and a late one is found', () => run(async shell => {
    await shell.until('start', p => p.state === 'off')
    await sleep(500)
    assert.doesNotMatch(shell.log, /osu-state\.json/)
    shell.state('idle')
    await shell.until('idle', p => p.state === 'idle')
  }))
})
