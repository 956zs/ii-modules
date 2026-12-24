//! Changes wait until the PC is unlocked. Every program iimod could reach here
//! is a stand-in: PATH is one folder that holds a fake `hyprctl` and `qs`, so
//! neither the developer's session nor their shell is ever asked.

mod common;

use std::path::PathBuf;
use std::process::{Command, Output, Stdio};

use common::*;
use serde_json::{json, Value};

const RUNNING: &str = "instance abc_1_2:\n\ttime: 1\n\tpid: 2\n\twl socket: wayland-1\n\n\n";
const CRASHED: &str = "instance dead_1_2:\n\ttime: 1\n\tpid: 3\n\twl socket: wayland-0\n\n\n";

struct Desk {
    w: World,
}

impl Desk {
    /// A running shell in a Hyprland session that is not locked.
    fn new(name: &str) -> Desk {
        let desk = Desk {
            w: World::new(&format!("lock-{name}")),
        };
        let root = desk.w.root.display();
        let tools = std::env::var("PATH").unwrap();
        // Each question takes the next answer; the last one stays. `asked` gets
        // the answer and the modules that were in the shell at that moment.
        install_program(
            &desk.w,
            "hyprctl",
            &format!(
                "#!/bin/sh\nPATH='{tools}'\ncd '{root}'\n\
                 say() {{\n  answer=$(head -n 1 \"$1\")\n  echo \"$answer\"\n\
                 \x20 echo \"$answer\" $(ls ii/mod 2>/dev/null) >> asked\n\
                 \x20 [ \"$(wc -l < \"$1\")\" -gt 1 ] && sed -i 1d \"$1\"\n  exit 0\n}}\n\
                 case \"$1 $2\" in\n\
                 'instances ') [ -z \"$XDG_RUNTIME_DIR\" ] && [ -e usual-instances ] \
                 && exec cat usual-instances; cat instances ;;\n\
                 '-i abc_1_2') say answers ;;\n\
                 'locked ') [ -e own-answers ] && say own-answers; exit 1 ;;\n\
                 *) echo \"Couldn't connect\"; exit 4 ;;\nesac\n"
            ),
        );
        // The real one says everything as log messages, also what it was asked for.
        install_program(
            &desk.w,
            "qs",
            &format!(
                "#!/bin/sh\ncd '{root}'\ncase \"$*\" in\n\
                 'list --all') [ -n \"$QT_LOGGING_RULES\" ] && exit 0\n\
                 \x20 if [ -e shell-runs ]; then cat shell-runs; \
                 else echo 'No running instances.'; fi ;;\n\
                 *'call iimp reload') echo reload >> reloads ;;\n\
                 *) exit 1 ;;\nesac\n"
            ),
        );
        let curl = std::env::split_paths(&tools)
            .map(|dir| dir.join("curl"))
            .find(|file| file.is_file())
            .expect("curl is installed");
        std::os::unix::fs::symlink(curl, desk.bin().join("curl")).unwrap();
        desk.write("instances", RUNNING);
        desk.write("shell-runs", "  Config path: /ii/shell.qml\n");
        desk.answers(&["false"]);
        desk
    }

    fn bin(&self) -> PathBuf {
        self.w.root.join("bin")
    }

    fn write(&self, name: &str, text: &str) {
        std::fs::write(self.w.root.join(name), text).unwrap();
    }

    /// What `hyprctl locked` says, one question after the other.
    fn answers(&self, answers: &[&str]) {
        self.write("answers", &(answers.join("\n") + "\n"));
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = self.w.command(args);
        command
            .env_remove("IIMOD_NO_QS")
            .env("PATH", self.bin())
            .env("XDG_RUNTIME_DIR", self.w.root.join("run"));
        command
    }

    fn expect(&self, args: &[&str], code: i32) -> Output {
        let out = self.command(args).output().unwrap();
        assert_eq!(out.status.code(), Some(code), "{args:?}: {out:?}");
        out
    }

    fn reloads(&self) -> usize {
        std::fs::read_to_string(self.w.root.join("reloads")).map_or(0, |log| log.lines().count())
    }

