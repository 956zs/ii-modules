---
description: The iimod CLI's stable exit code contract, suitable for scripting and issue reports.
---

# Exit codes

`iimod`'s exit codes are a **stable contract** (stable API), suitable for scripting and issue reports.

| Exit code | Meaning |
| --- | --- |
| `0` | Success |
| `3` | Validation failure (manifest, layout, capabilities lint) |
| `4` | Probe failure (compatibility mismatch, **absolute block**) |
| `5` | Dependency or conflict |
| `6` | Integrity (sha256 mismatch, file never written) |
| `7` | State error |
| `8` | Anchor failure (Tier B patch location not found) |
| `9` | Tier B requires `--allow-patches` |
| `10` | Protocol version unsupported (`protocolVersion` out of the tool's range) |

## Common scenarios

- **exit 4**: dots-hyprland changed the API surface a module depends on. Wait for the module author to ship a compatible new version, or file an issue.
- **exit 6**: the downloaded content doesn't match the sha256 declared in index.json — could be a tampered source or a publishing mistake. **Do not** bypass this.
- **exit 7** with `host bundle manifest corrupt`: this `iimod` (1.2.0 to 1.5.1) is older than the Modules page on the desktop. Upgrade it; do not delete files.
- **exit 7** with `the PC is locked`: the shell draws the lock screen and reloads as soon as its files change. A reload while locked would remove the password field, so unlock first and run the command again. With `Hyprland does not say whether the PC is locked`, try again; if it stays like that, stop the shell first. On other compositors nothing is checked.
- **exit 9**: this is a Tier B module — once you understand it will modify stock files, add `--allow-patches` and re-run.
