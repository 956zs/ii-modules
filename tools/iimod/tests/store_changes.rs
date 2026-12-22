//! What must hold when things change under the store's feet: consent covers
//! what was shown and nothing else, an undo takes away what was added and
//! nothing else, and several modules go in together or say which did not.

mod common;

use std::path::PathBuf;
use std::process::{Child, Output, Stdio};
use std::time::{Duration, Instant};

use common::{install_program, publish, result, state_of, write_stock_tree, World};
use serde_json::{json, Value};

const EXTRA: &str = "modules/common/Extra.qml";
const NETWORK: &str = "services/Network.qml";

fn patching(files: &[&str]) -> Value {
    let patches: Vec<Value> = files
        .iter()
        .map(|file| {
            let anchor = if *file == EXTRA {
                "Item { // ExtraAnchor"
            } else {
                "Singleton { property string materialSymbol: \"lan\" }"
            };
            json!({ "file": file, "op": "insert-after", "anchor": anchor, "content": "// patched in" })
        })
        .collect();
    json!({ "patches": patches })
}

fn needing(id: &str, version_req: &str) -> Value {
    json!({ "requires": {
        "modules": [{ "id": id, "versionReq": version_req }], "system": [],
    }})
}

fn stock(w: &World, file: &str) -> String {
    std::fs::read_to_string(w.ii().join(file)).unwrap()
}

/// Everything iimod decides from: an operation that was refused leaves it as
/// it was.
fn everything(w: &World) -> (std::collections::BTreeMap<String, String>, Value) {
    (w.hash_ii(), w.registry())
}

/// `curl` that waits for `go` before it fetches a URL containing `pattern`.
struct SlowDownload {
    path: String,
    waiting: PathBuf,
    go: PathBuf,
}

impl SlowDownload {
    fn of(w: &World, pattern: &str) -> SlowDownload {
        let (waiting, go) = (w.root.join("curl-waiting"), w.root.join("curl-go"));
        let real = std::env::split_paths(&std::env::var_os("PATH").unwrap())
            .map(|dir| dir.join("curl"))
            .find(|file| file.is_file())
            .expect("curl is installed");
        let script = format!(
            "#!/bin/sh\ncase \"$*\" in *'{pattern}'*)\n  touch '{}'\n  while [ ! -e '{}' ]; do sleep 0.02; done;;\nesac\nexec '{}' \"$@\"\n",
            waiting.display(),
            go.display(),
            real.display(),
        );
        SlowDownload {
            path: install_program(w, "curl", &script),
            waiting,
            go,
        }
    }

    /// Start iimod and return when it is in the middle of that download.
    fn start(&self, w: &World, args: &[&str]) -> Child {
        let child = w
            .command(args)
            .env("PATH", &self.path)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let limit = Instant::now() + Duration::from_secs(20);
        while !self.waiting.exists() {
            assert!(Instant::now() < limit, "the download never started");
            std::thread::sleep(Duration::from_millis(10));
        }
        child
    }

    fn finish(&self, child: Child) -> Output {
        std::fs::write(&self.go, "").unwrap();
        child.wait_with_output().unwrap()
    }
}

// ---- consent ---------------------------------------------------------------

#[test]
fn only_the_files_that_were_shown_may_change() {
    let w = World::new("changes-consent");
    publish(&w, "patchy", "1.0.0", patching(&[EXTRA]));
    let out = w.expect(
        &["--json", "install", "patchy", "--allow-patches-to", ""],
        9,
    );
    let answer = result(&out);
    assert_eq!(answer["kind"], "needs-allow-patches");
    assert_eq!(answer["data"]["patches"], json!([EXTRA]));
    assert_eq!(state_of(&w, "patchy"), None);
    w.expect(&["install", "patchy", "--allow-patches-to", NETWORK], 9);
    w.expect(&["install", "patchy", "--allow-patches-to", EXTRA], 0);
    assert!(stock(&w, EXTRA).contains("patched in"));

    // The installed version changes this one already.
    publish(&w, "patchy", "1.1.0", patching(&[EXTRA]));
    w.expect(&["update", "--allow-patches-to", ""], 0);
    assert_eq!(state_of(&w, "patchy").as_deref(), Some("1.1.0 enabled"));

    // The next one wants more.
    publish(&w, "patchy", "1.2.0", patching(&[EXTRA, NETWORK]));
    let before = everything(&w);
    for args in [
        &["--json", "update", "--allow-patches-to", ""][..],
        &["--json", "update", "patchy", "--allow-patches-to", ""],
        &[
            "--json",
            "install",
            "patchy",
            "--refresh",
            "--allow-patches-to",
            "",
        ],
    ] {
        let answer = result(&w.expect(args, 9));
        assert_eq!(answer["data"]["patches"], json!([NETWORK]), "{args:?}");
        assert_eq!(before, everything(&w), "{args:?}");
    }
    w.expect(
        &[
            "update",
            "--allow-patches-to",
            &format!("{NETWORK},{EXTRA}"),
        ],
        0,
    );
    assert_eq!(state_of(&w, "patchy").as_deref(), Some("1.2.0 enabled"));
}

