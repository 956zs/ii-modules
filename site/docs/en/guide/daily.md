---
description: Day-to-day commands once modules are installed — list, update, disable, remove, and troubleshoot.
---

# Daily Use & Updates

## The Modules page

Settings (<kbd>Ctrl</kbd>+<kbd>Super</kbd>+<kbd>,</kbd>) → **Modules**:

| Tab | What you do there |
| --- | --- |
| **Browse** | Pick a module by its picture; see where it shows up, which system files it changes, and what it needs |
| **Installed** | Drag modules into order on the bar, put them on pages, switch them, change settings, remove |
| **Updates** | Update one or all, and turn on the reminder for desktop updates |

For a few seconds after installing or removing you can press **Undo**. Closing the window does not stop an install.

After updating a module whose settings you have just looked at, reopen the window to see the new version's settings.

## Common commands

```bash
iimod search [text]     # what exists, what is installed, what has an update
iimod install <id>      # install
iimod list              # installed modules, versions, and status
iimod info <id>         # detailed info for a single module
iimod enable <id>       # enable
iimod disable <id>      # disable (does not uninstall)
iimod order <id> <n>    # place on the bar
iimod page <id> <n>     # page of the bar
iimod verify            # check install state and file integrity
iimod uninstall <id>    # uninstall
iimod restore <id>      # bring a removed module back (the last 10 are kept)
```

For scripts, add `--json`: one JSON object per line, the last one is the result. `--wait` queues behind another running `iimod` instead of failing.

While the PC is locked, every command that changes the shell (install, update, uninstall, enable, disable, `repair`, `reapply`, ...) refuses with exit `7`. Unlock and run it again. If the PC gets locked halfway through an install of several modules, `iimod` waits for the unlock and goes on.

## Updating modules

Each module remembers its own source (origin) when it is installed, and updates come from there. The catalog only helps you find modules.

```bash
iimod update --dry-run   # only check what's new, don't touch anything
iimod update              # update everything
```

Updates go through the same transactional pipeline as installs:

- Downloads are always verified against `sha256`; a mismatch exits with `6` and the file is never written to disk
- Failures roll back automatically; module settings are preserved and the origin carries over. One failure does not stop the other modules
- **Tier B modules** require re-passing `--allow-patches` on update (the new version's patches may differ), or `--allow-patches-to <file,…>` to allow only the files you name

### How is the origin determined?

The origin is a static `index.json` hosted at any HTTPS location (GitHub Releases, raw, self-hosted — all work). Priority order:

1. The `--origin <url>` flag (can always explicitly override)
2. The origin embedded in the `.iimod` (official release packages embed one, produced by `pack --origin`)
3. When installing from a URL, iimod automatically remembers the `index.json` in the same directory

Transport uses the system `curl`, and only `https://` and `file://` are allowed (the latter for LAN sharing and offline testing).

## After a dots-hyprland update: reapply

::: danger Must run
A dots-hyprland update runs `rsync --delete` across the entire shell tree. After updating the desktop, run:

```bash
iimod reapply
```

All modules and patches are rebuilt in one batch from the store (`~/.local/share/iimp/`). `iimod guard on` offers this by itself after an update.
:::

## When something goes wrong

`iimod`'s exit codes are a stable contract, each with a fixed meaning (probe failure, dependency conflict, integrity mismatch, ...), making it easy to script around and report issues. See [Exit codes](/en/reference/exit-codes) for the full reference.
