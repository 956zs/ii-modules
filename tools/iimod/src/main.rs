mod batch;
mod catalog;
mod commands;
mod doctor;
mod events;
mod exit;
mod guard;
mod hostpatch;
mod hoststate;
mod i18n;
mod install;
mod lint;
mod manifest;
mod ops;
mod patch;
mod paths;
mod pkg;
mod probe;
mod qs;
mod recovery;
mod registry;
mod scratch;
mod session;
mod store;
mod translations;
mod trash;
mod update;
mod verify;

use std::path::PathBuf;

use clap::{Parser, Subcommand};

#[derive(Parser)]
#[command(
    name = "iimod",
    version,
    about = "IIMP module manager for the illogical-impulse Quickshell config"
)]
struct Cli {
    /// Print one JSON object per line; the last one is the result
    #[arg(long, global = true)]
    json: bool,
    /// Wait for another running iimod instead of failing
    #[arg(long, global = true)]
    wait: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Extract and validate module translation catalogs
    I18n {
        #[command(subcommand)]
        command: I18nCommand,
    },
    /// Scaffold a new module payload directory
    Init {
        /// Module id (^[a-z][a-z0-9_]{1,30}$, no trailing _ or __)
        id: String,
        /// Parent directory to create the payload in
        #[arg(long, default_value = ".")]
        dir: PathBuf,
    },
    /// Validate a payload dir or .iimod package (manifest, layout, lint)
    Validate {
        source: PathBuf,
        #[arg(long, default_value_t = pkg::DEFAULT_MAX_UNPACKED)]
        max_size: u64,
    },
    /// Compatibility check against this machine (probes, deps, anchors); no changes
    Check {
        source: PathBuf,
        #[arg(long, default_value_t = pkg::DEFAULT_MAX_UNPACKED)]
        max_size: u64,
    },
    /// List the modules in the catalog
    Search {
        /// Only modules whose id, name or description contains this
        query: Option<String>,
        /// Download the catalog again even if it is recent
        #[arg(long)]
        refresh: bool,
        /// Use the downloaded copy only
        #[arg(long, conflicts_with = "refresh")]
        cached: bool,
        /// With --json: fetch pictures for this language, e.g. zh_TW
        #[arg(long)]
        pictures: Option<String>,
        /// With --pictures: prefer the set closest to this colour (#rrggbb)
        #[arg(long, requires = "pictures")]
        accent: Option<String>,
    },
    /// Install (or upgrade) a module: catalog id, .iimod file or URL, payload dir
    Install {
        /// Module id from `iimod search`, package file, package URL, or payload dir
        source: PathBuf,
        /// Required for Tier B modules (they modify stock files)
        #[arg(long)]
        allow_patches: bool,
        /// The same for these stock files only, separated by commas; files the
        /// installed version already modifies are fine too. May be empty
        #[arg(long, value_name = "FILES", value_parser = file_list, conflicts_with = "allow_patches")]
        allow_patches_to: Option<FileList>,
        /// Reinstall even if the same version is already installed
        #[arg(long)]
        reinstall: bool,
        /// Install disabled (enable later via settings or `iimod enable`)
        #[arg(long)]
        no_enable: bool,
        /// Record an update index URL for `iimod update` (https:// or file://)
        #[arg(long)]
        origin: Option<String>,
        /// Refuse any package but the one with this hash
        #[arg(long)]
        sha256: Option<String>,
        /// Download the catalog again even if it is recent
        #[arg(long)]
        refresh: bool,
        #[arg(long, default_value_t = pkg::DEFAULT_MAX_UNPACKED)]
        max_size: u64,
    },
    /// Update modules from their recorded origin indexes
    Update {
        /// Modules to update (omit to update everything with an origin)
        ids: Vec<String>,
        /// Required when an update is a Tier B module (it modifies stock files)
        #[arg(long)]
        allow_patches: bool,
        /// The same for these stock files only, separated by commas; files the
        /// installed version already modifies are fine too. May be empty
        #[arg(long, value_name = "FILES", value_parser = file_list, conflicts_with = "allow_patches")]
        allow_patches_to: Option<FileList>,
        /// Report available updates without installing
        #[arg(long)]
        dry_run: bool,
        #[arg(long, default_value_t = pkg::DEFAULT_MAX_UNPACKED)]
        max_size: u64,
    },
    /// Remove modules (refuses if others depend on them; see --cascade)
    Uninstall {
        #[arg(required = true)]
        ids: Vec<String>,
        /// Also remove all dependent modules (listed before removal)
        #[arg(long)]
        cascade: bool,
    },
    /// Bring back removed modules in the version they had
    Restore {
        #[arg(required = true)]
        ids: Vec<String>,
    },
    /// Enable a module (auto-enables its installed dependencies)
    Enable { id: String },
    /// Disable a module (auto-disables its dependents)
    Disable { id: String },
    /// Put a bar module on a page of the horizontal bar (1 = main page)
    Page {
        id: String,
        #[arg(value_parser = clap::value_parser!(u32).range(1..=99))]
        page: u32,
    },
    /// Place a bar module at a position among the enabled bar modules
    /// (1 = rightmost in the horizontal bar, topmost in the vertical bar)
    Order {
        id: String,
        #[arg(value_parser = clap::value_parser!(u32).range(1..=99))]
        position: u32,
    },
    /// List installed modules and their states
    List,
    /// Show full registry record for one module
    Info { id: String },
    /// Package a payload directory into <id>-<version>.iimod
    Pack {
        payload: PathBuf,
        #[arg(long)]
        out: Option<PathBuf>,
        /// Embed an update index URL: installers of this package get
        /// `iimod update` support with nothing typed
        #[arg(long, conflicts_with = "no_origin")]
        origin: Option<String>,
        /// Explicitly opt out of an update origin (local/dev packaging only:
        /// `iimod update` will never cover the resulting package)
        #[arg(long, conflicts_with = "origin")]
        no_origin: bool,
    },
    /// Analyze a payload and suggest compat.probes + capabilities for its manifest
    Suggest {
        source: PathBuf,
        #[arg(long, default_value_t = pkg::DEFAULT_MAX_UNPACKED)]
        max_size: u64,
    },
    /// Check integrity of everything installed (states + remediation)
    Verify,
    /// Restore module files from the store and recompose all patches
    Repair {
        /// Repair one module's files (omit to recompose patches/host only)
        id: Option<String>,
    },
    /// Re-install host + all modules after a dots-hyprland update
    Reapply,
    /// Offer a reapply when a dots-hyprland update has removed the modules
    Guard {
        #[command(subcommand)]
        command: GuardCommand,
    },
    /// Environment and state sanity report
    Doctor {
        /// Rebuild a lost/corrupt registry from the store (modules land disabled)
        #[arg(long)]
        rebuild_registry: bool,
    },
}