    /// The modules that were in the shell each time Hyprland said `answer`.
    fn modules_when(&self, answer: &str) -> Vec<String> {
        std::fs::read_to_string(self.w.root.join("asked"))
            .unwrap()
            .lines()
            .filter_map(|line| line.strip_prefix(answer))
            .map(|modules| modules.trim().to_string())
            .collect()
    }

    /// Everything a running shell could notice, with the time of each write.
    fn shell_files(&self) -> Vec<(PathBuf, std::time::SystemTime, Vec<u8>)> {
        fn walk(dir: PathBuf, found: &mut Vec<(PathBuf, std::time::SystemTime, Vec<u8>)>) {
            for entry in std::fs::read_dir(dir).unwrap().flatten() {
                let changed = entry.metadata().unwrap().modified().unwrap();
                if entry.path().is_dir() {
                    found.push((entry.path(), changed, Vec::new()));
                    walk(entry.path(), found);
                } else {
                    let bytes = std::fs::read(entry.path()).unwrap();
                    found.push((entry.path(), changed, bytes));
                }
            }
        }
        let mut found = Vec::new();
        walk(self.w.ii(), &mut found);
        found.sort();
        found
    }
}

fn patches() -> Value {
    json!({
        "slots": ["bar"],
        "patches": [{
            "file": "modules/common/Extra.qml",
            "op": "insert-after",
            "anchor": "Item { // ExtraAnchor",
            "content": "    property bool patched: true\n",
        }],
    })
}

fn needing(id: &str) -> Value {
    json!({ "requires": { "modules": [{ "id": id, "versionReq": ">=1.0.0" }] } })
}

fn error_of(out: &Output) -> String {
    String::from_utf8_lossy(&out.stderr).into_owned()
}

#[test]
fn nothing_that_writes_to_the_shell_starts_on_a_locked_pc() {
    let desk = Desk::new("refuses");
    let w = &desk.w;
    for id in ["alpha", "beta", "gone", "fresh"] {
        publish(w, id, "1.0.0", json!({}));
    }
    publish(w, "patcher", "1.0.0", patches());
    for id in ["alpha", "beta", "gone"] {
        w.expect(&["install", id], 0);
    }
    w.expect(&["install", "patcher", "--allow-patches"], 0);
    w.expect(&["uninstall", "gone"], 0);
    w.expect(&["disable", "beta"], 0);
    publish(w, "alpha", "1.1.0", json!({}));
    let folder = w.make_module("from_a_folder", json!({}));

    desk.answers(&["true"]);
    let (files, registry) = (desk.shell_files(), w.registry());
    for args in [
        &["install", "fresh"][..],
        &["install", folder.to_str().unwrap()],
        &["install", "alpha", "--reinstall"],
        &["update"],
        &["update", "alpha"],
        &["uninstall", "alpha"],
        &["restore", "gone"],
        &["enable", "beta"],
        &["disable", "alpha"],
        &["disable", "patcher"],
        &["repair"],
        &["repair", "alpha"],
        &["reapply"],
        &["doctor", "--rebuild-registry"],
        &["--wait", "reapply"],
    ] {
        let out = desk.expect(args, 7);
        let error = error_of(&out);
        assert!(error.contains("the PC is locked"), "{args:?}: {error}");
        assert_eq!(desk.shell_files(), files, "{args:?} wrote to the shell");
        assert_eq!(w.registry(), registry, "{args:?}");
    }
    assert_eq!(desk.reloads(), 0);
    let told = result(&desk.expect(&["--json", "reapply"], 7));
    assert_eq!(told["kind"], "locked");

    // Reading is fine, and so is what the shell takes over without a reload.
    for args in [
        &["list"][..],
        &["verify"],
        &["doctor"],
        &["check", folder.to_str().unwrap()],
        &["update", "--dry-run"],
        &["order", "alpha", "1"],
        &["page", "alpha", "2"],
    ] {
        desk.expect(args, 0);
        assert_eq!(desk.shell_files(), files, "{args:?} wrote to the shell");
    }

    desk.answers(&["false"]);
    desk.expect(&["uninstall", "alpha"], 0);
    assert_eq!(state_of(w, "alpha"), None);
    assert_eq!(desk.reloads(), 1);
}

