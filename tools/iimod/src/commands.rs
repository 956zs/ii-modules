//! iimod subcommands that have not yet been split into dedicated modules.

use std::path::{Path, PathBuf};

use anyhow::Result;

use crate::events;
use crate::exit::{self, bail};
use crate::hostpatch;
use crate::hoststate::{self, MutationMode};
use crate::lint;
use crate::manifest::{self, Manifest};
use crate::ops::{
    all_stock_targets, check_deps_conflicts, full_patch_set, load_payload, module_import_ids,
    module_projection, project_enabled, recompose_all, validate_payload, wipe_banner,
    write_index_projection,
};
use crate::patch::{self, PatchInstance};
use crate::paths;
use crate::pkg;
use crate::probe;
use crate::qs;
use crate::registry::{self, ModuleState};
use crate::store::{self, BackupSet};
use crate::translations;
use crate::trash;

// ---------------------------------------------------------------------------
// validate / check
// ---------------------------------------------------------------------------

pub fn cmd_validate(source: &Path, max_size: u64) -> Result<()> {
    let payload = load_payload(source, max_size)?;
    let (m, warnings) = validate_payload(&payload.dir)?;
    if !payload.from_package {
        println!("note: directory source — package integrity not checked (pack + install the .iimod to cover it)");
    }
    for w in &warnings {
        println!("warning: {w}");
    }
    println!(
        "✓ {} v{} — manifest, layout, and lint OK ({})",
        m.id,
        m.version,
        if m.is_tier_b() {
            "Tier B: patches stock files"
        } else {
            "Tier A: slot-only"
        }
    );
    Ok(())
}

pub fn cmd_check(source: &Path, max_size: u64) -> Result<()> {
    let payload = load_payload(source, max_size)?;
    let (m, _) = validate_payload(&payload.dir)?;
    let registry = registry::load()?;
    let host = hoststate::selected_or_candidate()?;
    check_deps_conflicts(&m, &registry)?;
    probe::require(&paths::ii_root(), &m.compat.probes)?;

    // Anchor dry-run for Tier B.
    let ii = paths::ii_root();
    for (i, p) in m.patches.iter().enumerate() {
        let target = ii.join(&p.file);
        let current = std::fs::read_to_string(&target).map_err(|_| {
            bail(
                exit::ANCHOR,
                format!("patches[{i}]: target {} unreadable", p.file),
            )
        })?;
        let mut set = full_patch_set(&host, &registry, &p.file, Some(&m.id));
        set.push(PatchInstance {
            owner: m.id.clone(),
            index: i as u32,
            version: m.version.clone(),
            op: p.op,
            anchor: p.anchor.clone(),
            content: p.content.clone(),
        });
        patch::recompose(&current, &set)?;
    }
    println!(
        "✓ {} v{} is compatible with this shell (probes, deps, anchors all pass)",
        m.id, m.version
    );
    Ok(())
}

// ---------------------------------------------------------------------------
// uninstall / enable / disable
// ---------------------------------------------------------------------------

