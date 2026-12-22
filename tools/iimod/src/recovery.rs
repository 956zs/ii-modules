//! Recovery commands: repair installed files and reapply after shell updates.

use std::path::Path;

use anyhow::Result;

use crate::events;
use crate::exit::{self, bail};
use crate::hostpatch;
use crate::hoststate::{self, HostBundle, MutationMode};
use crate::ops::{
    all_stock_targets, full_patch_set, module_import_ids, project_enabled, recompose_all,
    write_index_projection,
};
use crate::patch;
use crate::paths;
use crate::probe;
use crate::qs;
use crate::registry::{self, InstalledModule, ModuleState, Registry};
use crate::store::{self, BackupSet};
use crate::translations;

/// Module id → why it stays off.
pub(crate) type ReapplyIssues = Vec<(String, String)>;

struct ReapplyIssue {
    id: String,
    reason: String,
    state: ModuleState,
}

pub fn cmd_repair(id: Option<&str>) -> Result<()> {
    let mutation = hoststate::mutation_preflight(MutationMode::Normal)?;
    let registry = registry::load()?;
    restore_one_module(id, &registry)?;
    hostpatch::ensure_host(mutation.host(), &|rel| registry.patches_for_file(rel))?;
    hostpatch::write_module_imports(&module_import_ids(&registry))?;
    let targets = all_stock_targets(mutation.host(), &registry, None);
    recompose_all(mutation.host(), &registry, &targets)?;
    mutation.activate_after_host_write()?;
    write_index_projection(&registry)?;
    let _ = qs::trigger_reload();
    println!("✓ repaired");
    Ok(())
}

pub fn cmd_reapply() -> Result<()> {
    let issues = reapply()?;
    events::set_data(serde_json::json!({
        "issues": issues.iter()
            .map(|(id, reason)| serde_json::json!({ "id": id, "reason": reason }))
            .collect::<Vec<_>>(),
    }));
    Ok(())
}

/// The modules that could not come back are in the answer; they are no error.
pub(crate) fn reapply() -> Result<ReapplyIssues> {
    // Locked before the copy: rolling back must not undo what someone else
    // did while this one was waiting.
    let lock = hoststate::lock_for_mutation()?;
    let backups = BackupSet::create()?;
    backups.add_tree("host-state", &paths::host_state_dir())?;
    let mutation = match hoststate::choose_host(MutationMode::Reapply) {
        Ok(choice) => choice.under(lock),
        Err(error) => {
            rollback_reapply_host_state(&backups);
            return Err(error);
        }
    };
    let mut registry = match registry::load() {
        Ok(registry) => registry,
        Err(error) => {
            rollback_reapply_host_state(&backups);
            return Err(error);
        }
    };
    let previous_registry = registry.clone();
    let previous_dicts = match translations::load_registry_dicts(&previous_registry) {
        Ok(dicts) => dicts,
        Err(error) => {
            rollback_reapply_host_state(&backups);
            return Err(error);
        }
    };
    if let Err(error) = translations::validate_live_locales(
        previous_registry
            .modules
            .iter()
            .flat_map(|module| module.translation_keys.keys().cloned())
            .chain(
                previous_dicts
                    .values()
                    .flat_map(|dicts| dicts.keys().cloned()),
            ),
    ) {
        rollback_reapply_host_state(&backups);
        return Err(error);
    }

    let ii = paths::ii_root();
    let order = match registry.topological_order() {
        Ok(order) => order,
        Err(error) => {
            rollback_reapply_host_state(&backups);
            return Err(error);
        }
    };
    let stock_targets = all_stock_targets(mutation.host(), &registry, None);
    let module_ids: Vec<String> = registry
        .modules
        .iter()
        .map(|module| module.manifest.id.clone())
        .collect();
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
    if let Err(error) =
        begin_reapply_journal(&backups, &module_ids, &translation_locales, &stock_targets)
    {
        rollback_reapply_host_state(&backups);
        let _ = std::fs::remove_file(paths::journal_path());
        return Err(error);
    }
    let result = (|| {
        if registry.modules.is_empty() {
            reapply_empty_registry(&registry, &mutation, &stock_targets)?;
            return Ok(Vec::new());
        }
        events::stage("", "reapply");
        let mut issues = probe_modules(&mut registry, &order, &ii);
        refresh_pristine_snapshots(&stock_targets, &ii)?;
        restore_surviving_payloads(&mut registry, &order, &mut issues)?;
        recompose_surviving_patches(mutation.host(), &mut registry, &mut issues)?;
        recompose_all(mutation.host(), &registry, &stock_targets)?;
        remerge_translations(&previous_registry, &previous_dicts, &mut registry)?;
        commit_reapply(&mut registry, &mutation)?;
        Ok(issues)
    })();
    let issues = match result {
        Ok(issues) => issues,
        Err(error) => {
            eprintln!("reapply failed — rolling back: {error}");
            rollback_reapply(&backups, &module_ids, &translation_locales, &stock_targets);
            return Err(error);
        }
    };
    let _ = std::fs::remove_file(paths::journal_path());
    store::prune_backups(10)?;
    if !registry.modules.is_empty() {
        print_reapply_result(&issues);
    }
    Ok(issues)
}

