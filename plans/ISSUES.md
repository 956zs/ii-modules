# Issues

## Lock guard leftovers (2026-12-24)

- 🟢 P3 The Modules page has no text of its own for `locked`: it says "That did not work", and only the page of the
  module adds the message of `iimod`. A text needs a new host generation; add it to `errorText` with the next one.
- 🟢 P3 `qs::trigger_reload` falls back to writing the same bytes to `shell.qml`. Quickshell 0.3.2 ignores that, so
  without the host's IPC the shell is not told to reload. The files that change make it reload anyway.
- 🟢 P3 `tests/i18n_cli.rs` leaves 17 folders in the temporary folder on every run.

## Module optimization leftovers (2026-12-24)

The owner decided on three items (2026-12-24), all done:

- ✅ network_traffic 1.9.1: WireGuard interfaces are not counted, whatever their name. They are recognised by
  the interface type, because the traffic was counted again on the link that carries it.
- ✅ animation_tuner 1.1.1: the preview rests after four rounds.
- ✅ indicator_tools 3.4.8: the device buttons in the Bluetooth panel show their whole label.

Known and left alone:

- 🟢 P3 network_traffic: the "Boot" total drops when an interface goes away, for example a USB tether.
- 🟢 P3 network_traffic: a settings file that is already broken when the shell starts is replaced by the
  defaults after about 1 s.
- 🟢 P3 network_traffic writes its totals and its per-app totals in two separate saves a minute.
- 🟢 P3 osu_indicator: the pill keeps animating while a fullscreen window or the auto-hidden bar covers it.
- 🟢 P3 discord_notifs builds its panel at shell start. A lazy panel also needs `tools/previews/tweak.mjs`.
- 🟢 P3 ConfigLoader: a save by the shell in the few milliseconds in which another program has the file empty
  or removed still wins over that edit. Programs that replace the file by rename are not affected.
- 🟢 P3 network_traffic: an interface that is replaced by one of the same name and another type between two
  ticks (2 s) keeps its old type until it goes away.
- 🟢 P3 battery_trend: with `batteryName: auto`, a new day whose first sample comes before the battery path is
  known gets no health entry.
- 🟢 P3 androlink_status (unmerged branch): the shaking phone icon in its `bar.qml` also runs on a hidden bar
  page while the phone rings. Gate it on `enabled` before the merge.
- 🟢 P3 indicator_tools: rows of a Bluetooth device that just disconnected log TypeErrors while they go away.

## Store page follow-ups (2026-12-22)

- 🟢 P3 Reopening the Settings window lands on its first page, not on Modules: the stock window takes
  no start page. A host patch could add one.
- 🟢 P3 Module pictures exist only for dark palettes. In a light theme the cards stay dark.
- 🟢 P3 The website still offers release URLs as install commands, which every `iimod` understands.
  Switch it to `iimod install <id>` some time after 1.6.0 is out.
- 🟢 P3 If writing a module fails during an update after its new dependency went in, the dependency
  stays installed. The result lists it in `added`.
- 🟢 P3 An update that drops a conflict and one that needs it dropped can take two runs: the packages
  are tried in one fixed order, against the version that is still installed.

## idle_modes gate can end without a word (2026-12-22)

- ✅ P3 fixed in 1.2.2: `idle-mode-gate.sh` wrote its PID before it set its signal handlers. Input in that
  moment ended it without the log line and left the hold file. hypridle runs a copy of the script, so users
  have to run the `install` line of the README again after the update.

## iimod left Tier B blocks behind on uninstall and upgrade (2026-12-22)

- ✅ P1 fixed in `iimod` 1.5.1: `uninstall` dropped the module from the registry first and then took
  the files to recompose from that registry, so a file only that module patched kept its blocks. An
  upgrade that stopped patching a file did the same. `verify` used the same list and said all intact.
  Every Tier B module with a file of its own was affected, not only `idle_modes`.
- `verify` now reports `leftover-patch`; `repair`, `reapply` and any later mutation remove such blocks.
- Checked on copies of the live tree: all nine Tier B modules uninstall clean, and removing every module
  gives back the pristine stock files. The live tree had no leftovers.

## battery_trend popup shows no drain for today (2026-12-22)

- ✅ P2 fixed in 1.3.2: "Today used" in the popup was always "—". `bar.qml` and `StockBatteryPopup.qml`
  run `BatteryLogic` with `sampling: false`, and that mode skipped the day in progress when it loaded
  the history. Readers now take it as well; `flush()` still refuses to write there.

## Module i18n consistency