pub fn cmd_uninstall(ids: &[String], cascade: bool) -> Result<()> {
    let mutation = hoststate::mutation_preflight(MutationMode::Normal)?;
    let mut registry = registry::load()?;
    reject_wiped_tree(&registry)?;
    let mut victims: Vec<String> = Vec::new();
    for id in ids {
        if registry.get(id).is_none() {
            return Err(bail(exit::USAGE, format!("module {id:?} is not installed")));
        }
        if !victims.contains(id) {
            victims.push(id.clone());
        }
    }
    for id in ids {
        let mut others = registry.dependent_closure(id);
        others.retain(|other| !victims.contains(other));
        if !others.is_empty() && !cascade {
            return Err(exit::still_needed(format!(
                "modules depend on {id:?}: {others:?}\nremove them first or pass --cascade"
            )));
        }
        victims.append(&mut others);
    }
    // Reverse topological: dependents before dependencies.
    let topo = registry.topological_order()?;
    victims.sort_by_key(|v| std::cmp::Reverse(topo.iter().position(|t| t == v)));
    let previous_registry = registry.clone();
    let previous_dicts = translations::load_registry_dicts(&previous_registry)?;
    let translation_locales: Vec<String> = previous_registry
        .modules
        .iter()
        .flat_map(|module| module.translation_keys.keys().cloned())
        .chain(
            previous_dicts
                .values()
                .flat_map(|dicts| dicts.keys().cloned()),
        )
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();
    translations::validate_live_locales(translation_locales.iter().cloned())?;
    let stock_targets = all_stock_targets(mutation.host(), &previous_registry, None);
    let backups = begin_uninstall_backup(&victims, &translation_locales, &stock_targets)?;
    println!("removing: {victims:?}");
    for victim in &victims {
        events::stage(victim, "remove");
    }
    let restorable: Vec<bool> = victims
        .iter()
        .map(|victim| {
            let module = previous_registry.get(victim).expect("present");
            trash::keep(module)
                .inspect_err(|error| eprintln!("note: {victim} cannot be restored later: {error}"))
                .is_ok()
        })
        .collect();
    trash::prune(victims.len());

    let result = (|| {
        for victim in &victims {
            registry.remove(victim).expect("present");
            let dir = paths::mod_root().join(victim);
            if dir.exists() {
                std::fs::remove_dir_all(&dir)?;
            }
            store::remove_from_store(victim)?;
        }
        let mut warnings = Vec::new();
        translations::reconcile(
            &previous_registry,
            &previous_dicts,
            &mut registry,
            &translations::RegistryDicts::new(),
            &mut warnings,
        )?;
        for warning in warnings {
            eprintln!("warning: {warning}");
        }
        hostpatch::ensure_host(mutation.host(), &|rel| registry.patches_for_file(rel))?;
        recompose_all(mutation.host(), &registry, &stock_targets)?;
        if paths::host_dir().exists() {
            hostpatch::write_module_imports(&module_import_ids(&registry))?;
        }
        mutation.activate_after_host_write()?;
        registry::save(&registry)?;
        write_index_projection(&registry)?;
        project_enabled(&registry)?;
        Ok(())
    })();
    if let Err(error) = result {
        eprintln!("uninstall failed — rolling back: {error}");
        rollback_uninstall(&backups, &victims, &translation_locales, &stock_targets);
        victims.iter().for_each(|victim| trash::discard(victim));
        return Err(error);
    }
    events::set_data(serde_json::json!({
        "removed": victims,
        "restorable": restorable.iter().all(|kept| *kept),
    }));

    store::prune_backups(10)?;
    let _ = qs::trigger_reload();
    println!("✓ uninstalled (undo: iimod restore {})", victims.join(" "));
    Ok(())
}

fn begin_uninstall_backup(
    victims: &[String],
    translation_locales: &[String],
    stock_targets: &[String],
) -> Result<BackupSet> {
    let backups = BackupSet::create()?;
    let ii = paths::ii_root();
    for rel in stock_targets {
        backups.add(&format!("stock/{rel}"), &ii.join(rel))?;
    }
    backups.add("registry.json", &paths::registry_path())?;
    backups.add("index.json", &paths::index_projection_path())?;
    backups.add(
        "config.json",
        &paths::shell_config_root().join("config.json"),
    )?;
    for locale in translation_locales {
        backups.add(
            &format!("translations/{locale}.json"),
            &paths::translations_dir().join(format!("{locale}.json")),
        )?;
    }
    for victim in victims {
        backups.add_tree(
            &format!("modules/{victim}"),
            &paths::mod_root().join(victim),
        )?;
        backups.add_tree(&format!("store/{victim}"), &paths::store_dir().join(victim))?;
    }
    backups.add_host()?;
    Ok(backups)
}

