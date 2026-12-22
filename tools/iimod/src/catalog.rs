//! The module catalog: what the store offers, `iimod search`, and how
//! `iimod install <id>` finds a package.
//!
//! `catalog.json` is generated next to `index.json` when a release is
//! published. It is kept in the cache for six hours; an older copy is used at
//! once and refreshed, and it stays usable without a network. Unknown fields
//! are ignored and an entry this build cannot use is left out, so the catalog
//! can grow without breaking installed versions.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::events;
use crate::exit::{self, bail};
use crate::manifest::{self, LocalizedString, ModuleReq, SystemReq};
use crate::ops;
use crate::paths;
use crate::registry::{self, Registry};
use crate::store;
use crate::update;

const DEFAULT_URL: &str = "https://ii.n1cat.xyz/catalog.json";
const CATALOG_VERSION: u64 = 1;
const CATALOG_MAX_BYTES: u64 = 4 * 1024 * 1024;
const PICTURE_MAX_BYTES: u64 = 2 * 1024 * 1024;
const MAX_AGE_SECS: u64 = 6 * 60 * 60;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub name: LocalizedString,
    pub about: LocalizedString,
    #[serde(default, rename = "where")]
    pub place: Option<LocalizedString>,
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    pub version: semver::Version,
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub authors: Vec<String>,
    #[serde(default)]
    pub license: Option<String>,
    #[serde(default)]
    pub slots: Vec<String>,
    #[serde(default)]
    pub settings: bool,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default)]
    pub requires: EntryRequires,
    #[serde(default)]
    pub patches: Vec<String>,
    #[serde(default)]
    pub repo: Option<String>,
    #[serde(default)]
    pub docs: LocalizedString,
    #[serde(default)]
    pub shots: Vec<String>,
    #[serde(default)]
    pub pill: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct EntryRequires {
    #[serde(default)]
    pub modules: Vec<ModuleReq>,
    #[serde(default)]
    pub system: Vec<SystemReq>,
}

#[derive(Debug, Clone, Deserialize)]
struct Picture {
    width: u32,
    height: u32,
    /// palette → file
    files: BTreeMap<String, PictureFile>,
}

#[derive(Debug, Clone, Deserialize)]
struct PictureFile {
    url: String,
    sha256: String,
}

#[derive(Debug, Clone)]
pub struct Catalog {
    /// Where updates of these modules are looked up: recorded as their origin.
    pub index_url: String,
    categories: BTreeMap<String, LocalizedString>,
    category_order: Vec<String>,
    palettes: BTreeMap<String, String>,
    pub modules: Vec<Entry>,
    /// picture → locale → file set
    previews: BTreeMap<String, BTreeMap<String, Picture>>,
}

/// What is on disk: the catalog as fetched, plus the indexes of installed
/// modules that come from somewhere else.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cached {
    url: String,
    fetched_at: u64,
    catalog: Value,
    #[serde(default)]
    other_indexes: BTreeMap<String, Value>,
}

pub fn catalog_url() -> String {
    std::env::var("IIMOD_CATALOG_URL").unwrap_or_else(|_| DEFAULT_URL.to_string())
}

