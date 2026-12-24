# AGENTS.md

## Start Here

- Read `README.md` and the target module's `README.md` before editing.
- Use `.claude/skills/ii-module-author/SKILL.md` for module development and
  `.claude/skills/ii-module-i18n/SKILL.md` for translation-only work. Use
  `.claude/skills/ii-module-manage/SKILL.md` for live module operations.
- Keep `.claude/skills/<name>/SKILL.md` and `skills/<name>/SKILL.md` identical.
  Update both whenever workflow or product rules change.
- Record cross-session progress in `plans/SESSION.md` and unresolved issues in
  `plans/ISSUES.md`.

## Workspace Hygiene

Agents must leave the repository in an explicit state after any task that
creates, edits, publishes, installs, or verifies files.

- Start and finish with `git status --short --branch` in the active worktree.
  Do not leave new untracked files, generated artifacts, or modified files
  unmentioned.
- Classify every changed path before handoff as intended task work,
  generated/temporary output, pre-existing user work, or blocked follow-up.
  Remove generated/temporary files before completion unless the user asked to
  keep them.
- Completed source changes must be committed to a task branch. If the user asked
  to publish or release, push the branch and complete the repository's normal PR
  or release flow. Do not silently stop after editing files.
- Never commit or push unrelated, pre-existing, or user-owned changes just to
  make the worktree look clean. If such paths remain, report them by path and
  reason in the final response; record cross-session leftovers in
  `plans/SESSION.md` or `plans/ISSUES.md`.
- When using a clean temporary worktree for release, reconcile the original
  development worktree afterward. If released changes already exist on
  `origin/main`, update or switch the original worktree only when it can be done
  without discarding local work; otherwise report the exact blocking paths.

## Vendored Infrastructure

Shared module infrastructure is vendored, never imported across modules.
Golden masters live in `lib/`; fix a bug there first, then propagate it to the
module copies. `lib/README.md` describes both, and CI checks them:

- `ConfigLoader.template.qml`: `node tools/lib-sync/check-configloader.mjs`
  enforces skeleton invariants on every first-party `ConfigLoader.qml`; declare
  intentional deviations with a reason in `tools/lib-sync/allowlist.json`.
- `SettingsKit.qml`: every settings page is built from it, and every copy is
  identical. `node tools/lib-sync/check-settingskit.mjs --write` updates them.

`iimod init` scaffolds new modules from the ConfigLoader master. Read
`docs/module-dev-gotchas.md` before writing or live-testing any module.

## Store Page

Settings > Modules is host UI: `tools/iimod/assets/ModulesConfig.qml` and
`tools/iimod/assets/store/`. It is embedded in `iimod` and versioned by
`HOST_GENERATION`, not by any module.

- A new file in `assets/store/` must be added to `store_assets!` in
  `src/hoststate.rs`. A released generation is immutable: bump
  `HOST_GENERATION` for the first change after a release.
- The page only calls `iimod --json --wait`; put rules in the CLI, not in QML.
- Wording lives in `store/strings.js` for `zh_TW` and `zh_CN`. Run
  `node --test tools/iimod/tests/*.test.mjs` after changing the page.
- Look at every change with `tools/store-ui/store-ui.sh`: the real Settings
  window in its own home, D-Bus, and compositor. Never test on the live shell.
- Catalog wording, category, icon, and pictures come from
  `site/src/content/store.json`; facts come from released packages.

## Module Internationalization

The runtime contract remains `Translation.tr("English source")` plus optional
payload dictionaries at `translations/<locale>.json`. Missing entries display
the English source key. A payload-root `i18n.sources.json` is development
metadata for finite nonliteral source sets; it is not a `module.json` field and
does not change the protocol or runtime lookup.

The feature owner owns QML/JS, source wording, dynamic-source provenance,
`module.json`, versions, documentation, and tests. After source strings freeze,
handoff translation work to an independent `ii-module-i18n` subagent. That
subagent reads the target module's documentation and source, but may write only
the target module's `translations/*.json` and `i18n.sources.json`. It must return
ambiguous English wording or an unprovable dynamic source set to the feature
owner instead of altering feature files or weakening checks.

Portable modules require a complete, canonical `zh_TW` catalog. This repository
additionally requires exact `zh_CN` catalogs and denies orphans in both locales
for first-party modules. Run target-scoped checks before handoff completion:

```bash
iimod i18n extract modules/<id>
iimod i18n check modules/<id> \
  --locale zh_TW --locale zh_CN --deny-orphans
```

