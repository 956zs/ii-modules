# Module store

## Status

Layout chosen. The website is redesigned on `proto/module-store` and not deployed. The store inside
the shell has not been started; its spec comes next.

## Decisions (owner, 2026-12-22)

- Stay low-profile: no public promotion, no posts on upstream issues, no open submissions for now.
- Prototype first, spec after the layout is chosen.
- Layout: A (workshop: image grid and full-page detail) for browsing, plus C (try it on the bar) on
  the installed page. B is dropped.
- The website's main visual is redesigned as well; the old page looked like generic AI output.
- Keep the `iimod` engine. Rebuild what users see: browse, install, update, remove.

## Scope after the gate

| Step | Content |
|---|---|
| 0 | Merge and release the pending module branches |
| 1 | `iimod install <id>`, `search`, `--json`; a new `catalog.json` |
| 2 | The store inside Settings > Modules, and a repair prompt after a dots-hyprland update |
| 3 | English README, the site reads the same catalog |

Not planned: ratings, accounts, a backend, other shells.

Constraints found in the current code:

- Store metadata (one-liner, category, previews) must go in a separate `catalog.json`. `update.rs` rejects
  unknown fields in `index.json`, and SPEC §3 rejects unknown fields in `module.json`.
- `mutation.lock.v2` is fail-fast, so the store has to queue operations itself.

## Website

Done on `proto/module-store`: `site/` and `tools/previews/`.

- Every picture is the module drawing itself with demo data, in both languages and four wallpaper
  palettes. `tools/previews/render.sh` redraws them, so the store in the shell can use the same files.
- Picking a wallpaper recolours the page, the docs, and every module picture.
- The page follows A + C: image grid, module detail, and a bar to try modules on, with the commands.
- Terminal sessions and QML on the page come from real `iimod` 1.5.0 runs in a sandbox home.
- Tailwind, shadcn/ui, and Radix are removed; the page is React with plain CSS.
- Changed behaviour: when a module's source is newer than its release, the page offers the released
  version and says so. The old page offered no command in that case.

## Reference: end4-pC preset gallery

Read from `pctrade/end4-pC` at `fdbcc08`. It is GPL-3.0 and this repository is MIT: take ideas, never code.

| Take | How it maps here |
|---|---|
| Image-first card grid, name over the image | Browse grid |
| Full-page detail: large preview left, facts right, fixed action row | Module detail |
| Facts read from the preset's own data | Where it shows, patched files, requirements, permissions |
| Preview bar drawn from real layout data | Show where the module lands on the bar |
| Mine / Downloaded / Online with counts | Browse / Installed / Updates |
| Index cached on disk, refreshed after 6 hours | Browsing opens at once and still works offline |

| Do differently | Why |
|---|---|
| Pinned version and sha256 per package | The gallery downloads the current branch without a checksum; modules run code |
| Say what will change before installing | Presets are settings, modules can patch shell files and run commands |
| Thumbnails built in CI | The gallery downloads full images and resizes them on the user's machine |

## Prototype

`tools/iimod/prototype-store/index.html`, a single page opened in a browser. Previews are drawn, not real
screenshots, and nothing is installed.

- `?variant=A` workshop: image grid, full-page detail
- `?variant=B` list and detail, closest to the current page
- `?variant=C` try it on the bar: hover shows the module on a mock bar

Verdict: A for browsing and detail, C for the installed page. Delete the prototype once the chosen
layout is in `ModulesConfig.qml`.