fn is_sha256(text: &str) -> bool {
    text.len() == 64
        && text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn parse(value: &Value, base: &str) -> Result<Catalog> {
    let version = value["catalogVersion"].as_u64();
    if version != Some(CATALOG_VERSION) {
        return Err(bail(
            exit::PROTOCOL,
            format!("catalog {base}: catalogVersion {version:?} unsupported (this build reads {CATALOG_VERSION}); upgrade iimod"),
        ));
    }
    let Some(raw) = value["modules"].as_array() else {
        return Err(bail(
            exit::VALIDATION,
            format!("catalog {base}: no module list"),
        ));
    };
    let modules: Vec<Entry> = raw
        .iter()
        .filter_map(|item| serde_json::from_value::<Entry>(item.clone()).ok())
        .map(|mut entry| {
            entry.url = update::resolve_url(base, &entry.url);
            entry
        })
        .filter(|entry| {
            manifest::is_valid_id(&entry.id)
                && is_sha256(&entry.sha256)
                && update::check_url_scheme(&entry.url).is_ok()
                && entry.name.contains_key("en_US")
        })
        .collect();
    let previews = value["previews"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(name, item)| {
            let mut locales: BTreeMap<String, Picture> =
                serde_json::from_value(item.clone()).ok()?;
            for picture in locales.values_mut() {
                picture.files.retain(|_, file| is_sha256(&file.sha256));
                for file in picture.files.values_mut() {
                    file.url = update::resolve_url(base, &file.url);
                }
            }
            Some((name.clone(), locales))
        })
        .collect();
    let categories = value["categories"].as_object().cloned().unwrap_or_default();
    Ok(Catalog {
        index_url: update::resolve_url(base, value["index"].as_str().unwrap_or("index.json")),
        category_order: categories.keys().cloned().collect(),
        categories: categories
            .into_iter()
            .filter_map(|(id, names)| Some((id, serde_json::from_value(names).ok()?)))
            .collect(),
        palettes: serde_json::from_value(value["palettes"].clone()).unwrap_or_default(),
        modules,
        previews,
    })
}

fn cache_path() -> PathBuf {
    paths::cache_root().join("catalog.json")
}

fn picture_path(sha256: &str) -> PathBuf {
    paths::cache_root()
        .join("previews")
        .join(format!("{sha256}.webp"))
}

fn read_cache() -> Option<(Cached, Catalog)> {
    let cached: Cached = serde_json::from_slice(&std::fs::read(cache_path()).ok()?).ok()?;
    if cached.url != catalog_url() {
        return None;
    }
    let catalog = parse(&cached.catalog, &cached.url).ok()?;
    Some((cached, catalog))
}

fn is_fresh(cached: &Cached, now: u64) -> bool {
    // A clock that went backwards must not keep an old copy fresh forever.
    now >= cached.fetched_at && now - cached.fetched_at < MAX_AGE_SECS
}

fn fetch_json(url: &str, tmp: &Path, max_bytes: u64) -> Result<Value> {
    update::curl_fetch(url, tmp, max_bytes)?;
    serde_json::from_slice(&std::fs::read(tmp)?)
        .map_err(|e| bail(exit::VALIDATION, format!("{url}: not valid JSON: {e}")))
}

fn write_cache(cached: &Cached) -> Result<()> {
    let path = cache_path();
    std::fs::create_dir_all(paths::cache_root())?;
    let tmp = path.with_extension(format!("json.tmp-{}", std::process::id()));
    std::fs::write(&tmp, serde_json::to_vec(cached)?)?;
    std::fs::rename(&tmp, &path)?;
    Ok(())
}

fn refresh(registry: &Registry) -> Result<(Cached, Catalog)> {
    let scratch = crate::scratch::Scratch::new("catalog")?;
    let file = scratch.path().join("index.json");
    let url = catalog_url();
    let raw = fetch_json(&url, &file, CATALOG_MAX_BYTES)?;
    let catalog = parse(&raw, &url)?;
    let mut other_indexes = BTreeMap::new();
    let origins: BTreeSet<&String> = registry
        .modules
        .iter()
        .filter_map(|module| module.origin.as_ref())
        .filter(|origin| **origin != catalog.index_url)
        .collect();
    for origin in origins {
        // Someone else's server being down is no reason to lose the catalog.
        match fetch_json(origin, &file, update::INDEX_MAX_BYTES) {
            Ok(index) => {
                other_indexes.insert(origin.clone(), index);
            }
            Err(error) => eprintln!("• {origin}: {error}"),
        }
    }
    let cached = Cached {
        url,
        fetched_at: registry::now_epoch(),
        catalog: raw,
        other_indexes,
    };
    write_cache(&cached)?;
    prune_pictures(&catalog);
    Ok((cached, catalog))
}

fn prune_pictures(catalog: &Catalog) {
    let known: BTreeSet<String> = catalog
        .previews
        .values()
        .flat_map(|locales| locales.values())
        .flat_map(|picture| picture.files.values())
        .map(|file| format!("{}.webp", file.sha256))
        .collect();
    let Ok(entries) = std::fs::read_dir(paths::cache_root().join("previews")) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.ends_with(".webp") && !known.contains(&name) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Download the package of a catalog entry into `dir`.
pub(crate) fn fetch_package(entry: &Entry, dir: &Path, max_size: u64) -> Result<PathBuf> {
    let file = dir.join(format!("{}-{}.iimod", entry.id, entry.version));
    update::curl_fetch(&entry.url, &file, max_size)?;
    crate::install::require_sha256(&file, &entry.sha256, &entry.id)?;
    Ok(file)
}

/// The catalog for an install: the cached copy while it is fresh.
pub fn load(force_refresh: bool) -> Result<Catalog> {
    if !force_refresh {
        if let Some((cached, catalog)) = read_cache() {
            if is_fresh(&cached, registry::now_epoch()) {
                return Ok(catalog);
            }
        }
    }
    let registry = registry::load()?;
    refresh(&registry).map(|(_, catalog)| catalog)
}

impl Catalog {
    pub fn get(&self, id: &str) -> Option<&Entry> {
        self.modules.iter().find(|entry| entry.id == id)
    }

    /// Whether the installed module gets its updates from another index.
    pub fn is_from_elsewhere(&self, registry: &Registry, id: &str) -> bool {
        registry
            .get(id)
            .and_then(|module| module.origin.as_ref())
            .is_some_and(|origin| *origin != self.index_url)
    }

    /// `id` and every module it needs that is missing or too old, in install
    /// order.
    pub fn install_plan(&self, id: &str, registry: &Registry) -> Result<Vec<&Entry>> {
        let mut plan = Vec::new();
        self.collect_plan(id, registry, &mut plan, &mut Vec::new())?;
        Ok(plan)
    }

    fn collect_plan<'a>(
        &'a self,
        id: &str,
        registry: &Registry,
        plan: &mut Vec<&'a Entry>,
        path: &mut Vec<String>,
    ) -> Result<()> {
        if plan.iter().any(|entry| entry.id == id) {
            return Ok(());
        }
        if path.iter().any(|seen| seen == id) {
            return Err(bail(
                exit::DEPENDENCY,
                format!("modules need each other: {} → {id}", path.join(" → ")),
            ));
        }
        let Some(entry) = self.get(id) else {
            return Err(bail(
                exit::USAGE,
                match path.last() {
                    Some(parent) => {
                        format!("{parent} needs {id:?}, which is not in the catalog")
                    }
                    None => format!(
                        "no file, folder or catalog module named {id:?} (see `iimod search`)"
                    ),
                },
            ));
        };
        path.push(id.to_string());
        for need in &entry.requires.modules {
            let wanted = semver::VersionReq::parse(&need.version_req).map_err(|e| {
                bail(
                    exit::VALIDATION,
                    format!("catalog: {id} needs {}: {e}", need.id),
                )
            })?;
            let installed = registry.version(&need.id);
            if installed
                .as_ref()
                .is_some_and(|version| wanted.matches(version))
            {
                continue;
            }
            if let (Some(installed), Some(offered)) = (&installed, self.get(&need.id)) {
                // Neither back to an older version nor over to another
                // publisher behind someone's back.
                if *installed > offered.version || self.is_from_elsewhere(registry, &need.id) {
                    return Err(bail(
                        exit::DEPENDENCY,
                        format!(
                            "{id} needs {} {}, and {installed} is installed",
                            need.id, need.version_req
                        ),
                    ));
                }
            }
            self.collect_plan(&need.id, registry, plan, path)?;
            let offered = &self.get(&need.id).expect("planned above").version;
            if !wanted.matches(offered) {
                return Err(bail(
                    exit::DEPENDENCY,
                    format!(
                        "{id} needs {} {}, the catalog has {offered}",
                        need.id, need.version_req
                    ),
                ));
            }
        }
        path.pop();
        plan.push(entry);
        Ok(())
    }

    /// The picture set whose accent is closest in hue to `accent`.
    fn palette_for(&self, accent: Option<&str>) -> Option<&str> {
        let target = accent.and_then(hue_of);
        self.palettes
            .iter()
            .map(|(name, colour)| {
                let distance = match (target, hue_of(colour)) {
                    (Some(a), Some(b)) => {
                        let apart = (a - b).abs();
                        apart.min(360.0 - apart)
                    }
                    _ => 360.0,
                };
                (name.as_str(), distance)
            })
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .map(|(name, _)| name)
    }

    /// The files to show for a locale and palette, by picture name.
    fn pictures(&self, look: &Look) -> BTreeMap<&str, (&Picture, &PictureFile)> {
        let palette = self.palette_for(look.accent.as_deref());
        self.previews
            .iter()
            .filter_map(|(name, locales)| {
                let picture = manifest_locale(locales, &look.locale)?;
                let file = palette
                    .and_then(|palette| picture.files.get(palette))
                    .or_else(|| picture.files.values().next())?;
                Some((name.as_str(), (picture, file)))
            })
            .collect()
    }
}

/// The best entry for a locale: itself, a sibling with the same language, or
/// English.
fn manifest_locale<'a, T>(map: &'a BTreeMap<String, T>, locale: &str) -> Option<&'a T> {
    let language = locale.split('_').next().unwrap_or_default();
    map.get(locale)
        .or_else(|| {
            map.iter()
                .find(|(key, _)| key.split('_').next() == Some(language))
                .map(|(_, value)| value)
        })
        .or_else(|| map.get("en_US"))
        .or_else(|| map.values().next())
}