- ✅ P1 resolved: Registry v2 translation ownership now records contributor references, preserves same-value sharers and user edits, validates immutable store references, and makes uninstall rollback transactional.
- ✅ P1 Codex follow-up resolved: `reapply` now snapshots durable host state before preflight and journals stock/pristine, live/store payloads, host projections, dictionaries, registry, index, and config. Later-locale, empty-registry projection, and post-preflight registry failures restore the complete pre-transaction state.
- ✅ P1 Codex follow-up resolved: Installing a contributor whose value equals an existing unmanaged user translation no longer claims or later deletes that entry; references require a newly projected key, prior managed evidence, or schema-v1 legacy repair.
- ✅ P1 resolved: Scanner review regressions cover template interpolation, nested `.arg()` arguments, unrelated grouped postfix calls, expression-keyword regexes, control-flow statement regexes, regex character classes, and division expressions.
- ✅ P2 Codex follow-up resolved: Regex recognition now also covers whole-word non-member `typeof`, `void`, and `delete` prefix expressions without regressing control-flow or division contexts.
- ✅ P2 resolved: All first-party modules now pass exact canonical `zh_TW` and `zh_CN` checks with no orphans; CI and release source/package workflows enforce the same policy.

## Concurrent iimod transactions

- ✅ Host downgrade/freshness protection fixed in `iimod` 1.2.0: registry remains schema v2, while `$STATE/host/current.json` selects an immutable monotonic generation bundle containing both host assets and the full target-aware host patch set. New mutators atomically install a permanent exact `1\n` legacy lock fence before switching to stable-inode `flock` on `mutation.lock.v2`, so released old binaries fail before host writes; freshness-aware older binaries reuse a validated newer bundle, future protocols and generation collisions/corruption fail closed, and first migration compares full sentinel plus fence version/content identity.
- ✅ P2 resolved in `iimod` 1.6.0: `--wait` queues on `mutation.lock.v2` for up to 30 minutes. Before: `mutation.lock.v2` is still fail-fast instead of bounded/FIFO waiting, so independent development sessions cannot queue mutating transactions or show owner/progress. Continue assigning exactly one live mutation owner until waiting ships.
- 2026-07-29 recurrence evidence: plain `iimod install /tmp/network_traffic-1.6.0.iimod` resolved to the 2026-07-27 `~/.local/bin/iimod` (advertised version 1.1.0, SHA256 `5dba3b1a...`, stale embedded host). At 08:48:33 it rewrote the network_traffic payload, registry, and live 15,877-byte legacy `ModulesConfig.qml`; `verify` again reported intact. The worktree debug/release binaries also advertised 1.1.0 but embedded the 43,975-byte redesign, proving semver alone cannot identify host freshness. This exact released-lock/write sequence is now covered by `legacy_pid1_fence_blocks_released_host_downgrade`; tamper tests cover assets, sentinel, imports, fences, and immutable bundle integrity.

## Independent product release review

- ✅ Fixed: `.github/workflows/pages.yml` omitted `release.unpublished`, so unpublishing a Release would not withdraw it from Pages until another deployment.
- ✅ Fixed: `site/scripts/release-projection.mjs` accepted extra assets in a namespaced Release, allowing mixed-product Releases to bypass the one-product contract. Projection now requires exactly the product artifact and `SHA256SUMS`.

## ConfigLoader drift convergence (2026-08-24)

- ✅ P3 resolved (2026-12-22): `animation_tuner` 1.1.0 has the skeleton invariants of
  `lib/ConfigLoader.template.qml`; `tools/lib-sync/allowlist.json` is empty now.
  `memory_center` converged in 1.2.1 (2026-10-16).
- ✅ P2 resolved (2026-10-16): `memory_center/ConfigLoader.qml` now carries
  the golden-master skeleton (`materializing` guard, `blockWrites`,
  `atomicWrites`, FileNotFound-only materialization). Live 1.2.1: an
  external `touch` of `modules/memory_center.json` triggers no write back.

## Module follow-ups from 2026-08-24 fix round

- 🟢 P3 battery_trend: live analytics showed implausible drain rates
  ("30 d: 40.5 %/h") — likely short discharge windows plus chunky sysfs
  percent drops inflating dis/disSec aggregates. Data semantics, separate
  from the fixed popup defect. Since 1.4.1 charge lost during suspend no
  longer counts as drain in use. That is only a part of it: most of the high
  rates match the recorded power.
- ✅ P3 network_traffic resolved in 1.8.0: per-app names now come from the
  full command line (ps args), so pktz comm truncation no longer shows.

## network_traffic per-app accounting (2026-11-10)

- ✅ P1 resolved in 1.8.0: every backend baselined first-seen processes, so
  short-lived processes lost their first interval. Live trace: 0.63 MB of a 17.5 MB rx window
  credited before, 16.8 MB after. Whole-system totals were verified correct
  against vnstat (month and day match within the flush interval).
- 🟡 P2 external: `pktz 0.1.0` fails on Linux 7.2 (`load vmlinux: parsing
  .BTF header: header contains non-zero trailer`, cilium/ebpf v0.21.0), so
  the module always runs nethogs. Rebuilding pktz against a newer
  cilium/ebpf is outside this repo; ask the owner before touching
  `~/go/bin/pktz`.