#[test]
fn a_wiped_shell_comes_back_only_after_the_unlock() {
    let desk = Desk::new("wiped");
    publish(&desk.w, "alpha", "1.0.0", json!({}));
    desk.w.expect(&["install", "alpha"], 0);
    std::fs::remove_dir_all(desk.w.ii()).unwrap();
    write_stock_tree(&desk.w.ii());

    desk.answers(&["true"]);
    let files = desk.shell_files();
    desk.expect(&["reapply"], 7);
    assert_eq!(desk.shell_files(), files);

    desk.answers(&["false"]);
    desk.expect(&["reapply"], 0);
    desk.expect(&["verify"], 0);
}

#[test]
fn only_a_running_shell_on_hyprland_is_a_reason_to_stop() {
    let desk = Desk::new("reasons");
    publish(&desk.w, "alpha", "1.0.0", json!({}));
    desk.w.expect(&["install", "alpha"], 0);
    let locked = "the PC is locked";
    let unclear = "does not say whether the PC is locked";
    let refuses = |why: &str| {
        let error = error_of(&desk.expect(&["disable", "alpha"], 7));
        assert!(error.contains(why), "{error}");
    };
    let goes_on = || {
        desk.expect(&["disable", "alpha"], 0);
        desk.expect(&["enable", "alpha"], 0);
    };

    // One of two sessions is enough, a crashed one says nothing.
    desk.write("instances", &format!("{CRASHED}{RUNNING}"));
    desk.answers(&["true"]);
    refuses(locked);
    desk.answers(&["false"]);
    goes_on();
    desk.write("instances", CRASHED);
    refuses(unclear);
    desk.write("instances", RUNNING);
    desk.answers(&["unknown request"]);
    refuses(unclear);

    // Nobody can lose the lock screen of a shell that does not run.
    std::fs::remove_file(desk.w.root.join("shell-runs")).unwrap();
    goes_on();
    desk.answers(&["true"]);
    goes_on();
    // `qs` stays silent when this reaches it.
    let quiet = desk
        .command(&["disable", "alpha"])
        .env("QT_LOGGING_RULES", "*=false")
        .output();
    assert!(quiet.unwrap().status.success());
    // An empty or missing answer is not "no shell".
    desk.write("shell-runs", "");
    refuses(locked);
    std::fs::remove_file(desk.bin().join("qs")).unwrap();
    refuses(locked);

    // Hyprland is not running, then not even installed.
    desk.write("instances", "\n \n");
    goes_on();
    std::fs::remove_file(desk.bin().join("hyprctl")).unwrap();
    goes_on();
}

#[test]
fn a_session_that_is_hidden_from_the_list_still_counts() {
    let desk = Desk::new("hidden");
    publish(&desk.w, "alpha", "1.0.0", json!({}));
    desk.w.expect(&["install", "alpha"], 0);
    desk.write("instances", "\n \n");
    desk.expect(&["disable", "alpha"], 0);

    // A sandbox with its own process ids: only the environment knows it.
    desk.write("own-answers", "true\n");
    desk.expect(&["enable", "alpha"], 7);
    desk.write("own-answers", "false\n");
    desk.expect(&["enable", "alpha"], 0);
    std::fs::remove_file(desk.w.root.join("own-answers")).unwrap();

    // The runtime folder of another user, as after `su`.
    desk.write("usual-instances", RUNNING);
    desk.answers(&["true"]);
    desk.expect(&["disable", "alpha"], 7);
    desk.answers(&["false"]);
    desk.expect(&["disable", "alpha"], 0);
}

#[test]
fn a_lock_during_the_wait_for_another_iimod_counts() {
    let desk = Desk::new("queue");
    publish(&desk.w, "alpha", "1.0.0", json!({}));
    desk.w.expect(&["install", "alpha"], 0);
    let other = std::fs::File::options()
        .write(true)
        .open(desk.w.root.join("state/mutation.lock.v2"))
        .unwrap();
    other.lock().unwrap();
    let waiting = desk
        .command(&["--json", "--wait", "disable", "alpha"])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(400));
    desk.answers(&["true"]);
    other.unlock().unwrap();
    let out = waiting.wait_with_output().unwrap();
    assert_eq!(result(&out)["kind"], "locked");
    assert_eq!(state_of(&desk.w, "alpha").unwrap(), "1.0.0 enabled");
}