#[test]
fn what_another_module_changes_is_no_consent_for_this_one() {
    let w = World::new("changes-consent-other");
    publish(&w, "first", "1.0.0", patching(&[EXTRA]));
    w.expect(&["install", "first", "--allow-patches"], 0);
    publish(&w, "base", "1.0.0", patching(&[EXTRA]));
    publish(&w, "top", "1.0.0", needing("base", "*"));
    let out = w.expect(
        &[
            "--json",
            "install",
            "top",
            "--refresh",
            "--allow-patches-to",
            "",
        ],
        9,
    );
    assert_eq!(result(&out)["data"]["patches"], json!([EXTRA]));
    assert_eq!(state_of(&w, "base"), None);
}

#[test]
fn a_package_that_does_more_than_the_catalog_says_is_refused() {
    let w = World::new("changes-understated");
    publish(&w, "base", "1.0.0", patching(&[EXTRA]));
    publish(&w, "top", "1.0.0", needing("base", "*"));
    let catalog = w.root.join("store/catalog.json");
    let mut listed: Value = serde_json::from_slice(&std::fs::read(&catalog).unwrap()).unwrap();
    for entry in listed["modules"].as_array_mut().unwrap() {
        entry["patches"] = json!([]);
    }
    std::fs::write(&catalog, listed.to_string()).unwrap();
    let before = w.hash_ii();
    let out = w.expect(&["--json", "install", "top", "--allow-patches-to", ""], 9);
    assert_eq!(result(&out)["data"]["patches"], json!([EXTRA]));
    assert_eq!(before, w.hash_ii());

    // Nor may it be another module.
    let mut listed: Value = serde_json::from_slice(&std::fs::read(&catalog).unwrap()).unwrap();
    listed["modules"][0]["id"] = json!("harmless");
    std::fs::write(&catalog, listed.to_string()).unwrap();
    let out = w.expect(
        &[
            "--json",
            "install",
            "harmless",
            "--refresh",
            "--allow-patches",
        ],
        6,
    );
    assert_eq!(result(&out)["kind"], "integrity");
    assert_eq!(before, w.hash_ii());
}

#[test]
fn an_update_of_everything_asks_once_before_it_starts() {
    let w = World::new("changes-consent-all");
    for (id, extra) in [("alpha", json!({})), ("beta", patching(&[EXTRA]))] {
        publish(&w, id, "1.0.0", extra.clone());
        w.expect(&["install", id, "--refresh", "--allow-patches"], 0);
        publish(&w, id, "1.1.0", extra);
    }
    publish(&w, "alpha", "1.1.0", patching(&[NETWORK]));
    publish(&w, "beta", "1.1.0", patching(&[EXTRA, NETWORK]));
    let before = everything(&w);
    let out = w.expect(&["--json", "update", "--allow-patches-to", EXTRA], 9);
    assert_eq!(result(&out)["data"]["patches"], json!([NETWORK]));
    assert_eq!(before, everything(&w));
    w.expect(&["update"], 9);
    assert_eq!(before, everything(&w));
    let out = w.expect(&["--json", "update", "--allow-patches-to", NETWORK], 0);
    assert_eq!(result(&out)["data"]["updated"], json!(["alpha", "beta"]));
}

// ---- undo ------------------------------------------------------------------

#[test]
fn an_undo_leaves_what_was_there_before() {
    let w = World::new("changes-undo");
    publish(&w, "base", "1.0.0", json!({}));
    w.expect(&["install", "base"], 0);
    publish(&w, "base", "1.1.0", json!({}));
    publish(&w, "extra", "1.0.0", json!({}));
    let mut both = needing("base", ">=1.1.0");
    both["requires"]["modules"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "id": "extra", "versionReq": "*" }));
    publish(&w, "top", "1.0.0", both);

    let out = w.expect(&["--json", "install", "top", "--refresh"], 0);
    let data = result(&out)["data"].clone();
    assert_eq!(data["added"], json!(["extra", "top"]));
    assert_eq!(data["updated"], json!(["base"]));

    // What the page does with it: all new ones at once, and no others.
    let out = w.expect(&["--json", "uninstall", "top", "extra"], 0);
    assert_eq!(result(&out)["data"]["removed"], json!(["top", "extra"]));
    assert_eq!(state_of(&w, "base").as_deref(), Some("1.1.0 enabled"));

    // And the undo of the undo.
    w.expect(&["restore", "top", "extra"], 0);
    assert_eq!(state_of(&w, "top").as_deref(), Some("1.0.0 enabled"));
}

#[test]
fn a_removal_stops_at_modules_nobody_named() {
    let w = World::new("changes-in-use");
    publish(&w, "base", "1.0.0", json!({}));
    publish(&w, "top", "1.0.0", needing("base", "*"));
    publish(&w, "roof", "1.0.0", needing("top", "*"));
    w.expect(&["install", "roof"], 0);
    let before = everything(&w);
    for ids in [&["base"][..], &["base", "top"]] {
        let args = [&["--json", "uninstall"][..], ids].concat();
        let answer = result(&w.expect(&args, 5));
        assert_eq!(answer["kind"], "needed");
        assert!(answer["message"].as_str().unwrap().contains("roof"));
    }
    w.expect(&["uninstall", "base", "nowhere"], 2);
    assert_eq!(before, everything(&w));
    // Named twice is still once.
    let out = w.expect(&["--json", "uninstall", "base", "roof", "top", "base"], 0);
    assert_eq!(
        result(&out)["data"]["removed"],
        json!(["roof", "top", "base"])
    );
}