/// Hue in degrees of `#rrggbb`; None for greys and anything else.
fn hue_of(colour: &str) -> Option<f64> {
    let hex = colour.strip_prefix('#')?;
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let channel = |at: usize| f64::from(u8::from_str_radix(&hex[at..at + 2], 16).unwrap()) / 255.0;
    let (r, g, b) = (channel(0), channel(2), channel(4));
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let spread = max - min;
    if spread < 0.02 {
        return None;
    }
    let sector = if max == r {
        ((g - b) / spread).rem_euclid(6.0)
    } else if max == g {
        (b - r) / spread + 2.0
    } else {
        (r - g) / spread + 4.0
    };
    Some(sector * 60.0)
}

/// How the pictures should look.
#[derive(Debug, Clone)]
pub struct Look {
    pub locale: String,
    pub accent: Option<String>,
}

fn download_missing_pictures(catalog: &Catalog, look: &Look) -> bool {
    let missing: Vec<(PathBuf, &PictureFile)> = catalog
        .pictures(look)
        .into_values()
        .map(|(_, file)| (picture_path(&file.sha256), file))
        .filter(|(path, _)| !path.is_file())
        .collect();
    if missing.is_empty() {
        return false;
    }
    let Ok(scratch) = crate::scratch::Scratch::new("previews") else {
        return false;
    };
    let jobs: Vec<(String, PathBuf)> = missing
        .iter()
        .map(|(_, file)| (file.url.clone(), scratch.path().join(&file.sha256)))
        .collect();
    update::curl_fetch_all(&jobs, PICTURE_MAX_BYTES);
    let mut added = false;
    for ((path, file), (_, downloaded)) in missing.iter().zip(&jobs) {
        let intact = store::sha256_file(downloaded).is_ok_and(|digest| digest == file.sha256);
        if !intact {
            continue;
        }
        let _ = std::fs::create_dir_all(path.parent().expect("picture path has a parent"));
        // The state and cache directories may be on different file systems.
        let tmp = path.with_extension(format!("tmp-{}", std::process::id()));
        let stored = std::fs::copy(downloaded, &tmp).and_then(|_| std::fs::rename(&tmp, path));
        added |= stored.is_ok();
    }
    added
}