fn rollback_uninstall(
    backups: &BackupSet,
    victims: &[String],
    translation_locales: &[String],
    stock_targets: &[String],
) {
    let ii = paths::ii_root();
    for rel in stock_targets {
        let _ = backups.restore(&format!("stock/{rel}"), &ii.join(rel));
    }
    let _ = backups.restore("registry.json", &paths::registry_path());
    let _ = backups.restore("index.json", &paths::index_projection_path());
    let _ = backups.restore(
        "config.json",
        &paths::shell_config_root().join("config.json"),
    );
    for locale in translation_locales {
        let _ = backups.restore(
            &format!("translations/{locale}.json"),
            &paths::translations_dir().join(format!("{locale}.json")),
        );
    }
    for victim in victims {
        let _ = backups.restore_tree(
            &format!("modules/{victim}"),
            &paths::mod_root().join(victim),
        );
        let _ = backups.restore_tree(&format!("store/{victim}"), &paths::store_dir().join(victim));
    }
    backups.restore_host();
}

/// A module's bar page is a placement choice, not a lifecycle state: no
/// registry mutation, no host preflight. The shell applies it over IPC when
/// running; otherwise config.json is edited directly, preserving every other
/// key. `page` is 1-based on the command line (page 1 = main page).
pub fn cmd_page(id: &str, page: u32) -> Result<()> {
    require_bar_module(id, "a bar page")?;
    let index = page - 1;
    if qs::ping() && qs::set_page(id, index) {
        println!("{id}: bar page {page}");
        return Ok(());
    }
    let mut root = read_shell_config();
    let mut pages: serde_json::Map<String, serde_json::Value> = root["iimp"]["barPagesJson"]
        .as_str()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(text).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default();
    if index > 0 {
        pages.insert(id.to_string(), serde_json::json!(index));
    } else {
        pages.remove(id);
    }
    root["iimp"]["barPagesJson"] =
        serde_json::Value::String(serde_json::to_string(&serde_json::Value::Object(pages))?);
    write_shell_config(&root)?;
    println!("{id}: bar page {page} (config.json edited; shell not running)");
    Ok(())
}

/// A module's bar order is a placement choice like its page: IPC when the
/// shell runs, direct config.json edit otherwise. `position` is 1-based among
/// the enabled bar modules (1 = rightmost in the horizontal bar, topmost in
/// the vertical bar); the module must currently be enabled in the bar.
pub fn cmd_order(id: &str, position: u32) -> Result<()> {
    if !matches!(require_bar_module(id, "a bar order")?, ModuleState::Enabled) {
        return Err(bail(
            exit::STATE,
            format!("module {id:?} is not enabled in the bar; enable it before ordering"),
        ));
    }
    if qs::ping() && qs::set_order(id, position) {
        println!("{id}: bar position {position}");
        return Ok(());
    }
    let mut root = read_shell_config();
    let enabled: Vec<String> = root["iimp"]["enabledBar"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect();
    if !enabled.iter().any(|e| e == id) {
        return Err(bail(
            exit::STATE,
            format!("module {id:?} is not enabled in the bar; enable it before ordering"),
        ));
    }
    let stored: Vec<String> = root["iimp"]["barOrderJson"]
        .as_str()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(text).ok())
        .and_then(|value| value.as_array().cloned())
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect();
    let order = reorder_bar(&stored, &enabled, id, position);
    root["iimp"]["barOrderJson"] = serde_json::Value::String(serde_json::to_string(&order)?);
    write_shell_config(&root)?;
    println!("{id}: bar position {position} (config.json edited; shell not running)");
    Ok(())
}

/// Pure counterpart of ModuleHost.setOrder: enabled ids in display order
/// (stored first, then unlisted in `enabled` order) with `id` moved to the
/// 1-based `position` (clamped), followed by stored ids no longer enabled.
pub(crate) fn reorder_bar(
    stored: &[String],
    enabled: &[String],
    id: &str,
    position: u32,
) -> Vec<String> {
    let mut current: Vec<String> = Vec::new();
    for entry in stored
        .iter()
        .filter(|s| enabled.contains(s))
        .chain(enabled.iter().filter(|e| !stored.contains(e)))
    {
        if entry != id && !current.contains(entry) {
            current.push(entry.clone());
        }
    }
    let at = (position.max(1) as usize - 1).min(current.len());
    current.insert(at, id.to_string());
    for entry in stored.iter().filter(|s| !enabled.contains(s)) {
        if !current.contains(entry) {
            current.push(entry.clone());
        }
    }
    current
}

