//! Shared command operations: payload loading, validation, projection, and
//! stock-file recomposition.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::Result;

use crate::exit::{self, bail};
use crate::hostpatch;
use crate::hoststate::HostBundle;
use crate::i18n;
use crate::lint;
use crate::manifest::{self, Manifest, ModuleReq, Slot};
use crate::patch::{self, PatchInstance};
use crate::paths;
use crate::pkg;
use crate::qs;
use crate::registry::{InstalledModule, ModuleState, Registry};
use crate::scratch::Scratch;
use crate::store;
use crate::translations;

pub(crate) struct Payload {
    pub(crate) dir: PathBuf,
    pub(crate) from_package: bool,
    /// Update origin embedded in the package's integrity.json, if any.
    pub(crate) embedded_origin: Option<String>,
    /// Extraction directory of a package; removed on drop.
    _tmp: Option<Scratch>,
}

pub(crate) fn load_payload(source: &Path, max_size: u64) -> Result<Payload> {
    if source.is_dir() {
        return Ok(Payload {
            dir: source.to_path_buf(),
            from_package: false,
            embedded_origin: None,
            _tmp: None,
        });
    }
    if source.is_file() {
        let tmp = Scratch::new("unpack")?;
        let unpacked = pkg::unpack(source, tmp.path(), max_size)?;
        return Ok(Payload {
            dir: unpacked.payload,
            from_package: true,
            embedded_origin: unpacked.integrity.origin.clone(),
            _tmp: Some(tmp),
        });
    }
    Err(bail(
        exit::USAGE,
        format!("no such file or directory: {}", source.display()),
    ))
}

/// The modules a package needs, read before anything decides to install it.
pub(crate) fn read_needs(package: &Path, max_size: u64) -> Result<Vec<ModuleReq>> {
    let payload = load_payload(package, max_size)?;
    let manifest = manifest::parse(&std::fs::read(payload.dir.join("module.json"))?)?;
    Ok(manifest.requires.modules)
}

/// Parse + validate manifest, payload layout, lint, translations. Returns
/// (manifest, warnings).
pub(crate) fn validate_payload(payload: &Path) -> Result<(Manifest, Vec<String>)> {
    validate_payload_with_policy(payload, None, true)
}

/// Validate a store payload for registry recovery without applying the current
/// first-party authoring policy that requires a complete zh_TW catalog. Store
/// payloads live under `<id>/<version>`, so the expected id comes from the
/// outer store directory rather than the payload directory basename.
pub(crate) fn validate_stored_payload(
    payload: &Path,
    expected_id: &str,
) -> Result<(Manifest, Vec<String>)> {
    validate_payload_with_policy(payload, Some(expected_id), false)
}

fn validate_payload_with_policy(
    payload: &Path,
    expected_id: Option<&str>,
    require_author_i18n: bool,
) -> Result<(Manifest, Vec<String>)> {
    let manifest_path = payload.join("module.json");
    let bytes = std::fs::read(&manifest_path).map_err(|_| {
        bail(
            exit::VALIDATION,
            format!("{}: module.json missing", payload.display()),
        )
    })?;
    let m = manifest::parse(&bytes)?;
    let mut warnings = manifest::validate(&m)?;

    let dir_name = expected_id.unwrap_or_else(|| {
        payload
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
    });
    if dir_name != m.id {
        return Err(bail(
            exit::VALIDATION,
            format!("payload dir {dir_name:?} != manifest id {:?}", m.id),
        ));
    }
    for slot in &m.slots {
        let entry = m.entry_for(*slot);
        if !payload.join(entry).is_file() {
            return Err(bail(
                exit::VALIDATION,
                format!("declared slot entry missing: {entry}"),
            ));
        }
    }
    if let Some(settings) = &m.entries.settings {
        if !payload.join(settings).is_file() {
            return Err(bail(
                exit::VALIDATION,
                format!("entries.settings missing: {settings}"),
            ));
        }
    }

    let report = lint::lint(&m, payload, &paths::ii_root())?;
    warnings.extend(report.warnings.clone());
    lint::require_clean(&report)?;

    translations::load_module_dicts(payload)?; // parse/locale validation
    if require_author_i18n {
        warnings.extend(i18n::validate_payload_i18n(payload)?);
    }
    Ok((m, warnings))
}