/// What the store page shows, with everything that depends on this machine
/// already worked out.
fn view(cached: &Cached, catalog: &Catalog, registry: &Registry, look: &Look) -> Value {
    let pictures = catalog.pictures(look);
    let shown = |name: &String| -> Option<Value> {
        let (picture, file) = pictures.get(name.as_str())?;
        let path = picture_path(&file.sha256);
        path.is_file()
            .then(|| json!({ "path": path, "width": picture.width, "height": picture.height }))
    };
    let modules: Vec<Value> = catalog
        .modules
        .iter()
        .map(|entry| {
            let missing: Vec<Value> = entry
                .requires
                .system
                .iter()
                .filter(|tool| !ops::has_program(&tool.bin))
                .map(|tool| json!({ "bin": tool.bin, "hint": tool.hint }))
                .collect();
            // What an install would bring along, so the page can say so first.
            let plan = catalog.install_plan(&entry.id, registry);
            let along: Vec<&&Entry> = plan
                .iter()
                .flatten()
                .filter(|planned| planned.id != entry.id)
                .collect();
            json!({
                "id": entry.id,
                "name": entry.name,
                "about": entry.about,
                "where": entry.place,
                "category": entry.category,
                "icon": entry.icon,
                "version": entry.version.to_string(),
                "sha256": entry.sha256,
                "size": entry.size,
                "authors": entry.authors,
                "license": entry.license,
                "slots": entry.slots,
                "settings": entry.settings,
                "capabilities": entry.capabilities,
                "tools": entry.requires.system.iter().map(|tool| &tool.bin).collect::<Vec<_>>(),
                "missing": missing,
                "along": along.iter().map(|planned| json!({
                    "id": planned.id, "name": planned.name, "patches": planned.patches,
                })).collect::<Vec<_>>(),
                "patches": entry.patches,
                "repo": entry.repo,
                "docs": entry.docs,
                "update": has_update(entry, registry),
                "pictured": !entry.shots.is_empty(),
                "shots": entry.shots.iter().filter_map(shown).collect::<Vec<_>>(),
                "pill": entry.pill.as_ref().and_then(shown),
            })
        })
        .collect();
    json!({
        "fetchedAt": cached.fetched_at,
        "index": catalog.index_url,
        "categories": catalog.category_order.iter()
            .filter_map(|id| Some(json!({ "id": id, "name": catalog.categories.get(id)? })))
            .collect::<Vec<_>>(),
        "modules": modules,
        "otherUpdates": other_updates(cached, catalog, registry),
    })
}

