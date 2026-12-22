//! `iimod guard`: a dots-hyprland update replaces the shell's files, and with
//! them every module and the settings page that could say so. The guard is a
//! systemd user path unit outside that tree. When the shell's files change it
//! waits for the update to finish, checks what is left, and offers to put the
//! modules back. It never changes anything without that click.

use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use anyhow::{Context, Result};
use serde_json::json;

use crate::events;
use crate::exit::{self, bail};
use crate::paths;
use crate::recovery;
use crate::registry;
use crate::verify;

const UNIT: &str = "iimod-guard";
/// How long the files must stay untouched before the update counts as done.
const SETTLE: Duration = Duration::from_secs(10);
const SETTLE_LIMIT: Duration = Duration::from_secs(15 * 60);

fn unit_path(kind: &str) -> PathBuf {
    paths::user_units_dir().join(format!("{UNIT}.{kind}"))
}

fn path_unit() -> String {
    let ii = paths::ii_root();
    format!(
        "# Written by `iimod guard on`; `iimod guard off` removes it.\n\
         [Unit]\n\
         Description=Notice when a dots-hyprland update removes the ii modules\n\n\
         [Path]\n\
         PathChanged={ii}/shell.qml\n\
         PathChanged={ii}/settings.qml\n\n\
         [Install]\n\
         WantedBy=default.target\n",
        ii = ii.display()
    )
}

fn service_unit(iimod: &std::path::Path) -> String {
    format!(
        "# Written by `iimod guard on`; `iimod guard off` removes it.\n\
         [Unit]\n\
         Description=Offer to put the ii modules back\n\
         StartLimitIntervalSec=0\n\n\
         [Service]\n\
         Type=oneshot\n\
         ExecStart=\"{}\" guard run\n\
         TimeoutStartSec=1h\n",
        iimod.display()
    )
}

/// Integration tests must never touch the developer's own systemd.
fn systemctl(args: &[&str]) -> Result<bool> {
    if std::env::var_os("IIMOD_NO_SYSTEMD").is_some_and(|v| v == "1") {
        return Ok(true);
    }
    let status = Command::new("systemctl")
        .arg("--user")
        .args(args)
        .stdout(Stdio::null())
        .status()
        .context("running systemctl")?;
    Ok(status.success())
}

fn is_on() -> bool {
    unit_path("path").is_file()
        && systemctl(&["is-enabled", "--quiet", &format!("{UNIT}.path")]).unwrap_or(false)
}

fn report() {
    let on = is_on();
    events::set_data(json!({ "on": on }));
    println!("guard: {}", if on { "on" } else { "off" });
}

pub fn cmd_on() -> Result<()> {
    std::fs::create_dir_all(paths::user_units_dir())?;
    std::fs::write(
        unit_path("service"),
        service_unit(&std::env::current_exe()?),
    )?;
    std::fs::write(unit_path("path"), path_unit())?;
    let started =
        systemctl(&["daemon-reload"])? && systemctl(&["enable", "--now", &format!("{UNIT}.path")])?;
    if !started {
        return Err(bail(exit::INTERNAL, "systemd did not accept the guard"));
    }
    report();
    Ok(())
}

pub fn cmd_off() -> Result<()> {
    // Not enabled is fine: the files go either way.
    let _ = systemctl(&["disable", "--now", &format!("{UNIT}.path")])?;
    for kind in ["path", "service"] {
        let _ = std::fs::remove_file(unit_path(kind));
    }
    let _ = systemctl(&["daemon-reload"])?;
    report();
    Ok(())
}

pub fn cmd_status() -> Result<()> {
    report();
    Ok(())
}

/// Started by the path unit.
pub fn cmd_run() -> Result<()> {
    if registry::load()?.modules.is_empty() {
        return Ok(());
    }
    wait_until_settled();
    if !verify::check()?.needs_reapply() {
        println!("modules are in place");
        return Ok(());
    }
    let text = words(&language());
    if !ask(text)? {
        return Ok(());
    }
    // The click may come much later: another iimod may be busy by then.
    registry::set_lock_wait(Duration::from_secs(120));
    match recovery::reapply() {
        Ok(issues) if issues.is_empty() => notify(&[text.done, ""]),
        Ok(issues) => {
            let ids: Vec<&str> = issues.iter().map(|(id, _)| id.as_str()).collect();
            notify(&[text.partly, &ids.join(", ")])
        }
        Err(error) => {
            let _ = notify(&[text.failed, &error.to_string()]);
            Err(error)
        }
    }
}

