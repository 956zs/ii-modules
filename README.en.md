<div align="center">

# ii-modules

Modules for the [illogical-impulse](https://github.com/end-4/dots-hyprland) desktop: browse, install,
update, and remove them in Settings.

[Website](https://ii.n1cat.xyz/) · [中文](README.md) · [Docs](https://ii.n1cat.xyz/docs/en/)

[![CI](https://github.com/956zs/ii-modules/actions/workflows/ci.yml/badge.svg)](https://github.com/956zs/ii-modules/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/956zs/ii-modules)](LICENSE)

![The Modules page in Settings](docs/images/store-browse-en.webp)

</div>

## Installation

You need the illogical-impulse desktop on Linux x86_64. Install `iimod`, then a first module:

```bash
sh -c 'script=$(curl --fail --location --proto "=https" --tlsv1.2 --silent --show-error https://ii.n1cat.xyz/install-iimod.sh) && [ -n "$script" ] && sh -c "$script"'
iimod install network_traffic
```

Settings (`Ctrl+Super+,`) then has a **Modules** page at the bottom. Get the rest from there.

<details>
<summary>Build from source</summary>

```bash
cargo build --release --manifest-path tools/iimod/Cargo.toml
install -Dm755 tools/iimod/target/release/iimod ~/.local/bin/iimod
```

</details>

## Usage

![Installed modules](docs/images/store-installed-en.webp)

| Tab | What you do there |
|---|---|
| **Browse** | Pick a module by its picture; see where it shows up, which system files it changes, and what it needs |
| **Installed** | Drag modules into order on the bar, put them on pages, switch them, change settings, remove |
| **Updates** | Update one module or all of them |

- A module that changes system files lists them before it is installed. Removing it puts them back.
- Installing and removing can be undone. Closing Settings does not stop an install.
- A dots-hyprland update removes every module. Turn on the reminder in **Updates** to be asked
  whether to put them back, or run `iimod reapply` yourself.
- Bar modules can be spread over pages. The "1/2" button on the bar switches them, and the first
  page returns 5 seconds after the pointer leaves. A vertical bar has no pages.

## Commands

```bash
iimod search [text]          # what exists, what is installed, what has an update
iimod install <id>           # add --allow-patches for modules that change system files
iimod update                 # update everything; --dry-run only checks
iimod uninstall <id>
iimod restore <id>           # bring a removed module back, without a network
iimod reapply                # put everything back after a dots-hyprland update
iimod guard on               # offer that by itself after an update
iimod list / info / enable / disable / order / page / verify / repair
```

For scripts, every command takes `--json` (one JSON object per line, the last one is the result) and
`--wait` (queue behind another running `iimod` instead of failing).

> [!WARNING]
> Modules are code that runs in your session. `iimod` checks packages and shows what they declare,
> but it is not a sandbox: read a module before you install it from somewhere else.

> [!NOTE]
> Since `iimod` 1.6.0 the page's own files are part of the host bundle. Versions 1.2.0 to 1.5.1 cannot
> read it and refuse every change with `host bundle manifest corrupt`; upgrade that copy of `iimod`.
> `another iimod is running (pid 1)` means an even older copy. Upgrade it too, and **do not delete
> `~/.local/share/iimp/lock`**.

## Writing modules

```bash
iimod init my_widget
iimod validate my_widget/ && iimod check my_widget/ && iimod install my_widget/
```

- [Guide](https://ii.n1cat.xyz/docs/en/guide/develop)
- [Protocol specification](spec/SPEC-1.0.md)
- [Pitfalls](docs/module-dev-gotchas.md)
- A small example: [`examples/hello_window/`](examples/hello_window/)

The specification, the pitfalls, and `AGENTS.md` are in English. Release and translation workflows are in
the [Chinese README](README.md).

## License

MIT for the tools, the specification, and the host QML. Each module states its own license.
