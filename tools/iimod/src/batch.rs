//! Installs that belong together: a module with what it needs, all updates,
//! everything one removal took away.
//!
//! One lock covers all of them. Every package is read and tried out before the
//! first of them changes anything, a module goes in after the ones it needs,
//! and the shell reloads once.

use std::path::{Path, PathBuf};

use anyhow::Result;
use semver::Version;
use serde_json::json;

use crate::events;
use crate::exit::{self, bail};
use crate::hoststate::{self, HostBundle, MutationMode};
use crate::install::{self, InstallCandidate, InstallOpts};
use crate::manifest::ModuleReq;
use crate::registry::{self, Registry};
use crate::session;
use crate::store;

const BACKUPS_TO_KEEP: usize = 10;

pub(crate) struct Item {
    /// What the package must contain; None for a file or folder someone named.
    pub id: Option<String>,
    pub source: PathBuf,
    pub opts: InstallOpts,
    pub expects: Expects,
    /// The modules this one only comes along for. Without them it stays out,
    /// and it may not break a module that is not part of this.
    pub needed_by: Vec<String>,
}

/// The installed version an item was planned for. Checked once nobody else can
/// change it: things may have moved on while the package was downloading.
pub(crate) enum Expects {
    Anything,
    /// None: not installed.
    Exactly(Option<Version>),
    /// Not installed counts as older.
    OlderThan(Version),
}