fn has_update(entry: &Entry, registry: &Registry) -> bool {
    registry
        .get(&entry.id)
        .and_then(|module| module.manifest.semver().ok())
        .is_some_and(|installed| entry.version > installed)
}

/// Updates of installed modules that come from another index.
fn other_updates(cached: &Cached, catalog: &Catalog, registry: &Registry) -> Vec<Value> {
    registry
        .modules
        .iter()
        .filter(|module| catalog.get(&module.manifest.id).is_none())
        .filter_map(|module| {
            let index = cached.other_indexes.get(module.origin.as_ref()?)?;
            let version = index["modules"][&module.manifest.id]["version"].as_str()?;
            let offered = semver::Version::parse(version).ok()?;
            (offered > module.manifest.semver().ok()?)
                .then(|| json!({ "id": module.manifest.id, "version": version }))
        })
        .collect()
}

pub struct SearchOpts {
    pub query: Option<String>,
    pub refresh: bool,
    /// Never use the network; for a caller that only wants a new look at this
    /// machine.
    pub cached: bool,
    pub look: Option<Look>,
}

pub fn cmd_search(opts: &SearchOpts) -> Result<()> {
    let registry = registry::load()?;
    let cached = read_cache();
    let fresh = cached
        .as_ref()
        .is_some_and(|(cached, _)| is_fresh(cached, registry::now_epoch()));
    let look = opts.look.clone().unwrap_or(Look {
        locale: "en_US".into(),
        accent: None,
    });
    // The download takes a while; someone may install something meanwhile.
    let show = |cached: &Cached, catalog: &Catalog| -> Result<()> {
        events::emit(json!({
            "event": "catalog",
            "catalog": view(cached, catalog, &registry::load()?, &look),
        }));
        Ok(())
    };

    if events::enabled() {
        if let Some((cached, catalog)) = &cached {
            show(cached, catalog)?;
        }
    }
    let current = if opts.cached || (fresh && !opts.refresh) {
        cached.ok_or_else(|| exit::network("the catalog has not been downloaded yet"))?
    } else {
        match refresh(&registry) {
            Ok(new) => {
                if events::enabled() {
                    show(&new.0, &new.1)?;
                }
                new
            }
            // The page keeps what it has and says that it could not refresh.
            Err(error) if events::enabled() => return Err(error),
            Err(error) => match cached {
                Some(old) => {
                    eprintln!("note: {error}\nnote: showing the last downloaded catalog");
                    old
                }
                None => return Err(error),
            },
        }
    };
    if events::enabled() {
        if opts.look.is_some() && !opts.cached && download_missing_pictures(&current.1, &look) {
            show(&current.0, &current.1)?;
        }
        return Ok(());
    }
    print_search(&current.1, &registry, opts.query.as_deref());
    Ok(())
}

