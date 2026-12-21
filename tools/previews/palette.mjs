// Makes the Material You colours of one wallpaper, the way the shell does.
// usage: node palette.mjs <name> <photo>
// Writes palettes/<name>.json (what the shell reads) and prints the block for site/src/palettes.css.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const PAGE_TOKENS = [
  'primary', 'on_primary', 'primary_container', 'on_primary_container',
  'secondary_container', 'on_secondary_container',
  'tertiary', 'on_tertiary', 'tertiary_container', 'on_tertiary_container',
  'background', 'on_surface', 'on_surface_variant',
  'surface_container_lowest', 'surface_container_low', 'surface_container', 'surface_container_high', 'surface_container_highest',
  'outline', 'outline_variant', 'error',
]
const [name, photo] = process.argv.slice(2)
if (!/^[a-z]+$/.test(name ?? '') || !photo) {
  console.error('usage: node palette.mjs <name> <photo>')
  process.exit(1)
}
// --dry-run: without it matugen would recolour this desktop.
const output = execFileSync(
  'matugen',
  ['image', photo, '-m', 'dark', '--json', 'hex', '--dry-run', '--source-color-index', '0'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
)
const { colors } = JSON.parse(output.slice(output.indexOf('{')))
const palette = Object.fromEntries(
  Object.entries(colors)
    .filter(([token]) => token !== 'source_color') // the shell has no such colour
    .map(([token, modes]) => [token, modes.dark.color]),
)
writeFileSync(`${import.meta.dirname}/palettes/${name}.json`, `${JSON.stringify(palette, null, 2)}\n`)

const lines = PAGE_TOKENS.map((token) => `  --md-${token.replaceAll('_', '-')}: ${palette[token]};`)
console.log(`[data-wallpaper='${name}'] {\n${lines.join('\n')}\n}`)
