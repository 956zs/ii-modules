import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { promisify } from "node:util"

const source = await readFile(new URL("../AgentMonitor.qml", import.meta.url), "utf8")
const evaluate = (expression, root) => new Function("root", `return ${expression}`)(root)
const awkProg = evaluate(source.match(/awkProg: (`[^]*?`)/)[1])
const command = source.match(/ command: (\[[^]*?\])\n/)[1]
const environment = source.match(/ environment: (\(\{.*\}\))\n/)?.[1] ?? "({})"

// Runs the command of the Process on a made-up /proc. A process given only by
// its pid is one that ended after the shell listed it.
async function scan(procRegex, processes) {
    const proc = await mkdtemp(join(tmpdir(), "agent-monitor-"))
    try {
        for (const [pid, comm, ppid, user, system, childUser = 0, childSystem = 0] of processes) {
            await mkdir(join(proc, String(pid)))
            if (comm === undefined)
                await symlink("gone", join(proc, String(pid), "stat"))
            else
                await writeFile(join(proc, String(pid), "stat"),
                    `${pid} (${comm}) S ${ppid} 1 1 0 -1 4194560 1 1 1 1 ${user} ${system} `
                    + `${childUser} ${childSystem} 20 0 1 0 1 1 1\n`)
        }
        const root = { awkProg, procRegex }
        const [file, ...args] = evaluate(command, root).map(arg => arg.replace("/proc/", `${proc}/`))
        const { stdout } = await promisify(execFile)(file, args,
            { env: { ...process.env, ...evaluate(environment, root) } }).catch(error => error)
        return Object.fromEntries(stdout.split("\n").filter(line => /^\d/.test(line))
            .map(line => line.split(" ").map(Number)))
    } finally {
        await rm(proc, { recursive: true })
    }
}

// ingest() with a scan result, ten seconds after the previous one.
function ingest(text, { tracking = true, prevCpu = {}, activePct = 1 } = {}) {
    const body = source.match(/function ingest\(text\) \{\n([^]*?)\n    \}\n/)[1]
    const credited = []
    const logic = { aiSessionsNow: 0, aiActiveNow: 0, accrueAi: (...args) => credited.push(args) }
    const root = { tracking, prevCpu, activePct, logic, sampleMs: 10000, ticksPerSec: 100, lastSampleMs: 1000 }
    new Function("root", "text", "Date", body)(root, text, { now: () => 11000 })
    return { sessions: logic.aiSessionsNow, active: logic.aiActiveNow, credited }
}

test("the scan program holds no single quote that would end its shell word", () => {
    assert.doesNotMatch(awkProg, /'/)
})

test("a process that ends during the scan does not lose the sample", async () => {
    assert.deepEqual(await scan("^claude$", [[10, "claude", 1, 5, 6], [11], [12, "bash", 10, 1, 2]]), { 10: 14 })
})

test("CPU time of a child that ended stays with its session", async () => {
    const running = await scan("^claude$", [[10, "claude", 1, 5, 5], [11, "cc", 10, 300, 20]])
    const ended = await scan("^claude$", [[10, "claude", 1, 5, 5, 300, 20]])
    assert.deepEqual(running, { 10: 330 })
    assert.deepEqual(ended, running)
})

test("nested agents count once and odd process names are parsed", async () => {
    assert.deepEqual(await scan("^(claude|codex)$", [
        [10, "claude", 1, 1, 0], [11, ") S 1 (x", 10, 2, 0], [12, "codex", 11, 4, 0],
        [13, "codex", 1, 8, 0], [14, "", 13, 16, 0], [15, "a b", 1, 32, 0]
    ]), { 10: 7, 13: 24 })
})

test("the pattern reaches the scan as it was typed", async () => {
    const processes = [[10, "agent(x)", 1, 1, 0], [11, "助手", 1, 2, 0], [12, "it's $HOME", 1, 4, 0]]
    assert.deepEqual(await scan("^agent\\(x\\)$", processes), { 10: 1 })
    assert.deepEqual(await scan("^助手$", processes), { 11: 2 })
    assert.deepEqual(await scan("^it's \\$HOME$", processes), { 12: 4 })
    assert.deepEqual(await scan("^none$", processes), {})
})

test("a session at or above the CPU threshold is credited for the window", () => {
    assert.deepEqual(ingest("10 110\n20 109\n30 500\n", { prevCpu: { 10: 100, 20: 100 } }),
        { sessions: 3, active: 1, credited: [[10, 1]] })
    assert.deepEqual(ingest("10 110\n", { prevCpu: { 10: 100 }, activePct: 2 }),
        { sessions: 1, active: 0, credited: [] })
    assert.deepEqual(ingest("", { prevCpu: { 10: 100 } }), { sessions: 0, active: 0, credited: [] })
})

test("a scan that finishes after tracking was switched off changes nothing", () => {
    assert.deepEqual(ingest("10 900\n", { tracking: false, prevCpu: { 10: 100 } }),
        { sessions: 0, active: 0, credited: [] })
})
