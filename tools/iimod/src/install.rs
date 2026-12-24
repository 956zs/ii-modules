//! Install transaction: validate, dry-run, mutate, rollback, and commit.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::time::Duration;

use anyhow::Result;

use crate::batch;
use crate::catalog;
use crate::events;
use crate::exit::{self, bail};
use crate::hostpatch;
use crate::hoststate::{HostBundle, MutationContext};
use crate::manifest::{self, Manifest};
use crate::ops::{
    all_stock_targets, check_deps_conflicts, full_patch_set, load_payload, module_import_ids,
    patch_records_for, project_enabled, recompose_all, validate_payload, validate_stored_payload,
    wipe_banner, write_index_projection, Payload, HOST_FILES,
};
use crate::patch::{self, PatchInstance};
use crate::paths;
use crate::probe;
use crate::qs::{self, Reload};
use crate::registry::{self, InstalledModule, ModuleState, Registry};
use crate::scratch::Scratch;
use crate::store::{self, BackupSet};
use crate::translations;

const RELOAD_RECONCILE_DELAY_MS: u64 = 1500;

type ModuleDicts = BTreeMap<String, BTreeMap<String, String>>;
type PatchRecords = BTreeMap<String, Vec<PatchInstance>>;

/// Which stock files the owner agreed to have changed.
#[derive(Clone, Default)]
pub enum Consent {
    /// Not asked.
    #[default]
    None,
    /// These, and those the installed version of the same module changes
    /// already.
    Files(Vec<String>),
    /// Whatever the packages bring.
    All,
}

impl Consent {
    pub fn from_args(all: bool, files: Option<Vec<String>>) -> Consent {
        match files {
            Some(files) => Consent::Files(files),
            None if all => Consent::All,
            None => Consent::None,
        }
    }

    /// The files out of `patched` that still need an answer. `installed` is the
    /// version of the same module that is there now.
    pub(crate) fn open_questions<'a>(
        &self,
        patched: impl Iterator<Item = &'a String>,
        installed: Option<&InstalledModule>,
    ) -> Vec<String> {
        patched
            .filter(|file| match self {
                Consent::None => true,
                Consent::All => false,
                Consent::Files(agreed) => {
                    !agreed.contains(file)
                        && !installed.is_some_and(|m| m.patch_records.contains_key(*file))
                }
            })
            .cloned()
            .collect()
    }
}

/// `open`: module id → stock files without consent. The files are also the
/// result's data, so the store page can ask about exactly these.
pub(crate) fn require_consent(open: &[(String, Vec<String>)]) -> Result<()> {
    let files: BTreeSet<&String> = open.iter().flat_map(|(_, files)| files).collect();
    if files.is_empty() {
        return Ok(());
    }
    events::set_data(serde_json::json!({ "patches": files }));
    let lines: Vec<String> = open
        .iter()
        .filter(|(_, files)| !files.is_empty())
        .map(|(id, files)| format!("  {id}: {}", files.join(", ")))
        .collect();
    Err(bail(
        exit::NEEDS_ALLOW_PATCHES,
        format!(
            "this changes stock files:\n{}\nReview the patches and capabilities, then re-run with --allow-patches to agree.",
            lines.join("\n")
        ),
    ))
}

#[derive(Clone, Default)]
pub struct InstallOpts {
    pub consent: Consent,
    pub reinstall: bool,
    pub no_enable: bool,
    pub max_size: u64,
    /// Update index URL to record; None preserves an existing record's origin.
    pub origin: Option<String>,
    /// Sibling-index guess from a URL install; weakest precedence.
    pub derived_origin: Option<String>,
    /// The package must have exactly this hash.
    pub sha256: Option<String>,
    /// Download the catalog again even if the cached one is fresh.
    pub refresh: bool,
    /// Putting back a removed module: its folder is iimod's own copy, not
    /// someone's work in progress.
    pub restoring: bool,
}

pub(crate) struct InstallCandidate {
    payload: Payload,
    pub(crate) manifest: Manifest,
    pub(crate) patch_records: PatchRecords,
}

