//! `iimod update`: federated module updates.
//!
//! Every module may record an `origin` — the URL of a static index.json —
//! at install time (`iimod install --origin <url>`). Update walks the
//! registry, fetches each distinct origin once, compares semver, downloads
//! newer packages, verifies their sha256 against the index, and hands them
//! to the ordinary transactional install pipeline. No daemon, no central
//! repository, no protocol change: origins live in the registry (schema v2),
//! manifests are untouched.
//!
//! Transport is the system `curl` (declared project dependency of this tool,
//! universal on the target distro). https:// and file:// only — file origins
//! exist for LAN shares and offline tests.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde_json::json;

use anyhow::{Context, Result};
use serde::Deserialize;

use crate::batch::{self, Expects, Item, OnFailure, Outcome};
use crate::catalog::{self, Catalog};
use crate::events;
use crate::exit::{self, bail};
use crate::install::{self, Consent, InstallOpts};
use crate::manifest::ModuleReq;
use crate::ops;
use crate::registry::{self, InstalledModule, Registry};
use crate::scratch::Scratch;

pub(crate) const INDEX_MAX_BYTES: u64 = 1024 * 1024; // an index is small; 1 MiB is generous
const CURL_TIMEOUT_SECS: u32 = 60;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Index {
    index_version: u32,
    modules: BTreeMap<String, IndexEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct IndexEntry {
    version: String,
    /// Absolute, or relative to the index URL's directory.
    url: String,
    sha256: String,
}

pub(crate) fn check_url_scheme(url: &str) -> Result<()> {
    if url.starts_with("https://") || url.starts_with("file://") {
        Ok(())
    } else {
        Err(bail(
            exit::USAGE,
            format!("origin {url:?}: only https:// and file:// URLs are supported"),
        ))
    }
}

/// Resolve a possibly-relative package URL against the index URL's directory.
pub(crate) fn resolve_url(index_url: &str, url: &str) -> String {
    // Another scheme is not a file name: leave it for `check_url_scheme`.
    if url.contains("://") {
        return url.to_string();
    }
    match index_url.rfind('/') {
        Some(i) => format!("{}/{}", &index_url[..i], url),
        None => url.to_string(),
    }
}

fn curl(max_bytes: u64) -> std::process::Command {
    let mut curl = std::process::Command::new("curl");
    curl.args([
        "--fail",
        "--silent",
        "--show-error",
        "--location",
        "--proto",
        "=https,file",
        "--max-time",
        &CURL_TIMEOUT_SECS.to_string(),
        "--max-filesize",
        &max_bytes.to_string(),
    ]);
    curl
}

/// Best effort, in parallel: the caller checks what arrived.
pub(crate) fn curl_fetch_all(jobs: &[(String, PathBuf)], max_bytes: u64) {
    let mut curl = curl(max_bytes);
    curl.arg("--parallel");
    for (url, out) in jobs {
        if check_url_scheme(url).is_ok() {
            curl.arg("--output").arg(out).arg(url);
        }
    }
    let _ = curl.status();
}

pub(crate) fn curl_fetch(url: &str, out: &Path, max_bytes: u64) -> Result<()> {
    check_url_scheme(url)?;
    let status = curl(max_bytes)
        .arg("--output")
        .arg(out)
        .arg(url)
        .status()
        .context("running curl (is curl installed?)")?;
    if !status.success() {
        return Err(exit::network(format!(
            "curl failed for {url} (exit {:?})",
            status.code()
        )));
    }
    let len = std::fs::metadata(out).map(|m| m.len()).unwrap_or(0);
    if len == 0 || len > max_bytes {
        return Err(exit::network(format!(
            "fetched {url}: implausible size {len} bytes"
        )));
    }
    Ok(())
}

fn fetch_index(origin: &str, tmp: &Path) -> Result<Index> {
    let file = tmp.join("index.json");
    curl_fetch(origin, &file, INDEX_MAX_BYTES)?;
    let bytes = std::fs::read(&file)?;
    let index: Index = serde_json::from_slice(&bytes)
        .map_err(|e| bail(exit::VALIDATION, format!("origin {origin}: bad index: {e}")))?;
    if index.index_version != 1 {
        return Err(bail(
            exit::VALIDATION,
            format!(
                "origin {origin}: indexVersion {} unsupported (this build supports 1)",
                index.index_version
            ),
        ));
    }
    Ok(index)
}

struct Candidate {
    id: String,
    installed: semver::Version,
    available: semver::Version,
    package_url: String,
    sha256: String,
    tier_b: bool,
    /// None keeps the recorded one.
    new_origin: Option<String>,
}

pub struct UpdateOpts {
    /// Empty: every module with an origin.
    pub ids: Vec<String>,
    pub consent: Consent,
    pub dry_run: bool,
    pub max_size: u64,
}

type Failures = Vec<(String, anyhow::Error)>;

pub fn cmd_update(opts: &UpdateOpts) -> Result<()> {
    let reg = registry::load()?;
    let targets = wanted_modules(&reg, &opts.ids)?;
    let mut catalog = LazyCatalog::default();
    let scratch = Scratch::new("update")?;
    let tmp = scratch.path();
    // One dead server or broken package must not hold up the other modules.
    let mut failed: Failures = Vec::new();
    let mut indexes: BTreeMap<String, Result<Index>> = BTreeMap::new();
    let mut candidates: Vec<Candidate> = Vec::new();
    let mut skipped_no_origin = 0u32;

    for module in targets {
        let id = &module.manifest.id;
        let found = match &module.origin {
            Some(origin) => {
                let index = indexes
                    .entry(origin.clone())
                    .or_insert_with(|| fetch_index(origin, tmp));
                from_index(module, origin, index)
            }
            None if opts.ids.is_empty() => {
                skipped_no_origin += 1;
                continue;
            }
            // Installed from a file, but asked for by name.
            None => from_catalog(module, &mut catalog),
        };
        match found {
            Ok(Some(candidate)) => candidates.push(candidate),
            Ok(None) => {}
            Err(error) => failed.push((id.clone(), error)),
        }
    }

    for c in &candidates {
        println!(
            "{} {} → {}{}",
            c.id,
            c.installed,
            c.available,
            if c.tier_b { "  [Tier B]" } else { "" }
        );
    }
    let mut outcome = Outcome::default();
    if !opts.dry_run && !candidates.is_empty() {
        let items = download(&candidates, &reg, &mut catalog, opts, tmp, &mut failed);
        outcome = batch::run(items, OnFailure::Continue)?;
        failed.append(&mut outcome.failed);
        // Its own origin failed, and it came along from the catalog.
        failed.retain(|(id, _)| !outcome.updated.contains(id));
    }

    events::set_data(json!({
        "updates": candidates.iter().map(|c| json!({
            "id": c.id,
            "installed": c.installed.to_string(),
            "available": c.available.to_string(),
            "tierB": c.tier_b,
        })).collect::<Vec<_>>(),
        "added": outcome.added,
        "updated": outcome.updated,
        "failed": failed.iter().map(|(id, error)| json!({
            "id": id,
            "kind": exit::kind_of(error),
            "message": error.to_string(),
        })).collect::<Vec<_>>(),
    }));
    if !failed.is_empty() {
        for (id, error) in failed.iter().skip(1) {
            eprintln!("• {id}: {error}");
        }
        return Err(failed.remove(0).1);
    }
    if candidates.is_empty() {
        println!(
            "✓ everything up to date{}",
            if skipped_no_origin > 0 {
                format!(" ({skipped_no_origin} module(s) without origin not checked)")
            } else {
                String::new()
            }
        );
    } else if !opts.dry_run {
        println!("✓ updated {} module(s)", outcome.updated.len());
    }
    Ok(())
}

fn wanted_modules<'a>(reg: &'a Registry, ids: &[String]) -> Result<Vec<&'a InstalledModule>> {
    if ids.is_empty() {
        return Ok(reg.modules.iter().collect());
    }
    if let Some(unknown) = ids.iter().find(|id| reg.get(id).is_none()) {
        return Err(bail(exit::USAGE, format!("no such module: {unknown}")));
    }
    Ok(reg
        .modules
        .iter()
        .filter(|module| ids.contains(&module.manifest.id))
        .collect())
}

