---
description: Starting from scratch — install the iimod CLI, then install your first IIMP module.
---

# Install & Quick Start

This page walks you through it from scratch: get the `iimod` CLI installed, then install your first module.

## Prerequisites

- The **illogical-impulse** Quickshell desktop from [dots-hyprland](https://github.com/end-4/dots-hyprland) already installed
- Linux x86_64 (for other architectures, see [Building from Source](#building-from-source))

## Install the iimod CLI

Use the first-party installer served by this site to download the official binary from the stable endpoint and verify its SHA256:

```bash
sh -c 'script=$(curl --fail --location --proto "=https" --tlsv1.2 --silent --show-error https://ii.n1cat.xyz/install-iimod.sh) && [ -n "$script" ] && sh -c "$script"'
```

Before prompting, the script explains what it installs, the `/usr/local/bin/iimod` destination, SHA256 verification, and when `sudo` may request your password. It downloads the binary only into a restricted temporary directory. An invalid or mismatched checksum stops the installation before `sudo`, and temporary files are always removed.

This one-line command first retrieves the complete, nonempty installer over HTTPS. It executes the script only after `curl` succeeds, including its HTTP error check, so failed or truncated transfers are never executed. The trust boundary still includes `ii.n1cat.xyz`, TLS, and the complete script served by the site at that time. To review it first, open [install-iimod.sh](https://ii.n1cat.xyz/install-iimod.sh), or download it locally and inspect it before running it. The binary itself is never piped into `sudo`: the script verifies SHA256 first, then invokes `sudo install` separately.

::: tip Stable endpoint
The site projects the binary and `.sha256` from the highest-versioned `iimod/v<version>` release. The CLI and every module release independently; neither depends on the repository-wide Latest Release.
:::

### Building from Source

```bash
git clone https://github.com/956zs/ii-modules
cd ii-modules
cargo build --release --manifest-path tools/iimod/Cargo.toml
install -Dm755 tools/iimod/target/release/iimod ~/.local/bin/iimod
```

## Install your first module

```bash
iimod install network_traffic
```

Settings (<kbd>Ctrl</kbd>+<kbd>Super</kbd>+<kbd>,</kbd>) then has a **Modules** page at the bottom. Pick the rest by picture and install them there.

To stay in the terminal, `iimod search` lists every module. Installing is **transactional**: if the download does not match the sha256 in the list, the desktop lacks something the module needs, or any other step fails, everything is rolled back.

A package URL or an `.iimod` file works too, for modules other people publish:

```bash
iimod install https://example.com/my_widget-1.0.0.iimod
```

### Installing a local module directory

For development or manual downloads, you can also point at a module folder — running validation first is recommended:

```bash
iimod validate  my_module/   # validate manifest, layout, capability lint
iimod check     my_module/   # compatibility probes + dependencies + anchor dry run
iimod install   my_module/   # transactional install
```

### Modules that change system files {#tier-b}

These are called **Tier B**. The Modules page lists the files first, and pressing Install is the consent. On the command line you say so yourself:

```bash
iimod install battery_trend --allow-patches
```

Removing the module puts those files back.

::: warning
On the command line every update needs `--allow-patches` again, because the new version may patch differently. The Modules page only asks again when the new version changes **more** files.
:::

## After a dots-hyprland update {#reapply}

A dots-hyprland update runs `rsync --delete` across the entire shell tree, wiping out installed modules along with it. **You must run this after every update**:

```bash
iimod reapply
```

Full state lives in `~/.local/share/iimp/` (outside rsync's cleanup scope); `reapply` reapplies every module and patch in one shot.

To be reminded, turn it on in the **Updates** tab of the Modules page or run `iimod guard on`. When a desktop update has removed the modules, a notification then offers to put them back.