#[test]
fn modules_removed_together_all_come_back() {
    let w = World::new("changes-many");
    publish(&w, "base", "1.0.0", json!({}));
    let ids: Vec<String> = (0..11).map(|n| format!("part_{n:02}x")).collect();
    for id in &ids {
        publish(&w, id, "1.0.0", needing("base", "*"));
        w.expect(&["install", id, "--refresh"], 0);
    }
    let out = w.expect(&["--json", "uninstall", "base", "--cascade"], 0);
    let data = result(&out)["data"].clone();
    assert_eq!(data["restorable"], true);
    let removed: Vec<&str> = data["removed"]
        .as_array()
        .unwrap()
        .iter()
        .map(|id| id.as_str().unwrap())
        .collect();
    assert_eq!(removed.len(), 12);
    w.expect(&[&["restore"][..], &removed].concat(), 0);
    for id in &ids {
        assert_eq!(state_of(&w, id).as_deref(), Some("1.0.0 enabled"));
    }
}

#[test]
fn rules_that_came_later_do_not_stop_a_restore() {
    let w = World::new("changes-old-rules");
    publish(&w, "old", "1.0.0", json!({}));
    w.expect(&["install", "old"], 0);
    w.expect(&["uninstall", "old"], 0);
    // A text without its translation: refused in a new package.
    let kept = w.root.join("state/trash/old/payload/old");
    std::fs::write(
        kept.join("bar.qml"),
        "Item { property string text: Translation.tr(\"Not translated\") }\n",
    )
    .unwrap();
    w.expect(&["validate", kept.to_str().unwrap()], 3);
    w.expect(&["restore", "old"], 0);
    assert_eq!(state_of(&w, "old").as_deref(), Some("1.0.0 enabled"));
}

// ---- several at once -------------------------------------------------------

#[test]
fn a_plan_that_cannot_finish_does_not_start() {
    let w = World::new("changes-plan");
    publish(&w, "base", "1.0.0", json!({}));
    let mut top = needing("base", "*");
    top["compat"] = json!({ "probes": [
        { "type": "file-exists", "path": "modules/NotHere.qml", "reason": "needs it" },
    ]});
    publish(&w, "top", "1.0.0", top);
    let before = w.hash_ii();
    let out = w.expect(&["--json", "install", "top"], 4);
    assert_eq!(result(&out)["kind"], "incompatible");
    assert_eq!(state_of(&w, "base"), None);
    assert_eq!(before, w.hash_ii());
}

#[test]
fn updates_go_in_after_what_they_need() {
    let w = World::new("changes-order");
    // The one that needs the other comes first by name.
    publish(&w, "zz_base", "1.0.0", json!({}));
    publish(&w, "aa_top", "1.0.0", needing("zz_base", "^1"));
    w.expect(&["install", "aa_top"], 0);
    publish(&w, "zz_base", "2.0.0", json!({}));
    let mut top = needing("zz_base", "^2");
    // And the new version wants something nobody has.
    top["requires"]["modules"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "id": "brand_new", "versionReq": "*" }));
    publish(&w, "brand_new", "1.0.0", patching(&[EXTRA]));
    publish(&w, "aa_top", "2.0.0", top);
    w.expect(&["search", "--refresh"], 0);

    let out = w.expect(&["--json", "update", "--allow-patches-to", ""], 9);
    assert_eq!(result(&out)["data"]["patches"], json!([EXTRA]));
    let out = w.expect(&["--json", "update", "--allow-patches-to", EXTRA], 0);
    let data = result(&out)["data"].clone();
    assert_eq!(data["updated"], json!(["zz_base", "aa_top"]));
    assert_eq!(data["added"], json!(["brand_new"]));
    assert!(!String::from_utf8_lossy(&out.stderr).contains("warning"));
    w.expect(&["verify"], 0);
}

#[test]
fn a_module_from_a_file_updates_from_the_catalog_when_named() {
    let w = World::new("changes-no-origin");
    let folder = w.make_module("alpha", json!({}));
    w.expect(&["install", folder.to_str().unwrap()], 0);
    let other = w.make_module("mine", json!({}));
    w.expect(&["install", other.to_str().unwrap()], 0);
    publish(&w, "alpha", "1.1.0", json!({}));

    // Someone's own work is left alone unless they ask.
    let out = w.expect(&["--json", "update"], 0);
    assert_eq!(result(&out)["data"]["updated"], json!([]));
    let out = w.expect(&["--json", "update", "alpha"], 0);
    assert_eq!(result(&out)["data"]["updated"], json!(["alpha"]));
    let modules = w.registry()["modules"].clone();
    let alpha = modules
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["manifest"]["id"] == "alpha")
        .unwrap()
        .clone();
    assert!(alpha["origin"].as_str().unwrap().ends_with("/index.json"));
    w.expect(&["update", "mine"], 2);
    w.expect(&["update", "alpha", "nowhere"], 2);
}