fn from_index(
    module: &InstalledModule,
    origin: &str,
    index: &Result<Index>,
) -> Result<Option<Candidate>> {
    let id = &module.manifest.id;
    let index = index.as_ref().map_err(exit::again)?;
    let Some(entry) = index.modules.get(id) else {
        eprintln!("• {id}: not listed by its origin, skipping");
        return Ok(None);
    };
    let installed = module.manifest.semver()?;
    let available = semver::Version::parse(&entry.version).map_err(|e| {
        bail(
            exit::VALIDATION,
            format!("origin lists bad version for {id}: {e}"),
        )
    })?;
    Ok((available > installed).then(|| Candidate {
        id: id.clone(),
        installed,
        available,
        package_url: resolve_url(origin, &entry.url),
        sha256: entry.sha256.to_lowercase(),
        tier_b: module.manifest.is_tier_b(),
        new_origin: None,
    }))
}

/// The catalog, read only when an update needs it.
#[derive(Default)]
struct LazyCatalog {
    loaded: Option<Result<Catalog>>,
    refreshed: bool,
}

impl LazyCatalog {
    fn get(&mut self) -> Result<&Catalog> {
        self.loaded
            .get_or_insert_with(|| catalog::load(false))
            .as_ref()
            .map_err(exit::again)
    }