`extract` scans payload QML/JS and `module.json` patch content. Nonliteral calls
must have exactly one matching declaration in `i18n.sources.json`; stale,
duplicate, unmatched, or ambiguous declarations fail. Catalogs use exact English
keys, Unicode-codepoint ordering, two-space JSON, and one final newline. `%1`
through `%99` placeholders must be contiguous and preserve their multiset in the
translation; every source call must have the matching immediate `.arg()` count,
and `%n` is unsupported. Missing, malformed, placeholder-marker, conflicting, or
orphan entries are errors under this repository's exact check. Identical values
and same-value sharing warn or pass as reported; different values for the same
locale/source across modules fail repository checks.

## Markdown Documentation

Apply these rules whenever an agent creates or edits Markdown in this repository.
For module documentation, read the current `module.json`, relevant entry QML, and
existing README before writing; documentation must describe the checked-in
behavior rather than plans or remembered behavior.

### Module README Template

Use this order and omit only sections that genuinely do not apply:

1. `# <module id or product name> - <short purpose>`
2. A two- or three-sentence summary that states the tier, primary value, and
   important scope boundary
3. A warning or important callout for experimental status, privileges, or
   destructive/migration concerns
4. `## Features` or `## Interaction`
5. `## Requirements` for system dependencies, capabilities, and ordered
   fallback behavior
6. `## Installation` with commands runnable from the repository root
7. `## Configuration` with the settings path and a key/default/description table
8. `## Data and behavior` for persistence, accounting, privacy, or lifecycle
   semantics
9. `## Limitations` with explicit unsupported or best-effort behavior
10. `## Implementation notes` for maintainers, followed by `## Development` when
    module-specific verification commands are useful

### Style and Quality

- Put user-facing usage before maintainer internals. Keep one concept per
  paragraph and prefer paragraphs of no more than three sentences.
- Replace dense prose containing three or more independent facts with a table,
  bullets, or focused subsections. Use tables for operations, settings,
  dependencies/backends, and compatibility matrices.
- Keep requirements, current behavior, limitations, migration notes, and
  implementation details separate. Do not mix release history into the current
  behavior description; use a dedicated migration note only when users must act.
- State fallback order and degraded behavior explicitly. Never hide security,
  privilege, data-loss, coverage, or compatibility limits in an implementation
  paragraph.
- Use sentence-case headings, fenced code blocks with a language tag, backticks
  for paths/commands/keys, and repository-relative links. Do not use manual line
  breaks, decorative separators, or a hand-written table of contents for a short
  README.
- Wrap prose at roughly 80-100 columns when practical, keep table cells concise,
  and use the repository's established language for that document.
- Verify every command, path, default, dependency, capability, tier, and version
  claim against source. Run `git diff --check` and the available Markdown/link
  checks before completion.

## Release

Use the single release entry point. It derives the tag from `module.json` or
`tools/iimod/Cargo.toml`, builds, and verifies before any publication:

```bash
tools/release/publish.sh module <id>        # local dry-run
tools/release/publish.sh cli                # local dry-run
tools/release/publish.sh module <id> --push # clean synchronized main only
tools/release/publish.sh cli --push         # clean synchronized main only
```

Do not manually create release tags when this helper is available. Never combine
`--allow-dirty` with `--push`. GitHub Actions is the only publisher of GitHub
Releases and canonical-origin module packages.

## Multi-Agent Live Operations

Assign exactly one agent as the live mutation owner. Only that agent may run
`install`, `uninstall`, `enable`, `disable`, `repair`, `reapply`, or `update`.
Other agents may run read-only checks, builds, package validation, and log
inspection.

`iimod` 1.2.0+ stores an immutable, monotonic host generation outside the shell
wipe zone. Its first mutating command also installs a permanent legacy lock
fence, so older binaries fail before they can rewrite host assets. If a PATH
binary reports `another iimod is running (pid 1)`, upgrade to the current
`iimod`; do not delete `~/.local/share/iimp/lock` or bypass the fence.

Mutators share `mutation.lock.v2`. They fail at once when it is held, or queue
for up to 30 minutes with `--wait`, which the Modules page uses. Waiting orders
transactions, not intentions, so the single live mutation owner rule stays.

From 1.6.2 on, mutators also refuse while the PC is locked: the shell draws the
lock screen, reloads as soon as one of its files changes, and loses the lock
screen when it does. Run `hyprctl locked` yourself before you reload or restart
the live shell in any other way.

Host generation 7 (`iimod` 1.6.0) added the store's own files to the bundle;
generation 8 (1.6.1) only changes the page.
`iimod` 1.2.0 through 1.5.1 cannot read it and refuse every mutation with
`host bundle manifest corrupt`: upgrade that binary, never edit the bundle. A
same-generation content collision or corrupt generation bundle must fail closed.