#[test]
fn one_bad_entry_or_server_does_not_hide_the_rest() {
    let w = World::new("changes-bad-entry");
    for id in ["alpha", "beta", "gamma"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
        publish(&w, id, "1.1.0", json!({}));
    }
    let path = w.root.join("store/index.json");
    let mut index: Value = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
    index["modules"]["alpha"]["version"] = json!("latest");
    std::fs::write(&path, index.to_string()).unwrap();
    let answer = result(&w.expect(&["--json", "update"], 3));
    assert_eq!(answer["data"]["updated"], json!(["beta", "gamma"]));
    assert_eq!(answer["data"]["failed"][0]["id"], "alpha");

    std::fs::remove_file(&path).unwrap();
    let answer = result(&w.expect(&["--json", "update"], 1));
    let failed: Vec<&str> = answer["data"]["failed"]
        .as_array()
        .unwrap()
        .iter()
        .map(|one| {
            assert_eq!(one["kind"], "network");
            one["id"].as_str().unwrap()
        })
        .collect();
    assert_eq!(failed, ["alpha", "beta", "gamma"]);
}

#[test]
fn a_version_too_new_for_another_module_is_said() {
    let w = World::new("changes-too-new");
    publish(&w, "base", "1.0.0", json!({}));
    publish(&w, "top", "1.0.0", needing("base", "^1"));
    w.expect(&["install", "top"], 0);
    publish(&w, "base", "2.0.0", json!({}));
    let out = w.expect(&["update", "base"], 0);
    let said = String::from_utf8_lossy(&out.stderr).into_owned();
    assert!(
        said.contains("top needs base ^1, and this brings 2.0.0"),
        "{said}"
    );
    // Once: it is no news the next time.
    publish(&w, "base", "2.1.0", json!({}));
    let out = w.expect(&["update", "base"], 0);
    assert!(!String::from_utf8_lossy(&out.stderr).contains("top needs"));
}

// ---- updates that need something -------------------------------------------

/// Offer a module in an index of its own, apart from the catalog's.
fn offer_elsewhere(w: &World, id: &str, version: &str, extra: Value) -> String {
    let dir = w.root.join("elsewhere");
    std::fs::create_dir_all(&dir).unwrap();
    let mut manifest = json!({ "version": version });
    common::merge_json(&mut manifest, extra);
    let payload = w.make_module(id, manifest);
    let package = dir.join(format!("{id}-{version}.iimod"));
    let origin = format!("file://{}/index.json", dir.display());
    let to = package.to_str().unwrap();
    w.expect(
        &[
            "pack",
            payload.to_str().unwrap(),
            "--out",
            to,
            "--origin",
            &origin,
        ],
        0,
    );
    let entry = json!({
        "version": version,
        "url": package.file_name().unwrap().to_str().unwrap(),
        "sha256": common::sha256_bytes(&std::fs::read(&package).unwrap()),
    });
    let index = json!({ "indexVersion": 1, "modules": { id: entry } });
    std::fs::write(dir.join("index.json"), index.to_string()).unwrap();
    to.to_string()
}

fn versions(w: &World) -> Vec<String> {
    let mut all: Vec<String> = w.registry()["modules"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| format!("{} {}", m["manifest"]["id"], m["manifest"]["version"]).replace('"', ""))
        .collect();
    all.sort();
    all
}

#[test]
fn a_module_with_its_own_origin_is_not_replaced_from_the_catalog() {
    let w = World::new("changes-two-origins");
    let package = offer_elsewhere(&w, "bbb", "1.0.0", json!({}));
    w.expect(&["install", &package], 0);
    offer_elsewhere(&w, "bbb", "1.5.0", patching(&[EXTRA]));
    publish(&w, "bbb", "1.0.0", json!({}));
    publish(&w, "aaa", "1.0.0", needing("bbb", "*"));
    w.expect(&["install", "aaa"], 0);
    publish(&w, "bbb", "2.0.0", json!({}));
    publish(&w, "aaa", "2.0.0", needing("bbb", "^2"));
    w.expect(&["search", "--refresh"], 0);
    let before = everything(&w);

    // Not for the sake of another module, and with every consent.
    w.expect(&["update", "aaa", "--allow-patches"], 5);
    assert_eq!(before, everything(&w));
    publish(&w, "third", "1.0.0", needing("bbb", "^2"));
    w.expect(&["install", "third", "--refresh", "--allow-patches"], 5);
    assert_eq!(before, everything(&w));

    for args in [
        &["--json", "update"][..],
        &["--json", "update", "--allow-patches-to", ""],
    ] {
        let answer = result(&w.expect(args, 9));
        assert_eq!(answer["data"]["patches"], json!([EXTRA]), "{args:?}");
        assert_eq!(before, everything(&w), "{args:?}");
    }
    // With consent its own update goes in; the other one needs what it cannot
    // have.
    let answer = result(&w.expect(&["--json", "update", "--allow-patches"], 5));
    assert_eq!(answer["data"]["updated"], json!(["bbb"]));
    assert_eq!(answer["data"]["failed"][0]["id"], "aaa");
    assert_eq!(versions(&w), ["aaa 1.0.0", "bbb 1.5.0"]);
}