/// Registry state of an installed bar module; usage error otherwise.
fn require_bar_module(id: &str, what: &str) -> Result<ModuleState> {
    let registry = registry::load()?;
    let Some(module) = registry.get(id) else {
        return Err(bail(exit::USAGE, format!("module {id:?} is not installed")));
    };
    if !module.manifest.slots.contains(&crate::manifest::Slot::Bar) {
        return Err(bail(
            exit::USAGE,
            format!("module {id:?} has no bar slot; only bar modules have {what}"),
        ));
    }
    Ok(module.state)
}

fn read_shell_config() -> serde_json::Value {
    let config_path = paths::shell_config_root().join("config.json");
    let mut root: serde_json::Value = std::fs::read(&config_path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if !root["iimp"].is_object() {
        root["iimp"] = serde_json::json!({});
    }
    root
}

fn write_shell_config(root: &serde_json::Value) -> Result<()> {
    let config_path = paths::shell_config_root().join("config.json");
    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = config_path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(root)? + "\n")?;
    std::fs::rename(&tmp, &config_path)?;
    Ok(())
}

pub fn cmd_set_state(id: &str, enable: bool) -> Result<()> {
    let mutation = hoststate::mutation_preflight(MutationMode::Normal)?;
    let mut registry = registry::load()?;
    reject_wiped_tree(&registry)?;
    let Some(module) = registry.get(id) else {
        return Err(bail(exit::USAGE, format!("module {id:?} is not installed")));
    };
    if matches!(module.state, ModuleState::Incompatible) {
        return Err(bail(
            exit::STATE,
            format!("{id:?} is marked incompatible (reapply reported failing probes)"),
        ));
    }

    events::stage(id, if enable { "enable" } else { "disable" });
    let mut to_flip = vec![id.to_string()];
    if enable {
        // Auto-enable installed dependency closure.
        let mut frontier = vec![id.to_string()];
        while let Some(current) = frontier.pop() {
            let deps: Vec<String> = registry
                .get(&current)
                .map(|m| {
                    m.manifest
                        .requires
                        .modules
                        .iter()
                        .map(|d| d.id.clone())
                        .collect()
                })
                .unwrap_or_default();
            for dep in deps {
                if registry.get(&dep).is_none() {
                    return Err(bail(
                        exit::DEPENDENCY,
                        format!("dependency {dep:?} is not installed (wiped? run reapply)"),
                    ));
                }
                if !to_flip.contains(&dep) {
                    to_flip.push(dep.clone());
                    frontier.push(dep);
                }
            }
        }
    } else {
        to_flip.extend(registry.dependent_closure(id));
    }
    for target in &to_flip {
        if let Some(m) = registry.get_mut(target) {
            if !matches!(
                m.state,
                ModuleState::Incompatible | ModuleState::BlockedByDep
            ) {
                m.state = if enable {
                    ModuleState::Enabled
                } else {
                    ModuleState::Disabled
                };
            }
        }
    }
    // Tier B state changes move patches in or out of the composition; Tier A
    // flips are config-list-only and reload live without this. Recompose
    // BEFORE persisting the registry: recomposition is the step that can fail
    // (anchors, permissions), and failing after the save would strand a
    // "disabled but still patched" inconsistency. recompose_all dry-runs
    // every target before writing any, so a failure here leaves the stock
    // tree untouched too.
    let tier_b_flip = to_flip
        .iter()
        .any(|t| registry.get(t).is_some_and(|m| m.manifest.is_tier_b()));
    if tier_b_flip {
        let targets = all_stock_targets(mutation.host(), &registry, None);
        recompose_all(mutation.host(), &registry, &targets)?;
    }
    hostpatch::ensure_host(mutation.host(), &|rel| registry.patches_for_file(rel))?;
    hostpatch::write_module_imports(&module_import_ids(&registry))?;
    mutation.activate_after_host_write()?;
    registry::save(&registry)?;
    write_index_projection(&registry)?;
    project_enabled(&registry)?;
    if tier_b_flip {
        let _ = crate::qs::trigger_reload();
    }
    println!(
        "✓ {} {:?}",
        if enable { "enabled" } else { "disabled" },
        to_flip
    );
    Ok(())
}