struct PreparedInstall {
    registry: Registry,
    next: Registry,
    candidate: InstallCandidate,
    module_dicts: ModuleDicts,
    previous_dicts: translations::RegistryDicts,
    translation_locales: Vec<String>,
    stock_targets: Vec<String>,
    module_dir: std::path::PathBuf,
    upgrading: Option<String>,
}

enum InstallReadiness {
    AlreadyCurrent,
    Proceed { upgrading: Option<String> },
}

/// `source` is a payload folder, a package file, a package URL, or the id of a
/// module in the catalog. A folder without a manifest does not shadow an id.
pub fn cmd_install(source: &Path, opts: &InstallOpts) -> Result<()> {
    match source.to_str() {
        Some(url) if is_url(url) => install_url(url, opts),
        Some(id)
            if manifest::is_valid_id(id)
                && !source.is_file()
                && !source.join("module.json").is_file() =>
        {
            install_from_catalog(id, opts)
        }
        _ => {
            if let Some(expected) = &opts.sha256 {
                if !source.is_file() {
                    return Err(bail(exit::USAGE, "--sha256 needs a package or a module id"));
                }
                require_sha256(source, expected, &source.display().to_string())?;
            }
            batch::install_one(source, opts)
        }
    }
}

fn is_url(source: &str) -> bool {
    source.starts_with("https://") || source.starts_with("file://")
}

pub(crate) fn require_sha256(file: &Path, expected: &str, label: &str) -> Result<()> {
    let digest = store::sha256_file(file)?;
    if digest.eq_ignore_ascii_case(expected) {
        return Ok(());
    }
    Err(bail(
        exit::INTEGRITY,
        format!("{label}: package sha256 mismatch\n  expected: {expected}\n  got:      {digest}"),
    ))
}

fn install_from_catalog(id: &str, opts: &InstallOpts) -> Result<()> {
    let catalog = catalog::load(opts.refresh)?;
    let registry = registry::load()?;
    let plan = catalog.install_plan(id, &registry)?;
    let wanted = *plan.last().expect("a plan ends with the module itself");

    if let Some(expected) = &opts.sha256 {
        if !wanted.sha256.eq_ignore_ascii_case(expected) {
            return Err(bail(
                exit::INTEGRITY,
                format!(
                    "{id}: the catalog now offers another package ({}), not the one asked for",
                    wanted.version
                ),
            ));
        }
    }
    if let Some(installed) = registry.get(id) {
        if installed.manifest.semver()? >= wanted.version && !opts.reinstall {
            println!(
                "{id} v{} already installed; the catalog has {} (use --reinstall to force)",
                installed.manifest.version, wanted.version
            );
            return Ok(());
        }
    }
    // Known before the downloads; what the packages really contain is checked
    // again when they are here.
    require_consent(
        &plan
            .iter()
            .map(|entry| {
                let open = opts
                    .consent
                    .open_questions(entry.patches.iter(), registry.get(&entry.id));
                (entry.id.clone(), open)
            })
            .collect::<Vec<_>>(),
    )?;
    let missing: Vec<String> = plan
        .iter()
        .flat_map(|entry| &entry.requires.system)
        .filter(|tool| !crate::ops::has_program(&tool.bin))
        .map(|tool| format!("  {}: {}", tool.bin, tool.hint))
        .collect();
    if !missing.is_empty() {
        return Err(bail(
            exit::DEPENDENCY,
            format!("missing programs:\n{}", missing.join("\n")),
        ));
    }

    let scratch = Scratch::new("fetch")?;
    let mut items = Vec::new();
    for entry in &plan {
        events::stage(&entry.id, "download");
        println!("{} {}", entry.id, entry.version);
        let reinstall = opts.reinstall && entry.id == id;
        items.push(batch::Item {
            id: Some(entry.id.clone()),
            source: catalog::fetch_package(entry, scratch.path(), opts.max_size)?,
            opts: InstallOpts {
                origin: opts
                    .origin
                    .clone()
                    .or_else(|| Some(catalog.index_url.clone())),
                no_enable: opts.no_enable && entry.id == id,
                reinstall,
                ..opts.clone()
            },
            expects: if reinstall {
                batch::Expects::Anything
            } else if entry.id == id {
                batch::Expects::OlderThan(entry.version.clone())
            } else {
                batch::Expects::Exactly(registry.version(&entry.id))
            },
            needed_by: if entry.id == id {
                Vec::new()
            } else {
                vec![id.to_string()]
            },
        });
    }
    batch::run(items, batch::OnFailure::Stop)?.report();
    Ok(())
}