#[test]
fn an_update_that_fails_brings_nothing_along() {
    let w = World::new("changes-failed-along");
    for (id, extra) in [
        ("bbb", json!({})),
        ("aaa", json!({})),
        ("ccc", needing("bbb", "^1")),
    ] {
        publish(&w, id, "1.0.0", extra);
        w.expect(&["install", id, "--refresh"], 0);
    }
    let same = |w: &World| assert_eq!(versions(w), ["aaa 1.0.0", "bbb 1.0.0", "ccc 1.0.0"]);

    // The catalog has the module, but not the version.
    publish(&w, "bbb", "3.0.0", json!({}));
    publish(&w, "aaa", "2.0.0", needing("bbb", "^2"));
    let answer = result(&w.expect(&["--json", "update", "aaa"], 5));
    assert_eq!(answer["data"]["failed"][0]["id"], "aaa");
    same(&w);

    // It has the version, but someone else could not go on with it.
    publish(&w, "aaa", "2.1.0", needing("bbb", "^3"));
    let answer = result(&w.expect(&["--json", "update", "aaa"], 5));
    let said = answer["data"]["failed"][0]["message"].as_str().unwrap();
    assert!(said.contains("ccc needs bbb ^1"), "{said}");
    same(&w);

    // What it needs is there, but it does not fit this desktop.
    publish(&w, "fresh", "1.0.0", json!({}));
    let mut unfit = needing("fresh", "*");
    unfit["compat"] = json!({ "probes": [
        { "type": "file-exists", "path": "modules/NotHere.qml", "reason": "needs it" },
    ]});
    publish(&w, "aaa", "2.2.0", unfit);
    let answer = result(&w.expect(&["--json", "update", "aaa"], 4));
    assert_eq!(answer["data"]["added"], json!([]));
    same(&w);
}

/// A module with a probe that no shell passes.
fn unfit(mut extra: Value) -> Value {
    extra["compat"] = json!({ "probes": [
        { "type": "file-exists", "path": "modules/NotHere.qml", "reason": "needs it" },
    ]});
    extra
}

#[test]
fn an_update_that_cannot_go_in_does_not_stand_in_the_way() {
    let w = World::new("changes-in-the-way");
    for id in ["aaa", "bbb", "ccc"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
    }
    // aaa goes with the bbb that is there; the new bbb does not fit.
    publish(&w, "aaa", "1.1.0", needing("bbb", "^1"));
    publish(&w, "bbb", "2.0.0", unfit(json!({})));
    let answer = result(&w.expect(&["--json", "update", "aaa", "bbb"], 4));
    assert_eq!(answer["data"]["updated"], json!(["aaa"]));
    assert_eq!(answer["data"]["failed"][0]["id"], "bbb");
    assert_eq!(answer["data"]["failed"].as_array().unwrap().len(), 1);

    // It fits, but only comes along for one that does not.
    publish(&w, "aaa", "1.2.0", needing("bbb", "^1"));
    publish(&w, "bbb", "2.1.0", json!({}));
    publish(&w, "ccc", "2.0.0", unfit(needing("bbb", "^2")));
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 4));
    assert_eq!(answer["data"]["updated"], json!(["aaa"]));
    assert_eq!(answer["data"]["failed"][0]["id"], "ccc");
    assert_eq!(versions(&w), ["aaa 1.2.0", "bbb 1.0.0", "ccc 1.0.0"]);

    // Both fit, but not together with what is there.
    publish(&w, "ccc", "2.1.0", needing("bbb", "^2"));
    publish(&w, "aaa", "1.3.0", needing("bbb", "^1"));
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 5));
    assert_eq!(answer["data"]["updated"], json!(["aaa"]));
    assert_eq!(versions(&w), ["aaa 1.3.0", "bbb 1.0.0", "ccc 1.0.0"]);
}

fn needing_all(needs: &[(&str, &str)]) -> Value {
    let modules: Vec<Value> = needs
        .iter()
        .map(|(id, version_req)| json!({ "id": id, "versionReq": version_req }))
        .collect();
    json!({ "requires": { "modules": modules, "system": [] } })
}

#[test]
fn nothing_comes_along_for_an_update_that_does_without_it() {
    let w = World::new("changes-does-without");
    for id in ["xxx", "yyy", "ccc", "aaa"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
    }
    publish(&w, "mmm", "1.0.0", needing("xxx", "^1"));
    w.expect(&["install", "mmm", "--refresh"], 0);
    publish(&w, "xxx", "2.0.0", patching(&[EXTRA]));
    publish(&w, "yyy", "2.0.0", json!({}));
    publish(&w, "ccc", "2.0.0", unfit(needing("xxx", "^2")));
    publish(&w, "aaa", "1.1.0", needing("xxx", "*"));
    // No question about the file xxx changes: xxx stays as it is.
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 4));
    assert_eq!(answer["data"]["updated"], json!(["aaa"]));

    // xxx 2 would break mmm. That is no reason to leave out aaa.
    publish(
        &w,
        "ccc",
        "2.1.0",
        needing_all(&[("xxx", "^2"), ("yyy", "^2")]),
    );
    publish(
        &w,
        "aaa",
        "1.2.0",
        needing_all(&[("xxx", "*"), ("yyy", "^1")]),
    );
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 5));
    assert_eq!(answer["data"]["updated"], json!(["aaa"]));
    let there = [
        "aaa 1.2.0",
        "ccc 1.0.0",
        "mmm 1.0.0",
        "xxx 1.0.0",
        "yyy 1.0.0",
    ];
    assert_eq!(versions(&w), there);
}

