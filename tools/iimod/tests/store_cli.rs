//! What the store in the settings window relies on: the catalog, installs by
//! id, machine output, undo, waiting, and the update guard.

mod common;

use std::path::PathBuf;
use std::process::Stdio;

use common::{events, install_program, publish, result, state_of, write_stock_tree, World};
use serde_json::{json, Value};

const PATCHED: &str = "modules/common/Extra.qml";

fn patches() -> Value {
    json!({ "patches": [{
        "file": PATCHED,
        "op": "insert-after",
        "anchor": "Item { // ExtraAnchor",
        "content": "    // patched in",
    }]})
}

#[test]
fn installs_by_id_with_what_it_needs_and_updates_later() {
    let w = World::new("store-install");
    publish(&w, "base", "1.0.0", json!({}));
    let needs = json!({ "requires": {
        "modules": [{ "id": "base", "versionReq": ">=1.0.0" }], "system": [],
    }});
    let sha = publish(&w, "top", "1.0.0", needs.clone());

    let out = w.expect(&["--json", "install", "top", "--sha256", &sha], 0);
    let stages: Vec<String> = events(&out)
        .iter()
        .filter(|event| event["event"] == "stage")
        .map(|event| format!("{} {}", event["id"], event["stage"]).replace('"', ""))
        .collect();
    assert_eq!(
        stages,
        [
            "base download",
            "top download",
            "base install",
            "top install"
        ]
    );
    assert_eq!(result(&out)["ok"], true);
    assert_eq!(state_of(&w, "top").as_deref(), Some("1.0.0 enabled"));
    assert_eq!(state_of(&w, "base").as_deref(), Some("1.0.0 enabled"));

    // Nothing to do the second time, and the origin is the catalog's index.
    w.expect(&["install", "top"], 0);
    publish(&w, "top", "1.1.0", needs);
    w.expect(&["update", "top"], 0);
    assert_eq!(state_of(&w, "top").as_deref(), Some("1.1.0 enabled"));
}

#[test]
fn one_broken_package_does_not_hold_up_the_others() {
    let w = World::new("store-update-all");
    for id in ["alpha", "beta", "gamma"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
        publish(&w, id, "1.1.0", json!({}));
    }
    std::fs::write(w.root.join("store/alpha-1.1.0.iimod"), "broken").unwrap();
    let out = w.expect(&["--json", "update"], 6);
    let answer = result(&out);
    assert_eq!(answer["kind"], "integrity");
    assert_eq!(answer["data"]["updated"], json!(["beta", "gamma"]));
    assert_eq!(answer["data"]["failed"][0]["id"], "alpha");
    assert_eq!(state_of(&w, "alpha").as_deref(), Some("1.0.0 enabled"));
    assert_eq!(state_of(&w, "beta").as_deref(), Some("1.1.0 enabled"));
    assert_eq!(state_of(&w, "gamma").as_deref(), Some("1.1.0 enabled"));
}

#[test]
fn an_update_leaves_a_disabled_module_disabled() {
    let w = World::new("store-disabled");
    publish(&w, "quiet", "1.0.0", patches());
    w.expect(&["install", "quiet", "--allow-patches"], 0);
    w.expect(&["disable", "quiet"], 0);
    let stock = std::fs::read_to_string(w.ii().join(PATCHED)).unwrap();
    assert!(!stock.contains("patched in"));
    publish(&w, "quiet", "1.1.0", patches());
    w.expect(&["install", "quiet", "--allow-patches", "--refresh"], 0);
    assert_eq!(state_of(&w, "quiet").as_deref(), Some("1.1.0 disabled"));
    let after = std::fs::read_to_string(w.ii().join(PATCHED)).unwrap();
    assert_eq!(stock, after);
    w.expect(&["verify"], 0);
}

