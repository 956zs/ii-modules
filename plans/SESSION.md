## 2026-12-24 `iimod` leaves a locked PC alone

Branch `fix/iimod-lock-guard` from `origin/main`: `iimod` 1.6.2, same host generation. The owner approved the change and
the pull request; merge, release and installation wait for their answer.

- ✅ Cause, seen with a real Quickshell 0.3.2 on a throwaway tree: it reloads by itself as soon as the content of
  a loaded file changes. Holding back only the reload command would not have helped, so nothing is written.
- ✅ `session.rs` asks Hyprland after the mutation lock is held (every mutating command goes through there), before each
  package, and before the reload command. Exit 7, `kind` `locked`.
- ✅ No Hyprland or no running shell: goes on. Hyprland without a clear answer: refuses.
- ✅ An install of several that has begun waits for the unlock; an update stops before the next module.
- ✅ Review by three agents, each finding checked by another one. Fixed: `QT_LOGGING_RULES=*=false` made `qs list` silent
  and switched the check off; packages after the first were not checked; sandboxes and `su` hid the session; a
  hanging `hyprctl` had no time limit; the spec did not list `locked`.
- ✅ From the last check to the last write: 133 ms for `reapply` with 16 modules, under 70 ms for the others. A lock that
  starts in that time is not covered.

## 2026-12-24 module optimization

The owner asked to optimize every module. Branch `perf/module-optimization` from `origin/main` (worktree
`../ii-modules-wt-perf`). Not pushed, released or installed; that waits for the owner.

- ✅ Every module audited, each finding reproduced by a second agent, fixed, and reviewed by a third. The last
  review found two defects, both fixed: a WireGuard interface that came back as another type, and preview
  motions that played inside a closed panel.
- ✅ Whole shell with all modules, old and new at the same time, median of 3 runs of 62 s (share of one core):
  own CPU 1.26 % → 1.13 %, child processes 2.15 % → 0.35 %, wakeups 137 → 99 a second, frames 5.6 → 3.1 a
  second. The machine was rendering something else at load 40, so only the comparison counts.
- ✅ While osu! is played with its module on another bar page: own CPU 10.95 % → 1.35 %, frames
  54 → 4 a second (one run).
- ✅ Animation Tuner preview: 4.76 % → 0.16 % once it rests.
- ✅ Defects fixed on the way, the worst first: Compact swap left zram off until the next boot; most AI time was
  not counted; edits of a settings file were overwritten with the old values; battery samples were one late.
- ✅ Three decisions of the owner: see `plans/ISSUES.md`.
- ✅ Versions: network_traffic 1.9.1, memory_center 1.3.1, screentime 1.7.1, battery_trend 1.4.1, aula_keys
  1.4.1, osu_indicator 1.1.1, adaptive_bar 1.1.1, animation_tuner 1.1.1, indicator_tools 3.4.8,
  discord_notifs 1.0.4, inline_reply 1.0.1, idle_modes 1.2.2, clock_popup_slim 3.1.1. activewindow_fix is
  unchanged.
- ✅ 405 module, 195 Rust, 62 site and 23 library tests; `iimod validate`, `check` and `i18n check` for all.
- ⏳ After the install: run the `install` line of the idle_modes README again (hypridle runs a copy of the gate
  script); press Compact swap once and compare `/proc/swaps`; send one inline reply and right-click its field.
- ⏳ `androlink_status` and `discord_presence` need the new `lib/ConfigLoader.template.qml` before their merge.
- The "Boot" total of network_traffic gets smaller, because WireGuard is left out. Saved Today and This month
  totals are not corrected.

## 2026-12-22 Installed page and settings pages

The owner sent a screenshot of the Installed page with Animation Tuner open: not intuitive. Branch
`feat/installed-page-clarity`: `iimod` 1.6.1 (host generation 8) and `animation_tuner` 1.1.0. Not merged,
released or installed on the live shell yet; that waits for the owner. PR #51.

- ✅ Looked at all 16 installed modules' panels in the isolated window first. Only Animation Tuner was hard
  to understand; the page itself showed the bar for modules that are not on it and two switches per module.
- ✅ Page: list in two groups (Bar, Other), the bar strip inside the panel of a module on the bar, one
  switch, no names on the strip except for the selected module.
- ✅ Animation Tuner: a small desktop that plays every motion, Speed and Feel, details folded away, every
  choice saved at once, undo. The preview-only delay and spring lab have no controls any more.
- ✅ Checked end to end with a second `qs` that runs the module: stock, slow, off, fast, bouncy, 40 quick
  key presses, a file changed elsewhere, a damaged file.
- ✅ The owner added that the other modules' pages are hard to scan too (the first look above was too
  lenient). All nine settings pages now use one layout, `lib/SettingsKit.qml`: name left, control right,
  grouped rows, rarely used ones under Advanced, a hint only where the name is not enough. Vendored per
  module; `tools/lib-sync/check-settingskit.mjs` checks the copies in CI.
- ✅ Dropped from the pages: config paths, JSON to paste (now a switch for the sidebar tile), notes on how a
  module works inside. Every option is still there; stored keys and defaults are unchanged.
- ✅ Versions: network_traffic 1.9.0, screentime 1.7.0, memory_center 1.3.0, battery_trend 1.4.0,
  osu_indicator 1.1.0, adaptive_bar 1.1.0, clock_popup_slim 3.1.0, aula_keys 1.4.0.
- `androlink_status` and `discord_presence` are on unmerged branches of other sessions and keep their old
  pages; move them to SettingsKit once those branches are merged.
- Follow-up when the owner agrees: merge, release `iimod` and the nine modules, upgrade the live shell.

## 2026-12-22 store in Settings > Modules

Merged as #49, released as `iimod/v1.6.0`, installed on the live shell. Host generation 7: 5 and 6 went
to the unreleased `feat/iimod-modules-page-redesign`, which was installed there before.

- ✅ `catalog.json`: facts from released packages, wording and pictures from the site.
- ✅ CLI: `search`, `install <id>`, `restore`, `guard`, `--json`, `--wait`; `update` continues past
  failures and reloads once.
- ✅ Page: Browse, detail, Installed with the bar strip, Updates; zh_TW, zh_CN and English.
- ✅ Checked in an isolated window with real packages: install, consent, missing tools, dependencies,
  wrong checksum, update one and all, remove, undo, reorder by drag and arrows, bar pages, vertical
  bar, narrow window, light theme, offline, missing `iimod`, damaged files, closing mid-install, and
  the upgrade from 1.5.1.
- ✅ Five rounds of independent review: 14, 9, 5, 2 and 3 defects, fixed except two P3 in
  `plans/ISSUES.md`; tests in `tests/store_changes.rs`. In 14,915 random update plans nothing went
  in that should not, and nothing broke. The worst: undo removed modules that were there before; files could
  change that nobody had agreed to; backups of one second shared a folder; one update that could not
  go in stopped another. 195 Rust, 20 page and 62 site tests.
- ✅ `tools/store-ui/` keeps that isolated window for later work.
- ✅ README rewritten for users, English README added, prototype removed.
- ✅ Live upgrade from 1.5.1 tried on a copy first: 16 modules, same states, `iimod verify` all intact.
- ✅ #49 was merged while its last CI run was red. The cause was a race in an `idle_modes` test on a slow
  runner; the run on `main` passed before the release, and the test now waits for the right moment.
- ⏳ Not tried: a real dots-hyprland update with `guard on`; its units pass `systemd-analyze verify`.

## 2026-12-22 merges, iimod 1.5.1 and module releases

- ✅ #43 (site) and #39 (aula_keys 1.3.0) merged, #38 closed. The first deploy
  failed on a lockfile from npm 12; #44 fixed it and CI now builds the site.
- ✅ #45: `iimod` 1.5.1 cleans every file a removed or upgraded module patched.
  Published as `iimod/v1.5.1`; the site serves it and `~/.local/bin/iimod` is updated.
- ✅ idle_modes 1.2.1 and inline_reply 1.0.0 taken from
  `feat/androlink-keep-awake` without androlink_status; identical payloads.
- ⏸ androlink_status and discord_presence stay on their branches until
  `androlink` and `discord-rpc-proxy` are public.
- ✅ Released battery_trend 1.3.2, network_traffic 1.8.0, discord_notifs 1.0.3,
  aula_keys 1.3.0, idle_modes 1.2.1 and inline_reply 1.0.0. All six install from
  the public index into a stock shell copy; `iimod verify` all intact.

## 2026-12-22 module store prototype

Branch `proto/module-store` (worktree ../ii-modules-wt-store), merged as #43.

- ✅ Plan, owner decisions and end4-pC findings: `plans/module-store.md`.
- ✅ Three-layout HTML prototype: `tools/iimod/prototype-store/index.html`;
  install, consent, missing tool, update all, remove/undo, reorder, repair
  and search checked in headless Chrome at 1440x900, layout also at 1000x720.
- ✅ Owner picked A for browsing plus C on the installed page, and asked for a
  new main visual for the website.
- ✅ `site/` redesigned (React + plain CSS; Tailwind and shadcn/ui removed):
  wallpaper hero with the modules in the page's own bar, image grid, module
  detail at `#m/<id>`, build-a-bar section, real terminal sessions. Docs share
  the palette. Live at ii.n1cat.xyz.
- ✅ `tools/previews/`: redraws all module pictures from an isolated offscreen
  copy of the shell with demo data.
- ✅ Docs named `iimod remove`, which does not exist; now `iimod uninstall`.
- ✅ Page copy cut down after owner review.
- ✅ battery_trend 1.3.2: the popup shows today's drain; regression test in
  `modules/battery_trend/tests/`. Installed live together with osu_indicator
  1.0.1 and discord_notifs 1.0.3; `iimod verify` all intact. Pictures redrawn.
- ⏳ Next: store spec (A + C) and `iimod install <id>` / `catalog.json`.

## 2026-11-16 discord_notifs 1.0.3 (PR #42)

- ✅ New Tier A window module: recent Discord notifications panel (All /
  DMs / Servers / Other) over the `discordnotifs` IPC target, fed by the
  shell's own notification history. Written 2026-10-30, rebased onto main
  before its first push; test fixtures use invented names.
- ✅ 1.0.3: sender and channel/server rows render as plain text, so markup
  in other users' display names, server names or forum titles (e.g. a
  remote `<img>`) is shown literally instead of being rendered.
- ✅ 10/10 module tests, ConfigLoader drift 0, i18n zh_TW/zh_CN
  `--deny-orphans`, `iimod validate` + `check` OK.
- Not installed live for 1.0.3; no release published.

## 2026-11-10 network_traffic 1.8.0 accounting fix

Owner: totals and per-app numbers looked wrong; scope chosen: data
correctness only (UI unchanged), split names by program, reset per-app data.

- ✅ Whole-system totals verified correct against vnstat (Nov rx 43.68 GB /
  tx 111.36 GB vs vnstat 40.69 / 103.76 GiB); the large upload is real
  (Claude Code request bodies dominate).
- ✅ Per-app root cause: first-seen and shrunk counters were baselined.
  nethogs 0.8.8 source confirms counters start at zero and keep
  closed-connection bytes; pktz keeps one zero-started BPF counter per PID.
  Fixed for nethogs, pktz (PID-keyed retained baselines), and ss (per-socket).
- ✅ Names from full command line: interpreters/launchers resolve to the
  program, generic entry points to the nearest meaningful directory.
- ✅ `appAcctState` schema 2 discards schema-1 per-app totals once.
- ✅ 54/54 node tests; validate/check/i18n exact check/ConfigLoader drift
  clean; live install 1.7.0 -> 1.8.0 with no module QML errors; nethogs
  active (pktz fails on Linux 7.2, see ISSUES).
- ✅ Live reconciliation (interface counters vs nethogs replay, 40 s with an
  iperf3 run over the USB tether `enp0s20f0u1u1`): per-app rx 806.5 MB /
  tx 436.4 MB vs interfaces 925.6 / 488.4 MB (87 % / 89 %), never above.
  The remaining gap is pcap capture loss at high packet rates. Comparing
  flushed `acctState` and `appAcctState` deltas is invalid: the two blobs
  flush on independent 60 s timers.
- Branch `fix/network-traffic-accounting` (3 commits + plans), not pushed.

## 2026-11-01 aula_keys 1.1.0 bar indicator

- ✅ bar.qml: keyboard icon (dim hidden/off, accent live, red tint for
  waiting/busy/lost/error/retrying), optional KPS (`barShowKps`), hover
  tooltip (mode, feed, board), click opens QuickPanel in a vendored
  PanelShell (mode, key presets incl. Custom, travel style, 3 switches,
  reset, live stats line). Writes the same module config; live state comes
  from main.qml through the `.pragma library` AulaHub.js.
- ✅ zh_TW/zh_CN via the i18n subagent; overlay wording unified to 疊加層 /
  叠加层 (lead decision), README and module.json follow.
- ✅ Real play while this was installed: osu-state playing -> overlay shown,
  real feed live (SI2825KZHEARGB), presses counted, hidden at cooldown, no
  feed process left.