#[test]
fn the_reason_is_true_of_what_went_in() {
    let w = World::new("changes-reason");
    let failed = |answer: &Value| -> Vec<(String, String, String)> {
        let text = |value: &Value| value.as_str().unwrap().to_string();
        let failed = answer["data"]["failed"].as_array().unwrap();
        failed
            .iter()
            .map(|f| (text(&f["id"]), text(&f["kind"]), text(&f["message"])))
            .collect()
    };
    for id in ["mod0", "mod2"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
    }
    publish(
        &w,
        "mod3",
        "1.0.0",
        needing_all(&[("mod0", "^1"), ("mod2", "^1")]),
    );
    w.expect(&["install", "mod3", "--refresh"], 0);
    publish(&w, "mod0", "2.0.0", json!({}));
    publish(&w, "mod2", "2.0.0", needing("mod0", ">=1.1"));
    publish(
        &w,
        "mod3",
        "1.1.0",
        needing_all(&[("mod0", "^2"), ("mod2", "^1")]),
    );
    let answer = result(&w.expect(&["--json", "update", "mod2", "mod3"], 5));
    assert_eq!(versions(&w), ["mod0 2.0.0", "mod2 1.0.0", "mod3 1.1.0"]);
    let reasons = failed(&answer);
    assert_eq!(reasons.len(), 1);
    assert_eq!(reasons[0].0, "mod2");
    assert!(
        reasons[0].2.contains("mod2") && reasons[0].2.contains("^1"),
        "{reasons:?}"
    );

    // mod2 itself would fit: it is mod3 that does not go with it.
    assert!(
        reasons[0].2.starts_with("mod3 does not go in with it: "),
        "{reasons:?}"
    );

    // aaa stumbles over the yyy that came along for ccc, which is out too.
    for id in ["yyy", "ccc", "aaa"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
    }
    publish(&w, "yyy", "2.0.0", json!({}));
    publish(&w, "ccc", "2.0.0", unfit(needing("yyy", "^2")));
    publish(&w, "aaa", "1.1.0", unfit(needing("yyy", "^1")));
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 4));
    let mut kinds: Vec<_> = failed(&answer).into_iter().map(|f| (f.0, f.1)).collect();
    kinds.sort();
    let incompatible = |id: &str| (id.to_string(), "incompatible".to_string());
    assert_eq!(kinds, [incompatible("aaa"), incompatible("ccc")]);

    // What comes along does not fit: both are named, each with its own reason.
    publish(&w, "yyy", "2.1.0", unfit(json!({})));
    publish(&w, "ccc", "2.1.0", needing("yyy", "^2"));
    w.expect(&["search", "--refresh"], 0);
    let answer = result(&w.expect(&["--json", "update", "ccc"], 4));
    let kinds: Vec<_> = failed(&answer).into_iter().map(|f| (f.0, f.1)).collect();
    let dependency = ("ccc".to_string(), "dependency".to_string());
    assert_eq!(kinds, [incompatible("yyy"), dependency]);

    // fresh goes in for ccc, but is too old for aaa.
    publish(&w, "fresh", "1.0.0", json!({}));
    publish(&w, "ccc", "2.2.0", needing("fresh", "*"));
    publish(&w, "aaa", "1.2.0", needing("fresh", "^2"));
    let answer = result(&w.expect(&["--json", "update", "aaa", "ccc"], 5));
    assert_eq!(answer["data"]["added"], json!(["fresh"]));
    let reasons = failed(&answer);
    assert_eq!(reasons.len(), 1);
    assert_eq!(
        reasons[0].2,
        "aaa needs fresh ^2, and the catalog has 1.0.0"
    );
}

#[test]
fn one_plan_uses_one_catalog() {
    let w = World::new("changes-one-catalog");
    for id in ["aaa", "bbb", "ccc", "ddd"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
    }
    publish(&w, "bbb", "2.0.0", json!({}));
    w.expect(&["search", "--refresh"], 0);
    // Cached: bbb 2. On the server by now: bbb 3.
    publish(&w, "bbb", "3.0.0", json!({}));
    publish(&w, "aaa", "2.0.0", needing("bbb", ">=2"));
    publish(&w, "ccc", "2.0.0", needing("bbb", ">=3"));
    publish(&w, "ddd", "2.0.0", json!({}));
    w.expect(&["update", "aaa", "ccc", "ddd"], 0);
    assert_eq!(
        versions(&w),
        ["aaa 2.0.0", "bbb 3.0.0", "ccc 2.0.0", "ddd 2.0.0"]
    );
}

#[test]
fn what_is_there_already_needs_no_consent() {
    let w = World::new("changes-already");
    publish(&w, "patchy", "1.0.0", patching(&[EXTRA]));
    let package = w.root.join("store/patchy-1.0.0.iimod");
    let package = package.to_str().unwrap();
    w.expect(&["install", package, "--allow-patches"], 0);
    let out = w.expect(&["install", package], 0);
    assert!(String::from_utf8_lossy(&out.stdout).contains("already installed"));
    w.expect(&["install", package, "--reinstall"], 9);
    w.expect(&["uninstall", "patchy"], 0);
    w.expect(&["restore", "patchy", "patchy"], 0);
}

#[test]
fn what_was_released_together_is_found_together() {
    let w = World::new("changes-stale-catalog");
    publish(&w, "aaa", "1.0.0", json!({}));
    w.expect(&["install", "aaa"], 0);
    // The cached catalog is still fresh and knows neither.
    publish(&w, "newdep", "1.0.0", json!({}));
    publish(&w, "aaa", "2.0.0", needing("newdep", "*"));
    let out = w.expect(&["--json", "update"], 0);
    assert_eq!(result(&out)["data"]["added"], json!(["newdep"]));
    assert_eq!(versions(&w), ["aaa 2.0.0", "newdep 1.0.0"]);
}