/// Download a package, and default the update origin to the sibling
/// index.json so `iimod update` works with nothing typed — publishers keep an
/// index.json next to their packages (GitHub Releases' latest/download/
/// satisfies this for free).
fn install_url(url: &str, opts: &InstallOpts) -> Result<()> {
    let name = url.rsplit('/').next().unwrap_or("package.iimod");
    if !name.ends_with(".iimod") {
        return Err(bail(
            exit::USAGE,
            format!("URL install expects a .iimod package, got {name:?}"),
        ));
    }
    let scratch = Scratch::new("fetch")?;
    let file = scratch.path().join(name);
    crate::update::curl_fetch(url, &file, opts.max_size)?;
    if let Some(expected) = &opts.sha256 {
        require_sha256(&file, expected, name)?;
    }
    let mut opts = opts.clone();
    // Sibling-index guess; outranked by --origin and by an origin embedded in
    // the package (the publisher's canonical statement).
    if let Some(i) = url.rfind('/') {
        opts.derived_origin = Some(format!("{}/index.json", &url[..i]));
    }
    batch::install_one(&file, &opts)
}

/// A finished install that can still be taken back.
pub(crate) struct Installed {
    prepared: PreparedInstall,
    backups: BackupSet,
}

impl Installed {
    pub(crate) fn undo(&self) {
        rollback_install(&self.prepared, &self.backups);
    }
}

/// Install a package that has been read, checked and agreed to. None when it
/// is there already.
pub(crate) fn install_candidate(
    candidate: InstallCandidate,
    opts: &InstallOpts,
    mutation: &MutationContext,
) -> Result<Option<Installed>> {
    let Some(mut prepared) = prepare_install(candidate, opts, registry::load()?, mutation.host())?
    else {
        return Ok(None);
    };
    events::stage(&prepared.candidate.manifest.id, "install");
    prepared.next.host_version = Some(hostpatch::HOST_VERSION.to_string());
    let backups = begin_install_journal(&prepared)?;
    let result = apply_install_mutation(&mut prepared, mutation.host())
        .and_then(|_| mutation.activate_after_host_write())
        .and_then(|_| commit_install(&prepared));
    if let Err(e) = result {
        eprintln!("install failed — rolling back: {e}");
        rollback_install(&prepared, &backups);
        return Err(e);
    }
    Ok(Some(Installed { prepared, backups }))
}

pub(crate) fn reject_wiped_tree(registry: &Registry) -> Result<()> {
    if !wipe_banner(registry) {
        return Ok(());
    }
    Err(bail(
        exit::STATE,
        "shell tree is wiped; run `iimod reapply` before installing",
    ))
}

/// The registry as it would be with this module installed, or None when there
/// is nothing to do. Changes nothing.
pub(crate) fn rehearse(
    candidate: &InstallCandidate,
    opts: &InstallOpts,
    registry: &Registry,
    host: &HostBundle,
) -> Result<Option<Registry>> {
    if let InstallReadiness::AlreadyCurrent = assess_candidate(candidate, registry, opts)? {
        return Ok(None);
    }
    let next = registry_with_candidate(registry, candidate, None, opts.no_enable)?;
    let targets = all_stock_targets(host, &next, Some(registry));
    dry_run_stock_composition(host, &next, &targets)?;
    let dicts = translations::load_module_dicts(&candidate.payload.dir)?;
    translations::validate_live_locales(dicts.into_keys())?;
    Ok(Some(next))
}