- ✅ Shots ~/aula-re/shots/aula-keys-bar-{off,hidden,warn,live,live-kps,
  panel}.png. Hover tooltip not screenshotted (owner at the machine; no
  pointer automation). The owner's own `keys` value (KeyS,KeyD) was kept.

## 2026-11-01 aula_keys 1.0.0 (AULA WIN 60 HE key overlay)

Branch feat/aula-keys (worktree ../ii-modules-wt-aula-keys), not pushed or
released.

- ✅ New Tier A window module: click-through layer-shell overlay with keycaps
  (travel fill = depth / max_mm, actuation tick), per-key counts, KPS (1 s
  window on the feed's `t`), peak, total. Modes playing (default) / focused
  / always / off from the osu-state file (OsuStateLogic.js vendored from
  osu_indicator; a test asserts the copy matches). 3 s linger before hiding.
- ✅ Runs `aulactl feed --keys ... --depth-hz 60` only while shown; SIGTERM
  on hide; restart with 1-30 s backoff (reset on hello); key/binary/Hz
  changes relaunch at once (deferred with Qt.callLater, otherwise the old
  command started). Status lines map to one dim line, logged on change.
- ✅ 12 node tests (parse, KPS, counts, visibility machine, backoff, fake
  feeder contract); zh_TW + zh_CN by an independent i18n subagent.
- ✅ Live: installed + enabled; with `tests/feeder.sh` and mode always the
  overlay rendered (screenshots in ~/aula-re/shots/aula-keys-*.png); key
  list change, missing binary backoff, binary fix, reset IPC, linger and
  SIGTERM on hide verified. Settings fragment rendered with no log errors.
  Config restored to defaults (mode playing, binary aulactl).
- ✅ Owner feedback round: keycap travel redesigned (Keycap.qml): fill from
  the bottom clipped to the rounded cap, gradient fading in from the fill's
  top edge, actuation as side notches, 40 ms smoothing, contrast-aware
  legend, `travelStyle` fill/bar/off. Shots: aula-keys-v2-{idle,half,full,
  bar-half}.png.
- ✅ Real `aulactl feed` pass (mode always, binary aulactl): hello from
  SI2825KZHEARGB, max_mm 3.4, notches at the board's actuation points; a
  module reinstall and the switch back to mode playing both left no
  `aulactl feed` running and `aulactl info` answered (lock released). IPC
  status now also reports product and maxMm. Shot:
  aula-keys-v2-real-board.png.
- ⚠️ Not live-tested: the osu! `playing`/`focused` transitions (would mean
  writing the owner's osu-state file that also gates builds) and real key
  presses (nobody pressed Z/X during the pass).

## 2026-10-23 idle_modes 1.0.1 restart inhibitor fix

Owner: long ago, restarting the ii shell dropped the "keep awake" state and
the machine suspended unexpectedly. Diagnosed with a compositor-level probe
(`tools/idle-inhibit-probe`: two Quickshell `IdleMonitor`s, with and without
`respectInhibitors`).

- ✅ Repro: mode "full", `qs -c ii kill` + relaunch -> config and Persistent
  still say inhibit, compositor says NOT_INHIBITED for 150 s+. Hot reload is
  unaffected (window reused). Minimal repro without ii: an `IdleInhibitor`
  enabled at startup never inhibits; enabled 1 s later it does.
- ✅ Root cause: `WAYLAND_DEBUG` shows `create_inhibitor` before the layer
  surface's first configure/buffer; Hyprland 0.56.2 only rechecks inhibitor
  visibility on create/destroy and focus/window/fullscreen events, so it stays
  ineffective until the next focus change (opening a window healed it).
- ✅ Fix: third `Idle.qml` patch re-creates the inhibitor 3 s after
  `backingWindowVisible` turns true. First attempt bound `Timer.running`
  through `idleInhibitor.window` and looped every 3 s (toggling `enabled`
  re-emits `windowChanged`); now started from the visibility signal.
- ✅ Verified: restart with fix -> INHIBITED (single re-arm in instrumented
  log); control with re-arm disabled -> NOT_INHIBITED after 152 s; final
  clean-tree restart -> INHIBITED. Contract tests 2/2, validate/check/i18n
  clean. Debug lines removed from live, pristine and two backups.
- Live mode restored to the owner's "half". Shipped via PR #33 (not
  released). The ~50 s shell restart was GeoClue stuck on GLib #4078, worked
  around with a geoclue drop-in (plans/ISSUES.md).

## 2026-10-23 clock_popup_slim 3.0.1 gap fix

Owner: after enabling the clock customizer, the right centre group showed
large gaps between the clock, util buttons and battery. Root cause: 3.0.0
handed centre widths to adaptive_bar (stays at stock 360 px unless the bar
overflows), but the inserted `ClockBar` still lacked the hidden stock
clock's `Layout.fillWidth`, so Qt Layout spread the spare width across
cells. 3.0.1 adds `Layout.fillWidth: true` and centres the text like the
stock `ClockWidget`; the test contract that forbade fillWidth (a v2
leftover) now requires it. ✅ tests 7/7, validate/check/i18n clean, live
install verified by screenshot. Merged to main via PR #32 (not released).

## 2026-10-22 idle_modes three-state Keep awake tile

Owner (Discord): after a reboot the sidebar "Keep awake" tile resets, so
they had to click it again; asked for three modes that persist: 全關 (sleeps),
半開 (lock + screen off, no suspend), 全開 (no lock/screen off/suspend).
Built `modules/idle_modes` 1.0.0, Tier B, on branch feat/idle-modes.

- ✅ Patches: `services/Idle.qml` (mode state, setIdleMode/cycleIdleMode,
  toggleInhibit routed through the mode) and `IdleInhibitorToggle.qml`
  (four gated Bindings: toggled, icon, statusText, tooltipText).
- ✅ Window entry persists `mode` via ConfigLoader in
  `modules/idle_modes.json`; restores it at every shell start.
- ✅ hypridle: `$suspend_cmd` -> `~/.config/hypr/custom/scripts/idle-mode-gate.sh
  suspend` (shipped in the payload); suspends only in "off". Dry-run tested
  for off/half/full/invalid/missing. Seeded live mode "half" (matches the
  no-suspend state the owner already had).
- ✅ validate, check, i18n check (zh_TW + zh_CN exact), pack, composed-file
  qmlformat parse.
- 🔄 Live install deferred: the session was locked (lock-screen PAM retries
  in the journal) and installing rewrites `$II` files, which hot-reloads the
  shell and would reset `GlobalStates.screenLocked`. Install after unlock:
  `iimod install modules/idle_modes --allow-patches`, then cycle the tile.

## 2026-10-16 osu-state quit grace

Owner: quitting a map midway left the indicator/hook "busy" for the full
120 s cooldown. Daemon journal confirmed detection was instant (playing ->
cooldown within 1 s); the semantics were wrong, not the detection.
Fix in `~/Desktop/github/osu-state`: `quit_grace_secs` (default 10) applies
when a play ends without `entered *ResultsScreen`; the results screen (only
after a completed map) upgrades the pending cooldown to `grace_secs`.
Tracker tests cover completed / quit / retry / zero grace. Live: the owner
was playing while this was built, and the global hook correctly denied the
`cargo build` (waited with `osu-state wait-free`).

## 2026-10-15 osu_indicator bar module (plan section 4)

Owner (Discord): asked for the osu! indicator, "想要美美的". Built
`modules/osu_indicator` 1.0.0, Tier A bar module, on branch feat/bar-shelf.

- ✅ Visual: hit-circle glyph (ring + centre dot), approach circle shrinking
  onto it while `playing`, dot breathing in `cooldown`, dim ring for
  `idle`, dim ring + dot for `menu`, hidden when `off`; elapsed play time /
  cooldown countdown with tabular digits; accent = theme primary or osu!
  pink (`accent` setting); colour transitions via elementMoveFast.
- ✅ Data: reads only `$XDG_RUNTIME_DIR/osu-state.json` (FileView
  watchChanges + 5 s fallback reload + 1 s ticker only while a timer is on
  screen). Pure `OsuStateLogic.js` with 5 node tests (parse, visibility,
  timing, bar text, beatmap split).
- ✅ Popup (StyledPopup): state label, duration, cooldown countdown, map
  title / difficulty · mapper, note that heavy builds wait.
- ✅ i18n by independent subagent: zh_TW + zh_CN exact, deny-orphans clean;
  "For:" confirmed as time-in-state.
- ✅ validate / check / install clean, `iimod verify` all intact, ConfigLoader
  drift check 0 deviations.
- ✅ Live: real daemon reported `off` (osu closed) -> pill hidden. Daemon
  stopped and states simulated by writing the state file: idle, menu,
  playing ("1:53" + approach ring), cooldown ("1:07"), popup; screenshots
  OK; daemon restarted afterwards.
- Note: on this palette the theme primary is near-white, so "theme" accent
  reads white; osu! pink is one switch away in Settings > Modules.

## 2026-10-16 project tidy-up and publish

- ✅ PR #26 (feat/bar-shelf, 30 commits: adaptive_bar, clock_popup_slim
  3.0.0, iimod 1.5.0 bar pages/order/hover fix, osu_indicator 1.0.0, plan
  docs) passed CI and merged to main at 5c75a08; local branches
  feat/bar-shelf and feat/adaptive-bar-layout removed.
- ✅ Pages deploy on that merge failed: VitePress dead link
  `./../adaptive_bar/index` from clock_popup_slim's README, whose
  repository-relative `../adaptive_bar/` link is inlined into
  `/docs/modules/<id>`. Fix in `site/scripts/module-catalog.mjs`:
  `rewriteModuleLinks` maps `../<id>/`, `../<id>`, `../<id>/README(.en).md`
  (+anchor) of catalog modules to `./<id>` for both locales; other relative
  links untouched. `site/public/registry.json` regenerated (osu_indicator
  was missing). Local `npm run build` (catalog, 49 tests, tsc, vite,
  vitepress) exits 0.
- ✅ Owner: "自行合併" → release on my own judgement. Release dry-runs
  failed for adaptive_bar (probes), clock_popup_slim and indicator_tools
  (host P7 anchor `import qs.modules.common.functions`): the hand-trimmed
  `spec/fixtures/ii-stock` snippets predate host generation 4 and
  adaptive_bar. Extended BarContent/SysTray/SysTrayItem/BarGroup fixtures
  with the missing anchors and probe patterns (indentation-exact, every
  anchor still unique); all 11 dry-runs pass. memory_center is deliberately
  not released: open P2 (ConfigLoader materializing guard) says harden at
  its next release.
- ✅ Released from main d9dbb9c: iimod/v1.5.0, activewindow_fix 1.0.0,
  adaptive_bar 1.0.0, animation_tuner 1.0.1, battery_trend 1.3.0,
  clock_popup_slim 3.0.0, indicator_tools 3.4.7, network_traffic 1.7.0,
  screentime 1.6.0 (release + Pages workflows green). osu_indicator 1.0.0
  failed in CI: `requires.system` made `osu-state` a hard dependency and
  the runner has no such binary. The schema has no optional flag and the
  module only hides without the daemon, so 1.0.1 drops the requirement and
  documents it as optional in the README; the dangling v1.0.0 tag (no
  Release was created) was deleted locally and on origin.
- ✅ Owner: "順手做一下" → memory_center 1.2.1: ConfigLoader converged on
  `lib/ConfigLoader.template.qml` (materializing guard, blockWrites,
  atomicWrites), allowlist entry removed, ISSUES P2 and the translation
  store-drift P3 closed. check-configloader 0 undeclared deviations,
  validate/i18n/node 21 pass, dry-run verified. Live upgrade 1.2.0 → 1.2.1
  with --allow-patches: verify intact, popup renders on page 2, external
  touch of the options file causes no write back, live zh_TW value restored.
  animation_tuner's allowlist entry remains (not touched; released 1.0.1
  earlier today without converging).
- Unreleased versions after the merge (no tags/releases yet): iimod 1.5.0
  (last release 1.2.0), adaptive_bar 1.0.0, osu_indicator 1.0.0,
  clock_popup_slim 3.0.0, battery_trend 1.3.0, memory_center 1.2.0,
  activewindow_fix 1.0.0, animation_tuner 1.0.1, indicator_tools 3.4.7
  (3.4.5 released), network_traffic 1.7.0 (1.6.1), screentime 1.6.0 (1.5.0).
  Releasing is the owner's call (`tools/release/publish.sh ... --push`).

## 2026-10-16 bar order (arrange bar modules)

Owner asked whether the Bartender-style paging lets them arrange bar module
order. It did not: `enabledBar` is re-sorted alphabetically by
`ModuleHost.setEnabled` on every flip, so the horizontal bar was always id
order (first id rightmost). Added ordering at host level, same pattern as
pages; gen 4 / 1.5.0 is still unreleased so the content changes stay in
generation 4 (local persisted gen-4 bundle dropped by hand for live test).