    /// Look on the server once instead of trusting the cached copy. False when
    /// that brings nothing new.
    fn refresh(&mut self) -> bool {
        if self.refreshed {
            return false;
        }
        self.refreshed = true;
        match catalog::load(true) {
            Ok(catalog) => {
                self.loaded = Some(Ok(catalog));
                true
            }
            Err(_) => false,
        }
    }
}

fn from_catalog(module: &InstalledModule, catalog: &mut LazyCatalog) -> Result<Option<Candidate>> {
    let id = &module.manifest.id;
    let catalog = catalog.get()?;
    let Some(entry) = catalog.get(id) else {
        return Err(bail(
            exit::USAGE,
            format!("{id} has no recorded origin; reinstall with --origin <index-url>"),
        ));
    };
    let installed = module.manifest.semver()?;
    Ok((entry.version > installed).then(|| Candidate {
        id: id.clone(),
        installed,
        available: entry.version.clone(),
        package_url: entry.url.clone(),
        sha256: entry.sha256.clone(),
        tier_b: module.manifest.is_tier_b(),
        new_origin: Some(catalog.index_url.clone()),
    }))
}

/// Everything is on disk before the first change, so the installs follow each
/// other closely. Includes what the new versions need and nobody has yet.
fn download(
    candidates: &[Candidate],
    reg: &Registry,
    catalog: &mut LazyCatalog,
    opts: &UpdateOpts,
    tmp: &Path,
    failed: &mut Failures,
) -> Vec<Item> {
    let install_opts = |origin: Option<String>| InstallOpts {
        consent: opts.consent.clone(),
        max_size: opts.max_size,
        origin,
        ..Default::default()
    };
    let mut fetched: Vec<Fetched> = Vec::new();
    for c in candidates {
        events::stage(&c.id, "download");
        let package = fetch_package(c, tmp, opts.max_size)
            .and_then(|file| Ok((ops::read_needs(&file, opts.max_size)?, file)));
        match package {
            Ok((needs, file)) => fetched.push((c, needs, file)),
            Err(error) => failed.push((c.id.clone(), error)),
        }
    }

    // One catalog for the whole plan. If it lacks something, the cached copy
    // may be behind what the indexes offer.
    let (mut along, mut uncovered) = plan_along(reg, &fetched, catalog);
    if !uncovered.is_empty() && catalog.refresh() {
        (along, uncovered) = plan_along(reg, &fetched, catalog);
    }
    let mut items: Vec<Item> = fetched
        .into_iter()
        .filter(|(c, _, _)| !uncovered.iter().any(|(id, _)| *id == c.id))
        .map(|(c, _, file)| Item {
            id: Some(c.id.clone()),
            source: file,
            opts: install_opts(c.new_origin.clone()),
            // Removed or updated by someone else: not ours any more.
            expects: Expects::Exactly(Some(c.installed.clone())),
            needed_by: Vec::new(),
        })
        .collect();
    failed.append(&mut uncovered);
    for extra in along.extras {
        let id = &extra.entry.id;
        events::stage(id, "download");
        match catalog::fetch_package(&extra.entry, tmp, opts.max_size) {
            Ok(file) => items.push(Item {
                id: Some(id.clone()),
                source: file,
                opts: install_opts(Some(extra.index_url)),
                expects: Expects::Exactly(reg.version(id)),
                needed_by: extra.needed_by,
            }),
            Err(error) => failed.push((id.clone(), error)),
        }
    }
    items
}