/// Dependencies, conflicts, system binaries against the registry + system.
pub(crate) fn check_deps_conflicts(m: &Manifest, registry: &Registry) -> Result<()> {
    let mut problems = Vec::new();
    for dep in &m.requires.modules {
        match registry.get(&dep.id) {
            None => problems.push(format!(
                "missing required module {:?} ({})",
                dep.id, dep.version_req
            )),
            Some(installed) => {
                let version = installed.manifest.semver()?;
                let req = semver::VersionReq::parse(&dep.version_req).expect("validated");
                if !req.matches(&version) {
                    problems.push(format!(
                        "module {:?} v{} does not satisfy {:?}",
                        dep.id, version, dep.version_req
                    ));
                }
            }
        }
    }
    for sys in &m.requires.system {
        if !has_program(&sys.bin) {
            problems.push(format!(
                "missing system binary {:?} (hint: {})",
                sys.bin, sys.hint
            ));
        }
    }
    for c in &m.conflicts {
        if registry.get(c).is_some() {
            problems.push(format!("conflicts with installed module {c:?}"));
        }
    }
    for installed in &registry.modules {
        if installed.manifest.conflicts.contains(&m.id) {
            problems.push(format!(
                "installed module {:?} declares a conflict with this module",
                installed.manifest.id
            ));
        }
    }
    if problems.is_empty() {
        Ok(())
    } else {
        Err(bail(
            exit::DEPENDENCY,
            format!("dependency check failed:\n  ✗ {}", problems.join("\n  ✗ ")),
        ))
    }
}

pub(crate) fn has_program(bin: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|path| std::env::split_paths(&path).any(|dir| dir.join(bin).is_file()))
}

/// All patches for `rel` from host + registry (minus `exclude` module).
pub(crate) fn full_patch_set(
    host: &HostBundle,
    registry: &Registry,
    rel: &str,
    exclude: Option<&str>,
) -> Vec<PatchInstance> {
    let mut set: Vec<PatchInstance> = host
        .patches
        .iter()
        .filter(|stored| stored.target == rel)
        .map(|stored| stored.patch.clone())
        .collect();
    set.extend(
        registry
            .patches_for_file(rel)
            .into_iter()
            .filter(|p| Some(p.owner.as_str()) != exclude),
    );
    set.sort_by_key(|p| (p.owner.clone(), p.index));
    set
}

pub(crate) fn patch_records_for(manifest: &Manifest) -> BTreeMap<String, Vec<PatchInstance>> {
    let mut records: BTreeMap<String, Vec<PatchInstance>> = BTreeMap::new();
    for (i, p) in manifest.patches.iter().enumerate() {
        records
            .entry(p.file.clone())
            .or_default()
            .push(PatchInstance {
                owner: manifest.id.clone(),
                index: i as u32,
                version: manifest.version.clone(),
                op: p.op,
                anchor: p.anchor.clone(),
                content: p.content.clone(),
            });
    }
    records
}

pub(crate) const HOST_FILES: [&str; 4] = [
    "modules/common/Config.qml",
    "modules/ii/bar/BarContent.qml",
    "settings.qml",
    "shell.qml",
];

/// A block in a stock file that no installed module accounts for.
pub(crate) struct Leftover {
    pub file: String,
    pub owner: String,
}

/// Blocks left by a module that is gone, or that no longer patches the file.
/// iimod up to 1.5.0 left them on uninstall and upgrade. A file whose fences do
/// not parse is skipped: it cannot be recomposed.
pub(crate) fn leftover_patches(registry: &Registry) -> Vec<Leftover> {
    let ii = paths::ii_root();
    let mut found = Vec::new();
    for file in store::pristine_files() {
        let Ok(current) = std::fs::read_to_string(ii.join(&file)) else {
            continue;
        };
        let Ok((_, blocks)) = patch::strip(&current) else {
            continue;
        };
        let mut owners: Vec<String> = blocks
            .into_iter()
            .map(|block| block.owner)
            .filter(|owner| owner != "host")
            .filter(|owner| {
                !registry
                    .get(owner)
                    .is_some_and(|module| module.patch_records.contains_key(&file))
            })
            .collect();
        owners.sort();
        owners.dedup();
        found.extend(owners.into_iter().map(|owner| Leftover {
            file: file.clone(),
            owner,
        }));
    }
    found
}

