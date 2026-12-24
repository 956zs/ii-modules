//! Is the PC locked? The ii shell draws the lock screen itself, and Quickshell
//! reloads by itself as soon as the content of one of its files changes. When
//! that happens on a locked PC, Hyprland stays locked and the field for the
//! password is gone. So every command that changes the shell's files asks here
//! before it writes the first one.

use std::io::{Error, ErrorKind};
use std::process::Command;

use anyhow::Result;

use crate::exit;
use crate::qs;

#[derive(Debug, PartialEq, Eq)]
enum Session {
    /// Not locked, or not a Hyprland session at all.
    Open,
    Locked,
    /// Hyprland is there but gives no answer.
    Unclear,
}

/// An error means that the shell's files must stay as they are for now.
pub fn refuse_if_locked() -> Result<()> {
    if is_copy() {
        return Ok(());
    }
    let problem = match session() {
        Session::Open => return Ok(()),
        Session::Locked => {
            "the PC is locked, and a change now would remove its lock screen; \
             unlock it and run this again"
        }
        Session::Unclear => {
            "Hyprland does not say whether the PC is locked, and a change could remove \
             its lock screen; try again, or stop the shell first"
        }
    };
    // Nothing reloads without a shell. This also leaves a way to take out a
    // module that broke the lock screen.
    if !qs::disabled() && qs::shell_running() == Some(false) {
        return Ok(());
    }
    Err(exit::locked(problem))
}

/// Tests and release builds work on a tree that no shell runs from. Without the
/// other root it is the real one, and that reloads whether or not iimod may
/// talk to the shell.
fn is_copy() -> bool {
    qs::disabled() && std::env::var_os("IIMOD_II_ROOT").is_some()
}

fn session() -> Session {
    // Plain `hyprctl locked` needs the signature of the running Hyprland in the
    // environment. A systemd unit has none, an old tmux session a dead one.
    let instances = match hyprctl(&["instances"]) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => return Session::Open,
        Err(_) => return Session::Unclear,
    };
    let answers: Vec<String> = signatures(&instances)
        .map(|signature| hyprctl(&["-i", signature, "locked"]).unwrap_or_default())
        .collect();
    judge(&instances, &answers)
}

fn hyprctl(args: &[&str]) -> std::io::Result<String> {
    let output = Command::new("hyprctl").args(args).output()?;
    if !output.status.success() {
        return Err(Error::other("hyprctl failed"));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// `hyprctl instances` prints a block per instance: `instance <signature>:`,
/// then its details.
fn signatures(instances: &str) -> impl Iterator<Item = &str> {
    instances
        .lines()
        .filter_map(|line| line.strip_prefix("instance ")?.strip_suffix(':'))
}

/// An instance that crashed may still be listed and never answers; one that
/// does is enough then.
fn judge(instances: &str, answers: &[String]) -> Session {
    let said = |word: &str| answers.iter().any(|answer| answer.trim() == word);
    if said("true") {
        Session::Locked
    } else if said("false") || instances.trim().is_empty() {
        Session::Open
    } else {
        Session::Unclear
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ONE: &str = "instance abc_1700000000_123456789:\n\ttime: 1700000000\n\tpid: 1234\n\twl socket: wayland-1\n\n\n";

    fn judged(instances: &str, answers: &[&str]) -> Session {
        let answers: Vec<String> = answers.iter().map(|answer| answer.to_string()).collect();
        judge(instances, &answers)
    }

    #[test]
    fn signatures_come_from_the_headings_only() {
        let two = format!("{ONE}instance def_2_3:\n\ttime: 2\n");
        assert_eq!(
            signatures(&two).collect::<Vec<_>>(),
            ["abc_1700000000_123456789", "def_2_3"]
        );
        assert_eq!(signatures("\n \n").count(), 0);
        assert_eq!(signatures("no instances here:\n").count(), 0);
    }

    #[test]
    fn one_locked_session_is_enough() {
        assert_eq!(judged(ONE, &["true\n"]), Session::Locked);
        assert_eq!(judged(ONE, &["false", "true"]), Session::Locked);
        assert_eq!(judged(ONE, &["", "true"]), Session::Locked);
    }

    #[test]
    fn an_open_session_or_none_is_no_reason_to_stop() {
        assert_eq!(judged(ONE, &["false\n"]), Session::Open);
        assert_eq!(judged(ONE, &["", "false"]), Session::Open);
        assert_eq!(judged("\n \n", &[]), Session::Open);
    }

    #[test]
    fn hyprland_without_an_answer_is_unclear() {
        assert_eq!(judged(ONE, &[""]), Session::Unclear);
        assert_eq!(judged(ONE, &["unknown request"]), Session::Unclear);
        assert_eq!(judged(ONE, &["untrue"]), Session::Unclear);
        assert_eq!(judged("a format nobody knows", &[]), Session::Unclear);
    }
}
