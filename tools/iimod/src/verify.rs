//! Verify installed module files, stock patch fences, and host presence.

use std::path::Path;

use anyhow::Result;
use serde_json::json;

use crate::events;
use crate::exit::{self, bail};
use crate::hostpatch;
use crate::hoststate::{self, HostBundle};
use crate::ops::{full_patch_set, leftover_patches, module_import_ids, wipe_banner, Leftover};
use crate::patch;
use crate::paths;
use crate::recovery;
use crate::registry::{self, InstalledModule, ModuleState, Registry};
use crate::store;

/// States of modules a reapply had to leave out.
const LEFT_OUT: [&str; 2] = ["incompatible", "blocked-by-dep"];

/// What is installed compared with what should be.
pub(crate) struct Health {
    wiped: bool,
    /// Module id → state.
    modules: Vec<(String, &'static str)>,
    /// A module that was left out would fit now.
    returning: bool,
    leftovers: Vec<Leftover>,
    host: &'static str,
}

impl Health {
    fn intact(&self) -> bool {
        !self.wiped
            && self.modules.iter().all(|(_, state)| *state == "intact")
            && self.leftovers.is_empty()
            && self.host == "intact"
    }

    /// Something that was installed is not there as it should be. A module
    /// this shell version has no place for is not damage.
    pub(crate) fn is_damaged(&self) -> bool {
        let damaged = self
            .modules
            .iter()
            .any(|(_, state)| *state != "intact" && !LEFT_OUT.contains(state));
        !self.modules.is_empty()
            && (self.wiped || damaged || !self.leftovers.is_empty() || self.host != "intact")
    }

    /// Whether `iimod reapply` has something to put right.
    fn needs_reapply(&self) -> bool {
        self.is_damaged() || self.returning
    }

    fn to_json(&self) -> serde_json::Value {
        json!({
            "wiped": self.wiped,
            "needsReapply": self.needs_reapply(),
            "returning": self.returning,
            "host": self.host,
            "modules": self.modules.iter()
                .map(|(id, state)| json!({ "id": id, "state": state }))
                .collect::<Vec<_>>(),
            "leftovers": self.leftovers.iter()
                .map(|left| json!({ "id": left.owner, "file": left.file }))
                .collect::<Vec<_>>(),
        })
    }
}

pub(crate) fn check() -> Result<Health> {
    let registry = registry::load()?;
    if wipe_banner(&registry) {
        return Ok(Health {
            wiped: true,
            modules: registry
                .modules
                .iter()
                .map(|module| (module.manifest.id.clone(), "wiped"))
                .collect(),
            returning: false,
            leftovers: Vec::new(),
            host: "wiped",
        });
    }
    let host = hoststate::selected_for_read().inspect_err(|_| {
        println!("{:<24} bundle-corrupt", "(host)");
    })?;
    let ii = paths::ii_root();
    let modules = registry
        .modules
        .iter()
        .map(|module| {
            let state = verify_module(host.as_ref(), &registry, module, &ii)?;
            Ok((module.manifest.id.clone(), state))
        })
        .collect::<Result<_>>()?;
    Ok(Health {
        wiped: false,
        modules,
        returning: host
            .as_ref()
            .is_some_and(|host| recovery::would_bring_back(host, &registry)),
        leftovers: leftover_patches(&registry),
        host: host_state(&registry, host.as_ref()),
    })
}

pub fn cmd_verify() -> Result<()> {
    let health = check()?;
    events::set_data(health.to_json());
    for (id, state) in &health.modules {
        println!("{id:<24} {state}");
    }
    if health.wiped {
        return Err(bail(exit::STATE, "shell tree wiped — run: iimod reapply"));
    }
    for leftover in &health.leftovers {
        println!("{:<24} leftover-patch in {}", leftover.owner, leftover.file);
    }
    println!("{:<24} {}", "(host)", health.host);
    if !health.intact() {
        return Err(bail(
            exit::STATE,
            "verify found problems — see states above (repair/reapply)",
        ));
    }
    println!("✓ all intact");
    Ok(())
}

fn verify_module(
    host: Option<&HostBundle>,
    registry: &Registry,
    module: &InstalledModule,
    ii: &Path,
) -> Result<&'static str> {
    match module.state {
        ModuleState::Incompatible => return Ok(LEFT_OUT[0]),
        ModuleState::BlockedByDep => return Ok(LEFT_OUT[1]),
        ModuleState::Enabled | ModuleState::Disabled => {}
    }
    let file_state = module_file_state(module);
    if file_state != "intact" {
        return Ok(file_state);
    }
    verify_patch_state(host, registry, module, ii)
}