/// Every stock file needing recomposition: the four required host files, the
/// optional vertical-bar host target (only when the stock tree has it — older
/// dots revisions do not, and its absence must not fail anything), all module
/// patch targets, and files with leftover blocks. When `registry` already lacks
/// a removed or replaced module, pass the registry from before as `previous`:
/// its files must be recomposed too, or that module's blocks stay in them.
pub(crate) fn all_stock_targets(
    host: &HostBundle,
    registry: &Registry,
    previous: Option<&Registry>,
) -> Vec<String> {
    let mut files: Vec<String> = host
        .patches
        .iter()
        .filter(|stored| !stored.optional || paths::ii_root().join(&stored.target).is_file())
        .map(|stored| stored.target.clone())
        .collect();
    files.extend(registry.all_patched_files());
    let ii = paths::ii_root();
    files.extend(
        previous
            .map(Registry::all_patched_files)
            .unwrap_or_default()
            .into_iter()
            .filter(|rel| ii.join(rel).is_file()),
    );
    files.extend(leftover_patches(registry).into_iter().map(|l| l.file));
    files.sort();
    files.dedup();
    // Safe live-reload order: shell.qml last.
    files.retain(|f| f != "shell.qml");
    files.push("shell.qml".into());
    files
}

/// Recompose `targets` (see `all_stock_targets`) from the registry's surviving
/// patch sets. Dry-runs all files before writing any. A caller that can roll back
/// passes the list it backed up, so nothing is written that has no backup.
pub(crate) fn recompose_all(
    host: &HostBundle,
    registry: &Registry,
    targets: &[String],
) -> Result<Vec<String>> {
    let ii = paths::ii_root();
    let mut planned: Vec<(PathBuf, String)> = Vec::new();
    let mut touched = Vec::new();

    for rel in targets {
        let target = ii.join(rel);
        if !target.exists() {
            if HOST_FILES.contains(&rel.as_str()) {
                return Err(bail(exit::STATE, format!("stock file missing: {rel}")));
            }
            continue;
        }
        let current = std::fs::read_to_string(&target)?;
        let set = full_patch_set(host, registry, rel, None);
        let composed = patch::recompose(&current, &set)?;
        if composed != current {
            planned.push((target, composed));
            touched.push(rel.clone());
        }
    }
    for (target, composed) in planned {
        std::fs::write(target, composed)?;
    }
    Ok(touched)
}

/// One installed module as the settings page and `iimod list --json` see it.
pub(crate) fn module_projection(m: &InstalledModule) -> serde_json::Value {
    serde_json::json!({
        "id": m.manifest.id,
        "name": m.manifest.name,
        "description": m.manifest.description,
        "version": m.manifest.version,
        "slots": m.manifest.slots,
        "state": m.state,
        "settings": m.manifest.entries.settings,
        "tierB": m.manifest.is_tier_b(),
        "patches": m.patch_records.keys().collect::<Vec<_>>(),
        "capabilities": m.manifest.capabilities,
        "tools": m.manifest.requires.system.iter().map(|tool| &tool.bin).collect::<Vec<_>>(),
        "needs": m.manifest.requires.modules.iter().map(|need| &need.id).collect::<Vec<_>>(),
        "authors": m.manifest.authors,
        "origin": m.origin,
    })
}

/// Rebuild ~/.config/illogical-impulse/modules/index.json from the registry.
pub(crate) fn write_index_projection(registry: &Registry) -> Result<()> {
    let modules: Vec<serde_json::Value> = registry.modules.iter().map(module_projection).collect();
    let index = serde_json::json!({
        "generatedBy": format!("iimod {}", hostpatch::HOST_VERSION),
        // The store page runs this one: another iimod earlier on the PATH may
        // be too old for it.
        "program": std::env::current_exe().ok(),
        "modules": modules,
    });
    std::fs::create_dir_all(paths::modules_config_dir())?;
    let path = paths::index_projection_path();
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&index)? + "\n")?;
    std::fs::rename(&tmp, &path)?;
    Ok(())
}

