# ii-modules site - module store page and docs

The landing page and documentation at <https://ii.n1cat.xyz>. The page is React and TypeScript with
plain CSS, built by Vite; the docs are VitePress. Both take their colours from the wallpaper the
visitor picked.

## Layout

| Path | Content |
| --- | --- |
| `src/index.css` | All page styles. Colours are `--md-*` variables only |
| `src/palettes.css` | The variables for each wallpaper, made by `tools/previews/palette.mjs` |
| `src/lib/i18n.tsx` | Every string, zh_TW and en_US. `\|` marks a line-break point, backticks mark code |
| `src/lib/terminal.ts` | Terminal sessions and QML shown on the page, copied from real `iimod` runs |
| `src/content/modules.ts` | One-line description, category, and pictures of each module |
| `public/previews/` | Module pictures, drawn by the modules through `tools/previews/render.sh` |

A module opens at `#m/<id>`. When its source is newer than its release, the page offers the released
version and says so.

## Data

- `scripts/module-catalog.mjs` — validates every `modules/*/module.json` plus README and derives the landing catalog, module docs routes, and VitePress navigation from that single source.
- `public/registry.json` — generated deploy artifact. `npm run build` regenerates it automatically from the current checkout; `npm run catalog:check` remains available for CI/review jobs that want to detect an unrefreshed committed artifact.
- `src/lib/version.ts` — release resolution is separate from source metadata: it reads the canonical Pages `index.json.modules[id]` contract and offers the released package. When the manifest version is newer, the page says that it is not released yet.

## Development

```bash
npm install
npm run catalog:generate
npm run dev
```

## Build

```bash
npm run build   # tsc -b && vite build, outputs to dist/
npm run preview
```

Deployed to GitHub Pages by `.github/workflows/pages.yml` on pushes to `main` that touch `site/**`, `modules/**`, or the workflow itself. The build regenerates the catalog, landing-page module list, VitePress module routes, and navigation from the checked-out manifests and READMEs before deployment.
