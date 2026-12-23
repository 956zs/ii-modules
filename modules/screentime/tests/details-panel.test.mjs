import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

const read = name => readFile(new URL(`../${name}`, import.meta.url), "utf8")
const [main, panel, bar, manifest] = await Promise.all(
    ["main.qml", "DetailsPanel.qml", "bar.qml", "module.json"].map(read))

test("the details panel exists only while it is open", () => {
    const loader = main.match(/\n    LazyLoader \{\n[^]*?\n    \}\n/)?.[0] ?? ""

    assert.match(loader, /id: details\n/)
    assert.match(loader, /active: false\n/)
    assert.match(loader, /component: DetailsPanel \{/)
    assert.match(loader, /onVisibleChanged: if \(!visible\) details\.active = false/)
    assert.equal(main.match(/DetailsPanel \{/g).length, 1)
    // The window takes its size from its content before it is shown.
    assert.match(panel, /\n    visible: true\n/)
})

test("the open tab outlives the panel", () => {
    assert.match(main, /property string tab: "daily"/)
    assert.match(main, /selectedTab: details\.tab/)
    assert.match(main, /onSelectedTabChanged: details\.tab = selectedTab/)
})

test("the pill and the sidebar tile call the IPC function that opens the panel", () => {
    assert.match(main, /target: "screentime"\n\s+function toggleDetails\(\): void \{[^}]*details\.active = !details\.active\n/)

    const call = /"qs", "-c", "ii", "ipc", "--any-display", "call", "screentime", "toggleDetails"\]/
    assert.match(bar, call)
    assert.ok(JSON.parse(manifest).patches.some(patch => call.test(patch.content)))
})