/// Flip enabled state: host IPC preferred; direct config.json edit as fallback.
pub(crate) fn project_enabled(registry: &Registry) -> Result<()> {
    let mut bar: Vec<String> = Vec::new();
    let mut window: Vec<String> = Vec::new();
    for m in &registry.modules {
        if matches!(m.state, ModuleState::Enabled) {
            if m.manifest.slots.contains(&Slot::Bar) {
                bar.push(m.manifest.id.clone());
            }
            if m.manifest.slots.contains(&Slot::Window) {
                window.push(m.manifest.id.clone());
            }
        }
    }
    bar.sort();
    window.sort();

    if qs::ping() {
        // Reconcile via IPC: the shell applies each id itself (single writer).
        let mut ok = true;
        for m in &registry.modules {
            let enabled = matches!(m.state, ModuleState::Enabled);
            if m.manifest.slots.contains(&Slot::Bar) {
                ok &= qs::set_enabled(&m.manifest.id, "bar", enabled);
            }
            if m.manifest.slots.contains(&Slot::Window) {
                ok &= qs::set_enabled(&m.manifest.id, "window", enabled);
            }
        }
        // Ghost cleanup: ids still enabled in config.json but no longer in the
        // registry (uninstalled) must be switched off explicitly.
        let config_path = paths::shell_config_root().join("config.json");
        if let Some(cfg) = std::fs::read(&config_path)
            .ok()
            .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        {
            for (key, slot) in [("enabledBar", "bar"), ("enabledWindow", "window")] {
                for ghost in cfg["iimp"][key].as_array().into_iter().flatten() {
                    if let Some(id) = ghost.as_str() {
                        if registry.get(id).is_none() {
                            ok &= qs::set_enabled(id, slot, false);
                        }
                    }
                }
            }
        }
        if ok {
            return Ok(());
        }
    }

    // Fallback: direct config.json edit (shell down → no writer race).
    let config_path = paths::shell_config_root().join("config.json");
    let mut root: serde_json::Value = std::fs::read(&config_path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    // Merge into the existing block: the host also stores user placement
    // choices here (barPlacementsJson, barPagesJson) that must survive a sync.
    if !root["iimp"].is_object() {
        root["iimp"] = serde_json::json!({});
    }
    root["iimp"]["enabledBar"] = serde_json::json!(bar);
    root["iimp"]["enabledWindow"] = serde_json::json!(window);
    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = config_path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&root)? + "\n")?;
    std::fs::rename(&tmp, &config_path)?;
    Ok(())
}

/// Ids to statically register via ModuleImports.qml: every installed module
/// whose payload dir is on disk (incompatible modules may lack one) AND
/// exposes at least one QML type. A dotted directory import only resolves if
/// the directory contains an uppercase-named .qml type; a payload holding just
/// entry files (main.qml, bar.qml) is an empty QML module and importing it
/// fails the whole shell reload with "module ... is not installed".
pub(crate) fn module_import_ids(registry: &Registry) -> Vec<String> {
    let mut ids: Vec<String> = registry
        .modules
        .iter()
        .filter(|m| dir_exposes_qml_types(&paths::mod_root().join(&m.manifest.id)))
        .map(|m| m.manifest.id.clone())
        .collect();
    ids.sort();
    ids
}

/// True if the directory contains at least one `Uppercase*.qml` — the QML
/// implicit-module rule for whether a directory import registers any types.
fn dir_exposes_qml_types(dir: &std::path::Path) -> bool {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|e| {
        let name = e.file_name();
        let name = name.to_string_lossy();
        name.ends_with(".qml") && name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
    })
}

pub(crate) fn wipe_banner(registry: &Registry) -> bool {
    if hostpatch::is_wiped(!registry.modules.is_empty()) {
        eprintln!("╔══════════════════════════════════════════════════════════╗");
        eprintln!("║  WIPED — a dots-hyprland update reset ~/.config/quickshell ║");
        eprintln!("║  Installed modules are missing from the shell tree.        ║");
        eprintln!("║  Run:  iimod reapply                                        ║");
        eprintln!("╚══════════════════════════════════════════════════════════╝");
        return true;
    }
    false
}

#[cfg(test)]
mod import_ids_tests {
    use super::dir_exposes_qml_types;

    #[test]
    fn entry_only_payload_exposes_no_types() {
        let dir = std::env::temp_dir().join("iimod_test_entry_only");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("main.qml"), "import QtQuick\nItem {}\n").unwrap();
        std::fs::write(dir.join("module.json"), "{}").unwrap();
        assert!(!dir_exposes_qml_types(&dir));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn uppercase_component_exposes_types() {
        let dir = std::env::temp_dir().join("iimod_test_has_type");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("bar.qml"), "import QtQuick\nItem {}\n").unwrap();
        std::fs::write(dir.join("TrafficLogic.qml"), "import QtQuick\nItem {}\n").unwrap();
        assert!(dir_exposes_qml_types(&dir));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn missing_dir_exposes_no_types() {
        assert!(!dir_exposes_qml_types(std::path::Path::new(
            "/nonexistent/iimod-test"
        )));
    }
}