fn prepare_install(
    candidate: InstallCandidate,
    opts: &InstallOpts,
    registry: Registry,
    host: &HostBundle,
) -> Result<Option<PreparedInstall>> {
    let readiness = assess_candidate(&candidate, &registry, opts)?;
    let upgrading = match readiness {
        InstallReadiness::AlreadyCurrent => return Ok(None),
        InstallReadiness::Proceed { upgrading } => upgrading,
    };
    // Origin precedence: --origin > embedded in the package > URL-sibling guess.
    let origin = opts
        .origin
        .clone()
        .or_else(|| candidate.payload.embedded_origin.clone())
        .or_else(|| opts.derived_origin.clone());
    if let Some(o) = &origin {
        println!("update origin: {o}");
    }
    let next = registry_with_candidate(&registry, &candidate, origin.as_deref(), opts.no_enable)?;
    if candidate.payload.from_package
        && next
            .get(&candidate.manifest.id)
            .and_then(|m| m.origin.as_ref())
            .is_none()
    {
        eprintln!("note: this package carries no update origin — `iimod update` will not cover it");
    }
    let stock_targets = all_stock_targets(host, &next, Some(&registry));
    dry_run_stock_composition(host, &next, &stock_targets)?;
    let previous_dicts = translations::load_registry_dicts(&registry)?;
    let module_dicts = translations::load_module_dicts(&candidate.payload.dir)?;
    let translation_locales: Vec<String> =
        translations::reconciliation_locales(&registry, &previous_dicts, &module_dicts)
            .into_iter()
            .collect();
    translations::validate_live_locales(translation_locales.iter().cloned())?;
    let module_dir = paths::mod_root().join(&candidate.manifest.id);

    Ok(Some(PreparedInstall {
        registry,
        next,
        candidate,
        module_dicts,
        previous_dicts,
        translation_locales,
        stock_targets,
        module_dir,
        upgrading,
    }))
}

pub(crate) fn load_candidate(source: &Path, opts: &InstallOpts) -> Result<InstallCandidate> {
    let payload = load_payload(source, opts.max_size)?;
    let (manifest, warnings) = if opts.restoring {
        // It was good enough when it was installed.
        let id = source.file_name().and_then(|name| name.to_str());
        validate_stored_payload(&payload.dir, id.unwrap_or_default())?
    } else {
        validate_payload(&payload.dir)?
    };
    for w in &warnings {
        eprintln!("warning: {w}");
    }
    if !payload.from_package && !opts.restoring {
        eprintln!(
            "note: installing from a directory (developer mode) — no package integrity check"
        );
    }
    let patch_records = patch_records_for(&manifest);
    Ok(InstallCandidate {
        payload,
        manifest,
        patch_records,
    })
}

fn assess_candidate(
    candidate: &InstallCandidate,
    registry: &Registry,
    opts: &InstallOpts,
) -> Result<InstallReadiness> {
    let manifest = &candidate.manifest;
    let upgrading = match registry.get(&manifest.id) {
        Some(existing) if existing.manifest.version == manifest.version && !opts.reinstall => {
            println!(
                "{} v{} already installed (use --reinstall to force)",
                manifest.id, manifest.version
            );
            return Ok(InstallReadiness::AlreadyCurrent);
        }
        Some(existing) => Some(existing.manifest.version.clone()),
        None => None,
    };

    check_deps_conflicts(manifest, registry)?;
    probe::require(&paths::ii_root(), &manifest.compat.probes)?;
    Ok(InstallReadiness::Proceed { upgrading })
}