#[test]
fn nothing_comes_along_for_a_module_that_is_gone() {
    let w = World::new("changes-race-along");
    publish(&w, "aaa", "1.0.0", json!({}));
    w.expect(&["install", "aaa"], 0);
    publish(&w, "newdep", "1.0.0", json!({}));
    publish(&w, "aaa", "2.0.0", needing("newdep", "*"));
    let slow = SlowDownload::of(&w, "newdep-1.0.0.iimod");
    let update = slow.start(&w, &["--json", "update"]);
    w.expect(&["uninstall", "aaa"], 0);
    let out = slow.finish(update);
    let data = result(&out)["data"].clone();
    assert_eq!((&data["added"], &data["updated"]), (&json!([]), &json!([])));
    assert_eq!(versions(&w), [""; 0]);
}

#[test]
fn a_dead_origin_does_not_count_when_the_catalog_helped() {
    let w = World::new("changes-dead-origin");
    publish(&w, "bbb", "1.0.0", json!({}));
    w.expect(&["install", "bbb"], 0);
    let package = offer_elsewhere(&w, "aaa", "1.0.0", json!({}));
    w.expect(&["install", &package], 0);
    offer_elsewhere(&w, "aaa", "2.0.0", needing("bbb", "^2"));
    publish(&w, "bbb", "2.0.0", json!({}));
    std::fs::remove_file(w.root.join("store/index.json")).unwrap();
    let out = w.expect(&["--json", "update"], 0);
    let data = result(&out)["data"].clone();
    assert_eq!(data["updated"], json!(["bbb", "aaa"]));
    assert_eq!(data["failed"], json!([]));
}

#[test]
fn a_module_without_an_origin_says_when_the_network_is_missing() {
    let w = World::new("changes-no-origin-offline");
    let folder = w.make_module("alpha", json!({}));
    w.expect(&["install", folder.to_str().unwrap()], 0);
    let out = w.expect(&["--json", "update", "alpha"], 1);
    assert_eq!(result(&out)["kind"], "network");
}

#[test]
fn an_install_never_goes_back_to_an_older_version() {
    let w = World::new("changes-downgrade");
    publish(&w, "base", "2.0.0", json!({}));
    w.expect(&["install", "base"], 0);
    publish(&w, "base", "1.5.0", json!({}));
    publish(&w, "top", "1.0.0", needing("base", "^1"));
    let answer = result(&w.expect(&["--json", "install", "top", "--refresh"], 5));
    let said = answer["message"].as_str().unwrap();
    assert!(
        said.contains("top needs base ^1, and 2.0.0 is installed"),
        "{said}"
    );
    assert_eq!(versions(&w), ["base 2.0.0"]);
}

#[test]
fn a_plan_that_breaks_half_way_is_taken_back() {
    let w = World::new("changes-half-way");
    publish(&w, "old", "1.0.0", patching(&[EXTRA]));
    w.expect(&["install", "old", "--allow-patches"], 0);
    publish(&w, "old", "1.1.0", patching(&[EXTRA, NETWORK]));
    publish(&w, "base", "1.0.0", patching(&[NETWORK]));
    let mut top = needing("base", "*");
    top["requires"]["modules"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "id": "old", "versionReq": ">=1.1.0" }));
    publish(&w, "top", "1.0.0", top);
    // Nothing can tell beforehand that this one cannot be written.
    let store = w.root.join("state/store");
    std::fs::write(store.join("top"), "a file where a folder should go").unwrap();
    let before = everything(&w);
    let index = || std::fs::read(w.root.join("shellconfig/modules/index.json")).unwrap();
    let index_before = index();
    let out = w.expect(
        &["--json", "install", "top", "--refresh", "--allow-patches"],
        1,
    );
    assert!(result(&out)["data"].is_null(), "{:?}", result(&out));
    assert_eq!(before, everything(&w));
    assert_eq!(index_before, index());
    w.expect(&["verify"], 0);
    std::fs::remove_file(store.join("top")).unwrap();
    w.expect(&["install", "top", "--allow-patches"], 0);
    w.expect(&["verify"], 0);
}

#[test]
fn a_broken_dictionary_stops_a_plan_before_it_starts() {
    let w = World::new("changes-dictionary");
    publish(&w, "base", "1.0.0", json!({}));
    let payload = w.root.join("src/top");
    w.write_module_dict(&payload, "ja_JP", json!({ "top greeting": "こんにちは" }));
    publish(&w, "top", "1.0.0", needing("base", "*"));
    let live = w.root.join("shellconfig/translations");
    std::fs::create_dir_all(&live).unwrap();
    std::fs::write(live.join("ja_JP.json"), "{ broken").unwrap();
    let before = w.hash_ii();
    let out = w.run(&["--json", "install", "top"]);
    assert!(!out.status.success());
    assert_eq!(before, w.hash_ii());
    assert_eq!(state_of(&w, "base"), None);
}

// ---- at the same time ------------------------------------------------------

