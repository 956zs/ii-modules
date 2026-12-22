# Module previews - pictures of every module for the site

`render.sh` redraws the module pictures in `site/public/previews/`. It starts an isolated copy of
the installed shell offscreen, feeds it invented data, and lets each module draw itself in both
languages and all four wallpaper palettes.

## Usage

```bash
tools/previews/render.sh /tmp/previews-trial   # look first; the site is not touched
tools/previews/render.sh                       # write site/public/previews and previews.json
```

The run takes one to two minutes. Working files stay in `~/.cache/ii-previews/<locale>/`; set
`PREVIEWS_WORK` to move them. When a frame is missing, read `out/qs.log` there.

## Requirements

- `qs`, `node`, `jq`, `magick`, `dbus-run-session`, and `iimod`; `matugen` for a new wallpaper
- An installed illogical-impulse shell with the modules to draw. The pictures show the versions
  installed on this machine, not the source in `modules/`. `PREVIEWS_SOURCE="<id> <id>"` takes those
  modules from the source instead, for a release that is not out yet

## Data and behavior

- The live shell and its settings are only read. The copy runs with its own home, runtime
  directory, session bus, and a `PATH` of stand-in commands.
- All numbers, names, and messages come from `demo-data.mjs` and `bin/`. Do not replace them with
  values from a real machine.
- The clock starts at 14:26 and may turn to 14:27 during the run. The date is the day of the run.

| File | Purpose |
| --- | --- |
| `prepare.sh` | Copies the shell, strips patches, writes demo data and settings |
| `tweak.mjs` | Edits the copy so layer-shell windows and system readings work offscreen |
| `harness/` | Shell entry point, always-open popup, and the registry of frames |
| `session.sh`, `grab.sh` | Run the copy and save each frame at 2x |
| `pack.mjs` | Crops, converts to WebP, and records the 1x sizes |

`tweak.mjs` stops with `no change: <file>` when a module or shell update moved the code it edits.
Fix the pattern there.

## Adding a module

1. Add the module to `enabledBar` in `prepare.sh` when it has a bar slot.
2. Add its demo settings to `demo-data.mjs`.
3. Add its frames to `grab.sh`, and to `NAMES` in `pack.mjs` when the picture needs another name.
4. Describe it in `site/src/content/modules.ts`.

## Wallpapers

```bash
node tools/previews/palette.mjs dune <photo>
```

This writes `palettes/dune.json` and prints the block for `site/src/palettes.css`, with the colours
`matugen` picks for the photo. It runs `matugen --dry-run`, so the desktop keeps its own colours.
The photographs live in `site/public/wallpapers/`, with authors and licenses in
`site/public/photo-credits.html`.

## Share image

`site/og/og.html` builds the 1200x630 share image from the same pictures. The command to redraw it
is in the comment at the top of that file.