fn registry_with_candidate(
    registry: &Registry,
    candidate: &InstallCandidate,
    origin: Option<&str>,
    disabled: bool,
) -> Result<Registry> {
    let mut next = registry.clone();
    // An upgrade does not switch a module on that its owner switched off.
    // Decided before any composition: a disabled module contributes no
    // patches, so applying them first would strand "disabled but patched".
    let disabled = disabled
        || next
            .get(&candidate.manifest.id)
            .is_some_and(|m| matches!(m.state, ModuleState::Disabled));
    // Upgrades keep their update origin unless the caller supplies a new one.
    let origin = origin.map(str::to_string).or_else(|| {
        next.get(&candidate.manifest.id)
            .and_then(|m| m.origin.clone())
    });
    next.remove(&candidate.manifest.id);
    // The generated qmldir is part of the installed tree, so it must be part
    // of the recorded hash set or verify would flag every module.
    let mut files = store::hash_tree(&candidate.payload.dir)?;
    if let Some(content) = store::qmldir_content(&candidate.manifest.id, &candidate.payload.dir)? {
        files.insert("qmldir".into(), store::sha256_bytes(content.as_bytes()));
    }
    next.modules.push(InstalledModule {
        manifest: candidate.manifest.clone(),
        state: if disabled {
            ModuleState::Disabled
        } else {
            ModuleState::Enabled
        },
        files,
        patch_records: candidate.patch_records.clone(),
        translation_keys: BTreeMap::new(),
        installed_at_epoch: registry::now_epoch(),
        origin,
    });
    Ok(next)
}

fn dry_run_stock_composition(
    host: &HostBundle,
    registry: &Registry,
    targets: &[String],
) -> Result<()> {
    let ii = paths::ii_root();
    for rel in targets {
        let target = ii.join(rel);
        if target.exists() {
            let current = std::fs::read_to_string(&target)?;
            patch::recompose(&current, &full_patch_set(host, registry, rel, None))?;
        } else if HOST_FILES.contains(&rel.as_str()) {
            return Err(bail(exit::STATE, format!("stock file missing: {rel}")));
        } else {
            return Err(bail(exit::ANCHOR, format!("patch target missing: {rel}")));
        }
    }
    Ok(())
}

fn begin_install_journal(prepared: &PreparedInstall) -> Result<BackupSet> {
    let backups = BackupSet::create()?;
    let ii = paths::ii_root();
    for rel in &prepared.stock_targets {
        backups.add(&format!("stock/{rel}"), &ii.join(rel))?;
    }
    backups.add(
        "config.json",
        &paths::shell_config_root().join("config.json"),
    )?;
    for locale in &prepared.translation_locales {
        backups.add(
            &format!("translations/{locale}.json"),
            &paths::translations_dir().join(format!("{locale}.json")),
        )?;
    }
    backups.add("registry.json", &paths::registry_path())?;
    backups.add("index.json", &paths::index_projection_path())?;
    backups.add_tree("module", &prepared.module_dir)?;
    backups.add_tree(
        "store-version",
        &store::store_path(
            &prepared.candidate.manifest.id,
            &prepared.candidate.manifest.version,
        ),
    )?;
    backups.add_host()?;
    write_install_journal(prepared, &backups)?;
    Ok(backups)
}

fn write_install_journal(prepared: &PreparedInstall, backups: &BackupSet) -> Result<()> {
    let manifest = &prepared.candidate.manifest;
    std::fs::write(
        paths::journal_path(),
        serde_json::to_string_pretty(&serde_json::json!({
            "op": "install",
            "id": &manifest.id,
            "version": &manifest.version,
            "backups": &backups.dir,
            "stockTargets": &prepared.stock_targets,
        }))? + "\n",
    )?;
    Ok(())
}

fn apply_install_mutation(prepared: &mut PreparedInstall, host: &HostBundle) -> Result<()> {
    stage_module_payload(prepared)?;
    refresh_pristine_snapshots(prepared)?;
    hostpatch::ensure_host(host, &|rel| prepared.next.patches_for_file(rel))?;
    recompose_all(host, &prepared.next, &prepared.stock_targets)?;
    hostpatch::write_module_imports(&module_import_ids(&prepared.next))?;
    merge_install_translations(prepared)?;
    Ok(())
}

fn stage_module_payload(prepared: &PreparedInstall) -> Result<()> {
    let manifest = &prepared.candidate.manifest;
    store::store_payload(
        &manifest.id,
        &manifest.version,
        &prepared.candidate.payload.dir,
    )?;
    let staging = paths::mod_root().join(format!(".staging-{}", manifest.id));
    if staging.exists() {
        std::fs::remove_dir_all(&staging)?;
    }
    std::fs::create_dir_all(paths::mod_root())?;
    store::copy_tree(&prepared.candidate.payload.dir, &staging)?;
    store::write_qmldir(&manifest.id, &staging)?;
    if prepared.module_dir.exists() {
        std::fs::remove_dir_all(&prepared.module_dir)?;
    }
    std::fs::rename(&staging, &prepared.module_dir)?;
    Ok(())
}