#[test]
fn only_the_package_that_was_shown_gets_installed() {
    let w = World::new("store-sha");
    let shown = publish(&w, "swap", "1.0.0", json!({}));
    let newer = publish(&w, "swap", "1.1.0", json!({}));
    let out = w.expect(&["--json", "install", "swap", "--sha256", &shown], 6);
    assert_eq!(result(&out)["kind"], "integrity");
    assert_eq!(state_of(&w, "swap"), None);

    // The file behind the catalog entry changed.
    std::fs::write(w.root.join("store/swap-1.1.0.iimod"), "something else").unwrap();
    let out = w.expect(&["--json", "install", "swap", "--sha256", &newer], 6);
    assert_eq!(result(&out)["kind"], "integrity");
    assert_eq!(state_of(&w, "swap"), None);

    let folder = w.make_module("local_one", json!({}));
    w.expect(
        &["install", folder.to_str().unwrap(), "--sha256", &newer],
        2,
    );
}

#[test]
fn consent_and_missing_programs_come_before_any_change() {
    let w = World::new("store-consent");
    let before = w.hash_ii();
    publish(&w, "patchy", "1.0.0", patches());
    publish(
        &w,
        "needs_tool",
        "1.0.0",
        json!({ "requires": { "modules": [], "system": [
            { "bin": "iimp-no-such-program", "hint": "install the thing" },
        ]}}),
    );
    let out = w.expect(&["--json", "install", "patchy"], 9);
    let answer = result(&out);
    assert_eq!(answer["kind"], "needs-allow-patches");
    assert!(answer["message"].as_str().unwrap().contains(PATCHED));

    let out = w.expect(&["--json", "install", "needs_tool"], 5);
    assert_eq!(result(&out)["kind"], "dependency");
    assert_eq!(before, w.hash_ii());

    let out = w.expect(&["--json", "install", "not_there"], 2);
    assert_eq!(result(&out)["kind"], "usage");
}

#[test]
fn search_shows_the_cached_catalog_at_once_then_what_is_new() {
    let w = World::new("store-search");
    let out = w.expect(&["--json", "search", "--cached"], 1);
    assert_eq!(result(&out)["kind"], "network", "nothing downloaded yet");

    publish(&w, "alpha", "1.0.0", json!({}));
    let search = [
        "--json",
        "search",
        "--refresh",
        "--pictures",
        "zh_TW",
        "--accent",
        "#ff9060",
    ];
    let first = events(&w.expect(&search, 0));
    let catalogs: Vec<&Value> = first
        .iter()
        .filter(|event| event["event"] == "catalog")
        .map(|event| &event["catalog"])
        .collect();
    assert_eq!(catalogs.len(), 2, "the list first, then with pictures");
    let shots = |catalog: &Value| catalog["modules"][0]["shots"].as_array().unwrap().len();
    assert_eq!((shots(catalogs[0]), shots(catalogs[1])), (0, 1));
    let path = PathBuf::from(
        catalogs[1]["modules"][0]["shots"][0]["path"]
            .as_str()
            .unwrap(),
    );
    assert_eq!(std::fs::read_to_string(path).unwrap(), "picture of alpha");
    assert_eq!(catalogs[1]["categories"][0]["name"]["zh_TW"], "工具");

    // Fresh: no second download, one line is enough.
    w.expect(&["install", "alpha"], 0);
    let sha = publish(&w, "alpha", "1.1.0", json!({}));
    let calm = events(&w.expect(&["--json", "search"], 0));
    assert_eq!(calm[0]["catalog"]["modules"][0]["version"], "1.0.0");
    let forced = events(&w.expect(&["--json", "search", "--refresh"], 0));
    assert_eq!(forced[0]["catalog"]["modules"][0]["update"], false);
    assert_eq!(forced[1]["catalog"]["modules"][0]["update"], true);
    assert_eq!(forced[1]["catalog"]["modules"][0]["sha256"], sha);

    // No network: the page keeps what it has and learns that it is old.
    std::fs::remove_file(w.root.join("store/catalog.json")).unwrap();
    let out = w.expect(&["--json", "search", "--refresh"], 1);
    assert_eq!(events(&out)[0]["event"], "catalog");
    assert_eq!(result(&out)["kind"], "network");
    let text = w.expect(&["search", "ALPHA", "--refresh"], 0);
    let text = String::from_utf8_lossy(&text.stdout).into_owned();
    assert!(text.contains("update available"), "{text}");
}