- 🟢 P3 nethogs cannot map unconnected UDP sockets (WireGuard/tailscale
  wire traffic) or forwarded container traffic to a process; those bytes
  stay Unattributed UDP/TCP until an eBPF backend works again.

## Adaptive bar follow-ups (2026-10-14)

- 🟢 P3 iimod host P5/P6 (vertical bar): bar-slot Loaders still reserve the
  implicit height of modules that hide their own root (same defect P3 had
  before host generation 3). Not live-verifiable without switching the user's
  bar to vertical; apply the Column equivalent of the P3 Row fix.
- 🟢 P3 iimod host P3: when at least one bar module is enabled but every one
  hides itself, the right-section RowLayout still adds one 5 px spacing (only
  an invisible layout child drops it, and hiding from item.visible latches).
- 🟡 P2 iimod upgrade semantics: `iimod install <newer>` of a Disabled module
  re-enables it (sandbox evidence with clock_popup_slim 2.1.0 -> 3.0.0). Use
  `--no-enable` until upgrades preserve the previous state.
- ✅ P3 memory_center store drift resolved (2026-10-16): 1.2.1 installed
  over the drifted 1.2.0 store without a conflicting-contributor warning;
  live zh_TW "Show percentage in the bar" is the repo value again.

## Bar pages follow-ups (2026-10-15)

- 🟢 P3 iimod host dev loop: a changed asset at the same HOST_GENERATION is a
  content collision (fails closed by design), so iterating on an unreleased
  generation requires hand-editing `~/.local/share/iimp/host/`. Consider a
  `doctor --drop-generation <n>` guarded to generations newer than the last
  released one.
- 🟢 P3 `ensure_host` writes host assets but never prunes files no longer in
  the bundle; a renamed asset leaves the old file in `$II/mod/iimp/`. Since 1.6.0 it does prune
  `mod/iimp/store/`.
- 🟢 P3 bar pages reserve the widest page's width; a module that only grows
  on a secondary page also widens the main page. Acceptable for now; a
  per-page width with animated resize would need adaptive_bar to tolerate
  the churn.
- 🟢 P3 adaptive_bar could page modules automatically when the right section
  overflows (would write `barPagesJson`, churning config.json); deferred,
  explicit pages only for now.

## Idle inhibitor after shell restart (2026-10-23)

- ✅ Fixed in `idle_modes` 1.0.1: after a full shell restart, "full" (stock
  inhibit restored as true) left hypridle free to lock and suspend. Hyprland
  0.56.2 checks an inhibitor's surface visibility only on inhibitor
  create/destroy and focus/window/fullscreen events, not on layer-surface map;
  Quickshell's `IdleInhibitor` sends `create_inhibitor` before its 0x0 surface
  maps. Hot reloads reuse the mapped window and were never affected.
- 🟢 P3 upstream: the same race affects stock ii without `idle_modes` whenever
  a shell restart restores `Persistent.states.idle.inhibit`. Candidate reports:
  Hyprland (recheck inhibitors on layer map) or Quickshell (create the
  inhibitor after the first configure/commit). Not filed; needs owner OK.
- ✅ Worked around (2026-10-24): a full `qs -c ii` restart stalled ~50 s before `Persistent`
  and IIMP window modules loaded. Root cause (gdb): the stock `Weather`
  singleton's `PositionSource` (`bar.weather.enableGPS`, true even with
  weather disabled) makes a synchronous D-Bus call to GeoClue2 on the main
  thread, and `geoclue.service` never starts since GLib 2.90.1 (upgraded
  2026-10-22): GLib issue #4078, a GIO lock-order deadlock between
  `_g_io_module_get_default` (proxy resolver, on the new netlink
  `can_reach_async` thread) and `g_vfs_get_default`. Reproduced as a user
  process; `GIO_USE_PROXY_RESOLVER=dummy` in a geoclue drop-in avoids it
  (3/3 vs 3/3 hangs). Not a module bug. Owner installed
  `/etc/systemd/system/geoclue.service.d/glib-4078.conf`; geoclue starts
  again and the restart takes ~1.9 s. 🟢 P3: delete that drop-in once GLib
  ships a fix for #4078.
- 🟢 P3 iimod gotcha: `install --reinstall` and `reapply` re-snapshot the
  current live stock regions into `$STATE/pristine` and new backups, so
  out-of-band debug edits to stock files survive recomposition. Strip them
  from live, pristine and backups by hand, then confirm with a pristine diff.

## idle_modes androlink gate follow-ups (2026-11-17)

- 🟡 P2: hypridle needs the line `on-resume = …/idle-mode-gate.sh resume` (README). A dots update
  removes it; without it, input ends a held suspend only once the screens turn on.
- 🟢 P3: a laptop whose battery driver did not load and that lists no `Mains` supply counts as a
  desktop. A DMI `chassis_type` check would close it.