- ✅ Config P2 `iimp.barOrderJson`: JSON array of ids, listed ids first in
  that order (first = rightmost horizontally, topmost vertically), unlisted
  enabled ids follow in `enabledBar` (alphabetical) order. Stored list keeps
  disabled ids at the tail so a re-enable returns to its slot. P3 passes
  `orderJson` to `BarSlot`; P5/P6 vertical models apply the same rule inline
  (no new host asset, so the bundle layout is unchanged).
- ✅ `BarSlot.qml` `orderedIds`; `ModuleHost` IPC `setOrder(id, position)`;
  CLI `iimod order <id> <n>` (1-99, IPC or config.json fallback; the module
  must be enabled in the bar, exit 7 otherwise); `commands::reorder_bar` is
  the pure Rust twin of the QML logic.
- ✅ ModulesConfig: "Bar order: n of m" row with move right/left buttons
  (up/down labels and icons when `Config.options.bar.vertical`), pure
  helpers `parseOrderList`/`orderedBarIds`/`moveOrderEntry` in the
  PURE_LOGIC block.
- ✅ Tests: Rust unit (`reorder_bar_tests`, hostpatch contracts for P2/P3
  and the P5/P6 model line), integration
  `order_and_page_edit_config_when_shell_is_down`, node UI test for the
  order helpers. 70 unit + 18 i18n + 40 integration + 13 node pass;
  clippy/fmt clean. The P5/P6 model expressions were also evaluated under
  node with a stub Config (order applied before the placement filter).
- ✅ Live (eDP-1): persisted gen-4 bundle rolled back to gen 3 by hand and
  the gen-4 dir removed (unreleased generation, same loop as 2026-10-15),
  release binary installed, `reapply` + `verify` all intact (new gen-4
  contentId 1d0134f5…). `iimod order network_traffic 1`, `screentime 1`,
  `memory_center 3` over IPC; screenshot of the right section shows page 1
  right-to-left screentime, memory_center, battery_trend, osu_indicator as
  configured. Note config.json is written with a delay, so reading it right
  after the IPC call shows the previous value. Order restored to the
  alphabetical equivalent afterwards.
- ✅ Owner report: after switching to page 2, hovering where a page-1
  module sits still opened its popup. Reproduced with ydotool (Screen time
  popup on page 2). Cause: Qt 6 delivers hover by geometry and
  `MouseArea.hoverEnabled` ignores `Item.enabled`, so `enabled: false` only
  blocked clicks. Fix in `BarSlot.qml`: `parked: !current && opacity === 0`
  drives a `Translate { y: 4096 }` transform on the row, so a faded-out page
  leaves the window without touching anchors, implicit widths (reserved
  width) or effective visibility. Live after another gen-4 bundle drop +
  reapply: hidden-page hover shows nothing, page-2 module popups work,
  return to page 1 after leaving the bar still works. Gotcha recorded in
  `docs/module-dev-gotchas.md`.
- ⏳ Not covered live: ModulesConfig move buttons (click path), vertical
  bar, bar.bottom.
- Docs: README (zh) bar order paragraph, `docs/module-dev-gotchas.md` note
  that `enabledBar` is never the display order.

## 2026-10-15 bar pages (Bartender-style in-place paging of bar modules)

Owner (via Discord bridge): the bar is out of room. First asked to verify the
macOS "second row" tools; a shelf (second row under the bar) was built and
installed, then rejected: the owner wants Bartender's default behaviour, the
module row replaced in place by the next page, unbounded pages.

Design decision: host-level (iimod 1.5.0, host generation 4), not a module.
Module patches cannot target host-injected QML (anchors resolve against
stripped stock text), and the host already owns bar-module placement
(`barPlacementsJson` for the vertical bar).

Delivered (branch feat/bar-shelf, on top of feat/adaptive-bar-layout):
- ✅ Config P2 `iimp.barPagesJson` (id -> page index, 0 = main, stored by
  omission); P3 is now a single `BarSlot {}` instance; new P7
  `import qs.mod.iimp` in BarContent.
- ✅ New host asset `assets/BarSlot.qml` owns the module Loaders: every page
  instantiated once per bar, stacked in place, cross-fade + 6 px rise
  (elementMoveFast), non-current pages `opacity: 0` + `enabled: false`
  (never `visible: false`, effective-visibility trap), slot width reserved
  for the widest page so the "1/2" button, tray and indicators never move
  on a switch (owner feedback: "切換的按鈕盡量不要位移"), 5 s after the
  pointer leaves `barRightSideMouseArea` it returns to page 1.
  bundle/manifest/verify carry the third asset; legacy gen-3 bundles still
  hash identically.
- ✅ ModulesConfig "Horizontal bar page" spin box (1-9); ModuleHost IPC
  `setPage`; CLI `iimod page <id> <n>` (IPC, config.json fallback).
- ✅ Fixed `project_enabled` fallback overwriting the whole `iimp` block
  (dropped barPlacementsJson when the shell was down).
- ✅ Tests: 67 unit + 18 i18n + 39 integration + 12 node; clippy/fmt clean.
  Fixture BarContent gained the import anchor line P7 needs.
- ✅ Live (eDP-1 at layout x=3840): reapply to gen 4, verify intact,
  `iimod page network_traffic 2`; screenshots confirm the "1/2" button at
  the same x on both pages, tray untouched, network_traffic shows live
  rates immediately on page 2 (state kept), 6.5 s after leaving the bar it
  is back on page 1. First iteration (Repeater model swap, no reserved
  width) made the tray/button jump and reset module state; replaced.
- Gotchas hit: `property bool bottom` on an Item root collided with the
  FINAL anchor line and broke the whole shell reload (documented). Changing
  an asset at the same HOST_GENERATION is a content collision, so each dev
  iteration dropped the persisted gen-4 bundle by hand
  (`~/.local/share/iimp/host/current.json` back to gen 3 + remove the gen-4
  dir); four times this session, final live bundle is the committed
  content. `ensure_host` does not prune stale host-dir files; the dev-only
  `BarShelf.qml`/`BarPager.qml` were removed by hand.
- ⏳ Not covered live: bar.bottom, multi-monitor, vertical bar (pages are
  ignored there by design), settings-page spin box interaction.

## 2026-10-15 osu! play-state daemon (plans/osu-playing-indicator.md)

Owner decided to implement sections 3 and 5 of the plan now (service + CLI +
Claude hook, Rust); the section 4 ii bar module is deferred.

Findings that changed the plan:
- Gameplay vs song select is read from osu!lazer's own
  `~/.local/share/osu/logs/<launch>.runtime.log` (`Starting/Ending high
  performance session`, `entered/exit from *Player#`, `Game-wide working
  beatmap updated to`), flushed per line. Discord RPC rejected: proxy service
  inactive, Discord owns `discord-ipc-0`, lazer presence = Limited.
- `graphical-session.target` never activates on this host; ii uses
  `end4-graphical-session.target`. `discord-rpc-proxy.service` (owner's other
  repo) is enabled under the wrong target and has never started. Not fixed here.

Delivered (separate repo `~/Desktop/github/osu-state`, 3 commits on main, not
pushed, no remote configured):
- ✅ daemon: Hyprland socket1/socket2 + inotify log follower, replay on start,
  SIGTERM removes state file, 1.4 MB RSS; installed as `osu-state.service`
  (enabled, running, state `idle` at handoff).
- ✅ CLI: `osu-state`, `status --json`, `is-busy`, `wait-free [--timeout]`
  (exit 124), `check-config`; stale/dead-daemon file counts as not busy.
- ✅ hook: `osu-state claude-hook` registered globally in
  `~/.claude/settings.json` (backup `settings.json.bak-20261015`); denies
  `cargo`/`scripts/deploy-vps.sh` while playing/cooldown, else rewrites with
  `nice -n 19 ionice -c3` via `updatedInput` + `allow`.
- ✅ 41 unit tests, clippy clean (-D warnings).
- ⏳ Live acceptance of `menu`/`playing`/`cooldown`/`off` transitions needs the
  owner to actually play; only `idle`, replay recovery, hook deny/allow and
  wait-free timeout were exercised.
- ⏳ ii module indicator (plan section 4): not started; reads the state file only.

Worktree note: `plans/osu-playing-indicator.md` is the owner's untracked file,
updated in place with the findings above; left untracked on purpose.

## 2026-10-14 adaptive horizontal bar (16:10 overflow)

User report: the horizontal bar was tuned on a 2560 px 21:9 monitor; on the
1920x1200 16:10 eDP-1 the right side overlaps the centred clock group while a
blank gap sits left of the tray ("明明有空位還要被擠壓").

Root causes (evidence: live screenshot pixel spans + headless qml6 repro):
- R1 host P3: each bar-slot Loader keeps its item's implicit width even when
  the module hides its root (battery_trend showBar=false reserved ~87 px).
- R2 stock: the right section is an RTL RowLayout of fixed-width items; when
  demand > available it spills left over the screen-centred middle section.
- R3 stock: centre side groups are fixed 360 px above 1200 px screens.

User decisions (2026-10-14): degrade by folding pinned tray icons into the
overflow menu FIRST, then shrink both centre side groups symmetrically
(workspaces stay screen-centred); new module owns centre widths and
clock_popup_slim drops its width bindings (released as 3.0.0: removing a
setting is breaking under repo semver); scope = local task branch +
live install verification (no push/PR/release until asked).