#[test]
fn a_removed_module_comes_back_as_it_was() {
    let w = World::new("store-restore");
    let before = w.hash_ii();
    publish(&w, "base", "1.0.0", patches());
    publish(
        &w,
        "top",
        "1.0.0",
        json!({ "requires": { "modules": [{ "id": "base", "versionReq": "*" }], "system": [] }}),
    );
    w.expect(&["install", "top", "--allow-patches"], 0);
    w.expect(&["disable", "top"], 0);
    let origin = |id: &str| -> Value {
        w.registry()["modules"]
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["manifest"]["id"] == id)
            .unwrap()["origin"]
            .clone()
    };
    let origin_before = origin("top");
    let with_modules = w.hash_ii();

    let out = w.expect(&["--json", "uninstall", "base", "--cascade"], 0);
    let data = result(&out)["data"].clone();
    assert_eq!(data["restorable"], true);
    assert_eq!(data["removed"], json!(["top", "base"]));
    let stock = |mut files: std::collections::BTreeMap<String, String>| {
        files.retain(|path, _| !path.starts_with("mod/") && path == PATCHED);
        files
    };
    assert_eq!(stock(before), stock(w.hash_ii()));

    // The store may be gone and the order may be the wrong one.
    std::fs::remove_dir_all(w.root.join("store")).unwrap();
    w.expect(&["restore", "top", "base"], 0);
    assert_eq!(state_of(&w, "base").as_deref(), Some("1.0.0 enabled"));
    assert_eq!(state_of(&w, "top").as_deref(), Some("1.0.0 disabled"));
    assert_eq!(origin("top"), origin_before);
    let modules = |files: std::collections::BTreeMap<String, String>| {
        files
            .into_iter()
            .filter(|(path, _)| path.starts_with("mod/top") || path.starts_with("mod/base"))
            .collect::<Vec<_>>()
    };
    assert_eq!(modules(with_modules), modules(w.hash_ii()));
    w.expect(&["verify"], 0);

    // Once is enough: the copy is gone and the module is there.
    w.expect(&["restore", "top"], 2);
    w.expect(&["uninstall", "top"], 0);
    w.expect(&["restore", "never_there"], 2);
}

#[test]
fn waiting_gets_through_when_the_other_one_is_done() {
    let w = World::new("store-wait");
    publish(&w, "alpha", "1.0.0", json!({}));
    w.expect(&["install", "alpha"], 0);
    let lock = std::fs::File::options()
        .write(true)
        .open(w.root.join("state/mutation.lock.v2"))
        .unwrap();
    lock.lock().unwrap();
    let busy = w.expect(&["--json", "disable", "alpha"], 7);
    assert_eq!(result(&busy)["kind"], "state");

    let waiting = w
        .command(&["--json", "--wait", "disable", "alpha"])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(400));
    lock.unlock().unwrap();
    let out = waiting.wait_with_output().unwrap();
    assert_eq!(events(&out)[0]["event"], "wait");
    assert_eq!(result(&out)["ok"], true);
    assert_eq!(state_of(&w, "alpha").as_deref(), Some("1.0.0 disabled"));
}

