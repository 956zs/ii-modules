// Drops every iimp block whose owner is not listed, like `iimod uninstall` would.
// usage: node strip-fences.mjs <shell copy> <module id to keep>...
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
const [root, ...keep] = process.argv.slice(2)
const open = /^\s*\/\/ >>> iimp ([a-z0-9_-]+)\/(\d+) v\S+ >>>\s*$/
const close = /^\s*\/\/ <<< iimp ([a-z0-9_-]+)\/(\d+) <<<\s*$/
let files = 0, blocks = 0
function visit(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'mod') continue
    if (statSync(p).isDirectory()) { visit(p); continue }
    if (!name.endsWith('.qml')) continue
    const lines = readFileSync(p, 'utf8').split('\n')
    const out = []
    let skipping = null
    let changed = false
    for (const line of lines) {
      const o = open.exec(line), c = close.exec(line)
      if (skipping) { if (c && c[1] === skipping) skipping = null; continue }
      if (o && !keep.includes(o[1])) { skipping = o[1]; changed = true; blocks++; continue }
      out.push(line)
    }
    if (changed) { writeFileSync(p, out.join('\n')); files++ }
  }
}
visit(root)
console.log(`stripped ${blocks} blocks in ${files} files`)
