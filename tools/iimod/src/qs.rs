//! Quickshell interaction: IPC with env scrubbing (fish exports
//! QT_QPA_PLATFORM=xcb globally on this setup), reload triggering, never pkill.

use std::process::Command;

use crate::session;

/// Test/CI escape hatch: IIMOD_NO_QS=1 turns every qs interaction into a no-op
/// (integration tests must never IPC into the developer's live session).
pub fn disabled() -> bool {
    std::env::var_os("IIMOD_NO_QS").is_some_and(|v| v == "1")
}

fn qs_command() -> Command {
    let mut cmd = Command::new("qs");
    // The ipc client resolves instances per display; xcb env would look in the
    // wrong bucket. --any-display below is the belt, this is the suspenders.
    cmd.env_remove("QT_QPA_PLATFORM");
    // qs prints its lists as log messages; `*=false` in there hides them.
    cmd.env_remove("QT_LOGGING_RULES");
    cmd
}

pub fn ipc_call(args: &[&str]) -> Option<String> {
    if disabled() {
        return None;
    }
    let output = qs_command()
        .args(["-c", "ii", "ipc", "--any-display", "call"])
        .args(args)
        .output()
        .ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        None
    }
}

/// Is a shell instance with the host running?
pub fn ping() -> bool {
    ipc_call(&["iimp", "ping"]).as_deref() == Some("pong")
}

/// Any ii instance running at all (host or not)? None: qs could not say.
pub fn shell_running() -> Option<bool> {
    if disabled() {
        return Some(false);
    }
    let output = qs_command().args(["list", "--all"]).output().ok()?;
    let list = String::from_utf8_lossy(&output.stdout);
    if list.contains("Config path:") {
        Some(true)
    } else {
        list.contains("No running instances").then_some(false)
    }
}

pub fn set_enabled(id: &str, slot: &str, on: bool) -> bool {
    ipc_call(&[
        "iimp",
        "setEnabled",
        id,
        slot,
        if on { "true" } else { "false" },
    ])
    .is_some()
}

/// Set a bar module's horizontal-bar page (0 = main page).
pub fn set_page(id: &str, page: u32) -> bool {
    ipc_call(&["iimp", "setPage", id, &page.to_string()]).is_some()
}

/// Place a bar module at a 1-based position among the enabled bar modules.
pub fn set_order(id: &str, position: u32) -> bool {
    ipc_call(&["iimp", "setOrder", id, &position.to_string()]).is_some()
}

pub enum Reload {
    Triggered,
    /// The PC was locked while the change was going in.
    Held,
    Failed,
}

/// Best-effort reload. Order: host IPC reload → byte-identical shell.qml rewrite
/// (close-write fires the file watcher regardless of content). Never an error:
/// Quickshell keeps the previous config alive on reload failure.
pub fn trigger_reload() -> Reload {
    if disabled() {
        return Reload::Triggered;
    }
    if session::refuse_if_locked().is_err() {
        eprintln!(
            "note: the PC is locked by now, so the shell was not told to reload; \
             if a change is missing after you unlock it, run `iimod repair`"
        );
        return Reload::Held;
    }
    if ipc_call(&["iimp", "reload"]).is_some() {
        return Reload::Triggered;
    }
    let shell_qml = crate::paths::ii_root().join("shell.qml");
    if let Ok(bytes) = std::fs::read(&shell_qml) {
        if std::fs::write(&shell_qml, bytes).is_ok() {
            return Reload::Triggered;
        }
    }
    Reload::Failed
}

pub fn qs_version() -> Option<String> {
    if disabled() {
        return None;
    }
    let output = qs_command().arg("--version").output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines().next().map(|l| l.trim().to_string())
}