impl Expects {
    fn hold(&self, installed: Option<&Version>) -> bool {
        match self {
            Expects::Anything => true,
            Expects::Exactly(version) => installed == version.as_ref(),
            Expects::OlderThan(version) => installed.is_none_or(|now| now < version),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum OnFailure {
    /// The items need each other: all of them or none. Every failure is an
    /// error, and nothing has changed then.
    Stop,
    /// One bad package must not hold up the others.
    Continue,
}

#[derive(Default)]
pub(crate) struct Outcome {
    /// Modules that were not there before, in install order.
    pub added: Vec<String>,
    pub updated: Vec<String>,
    /// Only with `OnFailure::Continue`.
    pub failed: Vec<(String, anyhow::Error)>,
}

impl Outcome {
    pub fn report(&self) {
        events::set_data(json!({ "added": self.added, "updated": self.updated }));
    }
}

struct Package {
    candidate: InstallCandidate,
    opts: InstallOpts,
    needed_by: Vec<String>,
}

impl Package {
    fn id(&self) -> &str {
        &self.candidate.manifest.id
    }
}

/// Install one payload folder or package file.
pub(crate) fn install_one(source: &Path, opts: &InstallOpts) -> Result<()> {
    let item = Item {
        id: None,
        source: source.to_path_buf(),
        opts: opts.clone(),
        expects: Expects::Anything,
        needed_by: Vec::new(),
    };
    run(vec![item], OnFailure::Stop)?.report();
    Ok(())
}

/// An error means that nothing has changed.
pub(crate) fn run(items: Vec<Item>, on_failure: OnFailure) -> Result<Outcome> {
    let mutation = hoststate::mutation_preflight(MutationMode::Normal)?;
    let before = registry::load()?;
    install::reject_wiped_tree(&before)?;
    let mut outcome = Outcome::default();

    let packages = needed_first(read_all(items, &before, on_failure, &mut outcome)?);
    let (chosen, failed) = settle(&packages, &before, mutation.host(), on_failure)?;
    for (index, error) in failed {
        outcome.failed.push((packages[index].id().into(), error));
    }
    let packages: Vec<Package> = packages
        .into_iter()
        .enumerate()
        .filter(|(index, _)| chosen.contains(index))
        .map(|(_, package)| package)
        .collect();
    install::require_consent(&open_questions(&packages, &before))?;

    let mut done = Vec::new();
    for package in packages {
        let id = package.id().to_string();
        // Reading the packages took time, and so does each install.
        let unlocked = if done.is_empty() {
            session::refuse_if_locked()
        } else {
            session::wait_until_unlocked();
            Ok(())
        };
        match unlocked
            .and_then(|()| install::install_candidate(package.candidate, &package.opts, &mutation))
        {
            Ok(Some(installed)) => {
                if before.get(&id).is_some() {
                    outcome.updated.push(id);
                } else {
                    outcome.added.push(id);
                }
                if on_failure == OnFailure::Stop {
                    done.push(installed);
                }
            }
            Ok(None) => {}
            Err(error) if on_failure == OnFailure::Continue => outcome.failed.push((id, error)),
            Err(error) => {
                if !done.is_empty() {
                    session::wait_until_unlocked();
                }
                done.iter().rev().for_each(install::Installed::undo);
                return Err(error);
            }
        }
    }
    // Not between the installs: undoing them needs their backups.
    store::prune_backups(BACKUPS_TO_KEEP)?;
    if !outcome.added.is_empty() || !outcome.updated.is_empty() {
        let after = registry::load()?;
        for unmet in newly_unmet(&before, &after) {
            eprintln!("warning: {}", unmet.text);
        }
        install::reload_and_reconcile(&after)?;
    }
    Ok(outcome)
}

fn read_all(
    items: Vec<Item>,
    before: &Registry,
    on_failure: OnFailure,
    outcome: &mut Outcome,
) -> Result<Vec<Package>> {
    let mut packages: Vec<Package> = Vec::new();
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
            Ok(candidate) if packages.iter().any(|p| p.id() == candidate.manifest.id) => {
                return Err(bail(
                    exit::INTERNAL,
                    format!("{} is planned twice", candidate.manifest.id),
                ));
            }
            Ok(candidate) => packages.push(Package {
                candidate,
                opts: item.opts,
                needed_by: item.needed_by,
            }),
            Err(error) if on_failure == OnFailure::Continue => {
                outcome.failed.push((item.id.unwrap_or_default(), error));
            }
            Err(error) => return Err(error),
        }
    }
    Ok(packages)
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
fn needed_first(mut waiting: Vec<Package>) -> Vec<Package> {
    let mut sorted = Vec::new();
    while !waiting.is_empty() {
        let next = waiting
            .iter()
            .position(|package| {
                let needs = &package.candidate.manifest.requires.modules;
                !waiting
                    .iter()
                    .any(|other| needs.iter().any(|need| need.id == other.id()))
            })
            .unwrap_or(0);
        sorted.push(waiting.remove(next));
    }
    sorted
}

/// Packages by their index; `all` has the needed ones first, so every sorted
/// choice does too.
type Choice = Vec<usize>;
type Failures = Vec<(usize, anyhow::Error)>;

/// Which packages go in together, and why the others do not.
fn settle(
    all: &[Package],
    before: &Registry,
    host: &HostBundle,
    on_failure: OnFailure,
) -> Result<(Choice, Failures)> {
    let mut chosen = needed(all, (0..all.len()).collect());
    let mut news = loop {
        match rehearse(all, &chosen, before, host) {
            Ok(news) => break news,
            Err((_, error)) if on_failure == OnFailure::Stop => return Err(error),
            Err((index, _)) => {
                chosen.retain(|other| *other != index);
                chosen = needed(all, chosen);
            }
        }
    };
    // What one of them stumbled over may be out itself by now. The reasons
    // are those of the last round, so they are true of what goes in.
    'again: loop {
        let mut failed = Failures::new();
        for index in 0..all.len() {
            if !all[index].needed_by.is_empty() || chosen.contains(&index) {
                continue;
            }
            match widen(all, &chosen, index, before, host) {
                Ok(bigger) => {
                    (chosen, news) = bigger;
                    continue 'again;
                }
                Err(reasons) => {
                    for (index, error) in reasons {
                        if !failed.iter().any(|(known, _)| *known == index) {
                            failed.push((index, error));
                        }
                    }
                }
            }
        }
        return Ok((news, failed));
    }
}

/// Adds a package and what comes along for it to the choice. Gives that
/// choice and those of it that are not installed already, or what does not
/// fit: the package, and before it what it would have brought.
fn widen(
    all: &[Package],
    chosen: &Choice,
    index: usize,
    before: &Registry,
    host: &HostBundle,
) -> std::result::Result<(Choice, Choice), Failures> {
    let mut failed = Failures::new();
    let mut wider: Choice = (0..all.len())
        .filter(|i| *i == index || chosen.contains(i) || !all[*i].needed_by.is_empty())
        .collect();
    loop {
        wider = needed(all, wider);
        match rehearse(all, &wider, before, host) {
            Ok(news) => return Ok((wider, news)),
            Err((other, error)) if other != index && !chosen.contains(&other) => {
                failed.push((other, error));
                wider.retain(|i| *i != other);
            }
            Err((other, error)) => {
                let reason = if other == index {
                    error
                } else {
                    let text = format!("{} does not go in with it: {error}", all[other].id());
                    bail(exit::code_of(&error), text)
                };
                failed.push((index, reason));
                return Err(failed);
            }
        }
    }
}

/// Without those that only come along for a module that is not in the choice.
fn needed(all: &[Package], mut chosen: Choice) -> Choice {
    loop {
        let ids: Vec<&str> = chosen.iter().map(|index| all[*index].id()).collect();
        let kept: Choice = chosen
            .iter()
            .copied()
            .filter(|index| {
                let needed_by = &all[*index].needed_by;
                needed_by.is_empty() || needed_by.iter().any(|id| ids.contains(&id.as_str()))
            })
            .collect();
        if kept.len() == chosen.len() {
            return kept;
        }
        chosen = kept;
    }
}

/// Those that are not installed already, or the first package that cannot go
/// in and why.
fn rehearse(
    all: &[Package],
    chosen: &Choice,
    before: &Registry,
    host: &HostBundle,
) -> std::result::Result<Choice, (usize, anyhow::Error)> {
    let mut after = before.clone();
    let mut news = Vec::new();
    for index in chosen {
        let package = &all[*index];
        match install::rehearse(&package.candidate, &package.opts, &after, host) {
            Ok(Some(next)) => {
                after = next;
                news.push(*index);
            }
            Ok(None) => {}
            Err(error) => return Err((*index, error)),
        }
    }
    for unmet in newly_unmet(before, &after) {
        let culprit = chosen
            .iter()
            .find(|index| !all[**index].needed_by.is_empty() && all[**index].id() == unmet.need);
        if let Some(index) = culprit {
            return Err((*index, bail(exit::DEPENDENCY, unmet.text)));
        }
    }
    Ok(news)
}

fn open_questions(packages: &[Package], before: &Registry) -> Vec<(String, Vec<String>)> {
    packages
        .iter()
        .map(|package| {
            let open = package.opts.consent.open_questions(
                package.candidate.patch_records.keys(),
                before.get(package.id()),
            );
            (package.id().to_string(), open)
        })
        .collect()
}

pub(crate) fn meets(need: &ModuleReq, version: &Version) -> bool {
    semver::VersionReq::parse(&need.version_req).is_ok_and(|wanted| wanted.matches(version))
}

struct Unmet {
    need: String,
    text: String,
}

/// Requirements that held before and no longer do: a new version of one module
/// can be too new for another.
fn newly_unmet(before: &Registry, after: &Registry) -> Vec<Unmet> {
    let version = |registry: &Registry, id: &str| {
        registry
            .get(id)
            .and_then(|module| module.manifest.semver().ok())
    };
    let mut found = Vec::new();
    for module in &after.modules {
        for need in &module.manifest.requires.modules {
            let Some(now) = version(after, &need.id) else {
                continue;
            };
            let held = version(before, &need.id).is_some_and(|then| meets(need, &then));
            if held && !meets(need, &now) {
                found.push(Unmet {
                    need: need.id.clone(),
                    text: format!(
                        "{} needs {} {}, and this brings {now}",
                        module.manifest.id, need.id, need.version_req
                    ),
                });
            }
        }
    }
    found
}