fn module_file_state(module: &InstalledModule) -> &'static str {
    let dir = paths::mod_root().join(&module.manifest.id);
    if !dir.exists() {
        return "missing";
    }
    match store::hash_tree(&dir) {
        Ok(actual) if actual == module.files => "intact",
        Ok(_) => "module-modified",
        Err(_) => "missing",
    }
}

fn verify_patch_state(
    host: Option<&HostBundle>,
    registry: &Registry,
    module: &InstalledModule,
    ii: &Path,
) -> Result<&'static str> {
    let Some(host) = host else {
        return Ok("host-state-missing");
    };
    for rel in module.patch_records.keys() {
        let target = ii.join(rel);
        let current = std::fs::read_to_string(&target).unwrap_or_default();
        let Ok((stripped, _)) = patch::strip(&current) else {
            return Ok("fence-broken");
        };
        if stock_drifted(rel, &stripped) {
            return Ok("stock-drifted");
        }
        let expected = patch::compose(&stripped, &full_patch_set(host, registry, rel, None))?;
        if expected != current {
            return Ok("fence-broken");
        }
    }
    Ok("intact")
}

fn stock_drifted(rel: &str, stripped: &str) -> bool {
    store::read_pristine(rel).is_some_and(|pristine| stripped != pristine)
}

fn host_state(registry: &Registry, host: Option<&HostBundle>) -> &'static str {
    let Some(host) = host else {
        return if registry.modules.is_empty() && !paths::host_dir().exists() {
            "not-installed"
        } else {
            "descriptor-missing"
        };
    };
    let sentinel = match hostpatch::read_sentinel() {
        Some(value) => value,
        None => return "sentinel-missing",
    };
    if sentinel.host_generation != Some(host.descriptor.generation)
        || sentinel.content_id.as_deref() != Some(host.descriptor.content_id.as_str())
        || sentinel.protocol_version != host.descriptor.protocol_version
    {
        return "sentinel-mismatch";
    }
    if !host.live_files_match() {
        return "assets-modified";
    }
    let imports = hostpatch::module_imports_content(&module_import_ids(registry));
    if std::fs::read_to_string(paths::host_dir().join("ModuleImports.qml"))
        .ok()
        .as_deref()
        != Some(imports.as_str())
    {
        return "imports-modified";
    }
    if !hostpatches_match(host, registry) {
        return "host-fence-broken";
    }
    "intact"
}

fn hostpatches_match(host: &HostBundle, registry: &Registry) -> bool {
    let mut targets: Vec<&str> = host.patches.iter().map(|p| p.target.as_str()).collect();
    targets.sort_unstable();
    targets.dedup();
    targets.into_iter().all(|rel| {
        let path = paths::ii_root().join(rel);
        if !path.exists() && rel == hostpatch::VERTICAL_BAR_FILE {
            return true;
        }
        let current = match std::fs::read_to_string(path) {
            Ok(value) => value,
            Err(_) => return false,
        };
        let (stripped, _) = match patch::strip(&current) {
            Ok(value) => value,
            Err(_) => return false,
        };
        patch::compose(&stripped, &full_patch_set(host, registry, rel, None))
            .is_ok_and(|expected| expected == current)
    })
}