fn begin_reapply_journal(
    backups: &BackupSet,
    module_ids: &[String],
    translation_locales: &[String],
    stock_targets: &[String],
) -> Result<()> {
    let ii = paths::ii_root();
    for rel in stock_targets {
        backups.add(&format!("stock/{rel}"), &ii.join(rel))?;
        backups.add(&format!("pristine/{rel}"), &paths::pristine_dir().join(rel))?;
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
    for id in module_ids {
        backups.add_tree(&format!("modules/{id}"), &paths::mod_root().join(id))?;
        backups.add_tree(&format!("store/{id}"), &paths::store_dir().join(id))?;
    }
    backups.add_host()?;
    std::fs::write(
        paths::journal_path(),
        serde_json::to_string_pretty(&serde_json::json!({
            "op": "reapply",
            "backups": &backups.dir,
            "stockTargets": stock_targets,
            "moduleIds": module_ids,
            "translationLocales": translation_locales,
        }))? + "\n",
    )?;
    Ok(())
}

fn rollback_reapply_host_state(backups: &BackupSet) {
    let _ = backups.restore_tree("host-state", &paths::host_state_dir());
}

fn rollback_reapply(
    backups: &BackupSet,
    module_ids: &[String],
    translation_locales: &[String],
    stock_targets: &[String],
) {
    let ii = paths::ii_root();
    for rel in stock_targets {
        let _ = backups.restore(&format!("stock/{rel}"), &ii.join(rel));
        let _ = backups.restore(&format!("pristine/{rel}"), &paths::pristine_dir().join(rel));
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
    for id in module_ids {
        let _ = backups.restore_tree(&format!("modules/{id}"), &paths::mod_root().join(id));
        let _ = backups.restore_tree(&format!("store/{id}"), &paths::store_dir().join(id));
    }
    backups.restore_host();
    let _ = backups.restore_tree("host-state", &paths::host_state_dir());
    let _ = std::fs::remove_file(paths::journal_path());
}

fn restore_one_module(id: Option<&str>, registry: &Registry) -> Result<()> {
    let Some(id) = id else {
        return Ok(());
    };
    let Some(module) = registry.get(id) else {
        return Err(bail(exit::USAGE, format!("module {id:?} is not installed")));
    };
    let src = store::store_path(id, &module.manifest.version);
    let dest = paths::mod_root().join(id);
    if dest.exists() {
        std::fs::remove_dir_all(&dest)?;
    }
    store::copy_tree(&src, &dest)?;
    Ok(())
}

fn reapply_empty_registry(
    registry: &Registry,
    mutation: &hoststate::MutationContext,
    stock_targets: &[String],
) -> Result<()> {
    println!("no modules installed; ensuring host only if previously present");
    if registry.host_version.is_some() || paths::host_dir().exists() {
        hostpatch::ensure_host(mutation.host(), &|_| Vec::new())?;
        recompose_all(mutation.host(), registry, stock_targets)?;
        mutation.activate_after_host_write()?;
    }
    Ok(())
}

fn probe_modules(registry: &mut Registry, order: &[String], ii: &Path) -> ReapplyIssues {
    let mut issues = Vec::new();
    for id in order {
        let module = registry.get(id).unwrap();
        let failures = probe::evaluate(ii, &module.manifest.compat.probes);
        if !failures.is_empty() {
            record_issue(
                registry,
                &mut issues,
                ReapplyIssue::incompatible(id, probe_reason(&failures)),
            );
            continue;
        }
        if dependency_already_failed(module, &issues) {
            record_issue(
                registry,
                &mut issues,
                ReapplyIssue::blocked(id, "blocked by incompatible dependency"),
            );
            continue;
        }
        reset_recovered_module(registry, id);
    }
    issues
}

fn dependency_already_failed(
    module: &crate::registry::InstalledModule,
    issues: &ReapplyIssues,
) -> bool {
    module
        .manifest
        .requires
        .modules
        .iter()
        .any(|d| issues.iter().any(|(bad, _)| bad == &d.id))
}

impl ReapplyIssue {
    fn incompatible(id: &str, reason: String) -> Self {
        Self {
            id: id.to_string(),
            reason,
            state: ModuleState::Incompatible,
        }
    }

    fn blocked(id: &str, reason: &str) -> Self {
        Self {
            id: id.to_string(),
            reason: reason.to_string(),
            state: ModuleState::BlockedByDep,
        }
    }
}

fn record_issue(registry: &mut Registry, issues: &mut ReapplyIssues, issue: ReapplyIssue) {
    registry.get_mut(&issue.id).unwrap().state = issue.state;
    issues.push((issue.id, issue.reason));
}

fn probe_reason(failures: &[probe::ProbeFailure]) -> String {
    failures
        .iter()
        .map(|f| format!("{} ({})", f.probe.path, f.probe.reason))
        .collect::<Vec<_>>()
        .join("; ")
}

fn reset_recovered_module(registry: &mut Registry, id: &str) {
    if matches!(
        registry.get(id).unwrap().state,
        ModuleState::Incompatible | ModuleState::BlockedByDep
    ) {
        // Previously incompatible, now probing clean: user opts back in explicitly.
        registry.get_mut(id).unwrap().state = ModuleState::Disabled;
    }
}

fn refresh_pristine_snapshots(targets: &[String], ii: &Path) -> Result<()> {
    for rel in targets {
        let target = ii.join(rel);
        if target.exists() {
            let current = std::fs::read_to_string(&target)?;
            if let Ok((stripped, _)) = patch::strip(&current) {
                store::refresh_pristine_snapshot(rel, &stripped)?;
            }
        }
    }
    Ok(())
}

fn restore_surviving_payloads(
    registry: &mut Registry,
    order: &[String],
    issues: &mut ReapplyIssues,
) -> Result<()> {
    for id in order {
        let module = registry.get(id).unwrap();
        if is_incompatible(module.state) {
            continue;
        }
        let src = store::store_path(id, &module.manifest.version);
        if !src.exists() {
            record_issue(
                registry,
                issues,
                ReapplyIssue::incompatible(id, "store payload missing".into()),
            );
            continue;
        }
        replace_module_dir(id, &src)?;
    }
    Ok(())
}

/// Whether a reapply would bring back a module that an earlier one left out:
/// an update of it, or of the module it waits for, can have made it fit.
pub(crate) fn would_bring_back(host: &HostBundle, registry: &Registry) -> bool {
    let mut still_out: Vec<&str> = Vec::new();
    for id in registry.topological_order().unwrap_or_default() {
        let Some(module) = registry.get(&id).filter(|m| is_incompatible(m.state)) else {
            continue;
        };
        let mut needs = module.manifest.requires.modules.iter();
        if !needs.any(|need| still_out.contains(&need.id.as_str())) && fits(host, registry, module)
        {
            return true;
        }
        still_out.push(&module.manifest.id);
    }
    false
}

fn fits(host: &HostBundle, registry: &Registry, module: &InstalledModule) -> bool {
    let ii = paths::ii_root();
    let id = &module.manifest.id;
    let composes = |(rel, own): (&String, &Vec<patch::PatchInstance>)| {
        let mut set = full_patch_set(host, registry, rel, Some(id));
        set.extend(own.iter().cloned());
        std::fs::read_to_string(ii.join(rel))
            .is_ok_and(|current| patch::recompose(&current, &set).is_ok())
    };
    store::store_path(id, &module.manifest.version).exists()
        && probe::evaluate(&ii, &module.manifest.compat.probes).is_empty()
        && module.patch_records.iter().all(composes)
}

fn is_incompatible(state: ModuleState) -> bool {
    matches!(state, ModuleState::Incompatible | ModuleState::BlockedByDep)
}

fn replace_module_dir(id: &str, src: &Path) -> Result<()> {
    let dest = paths::mod_root().join(id);
    if dest.exists() {
        std::fs::remove_dir_all(&dest)?;
    }
    store::copy_tree(src, &dest)?;
    Ok(())
}

fn recompose_surviving_patches(
    host: &HostBundle,
    registry: &mut Registry,
    issues: &mut ReapplyIssues,
) -> Result<()> {
    for _attempt in 0..2 {
        match hostpatch::ensure_host(host, &|rel| registry.patches_for_file(rel)) {
            Ok(_) => return Ok(()),
            Err(e) if exit::code_of(&e) == exit::ANCHOR => {
                let msg = format!("{e}");
                let Some(id) = anchor_owner(registry, &msg) else {
                    return Err(e);
                };
                record_issue(
                    registry,
                    issues,
                    ReapplyIssue::incompatible(&id, format!("anchor failure: {msg}")),
                );
            }
            Err(e) => return Err(e),
        }
    }
    Ok(())
}

fn anchor_owner(registry: &Registry, msg: &str) -> Option<String> {
    registry
        .modules
        .iter()
        .map(|m| m.manifest.id.clone())
        .find(|id| msg.contains(&format!("{id}/")))
}

fn remerge_translations(
    previous: &Registry,
    previous_dicts: &translations::RegistryDicts,
    registry: &mut Registry,
) -> Result<()> {
    let mut warnings = Vec::new();
    translations::reconcile(
        previous,
        previous_dicts,
        registry,
        &translations::RegistryDicts::new(),
        &mut warnings,
    )?;
    for warning in warnings {
        eprintln!("warning: {warning}");
    }
    Ok(())
}

fn commit_reapply(registry: &mut Registry, mutation: &hoststate::MutationContext) -> Result<()> {
    hostpatch::write_module_imports(&module_import_ids(registry))?;
    mutation.activate_after_host_write()?;
    registry.host_version = Some(hostpatch::HOST_VERSION.to_string());
    registry::save(registry)?;
    write_index_projection(registry)?;
    project_enabled(registry)?;
    let _ = qs::trigger_reload();
    Ok(())
}

fn print_reapply_result(issues: &ReapplyIssues) {
    if issues.is_empty() {
        println!("✓ reapplied all modules");
        return;
    }
    println!(
        "reapplied with {} module(s) disabled as incompatible:",
        issues.len()
    );
    for (id, reason) in issues {
        println!("  ✗ {id}: {reason}");
    }
    println!("they stay disabled until updated versions pass their probes");
}