fn reject_wiped_tree(registry: &crate::registry::Registry) -> Result<()> {
    if !wipe_banner(registry) {
        return Ok(());
    }
    Err(bail(
        exit::STATE,
        "shell tree is wiped; run `iimod reapply` before mutating modules",
    ))
}

// ---------------------------------------------------------------------------
// list / info
// ---------------------------------------------------------------------------

pub fn cmd_list() -> Result<()> {
    let registry = registry::load()?;
    events::set_data(serde_json::json!({
        "modules": registry.modules.iter().map(module_projection).collect::<Vec<_>>(),
    }));
    wipe_banner(&registry);
    if registry.modules.is_empty() {
        println!("no modules installed");
        return Ok(());
    }
    for m in &registry.modules {
        println!(
            "{:<24} v{:<10} {:?}  slots={:?}{}",
            m.manifest.id,
            m.manifest.version,
            m.state,
            m.manifest.slots,
            if m.manifest.is_tier_b() {
                "  [Tier B]"
            } else {
                ""
            }
        );
    }
    Ok(())
}

pub fn cmd_info(id: &str) -> Result<()> {
    let registry = registry::load()?;
    let Some(m) = registry.get(id) else {
        return Err(bail(exit::USAGE, format!("module {id:?} is not installed")));
    };
    events::set_data(serde_json::to_value(m)?);
    println!("{}", serde_json::to_string_pretty(&m)?);
    Ok(())
}

// ---------------------------------------------------------------------------
// pack / init
// ---------------------------------------------------------------------------

pub fn cmd_pack(
    payload: &Path,
    out: Option<PathBuf>,
    origin: Option<&str>,
    no_origin: bool,
) -> Result<()> {
    if origin.is_none() && !no_origin {
        return Err(bail(
            exit::USAGE,
            "packages must carry their update origin: pass --origin <update-index-url> so installers get `iimod update` for free, or --no-origin to explicitly opt out for local/dev packaging",
        ));
    }
    let (m, warnings) = validate_payload(payload)?;
    for w in warnings {
        eprintln!("warning: {w}");
    }
    let out = out.unwrap_or_else(|| PathBuf::from(format!("{}-{}.iimod", m.id, m.version)));
    pkg::pack(payload, &m.id, &out, origin)?;
    println!(
        "✓ packed {} v{} → {}{}",
        m.id,
        m.version,
        out.display(),
        origin
            .map(|o| format!("  (origin: {o})"))
            .unwrap_or_default()
    );
    Ok(())
}

pub fn cmd_init(id: &str, dir: &Path) -> Result<()> {
    if !manifest::is_valid_id(id) || manifest::RESERVED_IDS.contains(&id) {
        return Err(bail(exit::USAGE, format!("invalid module id {id:?}")));
    }
    let payload = dir.join(id);
    if payload.exists() {
        return Err(bail(
            exit::USAGE,
            format!("{} already exists", payload.display()),
        ));
    }
    std::fs::create_dir_all(payload.join("translations"))?;
    let manifest = serde_json::json!({
        "protocolVersion": 1,
        "id": id,
        "name": {"en_US": id},
        "description": {"en_US": "TODO: describe this module."},
        "version": "0.1.0",
        "authors": ["TODO"],
        "license": "MIT",
        "slots": ["bar"],
        "compat": {
            "probes": [
                {"type": "file-exists", "path": "modules/ii/bar/BarGroup.qml", "reason": "bar container widget"}
            ]
        },
        "capabilities": []
    });
    std::fs::write(
        payload.join("module.json"),
        serde_json::to_string_pretty(&manifest)? + "\n",
    )?;
    std::fs::write(
        payload.join("bar.qml"),
        format!(
            "import QtQuick\nimport QtQuick.Layouts\nimport qs.modules.common\nimport qs.modules.common.widgets\n// import qs.mod.{id}   // ← uncomment when you add sibling .qml components\n\n"
        ) + concat!(
            "// Bar slot entry: MUST root a visual Item.\n",
            "MouseArea {\n",
            "    id: root\n",
            "    implicitWidth: label.implicitWidth + 10 * 2\n",
            "    implicitHeight: Appearance.sizes.barHeight\n",
            "    hoverEnabled: !Config.options.bar.tooltips.clickToShow\n\n",
            "    StyledText {\n",
            "        id: label\n",
            "        anchors.centerIn: parent\n",
            "        color: Appearance.colors.colOnLayer1\n",
            "        text: \"hello\"\n",
            "    }\n",
            "}\n",
        ),
    )?;
    std::fs::write(
        payload.join("ConfigLoader.qml"),
        include_str!("../../../lib/ConfigLoader.template.qml").replace("{{id}}", id),
    )?;
    std::fs::write(payload.join("translations/zh_TW.json"), "{}\n")?;
    std::fs::write(
        payload.join("README.md"),
        format!("# {id}\n\nAn IIMP module. Develop with:\n\n```\niimod validate {id}/\niimod check {id}/\niimod install {id}/\n```\n"),
    )?;
    println!("✓ scaffolded {}", payload.display());
    Ok(())
}