#[derive(Subcommand)]
enum GuardCommand {
    /// Watch the shell's files (systemd user unit)
    On,
    /// Stop watching
    Off,
    /// Say whether it is on
    Status,
    /// Check now and ask; started by the unit
    #[command(hide = true)]
    Run,
}

#[derive(Subcommand)]
enum I18nCommand {
    /// Extract English translation sources
    Extract {
        #[arg(required_unless_present = "all", conflicts_with = "all")]
        source: Option<PathBuf>,
        /// Discover direct modules under the current repository
        #[arg(long)]
        all: bool,
    },
    /// Check translation dictionaries against extracted sources
    Check {
        #[arg(required_unless_present = "all", conflicts_with = "all")]
        source: Option<PathBuf>,
        /// Discover direct modules under the current repository
        #[arg(long)]
        all: bool,
        /// Required locale; repeated values replace command defaults
        #[arg(long = "locale")]
        locales: Vec<String>,
        /// Treat orphan dictionary keys as errors
        #[arg(long)]
        deny_orphans: bool,
    },
}

/// A comma-separated list that may be empty.
#[derive(Clone)]
struct FileList(Vec<String>);

fn file_list(text: &str) -> Result<FileList, String> {
    Ok(FileList(
        text.split(',')
            .filter(|file| !file.is_empty())
            .map(str::to_string)
            .collect(),
    ))
}

