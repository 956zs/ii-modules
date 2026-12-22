//! Installs that belong together: a module with what it needs, all updates,
//! everything one removal took away.
//!
//! One lock covers all of them. Every package is read and tried out before the
//! first of them changes anything, a module goes in after the ones it needs,
//! and the shell reloads once.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::Result;
use semver::Version;
use serde_json::json;

use crate::events;
use crate::exit::{self, bail};
use crate::hoststate::{self, MutationMode};
use crate::install::{self, InstallCandidate, InstallOpts};
use crate::manifest::ModuleReq;
use crate::registry::{self, Registry};

pub(crate) struct Item {
    /// What the package must contain; None for a file or folder someone named.
    pub id: Option<String>,
    pub source: PathBuf,
    pub opts: InstallOpts,
    pub expects: Expects,
}

/// The installed version an item was planned for. Checked once nobody else can
/// change it: things may have moved on while the package was downloading.
pub(crate) enum Expects {
    Anything,
    Absent,
    Exactly(Version),
    /// Absent counts as older.
    OlderThan(Version),
}

impl Expects {
    fn hold(&self, installed: Option<&Version>) -> bool {
        match self {
            Expects::Anything => true,
            Expects::Absent => installed.is_none(),
            Expects::Exactly(version) => installed == Some(version),
            Expects::OlderThan(version) => installed.is_none_or(|now| now < version),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum OnFailure {
    /// The items need each other: all of them or none.
    Stop,
    /// One bad package must not hold up the others.
    Continue,
}

#[derive(Default)]
pub(crate) struct Outcome {
    /// Modules that were not there before, in install order.
    pub added: Vec<String>,
    pub updated: Vec<String>,
    pub failed: Vec<(String, anyhow::Error)>,
}

impl Outcome {
    pub fn report(&self) {
        events::set_data(json!({ "added": self.added, "updated": self.updated }));
    }

    pub fn into_result(self) -> Result<()> {
        self.failed.into_iter().next().map_or(Ok(()), |f| Err(f.1))
    }
}

/// Install one payload folder or package file.
pub(crate) fn install_one(source: &Path, opts: &InstallOpts) -> Result<()> {
    let item = Item {
        id: None,
        source: source.to_path_buf(),
        opts: opts.clone(),
        expects: Expects::Anything,
    };
    let outcome = run(vec![item], OnFailure::Stop)?;
    outcome.report();
    outcome.into_result()
}

/// An error means that nothing was changed. What went wrong after that is in
/// the outcome.
pub(crate) fn run(items: Vec<Item>, on_failure: OnFailure) -> Result<Outcome> {
    let mutation = hoststate::mutation_preflight(MutationMode::Normal)?;
    let before = registry::load()?;
    install::reject_wiped_tree(&before)?;
    let mut outcome = Outcome::default();

    let mut read: Vec<(InstallCandidate, InstallOpts)> = Vec::new();
    for item in items {
        let installed = item.id.as_ref().and_then(|id| before.get(id));
        let version = installed.and_then(|module| module.manifest.semver().ok());
        if !item.expects.hold(version.as_ref()) {
            println!(
                "{}: changed in the meantime, skipping",
                item.id.unwrap_or_default()
            );
            continue;
        }
        match read_package(&item) {
            Ok(candidate) => read.push((candidate, item.opts)),
            Err(error) if on_failure == OnFailure::Continue => {
                outcome.failed.push((item.id.unwrap_or_default(), error));
            }
            Err(error) => return Err(error),
        }
    }

    let mut after = before.clone();
    let mut ready = Vec::new();
    for (candidate, opts) in needed_first(read) {
        match install::rehearse(&candidate, &opts, &after, mutation.host()) {
            Ok(Some(next)) => {
                after = next;
                ready.push((candidate, opts));
            }
            Ok(None) => {}
            Err(error) if on_failure == OnFailure::Continue => {
                outcome.failed.push((candidate.manifest.id, error));
            }
            Err(error) => return Err(error),
        }
    }
    install::require_consent(&open_questions(&ready, &before))?;

    for (candidate, opts) in ready {
        let id = candidate.manifest.id.clone();
        match install::install_candidate(candidate, &opts, &mutation) {
            Ok(()) if before.get(&id).is_some() => outcome.updated.push(id),
            Ok(()) => outcome.added.push(id),
            Err(error) => {
                outcome.failed.push((id, error));
                if on_failure == OnFailure::Stop {
                    break;
                }
            }
        }
    }
    if !outcome.added.is_empty() || !outcome.updated.is_empty() {
        let registry = registry::load()?;
        for line in newly_unmet(&before, &registry) {
            eprintln!("warning: {line}");
        }
        install::reload_and_reconcile(&registry)?;
    }
    Ok(outcome)
}

fn read_package(item: &Item) -> Result<InstallCandidate> {
    let candidate = install::load_candidate(&item.source, &item.opts)?;
    match &item.id {
        Some(id) if *id != candidate.manifest.id => Err(bail(
            exit::INTEGRITY,
            format!(
                "the package offered as {id:?} contains {:?}",
                candidate.manifest.id
            ),
        )),
        _ => Ok(candidate),
    }
}

/// A cycle keeps its order; the dependency check then says what is wrong.
fn needed_first(
    mut waiting: Vec<(InstallCandidate, InstallOpts)>,
) -> Vec<(InstallCandidate, InstallOpts)> {
    let mut sorted = Vec::new();
    while !waiting.is_empty() {
        let next = waiting
            .iter()
            .position(|(candidate, _)| {
                let needs = &candidate.manifest.requires.modules;
                !waiting
                    .iter()
                    .any(|(other, _)| needs.iter().any(|need| need.id == other.manifest.id))
            })
            .unwrap_or(0);
        sorted.push(waiting.remove(next));
    }
    sorted
}

fn open_questions(
    ready: &[(InstallCandidate, InstallOpts)],
    before: &Registry,
) -> BTreeMap<String, Vec<String>> {
    ready
        .iter()
        .map(|(candidate, opts)| {
            let id = &candidate.manifest.id;
            let open = opts
                .consent
                .open_questions(candidate.patch_records.keys(), before.get(id));
            (id.clone(), open)
        })
        .collect()
}

pub(crate) fn meets(need: &ModuleReq, version: &Version) -> bool {
    semver::VersionReq::parse(&need.version_req).is_ok_and(|wanted| wanted.matches(version))
}

/// Modules whose requirement held before and no longer does: a new version of
/// one module can be too new for another.
fn newly_unmet(before: &Registry, after: &Registry) -> Vec<String> {
    let version = |registry: &Registry, id: &str| {
        registry
            .get(id)
            .and_then(|module| module.manifest.semver().ok())
    };
    let mut lines = Vec::new();
    for module in &after.modules {
        for need in &module.manifest.requires.modules {
            let Some(now) = version(after, &need.id) else {
                continue;
            };
            let held = version(before, &need.id).is_some_and(|then| meets(need, &then));
            if held && !meets(need, &now) {
                lines.push(format!(
                    "{} needs {} {}, which is {now} now",
                    module.manifest.id, need.id, need.version_req
                ));
            }
        }
    }
    lines
}