fn matches_query(entry: &Entry, query: &str) -> bool {
    let query = query.trim().to_lowercase();
    std::iter::once(entry.id.as_str())
        .chain(entry.name.values().map(String::as_str))
        .chain(entry.about.values().map(String::as_str))
        .any(|text| text.to_lowercase().contains(&query))
}

fn print_search(catalog: &Catalog, registry: &Registry, query: Option<&str>) {
    let found: Vec<&Entry> = catalog
        .modules
        .iter()
        .filter(|entry| query.is_none_or(|query| matches_query(entry, query)))
        .collect();
    if found.is_empty() {
        println!("no module matches {:?}", query.unwrap_or_default());
        return;
    }
    for entry in found {
        let state = match registry.get(&entry.id) {
            None => String::new(),
            Some(_) if has_update(entry, registry) => format!(
                "  [installed {}, update available]",
                registry.get(&entry.id).expect("matched").manifest.version
            ),
            Some(_) => "  [installed]".into(),
        };
        println!(
            "{:<18} {:<8} {}{state}",
            entry.id,
            entry.version.to_string(),
            manifest_locale(&entry.name, "en_US").map_or("", String::as_str)
        );
        println!(
            "{:<18} {:<8} {}",
            "",
            "",
            manifest_locale(&entry.about, "en_US").map_or("", String::as_str)
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::Manifest;
    use crate::registry::{InstalledModule, ModuleState};

    const BASE: &str = "https://store.example/files/catalog.json";

    fn entry(id: &str, version: &str) -> Value {
        json!({
            "id": id,
            "name": { "en_US": id, "zh_TW": "名稱" },
            "about": { "en_US": "Does things." },
            "version": version,
            "url": format!("{id}.iimod"),
            "sha256": "a".repeat(64),
            "somethingNew": true,
        })
    }

    fn catalog(modules: Vec<Value>) -> Catalog {
        parse(
            &json!({ "catalogVersion": 1, "index": "index.json", "modules": modules }),
            BASE,
        )
        .unwrap()
    }

    fn installed(id: &str, version: &str) -> Registry {
        let mut manifest: Manifest = serde_json::from_str(include_str!(
            "../../../spec/fixtures/valid/tier-a-minimal.json"
        ))
        .unwrap();
        manifest.id = id.into();
        manifest.version = version.into();
        let mut registry = Registry::default();
        registry.modules.push(InstalledModule {
            manifest,
            state: ModuleState::Enabled,
            files: BTreeMap::new(),
            patch_records: BTreeMap::new(),
            translation_keys: BTreeMap::new(),
            installed_at_epoch: 0,
            origin: Some("https://elsewhere.example/index.json".into()),
        });
        registry
    }

    #[test]
    fn urls_resolve_against_the_catalog_and_unknown_fields_are_ignored() {
        let catalog = catalog(vec![entry("alpha", "1.0.0")]);
        assert_eq!(catalog.index_url, "https://store.example/files/index.json");
        assert_eq!(
            catalog.modules[0].url,
            "https://store.example/files/alpha.iimod"
        );
    }

    #[test]
    fn unusable_entries_are_left_out_and_unknown_formats_refused() {
        let mut bad_hash = entry("bad_hash", "1.0.0");
        bad_hash["sha256"] = json!("ABC");
        let mut plain_http = entry("plain_http", "1.0.0");
        plain_http["url"] = json!("http://store.example/x.iimod");
        let mut no_name = entry("no_name", "1.0.0");
        no_name["name"] = json!({ "zh_TW": "只有中文" });
        let catalog = catalog(vec![
            bad_hash,
            plain_http,
            no_name,
            entry("Bad-Id", "1.0.0"),
            entry("bad_version", "one"),
            json!("nonsense"),
            entry("good", "1.0.0"),
        ]);
        let ids: Vec<&str> = catalog.modules.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["good"]);

        let newer = parse(&json!({ "catalogVersion": 2, "modules": [] }), BASE).unwrap_err();
        assert_eq!(exit::code_of(&newer), exit::PROTOCOL);
        let empty = parse(&json!({ "catalogVersion": 1 }), BASE).unwrap_err();
        assert_eq!(exit::code_of(&empty), exit::VALIDATION);
    }

    #[test]
    fn a_plan_brings_missing_modules_first_and_skips_satisfied_ones() {
        let mut top = entry("top", "1.0.0");
        top["requires"] = json!({ "modules": [{ "id": "base", "versionReq": ">=1.1.0" }] });
        let catalog = catalog(vec![top, entry("base", "1.2.0")]);
        let ids = |registry: &Registry| -> Vec<String> {
            catalog
                .install_plan("top", registry)
                .unwrap()
                .iter()
                .map(|entry| entry.id.clone())
                .collect()
        };
        assert_eq!(ids(&Registry::default()), ["base", "top"]);
        let mut ours = installed("base", "1.0.0");
        ours.modules[0].origin = Some(catalog.index_url.clone());
        assert_eq!(ids(&ours), ["base", "top"]);
        ours.modules[0].origin = None;
        assert_eq!(ids(&ours), ["base", "top"]);
        assert_eq!(ids(&installed("base", "1.1.0")), ["top"]);

        // Someone else's module, or a newer one that does not do.
        let refused = |registry: &Registry| catalog.install_plan("top", registry).unwrap_err();
        assert_eq!(
            exit::code_of(&refused(&installed("base", "1.0.0"))),
            exit::DEPENDENCY
        );
        ours.modules[0].manifest.version = "1.3.0-rc.1".into();
        assert_eq!(exit::code_of(&refused(&ours)), exit::DEPENDENCY);
    }

    #[test]
    fn a_plan_that_cannot_work_says_why() {
        let mut one = entry("one", "1.0.0");
        one["requires"] = json!({ "modules": [{ "id": "two", "versionReq": "*" }] });
        let mut two = entry("two", "1.0.0");
        two["requires"] = json!({ "modules": [{ "id": "one", "versionReq": "*" }] });
        let mut lost = entry("lost", "1.0.0");
        lost["requires"] = json!({ "modules": [{ "id": "absent", "versionReq": "*" }] });
        let mut picky = entry("picky", "1.0.0");
        picky["requires"] = json!({ "modules": [{ "id": "plain", "versionReq": ">=9" }] });
        let catalog = catalog(vec![one, two, lost, picky, entry("plain", "1.0.0")]);
        let fails = |id: &str| {
            let error = catalog.install_plan(id, &Registry::default()).unwrap_err();
            (exit::code_of(&error), error.to_string())
        };
        assert_eq!(fails("one").0, exit::DEPENDENCY);
        assert!(fails("lost").1.contains("lost needs \"absent\""));
        assert!(fails("picky").1.contains("the catalog has 1.0.0"));
        assert_eq!(fails("unknown").0, exit::USAGE);
    }

    #[test]
    fn pictures_follow_locale_and_the_nearest_hue() {
        let file = |name: &str| json!({ "url": format!("{name}.webp"), "sha256": "b".repeat(64) });
        let set = json!({
            "width": 10, "height": 5,
            "files": { "dune": file("dune"), "ice": file("ice") },
        });
        let catalog = parse(
            &json!({
                "catalogVersion": 1,
                "modules": [],
                "palettes": { "dune": "#ffb782", "ice": "#80d4da" },
                "previews": { "shot": { "en_US": set, "zh_TW": set } },
            }),
            BASE,
        )
        .unwrap();
        assert_eq!(catalog.palette_for(Some("#ff9060")), Some("dune"));
        assert_eq!(catalog.palette_for(Some("#4080ff")), Some("ice"));
        // Hue wraps around: a pink at 350° is closer to orange than to cyan.
        assert_eq!(catalog.palette_for(Some("#ff80a0")), Some("dune"));
        // Greys and nonsense still get a picture.
        assert!(catalog.palette_for(Some("#808080")).is_some());
        assert!(catalog.palette_for(None).is_some());
        let look = Look {
            locale: "zh_CN".into(),
            accent: Some("#4080ff".into()),
        };
        assert_eq!(
            catalog.pictures(&look)["shot"].1.url,
            "https://store.example/files/ice.webp"
        );
    }

    #[test]
    fn locales_fall_back_to_the_same_language_then_english() {
        let map = BTreeMap::from([("en_US".to_string(), 1), ("zh_TW".to_string(), 2)]);
        assert_eq!(manifest_locale(&map, "zh_TW"), Some(&2));
        assert_eq!(manifest_locale(&map, "zh_CN"), Some(&2));
        assert_eq!(manifest_locale(&map, "de_DE"), Some(&1));
        assert_eq!(
            manifest_locale(&BTreeMap::<String, u8>::new(), "de_DE"),
            None
        );
    }

    #[test]
    fn freshness_survives_a_clock_that_goes_back() {
        let cached = Cached {
            url: BASE.into(),
            fetched_at: 1_000_000,
            catalog: Value::Null,
            other_indexes: BTreeMap::new(),
        };
        assert!(is_fresh(&cached, 1_000_000));
        assert!(is_fresh(&cached, 1_000_000 + MAX_AGE_SECS - 1));
        assert!(!is_fresh(&cached, 1_000_000 + MAX_AGE_SECS));
        assert!(!is_fresh(&cached, 999_999));
    }

    #[test]
    fn updates_only_count_when_newer() {
        let catalog = catalog(vec![entry("alpha", "1.2.0")]);
        let alpha = catalog.get("alpha").unwrap();
        assert!(!has_update(alpha, &Registry::default()));
        assert!(has_update(alpha, &installed("alpha", "1.1.9")));
        assert!(!has_update(alpha, &installed("alpha", "1.2.0")));
        assert!(!has_update(alpha, &installed("alpha", "2.0.0")));
    }

    #[test]
    fn modules_from_another_index_report_their_updates_too() {
        let catalog = catalog(vec![]);
        let cached = Cached {
            url: BASE.into(),
            fetched_at: 0,
            catalog: Value::Null,
            other_indexes: BTreeMap::from([(
                "https://elsewhere.example/index.json".to_string(),
                json!({ "indexVersion": 1, "modules": { "guest": { "version": "2.0.0" } } }),
            )]),
        };
        let updates = |version| other_updates(&cached, &catalog, &installed("guest", version));
        assert_eq!(
            updates("1.0.0"),
            vec![json!({ "id": "guest", "version": "2.0.0" })]
        );
        assert!(updates("2.0.0").is_empty());
    }

    #[test]
    fn search_matches_id_and_every_language() {
        let catalog = catalog(vec![entry("alpha", "1.0.0")]);
        let alpha = catalog.get("alpha").unwrap();
        for query in ["ALPHA", "名稱", "things", " alpha "] {
            assert!(matches_query(alpha, query), "{query}");
        }
        assert!(!matches_query(alpha, "beta"));
    }
}