type Fetched<'a> = (&'a Candidate, Vec<ModuleReq>, PathBuf);

/// What has to come along, and the updates for which that is not possible.
fn plan_along<'a>(
    reg: &'a Registry,
    fetched: &[Fetched<'a>],
    catalog: &mut LazyCatalog,
) -> (Along<'a>, Failures) {
    let mut along = Along::new(reg, fetched.iter().map(|(c, _, _)| *c));
    let mut uncovered = Vec::new();
    for (c, needs, _) in fetched {
        match along.with(&c.id, needs, catalog) {
            Ok(next) => along = next,
            Err(error) => uncovered.push((c.id.clone(), error)),
        }
    }
    (along, uncovered)
}

/// A module that comes along because an update needs it.
#[derive(Clone)]
struct Extra {
    entry: catalog::Entry,
    index_url: String,
    needed_by: Vec<String>,
}

/// What the updates bring with them.
#[derive(Clone)]
struct Along<'a> {
    reg: &'a Registry,
    updating: Vec<&'a str>,
    /// What will be there afterwards.
    versions: BTreeMap<String, semver::Version>,
    extras: Vec<Extra>,
}

impl<'a> Along<'a> {
    fn new(reg: &'a Registry, updates: impl Iterator<Item = &'a Candidate>) -> Along<'a> {
        let mut along = Along {
            reg,
            updating: Vec::new(),
            versions: reg
                .modules
                .iter()
                .filter_map(|m| Some((m.manifest.id.clone(), m.manifest.semver().ok()?)))
                .collect(),
            extras: Vec::new(),
        };
        for c in updates {
            along.updating.push(&c.id);
            along.versions.insert(c.id.clone(), c.available.clone());
        }
        along
    }

    /// The same with everything `who` needs, or why that is not possible.
    fn with(&self, who: &str, needs: &[ModuleReq], catalog: &mut LazyCatalog) -> Result<Along<'a>> {
        let mut next = self.clone();
        next.cover(who, needs, catalog)?;
        Ok(next)
    }

    fn cover(&mut self, who: &str, needs: &[ModuleReq], catalog: &mut LazyCatalog) -> Result<()> {
        for need in needs {
            // It has an update of its own, or the installed one would do.
            // Which of them go in is not known yet; the batch sees what fits
            // together.
            let installed = self.reg.version(&need.id);
            if self.updating.contains(&need.id.as_str())
                || installed.is_some_and(|now| batch::meets(need, &now))
            {
                continue;
            }
            let there = self.versions.get(&need.id);
            if there.is_some_and(|version| batch::meets(need, version)) {
                if let Some(extra) = self.extras.iter_mut().find(|e| e.entry.id == need.id) {
                    extra.needed_by.push(who.to_string());
                }
                continue;
            }
            let catalog_now = catalog.get()?;
            let index_url = catalog_now.index_url.clone();
            // Not a word about what else goes in: that is not known yet.
            let refuse = |why: String| {
                let (id, wanted) = (&need.id, &need.version_req);
                Err(bail(
                    exit::DEPENDENCY,
                    format!("{who} needs {id} {wanted}, {why}"),
                ))
            };
            let entry = match catalog_now.get(&need.id) {
                _ if catalog_now.is_from_elsewhere(self.reg, &need.id) => {
                    return refuse("which has another origin than the catalog".into());
                }
                None => return refuse("which is not in the catalog".into()),
                Some(entry) if !batch::meets(need, &entry.version) => {
                    return refuse(format!("and the catalog has {}", entry.version));
                }
                Some(entry) if there.is_some_and(|now| entry.version <= *now) => {
                    return refuse(format!("and only the older {} would do", entry.version));
                }
                Some(entry) => entry.clone(),
            };
            self.versions.insert(need.id.clone(), entry.version.clone());
            let further = entry.requires.modules.clone();
            self.extras.push(Extra {
                entry,
                index_url,
                needed_by: vec![who.to_string()],
            });
            self.cover(&need.id, &further, catalog)?;
        }
        Ok(())
    }
}

fn fetch_package(candidate: &Candidate, tmp: &Path, max_size: u64) -> Result<PathBuf> {
    let file = tmp.join(format!("{}-{}.iimod", candidate.id, candidate.available));
    curl_fetch(&candidate.package_url, &file, max_size)?;
    install::require_sha256(&file, &candidate.sha256, &candidate.id)?;
    Ok(file)
}
