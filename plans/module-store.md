# Module store

## Status

Built on `feat/module-store`: `iimod` 1.6.0, host generation 5. Waiting for the owner to merge and
release. The website redesign is live.

Order matters: the merged guides name `iimod install <id>`, so release the CLI right after the merge
(`tools/release/publish.sh cli --push`).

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
- `mutation.lock.v2` was fail-fast; `--wait` now queues on it.

## Spec: the store in Settings > Modules

### Catalog

`https://ii.n1cat.xyz/catalog.json`, written by `release-projection.mjs` in the same run as
`index.json`. Facts (version, slots, patched files, capabilities, required tools) are read from the
manifest inside each released package, never from the source tree. The wording, category, icon and
picture list come from `site/src/content/store.json`, which the website uses too.

- Readers ignore unknown fields and refuse a `catalogVersion` they do not know.
- Every package and picture carries its sha256. Pictures are cached by that hash.
- `iimod` keeps the catalog in `~/.cache/iimp` for six hours. An older copy is shown at once and
  refreshed; without a network it stays usable.

### CLI

| Command | Does |
|---|---|
| `iimod search [query]` | Lists the catalog with what is installed and what has an update |
| `iimod install <id>` | Installs the released package from the catalog, required modules first |
| `iimod install … --sha256 <hash>` | Refuses any other package: what was shown is what gets installed |
| `iimod install\|update … --allow-patches-to <files>` | Refuses to change any other stock file and lists it: what was agreed to is what gets changed |
| `iimod restore <id>` | Brings back a removed module in the version it had, without a network |
| `iimod guard on\|off\|status` | User path unit that offers a reapply after a dots-hyprland update |
| `--wait` | Waits for another `iimod` instead of failing |
| `--json` | Machine output: one JSON object per line, the last one is the result |

### Page

- Tabs: Browse, Installed, Updates, with counts, and one search field.
- Browse: picture cards by category. Modules without a picture are rows below the grid.
- Detail: picture left, facts right, fixed action row. Bar modules also show on a strip of the
  user's own bar.
- Before installing: a dialog when stock files change (lists them) or a required tool is missing
  (shows the hint, checks again).
- Installed: the user's bar with every module in its real order and page, drag to reorder; the list
  with switches; the selected module's placement and settings.
- Updates: one by one or all. The guard switch sits here.
- Removing and installing can be undone from the toast. Undoing an install removes the modules it
  added, not one that was there before.
- A repair banner when `iimod verify` finds a problem.
- Every operation runs outside the settings window, so closing it does not stop an install. They
  queue on the mutation lock.
- The page has its own zh_TW and zh_CN wording; it had none before.
- `index.json` names the `iimod` that wrote it. The page runs that one, because an older copy earlier
  on the PATH does not know these options.
- Updating everything keeps going after a failure and reloads the shell once.
- Settings of a module that was updated after this window had loaded them are not shown: Qt would mix
  both versions. The page offers to reopen the window.
- The strip is dark in a light theme too, because the pictures were taken on a dark bar.

### Compatibility

`iimod` 1.2.0 through 1.5.1 cannot read a generation 5 bundle and refuse every change (exit 7). That is
safer than letting them write the page without its files. The bundle now carries host files by name, so
a later generation with more files does not break this way again.

### Not in this version

Ratings, accounts, a backend, third-party catalogs, screenshots of the light theme.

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

Three layouts, chosen on 2026-12-22 and since removed (last in `975b101`,
`tools/iimod/prototype-store/index.html`): A workshop, B list and detail, C try it on the bar.

Verdict: A for browsing and detail, C for the installed page.