fn refresh_pristine_snapshots(prepared: &PreparedInstall) -> Result<()> {
    let ii = paths::ii_root();
    for rel in &prepared.stock_targets {
        let target = ii.join(rel);
        if target.exists() {
            let current = std::fs::read_to_string(&target)?;
            let (stripped, _) = patch::strip(&current)?;
            store::ensure_pristine_snapshot(rel, &stripped)?;
        }
    }
    Ok(())
}

fn merge_install_translations(prepared: &mut PreparedInstall) -> Result<()> {
    let id = prepared.candidate.manifest.id.clone();
    let mut overrides = translations::RegistryDicts::new();
    overrides.insert(id, prepared.module_dicts.clone());
    let mut warnings = Vec::new();
    translations::reconcile(
        &prepared.registry,
        &prepared.previous_dicts,
        &mut prepared.next,
        &overrides,
        &mut warnings,
    )?;
    for warning in warnings {
        eprintln!("warning: {warning}");
    }
    Ok(())
}

fn rollback_install(prepared: &PreparedInstall, backups: &BackupSet) {
    let ii = paths::ii_root();
    let _ = backups.restore("stock/shell.qml", &ii.join("shell.qml"));
    for rel in &prepared.stock_targets {
        if rel != "shell.qml" {
            let _ = backups.restore(&format!("stock/{rel}"), &ii.join(rel));
        }
    }
    let _ = backups.restore(
        "config.json",
        &paths::shell_config_root().join("config.json"),
    );
    for locale in &prepared.translation_locales {
        let _ = backups.restore(
            &format!("translations/{locale}.json"),
            &paths::translations_dir().join(format!("{locale}.json")),
        );
    }
    let _ = backups.restore("registry.json", &paths::registry_path());
    let _ = backups.restore("index.json", &paths::index_projection_path());
    let _ = backups.restore_tree("module", &prepared.module_dir);
    let _ = backups.restore_tree(
        "store-version",
        &store::store_path(
            &prepared.candidate.manifest.id,
            &prepared.candidate.manifest.version,
        ),
    );
    backups.restore_host();
    let _ = std::fs::remove_file(paths::journal_path());
}

fn commit_install(prepared: &PreparedInstall) -> Result<()> {
    registry::save(&prepared.next)?;
    project_new_state(&prepared.next)?;
    print_install_result(prepared);
    Ok(())
}

fn project_new_state(registry: &Registry) -> Result<()> {
    write_index_projection(registry)?;
    project_enabled(registry)?;
    let _ = std::fs::remove_file(paths::journal_path());
    Ok(())
}

pub(crate) fn reload_and_reconcile(registry: &Registry) -> Result<()> {
    match qs::trigger_reload() {
        Reload::Triggered => {}
        Reload::Held => return Ok(()),
        Reload::Failed => {
            eprintln!("note: could not trigger a shell reload (shell not running?) — changes apply on next start");
            return Ok(());
        }
    }
    if qs::disabled() {
        return Ok(());
    }
    std::thread::sleep(Duration::from_millis(RELOAD_RECONCILE_DELAY_MS));
    if qs::ping() {
        project_enabled(registry)?;
    }
    Ok(())
}

fn print_install_result(prepared: &PreparedInstall) {
    let manifest = &prepared.candidate.manifest;
    let off = match prepared.next.get(&manifest.id).map(|m| m.state) {
        Some(ModuleState::Disabled) => " (disabled)",
        _ => "",
    };
    if let Some(old) = &prepared.upgrading {
        println!(
            "✓ upgraded {} {} → {}{off}",
            manifest.id, old, manifest.version
        );
    } else {
        println!("✓ installed {} v{}{off}", manifest.id, manifest.version);
    }
}