fn settle_time() -> Duration {
    std::env::var("IIMOD_GUARD_SETTLE_MS")
        .ok()
        .and_then(|ms| ms.parse().ok())
        .map_or(SETTLE, Duration::from_millis)
}

/// An updater copies hundreds of files; asking in the middle of that would
/// put modules into a half-written tree.
fn wait_until_settled() {
    let ii = paths::ii_root();
    let looks = || -> Vec<Option<SystemTime>> {
        [
            "shell.qml",
            "settings.qml",
            "modules/common/Config.qml",
            "modules/ii/bar/BarContent.qml",
            "modules/settings",
            "services",
            ".",
        ]
        .iter()
        .map(|rel| {
            std::fs::metadata(ii.join(rel))
                .and_then(|meta| meta.modified())
                .ok()
        })
        .collect()
    };
    let (step, limit) = (settle_time(), Instant::now() + SETTLE_LIMIT);
    let mut before = looks();
    while Instant::now() < limit {
        std::thread::sleep(step);
        let now = looks();
        if now == before && ii.join("shell.qml").is_file() {
            return;
        }
        before = now;
    }
}

#[derive(Clone, Copy)]
struct Words {
    title: &'static str,
    body: &'static str,
    action: &'static str,
    done: &'static str,
    partly: &'static str,
    failed: &'static str,
}

fn words(language: &str) -> &'static Words {
    match language {
        "zh_CN" => &Words {
            title: "模块不见了",
            body: "dots-hyprland 更新时换掉了桌面的文件。重新应用后，模块就会回来。",
            action: "重新应用",
            done: "模块都回来了",
            partly: "这些模块不支持新的桌面版本",
            failed: "重新应用失败",
        },
        other if other.starts_with("zh") => &Words {
            title: "模塊不見了",
            body: "dots-hyprland 更新時換掉了桌面的檔案。重新套用後，模塊就會回來。",
            action: "重新套用",
            done: "模塊都回來了",
            partly: "這些模塊不支援新的桌面版本",
            failed: "重新套用失敗",
        },
        _ => &Words {
            title: "Your modules are gone",
            body:
                "A dots-hyprland update replaced the desktop's files. Reapply to bring them back.",
            action: "Reapply",
            done: "Your modules are back",
            partly: "These modules do not work with the new desktop version",
            failed: "Reapplying failed",
        },
    }
}

/// The shell's own language setting, else the system's.
fn language() -> String {
    let chosen = std::fs::read(paths::shell_config_root().join("config.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|config| config["language"]["ui"].as_str().map(str::to_string))
        .filter(|language| language != "auto");
    chosen
        .or_else(|| std::env::var("LANG").ok())
        .unwrap_or_default()
        .split('.')
        .next()
        .unwrap_or_default()
        .to_string()
}

fn notify_send() -> Command {
    let mut command = Command::new("notify-send");
    command.args(["--app-name=iimod", "--icon=system-software-update"]);
    command
}

/// True when the button was pressed; blocks until the notification is gone.
fn ask(text: &Words) -> Result<bool> {
    let output = notify_send()
        .args([
            "--urgency=critical",
            &format!("--action=reapply={}", text.action),
            text.title,
            text.body,
        ])
        .stderr(Stdio::inherit())
        .output()
        .context("running notify-send")?;
    Ok(String::from_utf8_lossy(&output.stdout).trim() == "reapply")
}

fn notify(lines: &[&str]) -> Result<()> {
    notify_send()
        .args(lines.iter().filter(|line| !line.is_empty()))
        .status()
        .context("running notify-send")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wording_follows_the_language() {
        assert_eq!(words("zh_TW").action, "重新套用");
        assert_eq!(words("zh_HK").action, "重新套用");
        assert_eq!(words("zh_CN").action, "重新应用");
        assert_eq!(words("").action, "Reapply");
        assert_eq!(words("de_DE").action, "Reapply");
    }

    #[test]
    fn units_start_this_binary_and_watch_the_shell() {
        let service = service_unit(std::path::Path::new("/home/me/my bin/iimod"));
        assert!(service.contains("ExecStart=\"/home/me/my bin/iimod\" guard run"));
        assert!(path_unit().contains("/shell.qml\n"));
        assert!(path_unit().contains("WantedBy=default.target"));
    }
}
