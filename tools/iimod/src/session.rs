//! Is the PC locked? The ii shell draws the lock screen itself, and Quickshell
//! reloads by itself as soon as the content of one of its files changes. When
//! that happens on a locked PC, Hyprland stays locked and the field for the
//! password is gone. So every command that changes the shell's files asks here
//! before it writes the first one.

use std::io::{Error, ErrorKind};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use anyhow::Result;

use crate::events;
use crate::exit;
use crate::qs;

/// hyprctl waits 5 s for an answer, but without end for a connection.
const PATIENCE: Duration = Duration::from_secs(8);
const LOOK_AGAIN: Duration = Duration::from_secs(2);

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

/// For a change that has begun: stopping would leave half of it, and taking it
/// back writes to the same files.
pub fn wait_until_unlocked() {
    let mut announced = false;
    while refuse_if_locked().is_err() {
        if !announced {
            announced = true;
            eprintln!("the PC is locked by now; going on once it is unlocked");
            events::emit(serde_json::json!({ "event": "wait" }));
        }
        std::thread::sleep(LOOK_AGAIN);
    }
}

/// Tests and release builds work on a tree that no shell runs from. Without the
/// other root it is the real one, and that reloads whether or not iimod may
/// talk to the shell.
fn is_copy() -> bool {
    qs::disabled() && std::env::var_os("IIMOD_II_ROOT").is_some()
}

fn session() -> Session {
    // After a plain `su` the environment names the runtime folder of another
    // user. Without a name hyprctl looks in the usual place.
    for usual_folder in [false, true] {
        let ask = |args: &[&str]| {
            let mut hyprctl = Command::new("hyprctl");
            hyprctl.args(args);
            if usual_folder {
                hyprctl.env_remove("XDG_RUNTIME_DIR");
            }
            answer_of(hyprctl, PATIENCE)
        };
        let instances = match ask(&["instances"]) {
            Ok(text) => text,
            Err(error) if error.kind() == ErrorKind::NotFound => return Session::Open,
            Err(_) => return Session::Unclear,
        };
        // Plain `hyprctl locked` needs the signature of the running Hyprland in
        // the environment. A systemd unit has none, an old tmux session a dead
        // one. So the list comes first.
        if !instances.trim().is_empty() {
            let answers: Vec<String> = signatures(&instances)
                .map(|signature| ask(&["-i", signature, "locked"]).unwrap_or_default())
                .collect();
            return judge(&answers);
        }
        // hyprctl leaves out processes it cannot see, which in a sandbox can be
        // all of them. The one in the environment still answers.
        if let Ok(answer) = ask(&["locked"]) {
            return judge(&[answer]);
        }
    }
    Session::Open
}

fn answer_of(mut command: Command, patience: Duration) -> std::io::Result<String> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let deadline = Instant::now() + patience;
    while child.try_wait()?.is_none() {
        if Instant::now() >= deadline {
            child.kill()?;
            child.wait()?;
            return Err(ErrorKind::TimedOut.into());
        }
        std::thread::sleep(Duration::from_millis(2));
    }
    let output = child.wait_with_output()?;
    if !output.status.success() {
        return Err(Error::other("it failed"));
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
fn judge(answers: &[String]) -> Session {
    let said = |word: &str| answers.iter().any(|answer| answer.trim() == word);
    if said("true") {
        Session::Locked
    } else if said("false") {
        Session::Open
    } else {
        Session::Unclear
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn judged(answers: &[&str]) -> Session {
        let answers: Vec<String> = answers.iter().map(|answer| answer.to_string()).collect();
        judge(&answers)
    }

    #[test]
    fn signatures_come_from_the_headings_only() {
        let two = "instance abc_1700000000_123456789:\n\ttime: 1700000000\n\tpid: 1234\n\t\
                   wl socket: wayland-1\n\n\ninstance def_2_3:\n\ttime: 2\n";
        assert_eq!(
            signatures(two).collect::<Vec<_>>(),
            ["abc_1700000000_123456789", "def_2_3"]
        );
        assert_eq!(signatures("\n \n").count(), 0);
        assert_eq!(signatures("no instances here:\n").count(), 0);
    }

    #[test]
    fn one_locked_session_is_enough() {
        assert_eq!(judged(&["true\n"]), Session::Locked);
        assert_eq!(judged(&["false", "true"]), Session::Locked);
        assert_eq!(judged(&["", "true"]), Session::Locked);
    }

    #[test]
    fn only_a_clear_answer_counts_as_open() {
        assert_eq!(judged(&["false\n"]), Session::Open);
        assert_eq!(judged(&["", "false"]), Session::Open);
        for unclear in ["", "unknown request", "untrue"] {
            assert_eq!(judged(&[unclear]), Session::Unclear, "{unclear:?}");
        }
        assert_eq!(judged(&[]), Session::Unclear);
    }

    #[test]
    fn a_program_that_hangs_is_given_up() {
        let shell = |script: &str| {
            let mut command = Command::new("/bin/sh");
            command.args(["-c", script]);
            command
        };
        let patience = Duration::from_millis(100);
        let began = Instant::now();
        let error = answer_of(shell("exec sleep 30"), patience).unwrap_err();
        assert_eq!(error.kind(), ErrorKind::TimedOut);
        assert!(began.elapsed() < Duration::from_secs(10));
        assert_eq!(answer_of(shell("echo true"), PATIENCE).unwrap(), "true\n");
        assert!(answer_of(shell("echo true; exit 4"), PATIENCE).is_err());
        let missing = answer_of(Command::new("/no/such/program"), patience).unwrap_err();
        assert_eq!(missing.kind(), ErrorKind::NotFound);
    }
}
