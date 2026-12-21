// Turns the 2x grabs into the site's webp pictures and records their 1x sizes.
// usage: node pack.mjs <work dir> <output dir> <previews.json>
import { execFile } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'

const run = promisify(execFile)
const [work, output, sizesFile] = process.argv.slice(2)
const LOCALES = ['zh_TW', 'en_US']
const PALETTES = ['dune', 'tea', 'ice', 'tulip']
const NAMES = {
  clock: 'clock-pill',
  TrafficPopup: 'network_traffic-popup',
  MemPopup: 'memory_center-popup',
  ScreentimePopup: 'screentime-popup',
  BatteryPopup: 'battery_trend-popup',
  OsuPopup: 'osu_indicator-popup',
  'popup-reply': 'inline_reply-popup',
  'overlay-aula': 'aula_keys-overlay',
  'panel-memory': 'memory_center-panel',
  'panel-battery': 'battery_trend-panel',
  'panel-screentime': 'screentime-panel',
  'panel-discord': 'discord_notifs-panel',
  'page-animation_tuner': 'animation_tuner-page',
}
/** The settings page is long: keep its presets and curve, [top, height] in the grab. */
const PAGE_CROP = { zh_TW: [1354, 1016], en_US: [1388, 1116] }
const PAGE_WIDTH = 1232
const PAGE_PADDING = 28

async function identify(file, format) {
  return (await run('magick', [file, '-format', format, 'info:'])).stdout
}

async function pack(locale, palette, frame) {
  const source = `${work}/${locale}/out/${palette}/${frame}.png`
  const name = NAMES[frame] ?? frame.replace(/^pill-(.*)$/, '$1-pill')
  const args = [source]
  const corners = (width, height) =>
    args.push(
      ...['(', '-size', `${width}x${height}`, 'xc:black', '-fill', 'white'],
      ...['-draw', `roundrectangle 0,0 ${width - 1},${height - 1} 34,34`, ')'],
      ...['-alpha', 'off', '-compose', 'CopyOpacity', '-composite'],
    )
  if (frame === 'page-animation_tuner') {
    const [top, height] = PAGE_CROP[locale]
    const ground = await identify(source, `%[pixel:p{40,${top}}]`)
    args.push('-crop', `${PAGE_WIDTH}x${height}+24+${top}`, '+repage')
    args.push('-background', ground, '-gravity', 'north', '-splice', `0x${PAGE_PADDING}`, '-gravity', 'none')
    corners(PAGE_WIDTH, height + PAGE_PADDING)
  } else if (frame === 'panel-memory') {
    corners(...(await identify(source, '%w %h')).split(' ').map(Number))
  } else if (frame === 'pill-my_widget') {
    // The template fills the bar's height; the other pills leave out the bar's own margin.
    args.push('-gravity', 'center', '-crop', 'x80+0+0', '+repage', '-gravity', 'none')
  }
  const target = `${output}/${locale}/${palette}/${name}.webp`
  args.push('-define', 'webp:method=6', '-define', 'webp:alpha-quality=100', '-quality', '86', target)
  await run('magick', args)
  if (palette !== PALETTES[0]) return
  const [width, height] = (await identify(target, '%w %h')).split(' ').map((side) => Math.round(side / 2))
  sizes[name] = { ...sizes[name], [locale]: [width, height] }
}

const sizes = {}
const jobs = []
for (const locale of LOCALES) {
  for (const palette of PALETTES) {
    mkdirSync(`${output}/${locale}/${palette}`, { recursive: true })
    for (const file of readdirSync(`${work}/${locale}/out/${palette}`)) {
      jobs.push(() => pack(locale, palette, file.replace('.png', '')))
    }
  }
}
let next = 0
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (next < jobs.length) await jobs[next++]()
  }),
)

const lines = Object.keys(sizes)
  .sort()
  .map((name) => {
    const rows = LOCALES.map((locale) => `    "${locale}": [${sizes[name][locale].join(', ')}]`)
    return `  "${name}": {\n${rows.join(',\n')}\n  }`
  })
writeFileSync(sizesFile, `{\n${lines.join(',\n')}\n}\n`)
console.log(`${jobs.length} pictures in ${output}`)