#[test]
fn not_talking_to_the_shell_does_not_unlock_the_real_one() {
    let desk = Desk::new("no-qs");
    desk.answers(&["true"]);
    let payload = desk.w.make_module("alpha", json!({}));
    let args = ["install", payload.to_str().unwrap()];
    // A home folder of its own: that is where the real tree would be.
    let home = desk.w.root.join("home");
    write_stock_tree(&home.join(".config/quickshell/ii"));
    let before = hash_tree(&home);
    let out = desk
        .command(&args)
        .env("IIMOD_NO_QS", "1")
        .env("HOME", &home)
        .env_remove("IIMOD_II_ROOT")
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(7), "{out:?}");
    assert_eq!(hash_tree(&home), before);

    let copy = desk.command(&args).env("IIMOD_NO_QS", "1").output();
    assert!(copy.unwrap().status.success());
}

#[test]
fn a_lock_while_the_packages_are_read_still_counts() {
    let desk = Desk::new("reading");
    let payload = desk.w.make_module("alpha", json!({}));
    let files = desk.shell_files();
    desk.answers(&["false", "true"]);
    let error = error_of(&desk.expect(&["install", payload.to_str().unwrap()], 7));
    assert!(error.contains("the PC is locked"), "{error}");
    assert_eq!(desk.shell_files(), files);
    assert_eq!(installed(&desk.w), []);
}

#[test]
fn a_lock_between_two_updates_stops_the_second() {
    let desk = Desk::new("between");
    let w = &desk.w;
    for id in ["alpha", "beta"] {
        publish(w, id, "1.0.0", json!({}));
    }
    for id in ["alpha", "beta"] {
        w.expect(&["install", id], 0);
        publish(w, id, "1.1.0", json!({}));
    }
    // At the start, before the first, before the second.
    desk.answers(&["false", "false", "true"]);
    let told = result(&desk.expect(&["--json", "update"], 7));
    assert_eq!(told["kind"], "locked");
    assert_eq!(told["data"]["updated"], json!(["alpha"]));
    assert_eq!(told["data"]["failed"][0]["id"], "beta");
    assert_eq!(told["data"]["failed"][0]["kind"], "locked");
    assert_eq!(state_of(w, "alpha").unwrap(), "1.1.0 enabled");
    assert_eq!(state_of(w, "beta").unwrap(), "1.0.0 enabled");
    assert_eq!(desk.reloads(), 0);

    desk.answers(&["false"]);
    desk.expect(&["update"], 0);
    assert_eq!(state_of(w, "beta").unwrap(), "1.1.0 enabled");
    assert_eq!(desk.reloads(), 1);
}

#[test]
fn an_install_that_has_begun_waits_for_the_unlock() {
    let desk = Desk::new("begun");
    publish(&desk.w, "base", "1.0.0", json!({}));
    publish(&desk.w, "top", "1.0.0", needing("base"));
    // At the start, before the first, before the second, once more, at the end.
    desk.answers(&["false", "false", "true", "false", "false"]);
    let out = desk.expect(&["--json", "install", "top"], 0);
    assert_eq!(desk.modules_when("true"), ["base iimp"]);
    let steps: Vec<Value> = events(&out)
        .iter()
        .map(|event| json!([event["event"], event["id"], event["stage"]]))
        .filter(|step| step[2] != "download")
        .collect();
    assert_eq!(
        steps,
        [
            json!(["stage", "base", "install"]),
            json!(["wait", null, null]),
            json!(["stage", "top", "install"]),
            json!(["result", null, null]),
        ]
    );
    assert_eq!(result(&out)["data"]["added"], json!(["base", "top"]));
    assert_eq!(desk.reloads(), 1);
}

#[test]
fn a_lock_after_the_last_write_only_holds_back_the_reload() {
    let desk = Desk::new("after");
    let payload = desk.w.make_module("alpha", json!({}));
    desk.answers(&["false", "false", "true"]);
    let error = error_of(&desk.expect(&["install", payload.to_str().unwrap()], 0));
    assert!(error.contains("not told to reload"), "{error}");
    assert!(!error.contains("shell not running"), "{error}");
    assert_eq!(state_of(&desk.w, "alpha").unwrap(), "1.0.0 enabled");
    assert_eq!(desk.reloads(), 0);
    desk.answers(&["false"]);
    desk.expect(&["repair"], 0);
    assert_eq!(desk.reloads(), 1);
}