Tasks (branch feat/adaptive-bar-layout):
- ✅ T1 iimod 1.4.0: host P3 bar slot is now an RTL Row (zero-width Loader per self-hidden module, 9 px gaps, order unchanged, explicit Layout.preferredWidth avoids RowLayout's latched fallback width when all hidden); HOST_GENERATION 3; fixtures derive from CURRENT_HOST_GENERATION; lead re-ran fmt/clippy/cargo tests/release build.
- ✅ T2 adaptive_bar 1.0.0 (Tier B, 7 insert-only patches on BarContent/SysTray): per-bar FitController + pure Fit.js (fold first, then symmetric centre shrink to content min, clip residual; 8 px hysteresis; 40 ms settle). 21 node tests (planner + patch contract); headless qml6 fake-bar sim converges at 1920/2560/1700 with no binding loops. Gotcha found in sim: reading `item.Layout.*` from another file needs `import QtQuick.Layouts` there.
- ✅ T3 clock_popup_slim 3.0.0: centre width bindings, probes and `centerSideWidth` setting removed (adaptive_bar owns centre widths); tests 7/7; README migration note.
- ✅ T4 i18n handoff (independent subagent) for adaptive_bar + clock_popup_slim: adaptive_bar zh_TW/zh_CN 3/3 keys (stock terms: zh_TW 系統匣/釘選/溢位, zh_CN 托盘/固定/溢出); clock_popup_slim 2 retired keys removed (12/12 per locale); extract + exact checks + `check --all --deny-orphans` exit 0; node tests 28/28.
- ✅ T5 live (2026-10-14, eDP-1 1920x1200): ~/.local/bin/iimod 1.1.0 (sha256 5dba3b1a..., false WIPED banner because it cannot parse the 1.3.0 sentinel) replaced by 1.4.0 (old binary kept at /tmp/iimod-1.1.0.bak). Installed adaptive_bar, upgraded clock_popup_slim with --no-enable; verify all intact after reapply. Screenshot: clock group intact, module pills separate, tray pinned icon folded, centre sides ~352 px symmetric around x=959.5. cap 300 -> one icon unfolds (restore path), reverted to 360. Overflow menu opened by pointer: folded icon first, 2-column grid; closed, cursor restored. Shell log unreadable (encoder v50 vs reader v2), verified behaviourally + `iimp ping`.
- ✅ T6 iimod bug found live: `install --no-enable` composed the module's patches before marking it Disabled ("disabled but still patched", verify fence-broken). Fixed by setting Disabled before any composition; regression test `install_no_enable_leaves_tier_b_patches_unapplied` (red before fix). Live tree repaired with `iimod reapply`.
- ✅ T7 site/public/registry.json regenerated (was already stale on main: battery_trend/network_traffic/screentime versions) + adaptive_bar/clock 3.0.0.

## 2026-08-24 module fixes + architecture hygiene

User-reported symptoms (2026-08-24):
- battery_trend: detail-info popup misbehaves ("詳細資料彈出有問題").
- network_traffic: per-app traffic source accounting mismatch ("流量來源不對帳").
- screentime: heatmap broken; zero-usage days (machine off) MUST still be counted
  in weekly report statistics (user requirement, not optional).

Task list:
- ✅ T1 battery_trend 1.3.0: IPC/sampling/DetailPanel moved to a once-only window slot (racy per-screen primary election killed the battery_trend IPC target after reload/screen churn — log-evidenced); charts got hidden-window repaint guards; ConfigLoader aligned to lib golden master (blockWrites/atomicWrites/materializing guard, drift checker clean); validate/check/i18n/qmlformat pass; live install pending lead.
- ✅ T2 network_traffic 1.7.0: per-app sources now carve loopback/tailscale-range endpoint bytes out of pktz process deltas via conn records, filter ss sockets by address, and settle parked nethogs deltas on backend switches; 47/47 tests, validate/check/i18n pass (subagent B)
- ✅ T3 screentime 1.6.0: tracked-era off-days now count as real zeros in weekly totals/averages/comparison; stale-day fold no longer persists incomplete hour buckets. REOPENED mid-round by the user with the precise severe symptom (8/11 zero-usage day still showed heatmap activity): root cause was the heatmap being a 28-day weekday-hour AVERAGE wearing the selected week's dates. Redesigned: HistoryLogic.weekHourMatrix date-anchors the heatmap to the selected week's 7 actual days with states recorded/off/nohours/pretracking; off rows render fully zero; the average path is removed. i18n handoff done by independent subagent (3 added, 2 retired keys, zh_TW+zh_CN strict pass). 31/31 tests; validate/check/i18n exit 0; 7 commits on release/screentime-1.6.0; live reinstall + panel toggle verified.
- ✅ T4 Lead: diffs independently reviewed (main.qml ownership model, capabilities, fold fix); repo checks green (drift 0 undeclared, module tests 134/134, i18n --all --deny-orphans, validate+check ×3); live upgrades with worktree iimod 1.3.0: battery_trend 1.2.0→1.3.0, network_traffic 1.6.1→1.7.0, screentime 1.5.0→1.6.0; `iimod verify` all intact; iimp ping pong; battery_trend + screentime panels toggled open/closed via IPC. Residual: live log ring uses an older encoder the current qs reader cannot decode, so log-level error inspection was impossible; behavioral checks substituted. Commits on per-module release branches + chore/architecture-hygiene.
- ✅ T5 lib/ConfigLoader.template.qml + lib/README.md + tools/lib-sync/check-configloader.mjs (invariant lint + allowlist) wired into CI; battery_trend/screentime hardened to the skeleton, animation_tuner/memory_center allowlisted (converge next release, see ISSUES).
- ✅ T6 `iimod init` scaffolds ConfigLoader from the golden master (include_str!, id substituted); integration test pins invariants + validate exit 0; rides unreleased CLI 1.3.0.
- ✅ T7 memory_center: tests/sampler-logic.test.mjs (vm-executed MemInfo/ProcTop/blockRows logic) + tests/contracts.test.mjs (polling gates, LazyLoader shadow, escalation, kill flow) — 21/21 pass; no version bump (tests-only). battery_trend/network_traffic/screentime coverage extended by their fix tasks.
- ✅ T8 docs/module-dev-gotchas.md added; AGENTS.md + both ii-module-author skill copies + README updated with golden-master policy.

Not yet done (needs user decision): pushing branches / PRs / `publish.sh --push`
releases for battery_trend 1.3.0, network_traffic 1.7.0, screentime 1.6.0.

Rules in effect: only the lead runs mutating iimod commands; subagents may run
read-only iimod validate/check/i18n and node tests. Version bumps: defect fix →
patch; screentime zero-day stats semantics change → minor.

## iimod host freshness/downgrade protection

- ✅ Kept registry `schemaVersion: 2` and its fields unchanged. Added independent `HOST_GENERATION=2` durable state at `$STATE/host/current.json` and immutable `$STATE/host/generations/<generation>-<contentId>/` bundles containing manifest, both QML assets, and sorted target/optional/full host `PatchInstance` records.
- ✅ New mutators install and preserve exact legacy `$STATE/lock` contents `1\n` (PID 1 fence) while still holding the released lock, then use `$STATE/mutation.lock.v2` through common `mutation_preflight`; new `doctor --rebuild-registry` is covered. Released read-only commands remain unaffected, while released mutators fail before host writes.
- ✅ Host comparison is monotonic and semver-independent: an older candidate reuses the validated installed bundle; equal generation/content reuses it; equal-generation content collision fails closed; a newer candidate persists/upgrades; corrupt or missing installed bundles never fall back to embedded assets. First migration adopts only exact live assets/fences for normal mutations and reserves explicit replacement of unknown live host for `reapply`.
- ✅ `install`, `commands`, `recovery`, `ops`, and `verify` use the selected `HostBundle` assets and patches. Canonical `contentId` covers generation, protocol, both QML assets, and sorted target/optional patch records. Descriptor/bundle writes use temp+sync+rename. Install rollback now covers host assets/sentinel/descriptor, registry/index, module payload, same-version store, stock/config/translations.
- ✅ `verify` distinguishes corrupt bundle, descriptor/sentinel mismatch, modified assets/imports, and host fence divergence. Regression coverage includes the exact legacy PID1 incident ordering, generation branches/collision, newer-host preservation, candidate upgrade, migration match/mismatch, asset/sentinel/import/fence/bundle tamper, module-only patch target, and wipe/reapply.
- ✅ CLI version bumped `1.1.0` to `1.2.0`; host generation remains independently `2`. No publish, tag, live install, or live mutation was performed.
- ✅ Committed the completed scope as six focused commits: `02c2f51` Modules workspace UI/contracts; `0384ae9` durable host generation and locking core; `2d774b4` mutation/recovery/verify integration; `9a49df8` host downgrade regressions; `c25ae72` verified release entry point; `a321511` README/AGENTS/paired skills. Other module worktree changes remain uncommitted and were excluded.
- ✅ Shared-tree final verification after independent review fixes: `cargo fmt --check` exit 0; unit tests 56/56; integration tests 21/21; `cargo clippy --all-targets -- -D warnings` exit 0; Modules UI contracts 11/11; release metadata contracts 14/14; publish-helper contracts 13/13; paired skills byte-identical; `git diff --check` clean. The earlier full `tools/release/publish.sh cli --allow-dirty` dry-run passed all-target clippy, tests, release build, and artifact verification for `iimod/v1.2.0` without creating a tag.
- ✅ Independent review found and fixed three guard defects. `mutation.lock.v2` now uses nonblocking kernel `flock` on a stable inode and releases only by closing the file; active locks are never unlinked. The permanent legacy fence is atomically published from a unique, fully written and synced temporary inode via hard-link no-replace, and existing non-`1\n` bytes fail closed unchanged. First migration validates full sentinel identity plus live fence `(index, version, normalized content)`. Descriptor and actual bundle loading reject future protocols with exit 10 before mutation.
- ✅ Red evidence was captured before each fix: an unlinking `Drop` let a third contender acquire a replacement lock; stale real fence headers across five targets let same-version install return 0, print `already installed`, and create a descriptor before `verify` failed 7; generation 3/protocol 2 was accepted and mutated state. Final focused regressions and the full 56+21 suite are green; adversarial re-review reports no remaining finding. Frozen source fingerprints: `hoststate.rs` `a2e74b66ba24d28d9f7357d96de72b1075e9204136268d0df0375bacb5682d82`, `registry.rs` `6eab3d22bb50557283cbddb4641506cc7f84d5d9a025c662ccbc7661371fc63b`. Residual boundary: `flock` is Linux/Unix-specific, matching the current Linux CLI target; privileged external unlink is outside the normal contender model.

## network_traffic 1.6.0 optional pktz backend


- ✅ Added `pktz --log` as the optional preferred per-app source with a mutually exclusive `pktz → nethogs -t -C -v 2 → ss -tinpH` fallback chain. IIMP v1 has no optional `requires.system` field, so nethogs remains the declared guaranteed fallback; runtime discovery tries `pktz` from `$PATH`, then `$HOME/go/bin/pktz`, then `$HOME/.local/bin/pktz`, covering graphical Quickshell sessions that do not inherit Fish PATH. The module never invokes sudo or mutates capabilities.
- ✅ `AppTrafficLogic.js` validates the exact upstream process NDJSON schema, accepts RFC3339Nano UTC timestamps, ignores connection records and upstream bps, and derives rates/accounting from process cumulative payload-byte deltas. First sight, counter shrink, collector restart, comm change, and observable frame disappearance establish a new baseline; existing v1 `appAcctState` and boot/today/month totals remain unchanged.
- ✅ NDJSON framing is conservative: a timestamp batch is committed only after the next different timestamp arrives. No timer guesses frame completion; EOF, active stop, and ownership handoff discard the unsealed final batch because upstream has no frame marker and may swallow stdout write errors. This loses at most one log tick rather than treating a partial frame as complete.
- ✅ Popup reports the active capability as `eBPF estimate`, `pcap`, or `TCP only`; settings, zh_TW/zh_CN translations, manifest description, and README explicitly label pktz best-effort and document payload-byte semantics, silent optional UDP RX/IPv6 probe degradation, PID-only identity limits, empty-output behavior, process-exit limits, and one-time external setcap setup. Module version is 1.6.0.
- ✅ Regression fixture and contracts cover exact NDJSON replay, malformed/null/boundary input, RFC3339Nano, direction, cumulative deltas, upstream bps underflow immunity, counter shrink, PID/comm disappearance, collector mutual exclusion/restart, FailedToStart fallback, user-facing best-effort labels, and handoff behavior. Focused Node tests pass 39/39; JS/Python syntax, JSON, diff-check, IIMP source/package validate/check pass.
- ✅ Codex review found and the implementation fixed a blocker where Quickshell 0.2.1 emits `runningChanged` but no `exited` on `QProcess::FailedToStart`: a guarded zero-delay check now starts nethogs only for that path, while normal exit cancels the check. Review also required direct best-effort labels in catalog/settings/popup; all user-facing surfaces and translations now comply.
- ✅ PR #10 passed CI and merged to `main` at `a7d0e839857ce85c5810c7838846426fbce667eb`. The documented publisher atomically pushed `module/network_traffic/v1.6.0`; release workflow `30425468087` and Pages workflow `30425579857` both succeeded. The canonical `network_traffic-1.6.0.iimod` SHA256 is `0b31c858f9e999feb5c734c1f7cfb777b68447e45a8940565645ac0e8683265d`, matching both `SHA256SUMS` and the production registry at `https://ii.n1cat.xyz/index.json`. Downloaded package checksum, validate, and check all pass.
- ✅ Ordinary-user live verification used the installed `$HOME/go/bin/pktz` with existing `cap_dac_read_search,cap_perfmon,cap_bpf=ep`; no sudo was invoked. `pktz --log` loaded eBPF and emitted process/connection NDJSON for TCP, UDP, and Spotify. The deterministic loopback smoke now passes its supported contract: required TCP RX plus TCP/UDP TX cumulative payload bytes; optional UDP RX is reported as coverage rather than required because the corresponding upstream probe can be unavailable.

## modules management redesign

- ✅ Audited the current `tools/iimod/assets/ModulesConfig.qml`, live end-4 settings shell/widgets, index projection schema, and current installed data.
- ✅ Confirmed the root UX problems are structural: fixed 600 px content width, paragraph-length list rows, competing metadata/actions, and module settings expanding inside the list.
- ✅ User confirmed the visual system must remain end-4 Quickshell. The redesign reuses `Appearance` tokens, Material Symbols, ripple controls, rounding, typography, and motion; mainstream plugin managers inform only the information architecture.
- ✅ Requirements/design specification written to `plans/modules-management-redesign.md`: prominent header, search/status filters, compact selectable module rows, stable wide list/detail workspace, narrow list-to-detail navigation, explicit status/error handling, and no protocol-field expansion for v1.
- ✅ Implementation complete in `tools/iimod/assets/ModulesConfig.qml` with focused contracts in `tools/iimod/tests/modules-config-ui.test.mjs`. The installed-only manager now has an end-4-native title/count header, localized search, four status filters, compact selectable rows, wide list/detail workspace, narrow detail navigation, explicit busy/error/Tier B states, host placement, and lazy module settings without inline list expansion.
- ✅ User-directed polish complete: selected filter text uses the dynamic `Appearance.colors.colOnPrimary` token paired with the dynamic primary background (no hardcoded colors), and the search field is single-line with `TextInput.AlignVCenter`.
- ✅ Verification complete: UI contracts 11/11; Qt 6 `qmlformat` parses the QML; Rust unit tests 46/46 and integration tests 13/13; `cargo fmt --check` and `git diff --check` pass; `iimod reapply` and `verify` report all eight modules plus host intact; live source/asset bytes match; Settings logs contain no Modules errors; user screenshot confirms the wide list/detail UI, dynamic dark selected-chip text, centered search field, and real `network_traffic` settings fragment without overlap.
- ⚠️ Concurrent-session incident documented in `plans/ISSUES.md`: a later `indicator_tools` reinstall using an older binary rewrote the embedded host asset to the old UI after obtaining the lock. The redesigned host was restored after the transaction. Follow-up P2 requires both queued lock waiting and host downgrade/freshness protection; all sessions should use the same worktree binary meanwhile.
- ⚠️ 2026-07-29 recurrence identified the exact local-command path: plain `iimod install /tmp/network_traffic-1.6.0.iimod` resolved to the stale 2026-07-27 `~/.local/bin/iimod`. It and the current worktree binaries all report `iimod 1.1.0`, but only the worktree builds contain the redesigned host asset. The transaction rewrote network_traffic, registry hashes, and the legacy 15,877-byte Modules UI at 08:48:33, so `verify` accepted the downgrade. The redesigned 43,975-byte host was restored with the explicit worktree debug binary; source/live SHA256 match, all modules/host are intact, and IPC returns `pong`. Permanent protection must combine new host freshness metadata with a registry schema gate that already-installed old binaries reject.

## animation_tuner implementation

- ✅ Continued the existing untracked v1.0.0 prototype as a Tier A window/settings module; no stock patch or live shell file was hand-edited.
- ✅ Confirmed host scope from the installed `Appearance.qml`: eight writable animation tokens expose duration, Bezier, and (where present) velocity; there is no host `precompute` property.
- ✅ Duration, Bezier, velocity, and explicit reduced motion apply through the writable token registry. Delay and Spring Lab are preview-only because Tier A cannot retrofit already-instantiated animation factories or replace inline stock `SpringAnimation` declarations safely.
- ✅ Removed delayed factory replacement after review proved it was partial and unsafe across unload; invalid/future configuration now restores startup token values before failing closed.
- ✅ Fixed Spring Lab replay to stop pending delay and reset without an animated return leg before starting the next real spring preview.
- ✅ Made dense token metadata, preset controls, Bezier legend/actions, preview controls, and final actions wrap at narrow settings widths.
- ✅ Clarified Reset scope, migration/invalid dirty state, real JsonAdapter wrapper format, velocity preview limits, search empty state, Replay semantics, and contextual coordinate accessibility.
- ✅ Verification complete after review fixes: Node contracts 21/21; every QML file parses with Qt 6 `qmlformat`; source and packed artifact validate/check; exact eight-token probes pass; package reinstall and `iimod verify` pass; IPC returns `pong`; invalid-schema live test logs stock restoration; the real settings app loads the fragment with a clean module log and screenshots confirm the token editor, Bezier canvas, stock/draft previews, Spring Lab, and final actions render without horizontal overflow.

## indicator_tools applet menus

- ✅ Task 9: Fixed Bluetooth Material menu empty labels, grouping, and device/profile pairing.
- ✅ Task 10: Implemented Wi-Fi Material renderer from nm-applet QsMenuHandle.
- ✅ Task 11: Integrated both renderers, bridge, manifest, README, and translations.
- ✅ Task 12: `iimod validate` and `iimod check` pass for v3.4.0; installed runtime matches repo; latest live log has no indicator errors.
- 🔄 Task 13: Codex review running.
- ⏳ Task 14: Handle verified Codex feedback.
- ✅ Task 15: Diagnosed and fixed opening animation jank without removing/simplifying animations.

## indicator_tools decisions and evidence

- Blueman and nm-applet D-Bus menus remain the sole action/state owners.
- Both stock indicators retain left-click behavior; right-click opens module-styled menus.
- Root cause of animation jank was synchronous Popup/QsMenuOpener/delegate creation plus model-driven top-level geometry changes during the existing animations; D-Bus latency itself was only ~7–10 ms.
- Quickshell 0.2.1 `LazyLoader.activeAsync` now incubates renderers off the click path.
- Popup anchoring uses a window-relative `itemRect` snapshot rather than retaining `anchor.item` across hot reload.
- Menu/layout height settles before the original opacity and elementResize animations start; animation durations/easing were not reduced or removed.
- User confirmed the result is much smoother.

## website documentation automation

- ✅ Task 8: Build-time module catalog, dynamic bilingual VitePress docs/navigation, and Pages rebuild-on-module-change shipped through PR #1.

## independent product releases

- ✅ Task 1: Created `feat/independent-releases` from `main` after PR #2 merged.
- ✅ Task 2: Integrated and lead-verified split module/CLI builders and verifiers. New dispatchers reject legacy `v*`; module tags are `module/<id>/v<semver>`, CLI tags are `iimod/v<semver>`, and each output has only its artifact, `SHA256SUMS`, and `RELEASE_NOTES.md`. Lead evidence: 13 contract tests; module `network_traffic` 1.5.0 full build/verify with canonical Pages origin; CLI 1.1.0 fmt, clippy, 46 unit tests, 13 integration tests, release build and verify; exact three-file outputs.
- ✅ Task 3: Integrated and lead-verified the fail-closed Pages projection. Interface: `npm --prefix site run releases:project -- --releases <page1.json,page2.json,...> --index-output <Pages index.json> --cli-output <Pages downloads/iimod/linux-x86_64>`. It accepts stable namespaced tags only, chooses highest semver, requires exact assets and GitHub HTTPS URLs, rejects invalid IIMP IDs, downloads and recomputes SHA256, optionally verifies GitHub digests, and writes only after all validation succeeds. Outputs are exact `{indexVersion:1,modules:{...}}`, CLI binary, and sibling `.sha256`. Lead evidence: 24/24 site tests and Node syntax checks.
- ⏳ Task 4: Split GitHub Actions and connect release changes to Pages deployment.
- ⏳ Task 5: Update release documentation and migration notes.
- ⏳ Task 6: Run full verification, including product dry-runs and site build.
- ⏳ Task 7: Codex review.
- ⏳ Task 8: Handle verified Codex feedback.

### Decisions

- Module tags are `module/<id>/v<semver>`; CLI tags are `iimod/v<semver>`.
- Every GitHub Release contains artifacts for exactly one independently versioned product and is created with `--latest=false`.
- The canonical module origin is `https://ii.n1cat.xyz/index.json`, retaining the exact `indexVersion: 1` schema accepted by `iimod update`.
- Pages selects the highest semver per namespaced product, requires the exact expected asset, downloads it, and recomputes SHA256 before publishing the aggregate index.
- CLI stable endpoints are `https://ii.n1cat.xyz/downloads/iimod/linux-x86_64` and `.sha256`.
- Legacy `v1.4.0` remains the repository-wide generic Latest compatibility bridge; no future product artifacts are added to it.
- No GitHub Releases will be published as part of implementation or verification without separate user approval.
- ✅ Task 4: Split GitHub Actions into module-only and CLI-only release workflows. Pages now rebuilds from `main` on successful product workflows and release `published`, `unpublished`, `edited`, or `deleted` events. `actionlint`, YAML parsing, and `bash -n` for every workflow `run` block pass.
- ✅ Task 5: Updated root/site READMEs and bilingual install/publish guides for namespaced product tags, canonical Pages endpoints, safe checksum-verified CLI installation, source-versus-release status, and the one-time legacy `v1.4.0` bridge.
- ✅ Task 6: Full verification passes: site tests 30/30; TypeScript, Vite production build, and VitePress build; lint exit 0 with four pre-existing Fast Refresh warnings; release contracts 13/13; all release shell syntax; actionlint; documented install snippets; `git diff --check`. Product dry-runs and real-artifact projection evidence remain recorded above.
- ✅ Task 7: Independent Opus/Codex-style review found two concrete issues: missing `release.unpublished` rebuild and projection accepting mixed-product asset sets.
- ✅ Task 8: Both review findings fixed and independently re-verified. Pages handles `unpublished`; projection requires exact product artifact plus `SHA256SUMS`, with mixed/missing/duplicate regression coverage. Reviewer confirmed withdrawal fallback/removal behavior and found no new concrete issues.

## battery_trend Image #7 usage analysis

- ✅ Root-cause diagnosis and module-only fix completed in an isolated worktree; no commit and no live-state modification.
- Root cause of the observed six em dashes: persisted history has 978 raw samples but no discharging class, no adjacent percentage drop, no discharge accumulator time/amount, and no closed discharge session. The recorded period is charging from about 3.6% to 100%, then AC/full, so drain rate, recent cycle equivalents, and average discharge depth are genuinely not computable yet.
- Additional defects fixed in the isolated worktree: reader instances discarded persisted current accumulators; 7/30-day analytics consumed only daily data instead of hourly/raw fallbacks; malformed persisted fields could propagate NaN into QML readiness checks.
- Changed files: `modules/battery_trend/BatteryLogic.qml`, `BatteryAnalytics.js`, `tests/BatteryAnalytics.test.mjs`, and `module.json` (1.2.1).
- Agent evidence: Node pure calculation tests 6/6 pass (normal, empty/null, exact boundary, tier dedup/fallback, raw reconstruction, malformed); Qt6 `qmllint` passes JS; Qt6 `qmlformat` parses `BatteryLogic.qml`; `iimod validate`/`check` pass for v1.2.1; `git diff --check` passes.
- Existing history immediately populates only metrics with evidence. The six discharge metrics require future unplugged samples; average depth additionally requires a closed discharge session of at least 10 minutes and at least 3% drop.

## indicator_tools right-click ownership fix

- ✅ Fixed the structural right-click conflict in v3.4.2 without changing stock left-click behavior or menu animations.
- Root cause: unlike self-contained bar modules such as `network_traffic`, indicator_tools nested a right-button `MouseArea` inside the stock `RippleButton`, creating two competing pointer owners for one gesture.
- The stock `RippleButton.altAction` is now the sole right-click owner. It maps the pointer into the visible Wi-Fi/Bluetooth icon Loader and dispatches to exactly one hover-only `AppletMenuBridge`; clicks elsewhere in the pill do nothing.
- Added `modules/indicator_tools/tests/right-click-contract.test.mjs`; observed 2/2 fail before the fix and 2/2 pass after it.
- Verification: directory and packed artifact validate/check pass for v3.4.4; Qt 6 `qmlformat` parses all changed QML; transactional `iimod install --allow-patches` upgraded the live module through v3.4.4; `iimod verify` reports all intact; IIMP IPC ping returns `pong`; reload log has no indicator_tools/AppletMenuBridge/routing errors.
- v3.4.3 made Wi-Fi and Bluetooth opening mutually exclusive, including cancellation of pending async opens. v3.4.4 moved both popups onto the stock `GlobalFocusGrab` dismiss lifecycle and removed per-bridge private focus grabs.
- Superseded by the latest live report: outside-click dismissal worked before the action-interactivity change, but actions and outside dismissal do not currently coexist. The current investigation treats popup/window layer, input routing, and focus-grab lifecycle as unresolved rather than accepting the earlier isolated confirmation.
- No commit created.

## indicator_tools 3.4.4 release

- ✅ Created and pushed branch `fix/indicator-tools-popup-lifecycle` with four focused commits; PR #5 is open, mergeable, and all checks pass. It has not been auto-merged.
- ✅ Added the minimal versioned stock fixture surface required for offline Tier B release validation; clean-clone module build/verify passes.
- ✅ Pushed annotated tag `module/indicator_tools/v3.4.4`; dereferenced remote tag SHA is `cb0178ce87b94659669a0a0ca12bf77c8796e2c6`.
- ✅ Module workflow `30324040167` passed and published exactly `indicator_tools-3.4.4.iimod` plus `SHA256SUMS`. Downloaded checksum verification passes; artifact SHA256 is `b449bbfcbadc40f9c31c55db50f0c00bac26c9f4944310a2eb116d5fee4d08fa`.
- ✅ Pages workflow `30324146842` passed; production index projects indicator_tools 3.4.4 with the matching immutable URL and SHA256.
- Until PR #5 is merged, production source catalog remains 3.4.1 and correctly keeps download disabled against release 3.4.4.

## short iimod installer

- ✅ Parallel agent implemented and lead independently reviewed a first-party POSIX installer at `site/public/install-iimod.sh`.
- Displayed command: `curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 https://ii.n1cat.xyz/install-iimod.sh | sh`.
- Installer explains the Linux x86_64 product, `/usr/local/bin/iimod` destination, checksum behavior, and upcoming sudo password prompt before downloading or elevating. It rejects unsupported platforms before download/sudo, uses a restricted temporary directory, validates one 64-hex SHA256, fails closed, and cleans up.
- ✅ Created and pushed branch `fix/short-iimod-installer` with three focused commits; PR #6 is open and has not been auto-merged.
- Verification: focused installer tests 8/8; complete site tests 36/36; `sh -n`; checksum mismatch and unsupported-platform tests prove sudo is not invoked; TypeScript/Vite/VitePress build pass; lint exit 0 with four pre-existing warnings; source/dist installer scripts are byte-identical; diff-check clean.
- No CLI tag was created because the CLI binary/version is unchanged. PR #6 merge will trigger Pages deployment of the script and short command.

## indicator_tools 3.4.5 action regression

- 🔄 User reported that 3.4.4 closed the entire popup whenever any option was clicked, making actions appear non-interactive.
- Root cause in renderer code: Wi-Fi unconditionally called `entryButton.dismiss()` after every leaf `menuEntry.triggered()`; Bluetooth shared entries defaulted `dismissAfterTrigger` to true.
- Fix: actions now remain open after triggering so D-Bus model state can update; submenu navigation, mutual exclusion, and true outside-click dismissal remain unchanged. Module version is 3.4.5.
- Regression contract observed red on 3.4.4 and now passes 5/5. Directory/package validate/check, Qt 6 parsing, clean-clone release build/verify, live transactional upgrade, `iimod verify`, IPC ping, and reload logs pass.
- ⚠️ Latest live report supersedes the isolated contract conclusion: action buttons work, but outside-click dismissal no longer coexists with them. The current v3.4.5 branch is under root-cause investigation for popup/window layer, input routing, and focus-grab lifecycle; it is not considered behavior-complete.
- ✅ PR #7 is open, CLEAN, mergeable, and checks pass. Tag `module/indicator_tools/v3.4.5` is published; release workflow `30325989042` and Pages `30326256081` pass. Published package checksum verifies and production index projects 3.4.5 with SHA256 `031b7a426076954b40fa81979ea1ab5ca25edca83ef2ed4b32bd08f99cae15ef`.
- ⏳ Awaiting the current root-cause fix and renewed live confirmation of both action execution and outside-click dismissal together.

## concise iimod command follow-up

- PR #6 merged before later command-format pushes, so a clean main-based follow-up PR #8 was created.
- Display command is exactly `sh -c "$(curl -sS https://ii.n1cat.xyz/install-iimod.sh)"`; tests prohibit curl long options in the bootstrap command. Installer safety logic is unchanged.
- ✅ PR #8 is open, CLEAN, mergeable, and checks pass. Complete site tests 36/36 and build pass. Not auto-merged.


- ✅ Hotfix PR #4 merged at `e9221a2bf532f08f287a3d01ad735b557d06bec8`; CI and Pages run `30301431470` succeeded.
- ✅ Downloaded Pages artifact `8666709548` contains `index.json`, `downloads/iimod/linux-x86_64`, and its `.sha256` sibling.
- ✅ Production `index.json`, CLI binary, checksum, homepage, and referenced JavaScript bundle all return HTTP 200.
- ✅ Production index projects `network_traffic` 1.5.0 with SHA256 `71d32acf409d23208d6ffbbb4e9c2d99cbd122825c65e34269d16d6a8a906cbd`, matching the immutable module Release bytes.
- ✅ Production CLI SHA256 is `b4ad2bd87addb05f93ba14bc537e4d2684ceacef096315373cb58fce2afb109d`, matching the immutable `iimod/v1.1.0` Release and passing `sha256sum --check` with the stable checksum endpoint.
- ✅ Production bundle contains the readable multiline installer and no longer contains the escaped legacy `sh -c 'set -eu...` form.

## indicator_tools 3.4.7 live closure

- ✅ Latest live confirmation supersedes the pending 3.4.5 note: actions execute without closing, true outside clicks close, and the indicator popup no longer occupies the prior overlay tier.
- Root cause of action-click dismissal: `HyprlandFocusGrab.windows` received the `LazyLoader.item` proxy instead of the real popup `QsWindow`; compositor logs showed `focus cleared` before `releaseAction`. The bridge now records the real handle from `menuOpened(qsWindow)` and whitelists `[bar window, popup window]`.
- Known Wi-Fi/Blueman actions prefer end-4 `MaterialSymbol`; unknown applet-specific icons retain native `IconImage` fallback. Live screenshot confirms formerly blank Send files/Reconnect/Audio profiles/Manage icons render.
- Profiles and Disconnect are fixed-width compact buttons with labels independently overlaid at the button center; live original-resolution crop measures button/label centers within 1 px.
- Final evidence: indicator tests 7/7; directory/package validate/check and release build/verify pass; live v3.4.7 installed; outside-click screenshot closes popup; no debug instrumentation remains; `iimod verify` intact and IPC `pong`.
- ✅ Handoff hardening: bridge close and LazyLoader unload paths now clear the real popup focus handle, and the Quickshell-incompatible optional-call syntax was replaced with an explicit null guard after a live parser failure exposed it. The focused contract observed red before cleanup handling and passes 7/7 after the fix; Qt 6 parsing, worktree-debug `iimod` directory/package validate/check, diff-check, installed-payload comparison, IPC, integrity, and a clean post-reinstall Quickshell log pass.
- ⚠️ Concurrent UI work constraint: do not run system `iimod install/reapply` while `tools/iimod/assets/ModulesConfig.qml` is under active verification; the old embedded asset rewrites the live projection. Do not hand-edit live QML. After coordination, use `tools/iimod/target/debug/iimod` for any required transaction.

## network_traffic 1.5.1 per-app accounting

- ✅ Root causes fixed: nethogs lacked `-C` and omitted UDP/QUIC; expired day/month values survived reload; stale cumulative identities created PID-reuse spikes; pending/comm state survived process disappearance; expired `__other` buckets swallowed new-period traffic; busy/late `ps` callbacks could lose or misattribute pending bytes.
- Pure `AppTrafficLogic.js` now owns parsing, period repair/pruning, snapshot identity lifecycle, pending drain, and exact rate/accounting math. QML uses monitoring generations plus query serial/entry-id snapshots and a stop barrier to reject stale asynchronous `ps` results.
- Final evidence: 13 focused traffic tests plus 7 indicator tests, 20/20 integrated; red reversions proved missing `-C` and stale baselines; nethogs 0.8.8 confirms `-C` TCP+UDP and `-v 2` total bytes; package includes JS/tests; v1.5.1 directory/package gates pass.
- Live v1.5.1 uses `nethogs -t -C -v 2 -d 2`; reinstall preserved app count/settings and month totals increased normally instead of resetting; `__other` rolled to the current day; logs contain no module errors.

## animation_tuner research

- ✅ Research/design complete; no product or live files changed.
- Recommended v1 is a Tier A window/settings module that snapshots and overrides the 8 writable `Appearance.animation` tokens, with validated multi-segment Bezier editing, duration/velocity, factory-supported delay, real QML preview, presets, atomic JSON config, apply/revert, and strict reduced-motion snap.
- Honest v1 limits: delay applies only to factory-backed consumers; 27 readonly-curve references and 8 inline springs cannot be globally replaced by IIMP v1 insert-only patches. Spring Lab is preview/authoring-only until upstream exposes a writable motion registry.
- Proposed id/files, schema, UX, tests, restoration lifecycle, and acceptance criteria are available in the animation research agent report. Implementation has not started pending product-scope confirmation.

## screentime 1.2.1 Steam game names

- ✅ Fixed Steam windows such as `steam_app_438100` displaying as `Steam app 438100` instead of `VRChat`.
- Root cause: `Format.appName()` only converted separators into spaces. Quickshell 0.2.1 `DesktopEntries.heuristicLookup("steam_app_438100")` returns null even though the local `VRChat.desktop` entry is indexed.
- Fix: Steam app IDs now match the exact parsed desktop-entry command argument `steam://rungameid/<id>` and use that entry's local `name`; unknown IDs retain the readable fallback and no network lookup was added. Accounting keys and persisted history are unchanged.
- Regression evidence: `node --test modules/screentime/tests/format.test.mjs` failed with actual `Steam app 438100` before the fix and under a deliberate reversion, then passed 3/3 after restoration. Tests cover VRChat, generic app IDs, aggregate/empty/null inputs, and unknown Steam IDs.
- Verification: `qmlformat` parsing and `qmllint` pass; directory and packed v1.2.1 `iimod validate`/`check` pass; `git diff --check` passes; no debug instrumentation remains. Local package SHA256 is `ba38745ab63e5a6c076c32006dd27491fe4ca9236ab94b5d8061219468576048`.
- Live v1.2.1 is transactionally installed. `iimod verify` reports all modules intact, IIMP IPC returns `pong`, installed payload contains the lookup and regression test, and recent live logs contain no screentime/Format errors. A standalone `/tmp` formatter probe was not usable because it cannot reproduce the full stock `qs` singleton namespace; the direct Quickshell desktop-index probe did resolve exact command `steam://rungameid/438100` to `VRChat` after index load.
- ✅ Release branch `fix/screentime-steam-game-names` used three focused commits: `b14041a` regression tests, `6094b66` product fix/version/docs, and `1d7b377` minimal clean-release stock fixtures. Official clean-tree module build/verify and release contracts 13/13 pass. Independent Opus/Codex review found no concrete defects.
- ✅ PR #9 merged at `34b321ab9fa2c7e24da4bd6ad20083c39d3b4ab5`; PR CI and post-merge main CI passed. Annotated tag `module/screentime/v1.2.1` dereferences to that merge commit.
- ✅ Release workflow `30347859592` published the non-draft/non-prerelease GitHub Release with exactly `screentime-1.2.1.iimod` and `SHA256SUMS`. Downloaded checksum, package validate/check, and embedded canonical origin all pass; artifact SHA256 is `fe432c2dfba4901abeebbc805db7b522927245e51509ce258ff3719556617aad`.
- ✅ Pages workflow `30348067259` passed. Production `https://ii.n1cat.xyz/index.json` projects screentime 1.2.1 at the immutable GitHub asset URL with the same SHA256, and downloading through that indexed URL reproduces the exact bytes.

## network_traffic 1.5.2 unattributed accounting

- ✅ Root cause confirmed by red tests and live evidence: `parseNethogsLine()` applied the normal process identity rule to nethogs synthetic `unknown UDP/0/0` and `unknown TCP/0/0` rows, then rejected PID 0 before cumulative delta accounting. Those bytes were dropped; assigning them to Spotify would be unsupported because nethogs supplied no process identity.
- ✅ Exact synthetic TCP/UDP rows now map to stable `__unattributed_tcp` / `__unattributed_udp` identities. They retain nethogs sent/received direction, independent cumulative baselines, two-snapshot deltas, counter-shrink restart behavior, translations, and retention outside the 30 named-app limit. Malformed or unsupported unknown protocol rows fail closed.
- ✅ `statsPeriod` now defaults to `today`. Pure `migrateStatsPeriod()` performs the one-time schema-1 migration before the owner write: an unversioned legacy `boot` default becomes `today`, schema 1 preserves later deliberate `boot`, and future schemas preserve unknown period values unchanged. Existing `acctState` / `appAcctState` blobs remain intact.
- ✅ Multi-monitor bars elect one collector/writer. Secondary instances watch persisted blobs without accumulating or writing. Ownership handoff flushes both accounting blobs before dropping `ownerReady`; `blockWrites: true` routes `writeAdapter()` through Quickshell 0.2.1 `saveSync()`, and `atomicWrites: true` prevents partial JSON, so the new owner's delayed reload cannot race an unfinished old-owner write. The ownership Timer is explicitly held by `property var ownerReload: Timer`, not the `FileView.adapter` default property.
- ✅ Collector scope remains `nethogs -t -C -v 2 -d 2`; `ss -tinpH` remains TCP-only fallback. No privileged daemon, eBPF service, or unsupported attribution guess was added. Module version is 1.5.2 and README documents attributed/unattributed scope, Top 5 behavior, migration, and collector limits.
- ✅ Final source/package evidence: focused Node tests 22/22; `node --check`; Qt 6 `qmlformat` parse; debug-worktree `iimod` directory and package validate/check; packaged `ConfigLoader.qml` contains the blocking/atomic ownership barrier; `git diff --check`; no `[DEBUG-...]` instrumentation. Final package SHA256: `29cea02ca870db7601f04cf241ac8ab780da47b74b15dbcec9fd64315d0d0ae5`.
- ✅ Final live evidence used only the 2026-07-28 `tools/iimod/target/debug/iimod`: repaired the host projection after an accidental 2026-07-27 release-binary transaction, reinstalled 1.5.2, and confirmed the installed `ConfigLoader.qml` and current `ModulesConfig.qml` match source assets. Latest reload has no network_traffic/ConfigLoader errors; exactly one active nethogs collector uses `-t -C -v 2 -d 2`; a 65-second persisted snapshot shows Spotify and unattributed UDP increasing while unattributed TCP remains present and nondecreasing; period/schema/monitoring remain `today`/1/true; `iimod verify` reports host and all modules intact; IPC returns `pong`.
- ✅ Independent Opus review initially found six concrete pre-PR defects: stale non-owner config snapshots could overwrite accounting; an inactive startup timeout could launch `ss` beside a restarted nethogs collector; unresolved pending bytes were lost on handoff; counter shrink retained stale PID identity; restore could yield month below today; and future-schema fields were stripped by materialization. All six now have direct regressions and fixes: latest-raw field-intent config merge, owner-only accounting intents, future-field round-trip preservation, guarded collector stop/start barriers, exactly-once `__unattributed_process` finalization, discontinuity identity reset, and restore-time month/day clamping.
- ✅ Final source/package evidence after review fixes: focused Node tests 31/31; `node --check` for both pure JS helpers; Qt 6 `qmlformat` parses all module QML; debug-worktree `iimod` directory validate/check/suggest; `git diff --check`; no `[DEBUG-...]` instrumentation. Release artifact evidence will be regenerated from the dedicated clean branch before PR.
- ⚠️ Superseded config conclusion: latest-raw field merge plus atomic replacement prevents torn files but is not a cross-process transaction. A primary accounting flush and Settings write can both read V0, then the later whole-file write can restore stale accounting or discard the setting. This remained a blocking pre-PR finding after the six earlier fixes.
- ✅ True single-writer architecture implemented: only the primary bar owner can enter `ConfigLoader.queueChange()` or any `setText()` path. Settings and secondary bars are watched readers and send one JSON-serialized field intent through argv-safe `qs -c ii ipc --any-display call network_traffic setSetting`; the enabled primary `IpcHandler` is the only receiver/writer. `ConfigLogic.decodeSettingIntent()` allowlists seven public setting keys with enum, boolean, integer-boundary, and ping target validation; accounting blobs and `statsPeriodSchema` have no IPC setter. `ConfigRequest` is FIFO, coalesces queued values by key, and retries owner handoff failures at most eight times.
- ✅ Single-writer regression observed red before implementation (`decodeSettingIntent` and `ConfigRequest.qml` absent), then focused tests pass 32/32. Contracts prove Settings and secondary bars contain no direct adapter assignments, all sender arguments are argv entries rather than shell text, owner-ready gates every write, disabled readers use noncanonical handler targets, and handoff/accounting lifecycle regressions remain covered. JS syntax, directory `iimod validate`/`check`/`suggest`, diff/security/debug scans pass. Clean-branch official release build/verify and final independent review remain pending before push/PR.
- ✅ Clean-branch release candidate built from `fix/network-traffic-unattributed-accounting` at `4aa1b18c252bf8d0cd015aae6d1a34ca77538a29`: official `build-module.sh` and `verify-module.sh` pass source/package validate/check with canonical origin; release contracts pass 13/13; exact output is `network_traffic-1.5.2.iimod`, `SHA256SUMS`, and `RELEASE_NOTES.md`; package includes both pure helpers, `ConfigRequest.qml`, fixtures/tests, and single-writer guards. Artifact SHA256 is `8d8334f127f4cbd63bc95b576c6cbf75060c45ecc7a76753a66a66c9ffdb53d6`. Branch range remains exclusively `modules/network_traffic/**`; final independent review remains required before push/PR.
- ✅ Final independent Opus review found no verified blocking defect. It explicitly replayed the synthetic PID-0 cross-protocol discontinuity candidate: TCP `50/100 → 60/120` plus UDP `80/200 → 5/10` correctly retains TCP `tx=10, rx=20` while resetting only the UDP baseline. Focused tests remain 32/32 and branch scope/diff checks pass. Residual risk is recorded, not promoted to a finding: owner handoff, Settings→bar IPC, and multi-display switching were statically interleaved but not runtime fault-injected in a real multi-process Quickshell session.
- ✅ Dedicated branch pushed at `4aa1b18c252bf8d0cd015aae6d1a34ca77538a29`; PR #10 is open at `https://github.com/956zs/ii-modules/pull/10`, non-draft, `CLEAN` / `MERGEABLE`, and CI run `30366723744` passes. GitHub changed-file scope is exactly the 15 `modules/network_traffic/**` files. No merge, tag, GitHub Release, live install/reapply, or production index change was performed; `module/network_traffic/v1.5.2` remains absent pending a separately authorized post-merge release step.

## animation_tuner 1.0.1 selected-button contrast

- ✅ Root cause: end-4 `RippleButton` changes a toggled button background to dynamic `colPrimary`, but its default `StyledText` content does not change foreground. The selected token tab therefore retained a light foreground on the current light primary background. The explicit primary `Apply` action had the same incomplete token pairing.
- ✅ Red-capable contract added to `tests/ui-contract.test.mjs`: before the product edit, the focused suite passed 6/7 and failed specifically because the token delegate lacked `colOnPrimary`; after the fix it passes 7/7. The contract covers selected token tabs, explicit primary actions, and rejects literal hex/black/white color declarations.
- ✅ `settings.qml` now gives token tabs a dynamic `colOnPrimary` selected foreground and `colOnLayer1` unselected foreground; `Apply` uses `colOnPrimary`. No color is hardcoded. Module patch version is 1.0.1.
- ✅ Verification: all animation_tuner Node contracts 22/22 pass; Qt 6 `qmlformat` parses every module QML file; directory and packed package `iimod validate`/`check` pass; `suggest` reports no added capabilities or probes; `git diff --check` passes. Package SHA256 is `06a53bc789442cdce5c499640729004f3ee6788a4298d5311026a40feb08fdad`.
- ✅ `/tmp/animation_tuner-1.0.1.iimod` installed transactionally via the worktree `iimod`, upgrading live 1.0.0 to 1.0.1. `iimod verify` reports all modules and host intact, IPC returns `pong`, and installed `settings.qml`/`module.json` exactly match source. The Settings PID log contains no animation_tuner/QML/TypeError/ReferenceError; only the pre-existing missing `en_US.json` translation warning appears.
- ✅ Actual post-install visual closure completed after session recovery: user Image #11 confirms the redesigned wide Modules list/detail UI, Animation Tuner 1.0.1 detail fragment, and the selected `Element move` tab using the dynamic dark `colOnPrimary` foreground without layout overlap.

## release publish helper

- ✅ Added `tools/release/publish.sh` as the single local release entry point: `module <id>` and `cli` derive namespaced tags from manifest/Cargo versions, run full build+verify dry-runs by default, and require explicit `--push` for publication. `--allow-dirty` is dry-run-only.
- ✅ `--push` requires clean synchronized `main`, captures `EXPECTED_HEAD`, builds from a detached temporary worktree at that immutable commit, re-fetches/rechecks branch/tree/local HEAD/remote main/tags after verification, tags the explicit expected commit, and atomically pushes main+tag with a main lease. Build-time local/remote movement fails without leaving a tag; ignored local files never enter the release snapshot.
- ✅ Added isolated bare-repository publish contracts: 13/13 cover dry-run/no-tag, dirty gates, invalid input, main requirement, local/remote duplicate tags, local HEAD race, remote main race, ignored-file exclusion, and successful atomic push. Existing release contracts are 14/14 and now verify the Animation Tuner fixture surface.
- ✅ Added a minimal stock `Appearance.qml` fixture matching the writable runtime surface: seven tokens expose duration/type/bezierCurve/velocity and stock `scroll` intentionally omits velocity. Qt 6 parses the fixture; Animation Tuner's real canonical-origin build/package validate/check/verify dry-run passes.
- ✅ Real CLI dry-run passes fmt, clippy, 46 unit tests, 13 integration tests, release build, and release verification. Real module and CLI dry-runs leave both local and `origin` tag-set hashes unchanged.
- ✅ CI now runs `test-publish.sh`. README uses the single entry point as the daily workflow and labels raw tag commands as maintenance fallback. New root `AGENTS.md`, both project skills, and both portable skill copies document release and single live-mutation-owner rules; paired skill copies are byte-identical.
- ✅ Independent Opus review found three concrete pre-delivery issues (build/tag TOCTOU, ignored-file package divergence, shallow Appearance fixture); all three were fixed and covered by the final contracts. No commit, tag, push, GitHub Action, or GitHub Release was performed from the dirty feature branch.

## PR #8 installer safety follow-up

- ✅ Isolated branch `fix/pr8-installer-safety` contains three focused commits: `5836b24` gates bootstrap execution on a successful, non-empty complete response; `328cb3b` makes HUP/INT/TERM clean up and exit 129/130/143; `4f5f62c` restricts curl initial and redirected transport to HTTPS with TLS 1.2 minimum.
- ✅ Final lead verification at `4f5f62c6810db97894e7b2b7b656c798b4f84941`: site tests 46/46 pass; `npm --prefix site run build` succeeds; `sh -n site/public/install-iimod.sh` and range `git diff --check` pass. The build-generated unrelated `site/public/registry.json` change was inspected and removed, leaving the isolated worktree clean.
- ✅ Independent Opus security re-review confirms the prior HTTPS redirect downgrade finding is fixed: shell passes exact `--proto =https`, non-HTTPS initial/redirect transport fails closed, `--tlsv1.2` still permits TLS 1.3, and no new regression was found. Verdict: `READY`.
- ✅ The three commits were fast-forward pushed to PR #8 without rewriting history. GitHub reports head `4f5f62c`, `CLEAN` / `MERGEABLE`, and CI success. The PR body now documents the final safety behavior and 46/46 verification; no merge, tag, release, or `iimod` transaction was performed.

## PR #7 and #8 merge readiness

- ✅ GitHub currently has only PR #7 and PR #8 open against `main`. PR #7 changes only seven `modules/indicator_tools/**` files; PR #8 changes only five `site/**` files. File overlap is zero and responsibilities are independent.
- ✅ Both PRs report `CLEAN` / `MERGEABLE` with successful CI. `git merge-tree --write-tree` succeeds for both #7→#8 and #8→#7, so #7 can merge first without creating a conflict. Independent Opus review found no blocking correctness, regression, security, performance, or coverage issue.
- ✅ PR #7 body was updated from stale 3.4.5 claims to the actual 3.4.7 scope, 7/7 contracts, real-window focus lifecycle, icon/compact-layout fixes, and post-merge `module/indicator_tools/v3.4.7` release requirement. PR #8 body was updated to the final hardened bootstrap and signal behavior.
- Recommended order: #8 then #7, only to land the installer security hardening first; there is no technical dependency. Neither PR has been merged.

## clock_popup_slim 2.0.0 bar clock customizer

- ✅ Kept the technical id `clock_popup_slim` for in-place upgrades, renamed the visible product to Bar Clock Customizer / Bar 時鐘客製化, and bumped to 2.0.0 for the changed product/config contract.
- ✅ The horizontal stock `ClockWidget` is hidden by insert-only Tier B patches and replaced at the same layout position by module-owned `ClockBar`. Defaults show only `HH:mm` with zero horizontal padding; optional date, separator, content spacing, horizontal padding, and independent time/date size offsets are persisted in `~/.config/illogical-impulse/modules/clock_popup_slim.json` without changing global shell time settings.
- ✅ Qt time/date formats are validated and bounded; `:ss` enables second precision only when the seconds token is outside quoted literals. The vertical bar intentionally retains its stock stacked layout.
- ✅ Slim hover remains available as a live setting and defaults on, preserving v1 behavior; disabling it restores uptime and To Do without disabling the clock customizer.
- ✅ Verification: focused Node tests 7/7 (normal, empty/null, length/control-character, numeric boundary/error, quoted-second, manifest/config/translation contracts); Qt 6 `qmlformat` parses all module QML; directory and package `iimod validate`/`check` pass; isolated full-shell install, recomposed-stock QML parse, and `iimod verify` pass; catalog generation/check and focused site tests 10/10 pass; diff and secret scans are clean. Local package SHA256: `d3eea49cc89807daeb91af66b451fa973a505e39ea02856bcac6a5410f00def2`.
- ⏸ No live install/reapply was performed because concurrent work owns the shared Modules host projection; verification used isolated `IIMOD_II_ROOT` / state / shell-config roots instead.
- ✅ Live install later completed with explicit user approval using only `tools/iimod/target/debug/iimod`. A full live-tree/state/config simulation was diffed first; the real transaction upgraded 1.0.0 → 2.0.0 without changing any non-target module payload or the current `ModulesConfig.qml` asset. Expected host sentinel/import projection changes occurred, existing indicator_tools 3.4.7 fences were recomposed from the same registry (not downgraded), and final `iimod verify` reports every module plus host intact; IPC returns `pong`.
- ✅ Live config materialized as `showDate=false`, `timeFormat=HH:mm`, `horizontalPadding=0`, and `slimPopup=true`. The bar screenshot confirms a time-only display with no date/separator and no overlap; live QML parsing passes and logs contain no clock_popup_slim/ClockBar errors.
- ✅ Follow-up layout research confirmed the apparent center “bookends” are stock structure, not clock padding: `middleSection` is screen-centered and contains equal-width left/right groups around Workspaces. On the current 2560 px verbose horizontal bar each side is fixed at 360 px (responsive values 280 px at 1001–1200 and 190 px at <=1000), so changing the module's 0 px clock padding cannot remove that reserved space. Shrinking only the right group would shift Workspaces by about half the width delta; the safe clock-only option is to keep symmetric stock widths and optionally center ClockBar inside its available cell.
- ⚠️ Independent stock warning observed: `BarContent.qml` binds `padding: workspacesWidget.widgetPadding`, but current `Workspaces.qml` has no `widgetPadding`; live log reports `Unable to assign [undefined] to double`. This can affect only the workspace capsule's few-pixel padding, not the 360 px symmetric side widths.
- ✅ User corrected the product goal: the clock must not be centered; only the 10 Workspaces stay centered. v2.1.0 therefore adds `centerSideWidth` (280–360, default 280) and injects equal `Binding`s onto both stock center side groups using `Math.min(root.centerSideModuleWidth, customBarClock.centerSideWidth)`. On the current 2560 px verbose bar this reduces each side from 360 to 280 px (160 px total), while preserving stock 280/190 responsive caps and keeping the clock left-aligned in the right group.
- ✅ v2.1.0 verification: focused contracts 7/7 require both side bindings and identical formulas; all module QML parses; directory/package validate/check pass; full live-state simulation and real transactional upgrade preserve every non-target payload and all modules/host remain intact. Live config materialized `centerSideWidth: 280`; screenshot confirms both groups moved inward equally, the workspace center remains at screen x=1280, the clock remains left-aligned, and no overlap appears. No clock/width-binding log errors; source and live payload match after an explicit same-version transactional reinstall. Catalog tests 10/10 pass; package SHA256 is `2555ba1f1f8f1a1cd052a9223abf094b0da5ac047733f287d78f157fe37bc351`.
- ✅ Repository publication prepared from a clean `origin/main` clone so none of the primary dirty worktree's unrelated module/host changes were included. User selected the lifecycle label “experimental / may be deprecated”; manifest names/descriptions and README warning now expose that status without adding non-IIMP fields or disabling downloads. Clean branch `feat/clock-customizer-experimental` was pushed at `3a63769665cf33859d94d1a3595a7412641b1936` with four focused commits (runtime/settings, v2.1 manifest/catalog/translations, contracts, lifecycle docs). Push scope is exactly `modules/clock_popup_slim/**` plus generated `site/public/registry.json`; no tag, Release, PR, or merge was created. Clean-clone verification: module contracts 7/7, catalog tests 10/10, QML parse, directory/package validate/check, catalog current, diff/secret checks, and merge-tree against latest main pass. Experimental artifact SHA256: `1a93b40ec390befeb99d7c26219c6acff23a58136df1de2e7afc2b4004f52a94`.

## screentime 1.3.0 history and trends

- ✅ Added simple previous-day / next-day browsing across the latest 30 calendar days. The Daily tab drives the hero total, per-app ranking, AI summary, and today-only hourly/live state; missing dates render an explicit empty state.
- ✅ Added a separate Trends tab for the average across recorded complete days in the latest 7-day window, `N/7` coverage, comparison with the previous 7 complete days, a missing-aware 7-day column chart with average reference line, a missing-aware 30-day curve, and a Monday-to-Sunday × 24-hour heatmap over the latest 28 complete days.
- ✅ Daily history written from v1.3 onward includes strictly validated `hours[24]` in the existing single `histState` blob. Older records remain valid for daily totals/averages but are excluded from heatmap coverage; a persisted `hoursComplete` marker prevents a mid-day v1.3 upgrade from presenting only the post-upgrade tail as a complete hourly day. Malformed totals/hours are unknown rather than coerced to zero, while tracker-observed zero-usage days remain legitimate records.
- ✅ The heatmap exposes `N/28` coverage, peak text, hover readout, four-step Material primary legend, Tab focus, and arrow-key cell navigation. Its accessible name follows the selected weekday/hour/value, and bound Material color changes request a Canvas repaint while the panel remains open.
- ✅ Independent review confirmed four findings: cross-midnight tails were written to the previous hour bucket after new-day reset; malformed 30-day totals became observed zeroes; keyboard-selected heatmap cells were not announced; and theme changes left Canvas colors stale. All four are fixed and regression-covered. Review also confirmed no static horizontal overflow at 380px and refuted suspected errors in complete-day averaging, today exclusion, observed-zero persistence, and legacy-hour handling.
- ✅ Pure `HistoryLogic.js` covers date keys, month/year/leap boundaries, latest duplicate records, complete-period summaries, previous-period deltas, strict missing-value semantics, and 7×24 aggregation. UI/persistence contracts cover tab ownership, selected-day behavior, both historical fold paths, incomplete upgrade-day handling, chart presence masks, average reference line, heatmap accessibility/theme repaint, translations, docs, and semver.
- ✅ Verification: screentime Node tests pass 22/22; every module QML file parses with Qt 6 `qmlformat`; `HistoryLogic.js` compiles with `qmlcachegen`; JSON/catalog/diff/security checks pass; source and packed artifact `iimod validate`/`check` pass; `suggest` reports no new capability/probe. The updated release stock fixture covers screentime's seven declared stock surfaces; release script contracts pass 13/13, release contracts pass 14/14, and the release dry-run passes without creating a tag.
- ✅ Live installation used the current worktree's `iimod` 1.2.0 binary as the sole mutation owner. The pre-generation live host was inspected, then migrated through the official `iimod reapply` path to durable host generation 2 with its immutable bundle, authoritative descriptor, and permanent legacy fence intact; all eight installed modules and the host verify intact.
- ✅ Live loading exposed two Quickshell 0.2.1 JavaScript compatibility gaps that Node and static formatting did not catch: object spread in `HistoryLogic.js` prevented the screentime IPC target from registering, and `Array.prototype.flat()` in `HourHeatmap.qml` failed at runtime. Both were replaced with parser/runtime-compatible forms and regression contracts now forbid those constructs on the affected runtime paths.
- ✅ Final live verification confirms `iimp ping`, `screentime toggleDetails`, the 380px Daily/Trends panel, hourly heatmap rendering, retained settings/history, package/store/live payload equality, and a clean post-reload screentime log. Final package `/tmp/screentime-1.3.0.iimod` SHA256 is `709f5a37618b480e682bd36f853a478fc9f23c3e338ff2374e92657d315a5189`; all earlier 1.3.0 checksums are superseded.
- ✅ Published screentime 1.3.0 through the documented release path. PR [#12](https://github.com/956zs/ii-modules/pull/12) passed CI and merged to `main` at `1323da80244e5905eb8f070f1d6235dde6b87ea4`; `tools/release/publish.sh module screentime --push` created and atomically pushed annotated tag `module/screentime/v1.3.0`.
- ✅ GitHub Actions release run `30421931446` built, verified, and published the non-draft/non-prerelease Release with exactly `screentime-1.3.0.iimod` and `SHA256SUMS`. The downloaded canonical package has SHA256 `d03ebabb5ec81f2a776e7a55fe733f9820b3f3f87aff4fd5a9f5e31ec621e39b`, passes its checksum file plus iimod 1.2.0 `validate`/`check`, and contains manifest `screentime` version `1.3.0`.
- ✅ Pages projection run `30422053361` completed successfully. Public `https://ii.n1cat.xyz/index.json` now advertises screentime `1.3.0`, the canonical GitHub Release asset URL, and the same `d03ebabb…e39b` SHA256.

## iimod 1.2.0 release

- ✅ PR [#13](https://github.com/956zs/ii-modules/pull/13) passed CI and merged to `main` at `17e6e15c8ad8a66528536a4b1acf4b8ea5f2bbb2`. The focused release branch contained the responsive Modules host UI, durable monotonic host generation, permanent legacy mutation fence, stable-inode v2 mutation lock, integration regressions, and synchronized README/AGENTS/project+portable skills.
- ✅ `tools/release/publish.sh cli --push` completed from clean synchronized `main`, creating annotated tag `iimod/v1.2.0` (tag object `a4451e164dcc4e58e646c5f40bdb729107d088f0`, dereferenced commit `17e6e15c8ad8a66528536a4b1acf4b8ea5f2bbb2`). Pre-publication verification passed 56 unit tests, 21 integration tests, 11 Modules UI contracts, 13 publish contracts, formatting, all-target clippy with warnings denied, release build, and artifact verification.
- ✅ GitHub Actions release run `30422873935` published the non-draft/non-prerelease Release at `https://github.com/956zs/ii-modules/releases/tag/iimod/v1.2.0` with exactly `iimod-linux-x86_64` and `SHA256SUMS`. Downloaded `SHA256SUMS` verification passes, and the binary reports `iimod 1.2.0` after restoring its executable bit.
- ✅ Canonical CLI SHA256 is `ca6e3cd5a6e3167a84f49c84ae385db15df1543d57646279520ac07a2dee3120`. Pages projection run `30422927743` completed successfully; `https://ii.n1cat.xyz/downloads/iimod/linux-x86_64`, its `.sha256` endpoint, and the GitHub Release binary all resolve to that exact digest, and the Pages/Release binaries are byte-identical.

## Markdown documentation cleanup

- ✅ Audited all 45 initially untracked files. Kept 43 module sources, tests, release fixtures, and project documents; removed the accidental `727.txt` Claude transcript and generated `pktz-live-smoke.cpython-314.pyc`. Added `__pycache__/` and `*.py[cod]` to `.gitignore`; no remaining untracked file needs classification.
- ✅ Rewrote all eight module READMEs into scan-friendly user-first sections. The screenshot-like `network_traffic` dependency/implementation block is now split into backend, requirements, permissions, settings, accounting, persistence, limitations, migration, and maintainer sections. Corrected stale or overbroad claims across Network Traffic, Screen Time, Battery Trend, Memory Center, Clock Customizer, Indicator Tools, Animation Tuner, and ActiveWindow Fix.
- ✅ Added a mandatory Markdown documentation template and evidence rules to root `AGENTS.md`, then synchronized the requirement into both project and portable `ii-module-author` skill copies. The paired skills are byte-identical.
- ✅ Fixed contract drift found during documentation review: removed Network Traffic's unused stock `Graph.qml` probe, narrowed VPN exclusion wording, and changed the pktz smoke contract so TCP RX is required while optional UDP RX is reported as coverage. Regenerated the eight-module site catalog.
- ✅ Verification: `git diff --check`; paired skill comparison; all rewritten manifest JSON; Python smoke-test compile; Network Traffic 39/39, Screen Time 22/22, Animation Tuner 22/22, Clock Customizer 7/7, Indicator Tools 7/7; all eight modules pass source `iimod validate` and `check`; release contracts 14/14; catalog generation/check and site tests 36/36. No live install, mutation, commit, tag, or push was performed.

## iimod 1.3.0 module i18n workflow

- ✅ Added deterministic `iimod i18n extract/check` for directory, package, and repository modes; strict dynamic source declarations; canonical catalog, placeholder, orphan, and cross-module conflict validation; and portable `zh_TW` payload validation. CLI version is 1.3.0; registry schema and host generation remain unchanged.
- ✅ Registry v2 translation keys now represent contributor references. Install, uninstall, upgrade, and reapply reconcile immutable store catalogs, preserve user-managed live values, fail closed on corrupt live/store data, and roll back uninstall mutations across host, projections, catalogs, live payloads, and store payloads.
- ✅ All eight first-party modules have exact canonical `zh_TW` and `zh_CN` catalogs; Animation Tuner declares its finite dynamic source sets. CI and module release source/package gates deny missing keys and orphans. Project and portable `ii-module-author` and `ii-module-i18n` skills are byte-identical.
- ✅ Fixed generated VitePress module edit links by carrying concrete README source paths in dynamic route params; localized, fallback, future English README, and ordinary docs cases are covered.
- ✅ Independent Codex review found two P1 scanner defects: unrelated enclosing groups inherited `.arg()` calls, and statement-position regex literals after control flow produced phantom sources. Both have red/green regressions; grouped inheritance is limited to fully translated ternaries, while control-flow regex and division contexts remain distinct.
- ✅ Final clean-branch evidence: Rust fmt and all-target clippy; 63 unit, 18 i18n CLI, and 33 integration tests; 97 module contracts; repository exact i18n check for all eight modules; all eight payload validations; 15 release and 13 publish contracts; site 47/47 tests, lint with four pre-existing Fast Refresh warnings, and production Vite/VitePress build; CLI 1.3.0 and Animation Tuner release dry-runs; diff, paired-skill, secret, and debug-marker checks. No live mutation or release tag was created.

## iimod review closure integration

- ✅ Rebased the remaining post-PR review closure onto `origin/main` after PR #15 merged. Excluded already-merged module/i18n/site commits and explicitly preserved newer `main` CI, installer, Cargo 1.3.0, grouped-expression scanner, and control-flow regex behavior.
- ✅ Network Traffic no longer assigns undeclared `pktzStarted`; `reapply` now restores durable host state and every journaled projection after post-preflight failures; same-value unmanaged user translations remain unowned; and scanner regex recognition includes whole-word non-member `typeof`, `void`, and `delete`.
- ✅ Release fixtures now cover Clock Popup, Battery Trend, Memory Center, and ActiveWindow stock surfaces. ActiveWindow documentation distinguishes read-only `check` reporting from state-changing `reapply` incompatibility handling.
- ✅ Clean integration verification on CLI 1.3.0: Rust fmt, 63 unit, 18 i18n CLI, 37 integration, and all-target clippy; 97 module contracts; site 47/47 plus TypeScript/Vite/VitePress production build; release contracts 15/15 and publish contracts 13/13; exact repository i18n and all eight module validate/check runs; four fixture-dependent official release dry-runs; catalog, paired skills, shell syntax, diff, secret, and conflict-marker checks. No live mutation, push, tag, or Release was performed.

## 2026-11-10 battery_trend 1.3.1 (branch `fix/battery-trend-quiet-sysfs`)

- ✅ `SysFile` sets `printErrors: false`. Each BatteryLogic instance (bar pill, every hover popup) preloads all energy_*/charge_*/power_now paths, so charge-only batteries (BAT1 on the owner's laptop) logged 4 "File does not exist" warnings per instance, 71x in 13 min of qslog. Misses are already handled by `onLoadFailed`/`readNum`.
- ✅ Checks: `iimod validate` + `check`, ConfigLoader drift 0, i18n zh_TW/zh_CN `--deny-orphans`. Live upgrade 1.3.0 → 1.3.1, `iimod verify` all intact, zero power_supply warnings after the reload, `battery_trend toggle` IPC opens and closes the panel.
- Not pushed or released (`tools/release/publish.sh module battery_trend` is pending owner approval).