#[test]
fn a_module_removed_during_its_update_stays_removed() {
    let w = World::new("changes-race-update");
    for id in ["alpha", "beta"] {
        publish(&w, id, "1.0.0", json!({}));
        w.expect(&["install", id, "--refresh"], 0);
        publish(&w, id, "1.1.0", json!({}));
    }
    let slow = SlowDownload::of(&w, "beta-1.1.0.iimod");
    let update = slow.start(&w, &["--json", "update"]);
    w.expect(&["uninstall", "alpha"], 0);
    let out = slow.finish(update);
    assert_eq!(result(&out)["data"]["updated"], json!(["beta"]));
    assert_eq!(state_of(&w, "alpha"), None);
    assert_eq!(state_of(&w, "beta").as_deref(), Some("1.1.0 enabled"));
}

#[test]
fn a_slow_search_describes_what_is_installed_now() {
    let w = World::new("changes-race-search");
    let folder = w.make_module("alpha", json!({}));
    publish(&w, "alpha", "1.1.0", json!({}));
    let slow = SlowDownload::of(&w, "catalog.json");
    let search = slow.start(&w, &["--json", "search", "--refresh"]);
    common::merge_into(&folder.join("module.json"), json!({ "version": "1.0.0" }));
    w.expect(&["install", folder.to_str().unwrap()], 0);
    let out = slow.finish(search);
    let shown = common::events(&out)
        .into_iter()
        .rfind(|event| event["event"] == "catalog")
        .unwrap();
    assert_eq!(shown["catalog"]["modules"][0]["update"], true);
}

#[test]
fn a_reapply_that_gets_no_turn_touches_nothing() {
    let w = World::new("changes-reapply-lock");
    publish(&w, "alpha", "1.0.0", json!({}));
    w.expect(&["install", "alpha"], 0);
    let state = |w: &World| {
        let mut files = common::hash_tree(&w.root.join("state"));
        files.retain(|path, _| !path.ends_with(".log"));
        files
    };
    let before = state(&w);
    let lock = std::fs::File::options()
        .write(true)
        .open(w.root.join("state/mutation.lock.v2"))
        .unwrap();
    lock.lock().unwrap();
    w.expect(&["--json", "reapply"], 7);
    assert_eq!(before, state(&w));
    lock.unlock().unwrap();
    w.expect(&["reapply"], 0);
}

// ---- after a desktop update ------------------------------------------------

#[test]
fn a_module_that_does_not_fit_any_more_is_named_and_not_asked_about_again() {
    let w = World::new("changes-unsuited");
    let mut picky = needing("alpha", "*");
    picky["compat"] = json!({ "probes": [
        { "type": "file-exists", "path": NETWORK, "reason": "network icon" },
    ]});
    publish(&w, "alpha", "1.0.0", json!({}));
    publish(&w, "picky", "1.0.0", picky);
    publish(&w, "above", "1.0.0", needing("picky", "*"));
    w.expect(&["install", "above"], 0);
    std::fs::remove_dir_all(w.ii()).unwrap();
    write_stock_tree(&w.ii());
    std::fs::remove_file(w.ii().join(NETWORK)).unwrap();

    let guard = || {
        let log = w.root.join("notified");
        let _ = std::fs::remove_file(&log);
        let script = format!(
            "#!/bin/sh\necho \"$*\" >> '{}'\necho reapply\n",
            log.display()
        );
        let path = install_program(&w, "notify-send", &script);
        let out = w
            .command(&["guard", "run"])
            .env("PATH", path)
            .env("LANG", "en_US.UTF-8")
            .env("IIMOD_GUARD_SETTLE_MS", "10")
            .output()
            .unwrap();
        assert!(out.status.success(), "{out:?}");
        std::fs::read_to_string(log).unwrap_or_default()
    };
    let said = guard();
    assert!(
        said.contains("do not work with the new desktop version picky, above"),
        "{said}"
    );
    assert_eq!(guard(), "", "a reapply would not help, so it is quiet");

    let health = result(&w.expect(&["--json", "verify"], 7))["data"].clone();
    assert_eq!(health["needsReapply"], false);
    let states: Vec<(&str, &str)> = health["modules"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| (m["id"].as_str().unwrap(), m["state"].as_str().unwrap()))
        .collect();
    assert_eq!(
        states,
        [
            ("alpha", "intact"),
            ("picky", "incompatible"),
            ("above", "blocked-by-dep")
        ]
    );
    let issues = result(&w.expect(&["--json", "reapply"], 0))["data"]["issues"].clone();
    assert_eq!(issues[0]["id"], "picky");
    assert_eq!(issues[1]["id"], "above");

    // An update makes it fit: now a reapply has something to do again.
    publish(&w, "picky", "1.1.0", needing("alpha", "*"));
    w.expect(&["update", "picky"], 0);
    let health = result(&w.expect(&["--json", "verify"], 7))["data"].clone();
    assert_eq!(health["needsReapply"], true);
    assert_eq!(health["returning"], true);
    assert_eq!(guard(), "", "nothing is gone");
    w.expect(&["reapply"], 0);
    w.expect(&["verify"], 0);
    assert_eq!(state_of(&w, "above").as_deref(), Some("1.0.0 disabled"));

    // The page can still tell real damage.
    std::fs::write(w.ii().join("mod/alpha/bar.qml"), "broken").unwrap();
    let health = result(&w.expect(&["--json", "verify"], 7))["data"].clone();
    assert_eq!(health["needsReapply"], true);
}
