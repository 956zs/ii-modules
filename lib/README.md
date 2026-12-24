# lib - golden masters for vendored module infrastructure

IIMP modules are self-contained: they may not import each other's files, so
shared infrastructure is vendored (copied) into every module payload. This
directory holds the canonical versions. Fix bugs here first, then propagate to
module copies; the drift checker keeps copies from silently diverging on the
invariants that matter.

## Contents

| File | Purpose |
|---|---|
| `ConfigLoader.template.qml` | Canonical simple config persistence skeleton (FileView + JsonAdapter) |
| `SettingsKit.qml` | The rows of a settings page, so that every module's page reads the same |

Two ConfigLoader variants exist in the wild:

- **Simple** (the template here): watch + materialize + owner-writes-defaults.
  Right for modules whose config only changes from the settings page.
- **Owner-elected intent queue** (`modules/network_traffic/ConfigLoader.qml`):
  for modules that persist runtime accounting from multiple surfaces and must
  serialize writes through one elected owner via IPC intents.

## Drift checking

```bash
node tools/lib-sync/check-configloader.mjs
```

The checker does not require byte-identical copies; module schemas legitimately
differ. It verifies skeleton invariants on every `modules/*/ConfigLoader.qml`:

- `watchChanges: true`, `blockWrites: true`, `atomicWrites: true`
- a materialization (or internal-reload) guard around the reload/write echo
- no `writeAdapter()` in `onLoaded` or `onLoadFailed`: the owner fills in the file only
  once it has been quiet for a moment
- `onLoadFailed` materializes defaults only for `FileNotFound`
- a `ready` flag
- `path` targets `Directories.shellConfig + "/modules/<module id>.json"`
- no `property var` inside the `JsonAdapter`

Intentional deviations are declared per module and per rule in
`tools/lib-sync/allowlist.json` with a reason; undeclared deviations fail CI.

## Settings pages

Copy `SettingsKit.qml` into the module and build `settings.qml` from it:

```qml
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        title: Translation.tr("On the bar")

        SettingsKit.Toggle {
            label: Translation.tr("Show percentage")
            checked: cfg.options.showPercent
            onToggled: value => cfg.options.showPercent = value
        }
    }
}
```

| Row | For |
|---|---|
| `Toggle` | On or off; the whole row is the target |
| `Choice` | One of a few named values |
| `Number` | An exact number with its unit; `factor: 1000` shows stored ms as s |
| `Slide` | A size or strength that is judged by eye |
| `Words` | Text; `lengthy` puts the field below the name |
| `Action` | A button |
| `SidebarTile` | Adds the module's tile to the right sidebar, or removes it |
| `Line` | A name with a control of your own |

- Order the rows by how often they are used. Put what is rarely touched in a last group with
  `foldable: true`.
- A name says what the setting does in words a user knows, without the unit. Write a `hint` only for
  what the name cannot say, such as a loss of data.
- Show a row only while it has an effect. Leave out config paths, JSON to paste and how the module
  works inside; those belong in its README.
- Rows report only what the user did, so no guard against values that were just loaded is needed.

Every copy is identical to the one here. After a change, update and check them with:

```bash
node tools/lib-sync/check-settingskit.mjs --write
node tools/lib-sync/check-settingskit.mjs
```

The page needs `RippleButton`, `StyledSwitch`, `StyledSlider` and `StyledTextInput` of the stock
widgets: add a `file-exists` probe for each to `module.json`.

## Scaffolding

`iimod init` emits this ConfigLoader skeleton in new modules. When the
template changes, update `tools/iimod/src/commands.rs` (`cmd_init`) to match.
