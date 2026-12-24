import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { copyFile, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { setTimeout as sleep } from "node:timers/promises"

const loader = new URL("../ConfigLoader.qml", import.meta.url)
const skip = spawnSync("qs", ["--version"]).error ? "needs qs" : false

// `cfg` is the loader of the accountant, `page` the one of the settings page.
// `armed` runs a set time after `cfg` hears of a changed file.
const shell = `import QtQuick
import Quickshell
import Quickshell.Io
import qs.modules.common
import qs.mod.screentime
ShellRoot {
    ConfigLoader { id: cfg; owner: true }
    ConfigLoader { id: page }
    Timer {
        id: armed
        property bool waiting: false
        property string total
        property int gap
        onTriggered: {
            if (total !== "")
                cfg.options.histState = total;
            if (gap > 0)
                page.options.idleGapSec = gap;
        }
    }
    Connections {
        target: cfg
        function onFileChanged() {
            if (!armed.waiting)
                return;
            armed.waiting = false;
            armed.start();
        }
    }
    IpcHandler {
        target: "test"
        function arm(ms: int, total: string, gap: int): void {
            armed.interval = ms;
            armed.total = total;
            armed.gap = gap;
            armed.waiting = true;
        }
        function save(total: string): void { cfg.options.histState = total }
        function set(percent: int): void { page.options.aiActiveCpuPct = percent }
        function state(): string {
            const { aiActiveCpuPct, idleGapSec } = cfg.options;
            return JSON.stringify({ ready: cfg.ready && page.ready, aiActiveCpuPct, idleGapSec });
        }
    }
}`

// The module's own loader in a private Quickshell without a screen.
async function withShell(body) {
    const root = await mkdtemp(join(tmpdir(), "screentime-config-"))
    const path = name => join(root, name)
    const put = async (name, text) => {
        await mkdir(dirname(path(name)), { recursive: true })
        await writeFile(path(name), text)
    }
    await put("shell.qml", shell)
    await put("modules/common/Directories.qml",
        'pragma Singleton\nimport Quickshell\nSingleton { property string shellConfig: Quickshell.env("CONF") }')
    await mkdir(path("mod/screentime"), { recursive: true })
    await copyFile(loader, path("mod/screentime/ConfigLoader.qml"))
    await mkdir(path("conf/modules"), { recursive: true })
    await mkdir(path("run"), { mode: 0o700 })
    const env = {
        HOME: root, CONF: path("conf"), LANG: "C.UTF-8", PATH: process.env.PATH, QT_QPA_PLATFORM: "offscreen",
        XDG_RUNTIME_DIR: path("run"), XDG_CONFIG_HOME: root, XDG_CACHE_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
    }
    const child = spawn("qs", ["-p", root], { env, stdio: ["ignore", "pipe", "pipe"] })
    let log = ""
    for (const stream of [child.stdout, child.stderr])
        stream.on("data", data => { log += data })
    const ended = new Promise(resolve => child.on("exit", resolve))
    const call = (...args) =>
        spawnSync("qs", ["-p", root, "ipc", "--any-display", "call", "test", ...args.map(String)], { env, encoding: "utf8" }).stdout
    const state = () => { try { return JSON.parse(call("state")) } catch { return {} } }
    try {
        for (const end = Date.now() + 10000; !state().ready; await sleep(50))
            assert.ok(Date.now() < end, `the shell did not start\n${log.slice(0, 3000)}`)
        await sleep(300)
        await body({ call, state, file: path("conf/modules/screentime.json") })
    } finally {
        child.kill()
        await ended
        await rm(root, { recursive: true, force: true })
    }
}

const json = async file => JSON.parse(await readFile(file, "utf8"))

test("a settings change is kept when the accountant saves right after it", { skip }, () => withShell(async ({ call, state, file }) => {
    let percent = 10
    const edits = {
        "from the settings page": async () => call("set", percent),
        "as a new file": async () => {
            await writeFile(`${file}.new`, JSON.stringify({ ...await json(file), aiActiveCpuPct: percent }))
            await rename(`${file}.new`, file)
        },
        // Like `jq . new > file`: emptied first, written a moment later.
        "in place": async () => {
            const text = JSON.stringify({ ...await json(file), aiActiveCpuPct: percent })
            const target = await open(file, "w")
            await sleep(20)
            await target.writeFile(text)
            await target.close()
        },
        // Like `rm file; cp new file`.
        "removed first": async () => {
            const text = JSON.stringify({ ...await json(file), aiActiveCpuPct: percent })
            await rm(file)
            await sleep(20)
            await writeFile(file, text)
        },
    }
    for (const [how, edit] of Object.entries(edits)) {
        // Not at 0 ms when the edit takes a moment: there is no text yet, and a save wins over the edit.
        for (const ms of ["in place", "removed first"].includes(how) ? [50, 80] : [0, 50, 80]) {
            percent++
            call("arm", ms, `total ${percent}`, 0)
            await edit()
            await sleep(500)
            assert.equal((await json(file)).aiActiveCpuPct, percent, `${how}, saved after ${ms} ms`)
            assert.equal(state().aiActiveCpuPct, percent)
            // A save during the read itself waits for the next one.
            if (ms > 0)
                assert.equal((await json(file)).histState, `total ${percent}`, `${how}, history saved after ${ms} ms`)
            call("save", `next ${percent}`)
            await sleep(300)
            const { aiActiveCpuPct, histState } = await json(file)
            assert.deepEqual({ aiActiveCpuPct, histState }, { aiActiveCpuPct: percent, histState: `next ${percent}` })
        }
    }
}))

test("a second change on the settings page right after the first is kept", { skip }, () => withShell(async ({ call, state, file }) => {
    call("arm", 50, "", 120)
    call("set", 20)
    await sleep(500)
    const { aiActiveCpuPct, idleGapSec } = await json(file)
    assert.deepEqual({ aiActiveCpuPct, idleGapSec }, { aiActiveCpuPct: 20, idleGapSec: 120 })
    assert.deepEqual(state(), { ready: true, aiActiveCpuPct: 20, idleGapSec: 120 })
}))

// Also where there is no Quickshell to run the loader.
test("a changed file is read at once and filled in by the owner once it is quiet", async () => {
    const source = await readFile(loader, "utf8")
    const handler = name => source.match(new RegExp(`^    ${name}: (?:error => )?\\{\\n([^]*?)^    \\}$`, "m"))?.[1] ?? ""
    for (const owner of [true, false]) {
        const root = { owner, materializing: false }
        const calls = []
        const fillIn = { stop: () => calls.push("stop"), restart: () => calls.push("restart") }
        const run = name => new Function("root", "fillIn", "reload", "writeAdapter", "FileViewError", "error", handler(name))(
            root, fillIn, () => calls.push("reload"), () => calls.push("write"), { FileNotFound: 1 }, 1)
        run("onFileChanged")
        run("onAdapterUpdated")
        assert.deepEqual(calls.splice(0), ["stop", "reload"], "no write while the file is being read")
        for (const name of ["onLoaded", "onLoadFailed"]) {
            root.materializing = true
            run(name)
            assert.deepEqual(calls.splice(0), owner ? ["restart"] : [], name)
        }
        run("onAdapterUpdated")
        assert.deepEqual(calls, ["write"])
    }
})