// ---------------------------------------------------------------------------
// suggest
// ---------------------------------------------------------------------------

pub fn cmd_suggest(source: &Path, max_size: u64) -> Result<()> {
    let payload = load_payload(source, max_size)?;
    let suggestions = lint::suggest(&payload.dir, &paths::ii_root())?;

    // Compare against the manifest when present (may be a work in progress).
    let manifest: Option<Manifest> = std::fs::read(payload.dir.join("module.json"))
        .ok()
        .and_then(|b| manifest::parse(&b).ok());

    println!("── suggested compat.probes ──");
    if suggestions.probes.is_empty() {
        println!("  (none — only guaranteed-baseline APIs detected)");
    }
    for (path, reason) in &suggestions.probes {
        let already = manifest
            .as_ref()
            .is_some_and(|m| m.compat.probes.iter().any(|p| p.path == *path));
        println!(
            "  {} {{\"type\": \"file-exists\", \"path\": \"{path}\", \"reason\": \"{reason}\"}}",
            if already { "✓(declared)" } else { "+" }
        );
    }

    println!("── suggested capabilities ──");
    if suggestions.capabilities.is_empty() {
        println!("  []");
    }
    for cap in &suggestions.capabilities {
        let already = manifest
            .as_ref()
            .is_some_and(|m| m.capabilities.contains(cap));
        println!("  {} {:?}", if already { "✓(declared)" } else { "+" }, cap);
    }

    for note in &suggestions.notes {
        println!("note: {note}");
    }
    println!("\nsuggestions are heuristics — review before pasting into module.json");
    Ok(())
}

#[cfg(test)]
mod reorder_bar_tests {
    use super::reorder_bar;

    fn v(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn moves_within_enabled_ids_and_keeps_unlisted_after_listed() {
        let enabled = v(&["a", "b", "c", "d"]);
        assert_eq!(reorder_bar(&[], &enabled, "c", 1), v(&["c", "a", "b", "d"]));
        assert_eq!(
            reorder_bar(&v(&["d"]), &enabled, "b", 2),
            v(&["d", "b", "a", "c"])
        );
    }

    #[test]
    fn clamps_position_and_tolerates_duplicates() {
        let enabled = v(&["a", "b"]);
        assert_eq!(reorder_bar(&[], &enabled, "a", 99), v(&["b", "a"]));
        assert_eq!(reorder_bar(&[], &enabled, "b", 0), v(&["b", "a"]));
        assert_eq!(
            reorder_bar(&v(&["b", "b"]), &enabled, "a", 1),
            v(&["a", "b"])
        );
    }

    #[test]
    fn disabled_listed_ids_trail_and_stale_ids_survive() {
        let enabled = v(&["a", "c"]);
        let stored = v(&["gone", "c", "a"]);
        assert_eq!(
            reorder_bar(&stored, &enabled, "a", 1),
            v(&["a", "c", "gone"])
        );
        assert_eq!(reorder_bar(&[], &[], "a", 1), v(&["a"]));
    }
}