/// Someone closes the settings window in the middle of an install.
#[test]
fn an_operation_finishes_when_nobody_listens_any_more() {
    let w = World::new("store-closed-pipe");
    publish(&w, "alpha", "1.0.0", json!({}));
    let mut child = w
        .command(&["--json", "install", "alpha"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    drop(child.stdout.take());
    drop(child.stderr.take());
    assert!(child.wait().unwrap().success());
    assert_eq!(state_of(&w, "alpha").as_deref(), Some("1.0.0 enabled"));
}

#[test]
fn verify_describes_what_is_wrong() {
    let w = World::new("store-verify");
    publish(&w, "alpha", "1.0.0", json!({}));
    w.expect(&["install", "alpha"], 0);
    let fine = result(&w.expect(&["--json", "verify"], 0))["data"].clone();
    assert_eq!(fine["needsReapply"], false);

    // One of the page's own files.
    let page = w.ii().join("mod/iimp/store/qmldir");
    std::fs::write(&page, "broken").unwrap();
    let data = result(&w.expect(&["--json", "verify"], 7))["data"].clone();
    assert_eq!(data["host"], "assets-modified");
    assert_eq!(data["needsReapply"], true);
    w.expect(&["reapply"], 0);
    w.expect(&["verify"], 0);

    std::fs::remove_dir_all(w.ii()).unwrap();
    write_stock_tree(&w.ii());
    let data = result(&w.expect(&["--json", "verify"], 7))["data"].clone();
    assert_eq!(data["wiped"], true);
    assert_eq!(
        data["modules"],
        json!([{ "id": "alpha", "state": "wiped" }])
    );
}

/// A `notify-send` that writes down what it was asked and answers `click`.
fn fake_notifications(w: &World, click: &str) -> (String, PathBuf) {
    let log = w.root.join("notified");
    let script = format!(
        "#!/bin/sh\necho \"$*\" >> '{}'\necho '{click}'\n",
        log.display()
    );
    let path = install_program(w, "notify-send", &script);
    (path, log)
}

#[test]
fn the_guard_asks_after_an_update_and_reapplies_on_click() {
    let w = World::new("store-guard");
    let guard_run = |click: &str| -> String {
        let (path, log) = fake_notifications(&w, click);
        let _ = std::fs::remove_file(&log);
        let out = w
            .command(&["guard", "run"])
            .env("PATH", path)
            .env("LANG", "zh_TW.UTF-8")
            .env("IIMOD_GUARD_SETTLE_MS", "10")
            .output()
            .unwrap();
        assert!(out.status.success(), "{out:?}");
        std::fs::read_to_string(log).unwrap_or_default()
    };
    assert_eq!(guard_run("reapply"), "", "nothing installed");
    publish(&w, "alpha", "1.0.0", patches());
    w.expect(&["install", "alpha", "--allow-patches"], 0);
    assert_eq!(guard_run("reapply"), "", "all in place");

    std::fs::remove_dir_all(w.ii()).unwrap();
    write_stock_tree(&w.ii());
    let asked = guard_run("");
    assert!(asked.contains("重新套用"), "{asked}");
    w.expect(&["verify"], 7);
    let asked = guard_run("reapply");
    assert!(asked.contains("模塊都回來了"), "{asked}");
    w.expect(&["verify"], 0);
}

#[test]
fn the_guard_can_be_switched_on_and_off() {
    let w = World::new("store-guard-units");
    let on = |args: &[&str]| result(&w.expect(args, 0))["data"]["on"].clone();
    assert_eq!(on(&["--json", "guard", "status"]), false);
    assert_eq!(on(&["--json", "guard", "on"]), true);
    let units = w.root.join("xdg-config/systemd/user");
    let path_unit = std::fs::read_to_string(units.join("iimod-guard.path")).unwrap();
    assert!(path_unit.contains(&format!("PathChanged={}/shell.qml", w.ii().display())));
    assert!(units.join("iimod-guard.service").is_file());
    assert_eq!(on(&["--json", "guard", "status"]), true);
    assert_eq!(on(&["--json", "guard", "off"]), false);
    assert!(!units.join("iimod-guard.path").exists());
    assert!(!units.join("iimod-guard.service").exists());
}
