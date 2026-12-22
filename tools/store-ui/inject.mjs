// Adds the harness to a copied shell's Settings window.
import fs from 'node:fs'

const settings = `${process.argv[2]}/settings.qml`
const anchor = '    minimumWidth: 750'
fs.copyFileSync(new URL('Harness.qml', import.meta.url), `${process.argv[2]}/StoreUiHarness.qml`)
const source = fs.readFileSync(settings, 'utf8')
if (!source.includes('StoreUiHarness {')) {
  if (!source.includes(anchor)) throw new Error(`${settings}: no "${anchor.trim()}" to anchor to`)
  fs.writeFileSync(settings, source.replace(anchor, `    StoreUiHarness { win: root; loader: pageLoader }\n${anchor}`))
}