/// Longer than any single operation takes, so a queue of them gets through.
const LOCK_WAIT: std::time::Duration = std::time::Duration::from_secs(30 * 60);

fn run(command: Command) -> anyhow::Result<()> {
    match command {
        Command::I18n { command } => match command {
            I18nCommand::Extract { source, all } => {
                i18n::cmd_extract(source.as_deref(), all, pkg::DEFAULT_MAX_UNPACKED)
            }
            I18nCommand::Check {
                source,
                all,
                locales,
                deny_orphans,
            } => i18n::cmd_check(
                source.as_deref(),
                all,
                &locales,
                deny_orphans,
                pkg::DEFAULT_MAX_UNPACKED,
            ),
        },
        Command::Init { id, dir } => commands::cmd_init(&id, &dir),
        Command::Validate { source, max_size } => commands::cmd_validate(&source, max_size),
        Command::Check { source, max_size } => commands::cmd_check(&source, max_size),
        Command::Install {
            source,
            allow_patches,
            allow_patches_to,
            reinstall,
            no_enable,
            origin,
            sha256,
            refresh,
            max_size,
        } => install::cmd_install(
            &source,
            &install::InstallOpts {
                consent: install::Consent::from_args(
                    allow_patches,
                    allow_patches_to.map(|list| list.0),
                ),
                reinstall,
                no_enable,
                max_size,
                origin,
                sha256,
                refresh,
                ..Default::default()
            },
        ),
        Command::Search {
            query,
            refresh,
            cached,
            pictures,
            accent,
        } => catalog::cmd_search(&catalog::SearchOpts {
            query,
            refresh,
            cached,
            look: pictures.map(|locale| catalog::Look { locale, accent }),
        }),
        Command::Update {
            ids,
            allow_patches,
            allow_patches_to,
            dry_run,
            max_size,
        } => update::cmd_update(&update::UpdateOpts {
            ids,
            consent: install::Consent::from_args(
                allow_patches,
                allow_patches_to.map(|list| list.0),
            ),
            dry_run,
            max_size,
        }),
        Command::Uninstall { ids, cascade } => commands::cmd_uninstall(&ids, cascade),
        Command::Restore { ids } => trash::cmd_restore(&ids),
        Command::Enable { id } => commands::cmd_set_state(&id, true),
        Command::Disable { id } => commands::cmd_set_state(&id, false),
        Command::Page { id, page } => commands::cmd_page(&id, page),
        Command::Order { id, position } => commands::cmd_order(&id, position),
        Command::List => commands::cmd_list(),
        Command::Info { id } => commands::cmd_info(&id),
        Command::Pack {
            payload,
            out,
            origin,
            no_origin,
        } => commands::cmd_pack(&payload, out, origin.as_deref(), no_origin),
        Command::Suggest { source, max_size } => commands::cmd_suggest(&source, max_size),
        Command::Verify => verify::cmd_verify(),
        Command::Repair { id } => recovery::cmd_repair(id.as_deref()),
        Command::Reapply => recovery::cmd_reapply(),
        Command::Guard { command } => match command {
            GuardCommand::On => guard::cmd_on(),
            GuardCommand::Off => guard::cmd_off(),
            GuardCommand::Status => guard::cmd_status(),
            GuardCommand::Run => guard::cmd_run(),
        },
        Command::Doctor { rebuild_registry } => doctor::cmd_doctor(rebuild_registry),
    }
}

fn main() {
    // Die quietly on SIGPIPE (e.g. `iimod list | head`) like a well-behaved CLI.
    unsafe {
        libc::signal(libc::SIGPIPE, libc::SIG_DFL);
    }
    let cli = Cli::parse();
    if cli.wait {
        registry::set_lock_wait(LOCK_WAIT);
    }
    if cli.json {
        let result = events::start().and_then(|_| run(cli.command));
        std::process::exit(events::finish(&result));
    }
    match run(cli.command) {
        Ok(()) => std::process::exit(exit::OK),
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(exit::code_of(&e));
        }
    }
}
