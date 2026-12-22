//! Shared by the integration tests: a miniature fake ii tree with isolated env
//! roots. IIMOD_NO_QS=1 guarantees no IPC ever reaches a real session, and
//! IIMOD_NO_SYSTEMD=1 the same for the developer's own units.
#![allow(dead_code)] // each test binary uses its own part

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::{json, Value};

pub fn bin() -> PathBuf {
    let mut p = PathBuf::from(env!("CARGO_BIN_EXE_iimod"));
    assert!(p.exists(), "binary missing: {}", p.display());
    p = p.canonicalize().unwrap();
    p
}

/// A miniature ii tree with isolated state, config and cache roots.
pub struct World {
    pub root: PathBuf,
}

/// Write the miniature stock tree (real anchor lines) at `ii`.
pub fn write_stock_tree(ii: &Path) {
    std::fs::create_dir_all(ii.join("modules/common")).unwrap();
    std::fs::create_dir_all(ii.join("modules/ii/bar")).unwrap();
    std::fs::create_dir_all(ii.join("services")).unwrap();
    std::fs::write(
        ii.join("shell.qml"),
        "import \"panelFamilies\"\n\nShellRoot {\n    ReloadPopup {}\n}\n",
    )
    .unwrap();
    std::fs::write(
        ii.join("modules/common/Config.qml"),
        "Singleton {\n    JsonAdapter {\n            property string panelFamily: \"ii\"\n    }\n}\n",
    )
    .unwrap();
    std::fs::write(
        ii.join("modules/ii/bar/BarContent.qml"),
        "import qs.modules.common.functions\n\nItem {\n    RowLayout {\n            // Weather\n            Loader {}\n    }\n}\n",
    )
    .unwrap();
    std::fs::write(
        ii.join("settings.qml"),
        "Item {\n    property var pages: [\n        { name: \"Quick\" }\n    ]\n}\n",
    )
    .unwrap();
    std::fs::write(ii.join("modules/ii/bar/BarGroup.qml"), "Item {}\n").unwrap();
    std::fs::write(
        ii.join("modules/common/Extra.qml"),
        "Item { // ExtraAnchor\n}\n",
    )
    .unwrap();
    std::fs::create_dir_all(ii.join("modules/ii/verticalBar")).unwrap();
    std::fs::write(
        ii.join("modules/ii/verticalBar/VerticalBarContent.qml"),
        "Item {\n    ColumnLayout {\n            spacing: 10\n    }\n    ColumnLayout {\n            Bar.SysTray {\n            }\n    }\n}\n",
    )
    .unwrap();
    std::fs::write(
        ii.join("services/Network.qml"),
        "Singleton { property string materialSymbol: \"lan\" }\n",
    )
    .unwrap();
}

impl Drop for World {
    /// A failed test leaves its tree behind to look at.
    fn drop(&mut self) {
        if !std::thread::panicking() {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }
}

impl World {
    pub fn new(name: &str) -> World {
        let root = std::env::temp_dir().join(format!("iimp-it-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_dir_all(&root);
        write_stock_tree(&root.join("ii"));
        World { root }
    }

    pub fn ii(&self) -> PathBuf {
        self.root.join("ii")
    }

    pub fn run(&self, args: &[&str]) -> Output {
        self.command(args).output().expect("spawn iimod")
    }

    pub fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new(bin());
        command
            .args(args)
            .env("IIMOD_II_ROOT", self.ii())
            .env("IIMOD_STATE_ROOT", self.root.join("state"))
            .env("IIMOD_SHELLCONFIG_ROOT", self.root.join("shellconfig"))
            .env("IIMOD_CACHE_ROOT", self.root.join("cache"))
            .env("IIMOD_CATALOG_URL", self.catalog_url())
            .env("XDG_CONFIG_HOME", self.root.join("xdg-config"))
            .env("IIMOD_NO_QS", "1")
            .env("IIMOD_NO_SYSTEMD", "1");
        command
    }

    pub fn catalog_url(&self) -> String {
        format!("file://{}/store/catalog.json", self.root.display())
    }

    pub fn expect(&self, args: &[&str], code: i32) -> Output {
        let out = self.run(args);
        assert_eq!(
            out.status.code(),
            Some(code),
            "args={args:?}\nstdout: {}\nstderr: {}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        out
    }

    pub fn hash_ii(&self) -> BTreeMap<String, String> {
        hash_tree(&self.ii())
    }

    pub fn make_module(&self, id: &str, manifest_extra: serde_json::Value) -> PathBuf {
        let payload = self.root.join("src").join(id);
        std::fs::create_dir_all(payload.join("translations")).unwrap();
        let mut manifest = serde_json::json!({
            "protocolVersion": 1,
            "id": id,
            "name": {"en_US": id, "zh_TW": format!("{id} 中文")},
            "description": {"en_US": "test module"},
            "version": "1.0.0",
            "authors": ["it"],
            "license": "MIT",
            "slots": ["bar"],
            "compat": {"probes": [
                {"type": "file-exists", "path": "modules/ii/bar/BarGroup.qml", "reason": "bar container"}
            ]},
            "capabilities": []
        });
        merge_json(&mut manifest, manifest_extra);
        std::fs::write(
            payload.join("module.json"),
            serde_json::to_string_pretty(&manifest).unwrap(),
        )
        .unwrap();
        std::fs::write(payload.join("bar.qml"), "Item { }\n").unwrap();
        self.write_module_dict(
            &payload,
            "zh_TW",
            serde_json::json!({format!("{id} greeting"): "你好"}),
        );
        payload
    }

    pub fn write_module_dict(&self, payload: &Path, locale: &str, dict: serde_json::Value) {
        let path = payload.join("translations").join(format!("{locale}.json"));
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, serde_json::to_string_pretty(&dict).unwrap() + "\n").unwrap();
    }

    pub fn translations(&self, locale: &str) -> serde_json::Value {
        serde_json::from_slice(
            &std::fs::read(
                self.root
                    .join("shellconfig/translations")
                    .join(format!("{locale}.json")),
            )
            .unwrap(),
        )
        .unwrap()
    }

    pub fn registry(&self) -> serde_json::Value {
        serde_json::from_slice(&std::fs::read(self.root.join("state/registry.json")).unwrap())
            .unwrap()
    }

    pub fn write_registry(&self, registry: &serde_json::Value) {
        std::fs::write(
            self.root.join("state/registry.json"),
            serde_json::to_string_pretty(registry).unwrap() + "\n",
        )
        .unwrap();
    }
}

pub fn merge_json(base: &mut serde_json::Value, extra: serde_json::Value) {
    if let (Some(b), serde_json::Value::Object(e)) = (base.as_object_mut(), extra) {
        for (k, v) in e {
            b.insert(k, v);
        }
    }
}

pub fn hash_tree(root: &Path) -> BTreeMap<String, String> {
    use sha2::{Digest, Sha256};
    let mut map = BTreeMap::new();
    fn walk(dir: &Path, root: &Path, map: &mut BTreeMap<String, String>) {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, root, map);
            } else {
                let rel = path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .into_owned();
                let mut hasher = Sha256::new();
                hasher.update(std::fs::read(&path).unwrap());
                map.insert(rel, format!("{:x}", hasher.finalize()));
            }
        }
    }
    walk(root, root, &mut map);
    map
}

pub fn sha256_bytes(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(bytes))
}

/// Pack a module and offer it in the world's catalog; returns its hash.
pub fn publish(w: &World, id: &str, version: &str, extra: Value) -> String {
    let mut manifest = json!({ "version": version });
    for (key, value) in extra.as_object().unwrap() {
        manifest[key] = value.clone();
    }
    let payload = w.make_module(id, manifest);
    let store = w.root.join("store");
    std::fs::create_dir_all(&store).unwrap();
    let file = format!("{id}-{version}.iimod");
    w.expect(
        &[
            "pack",
            payload.to_str().unwrap(),
            "--out",
            store.join(&file).to_str().unwrap(),
            "--origin",
            &format!("file://{}/index.json", store.display()),
        ],
        0,
    );
    let sha256 = sha256_bytes(&std::fs::read(store.join(&file)).unwrap());

    let read = |name: &str, empty: Value| -> Value {
        std::fs::read(store.join(name)).map_or(empty, |b| serde_json::from_slice(&b).unwrap())
    };
    let mut index = read("index.json", json!({ "indexVersion": 1, "modules": {} }));
    index["modules"][id] = json!({ "version": version, "url": file, "sha256": sha256 });
    let mut catalog = read(
        "catalog.json",
        json!({
            "catalogVersion": 1,
            "index": "index.json",
            "categories": { "tools": { "en_US": "Tools", "zh_TW": "工具" } },
            "palettes": { "dune": "#ffb782" },
            "modules": [],
            "previews": {},
        }),
    );
    let entries = catalog["modules"].as_array_mut().unwrap();
    entries.retain(|entry| entry["id"] != id);
    entries.push(json!({
        "id": id,
        "name": { "en_US": format!("{id} name"), "zh_TW": "名稱" },
        "about": { "en_US": "Does things." },
        "category": "tools",
        "version": version,
        "url": file,
        "sha256": sha256,
        "slots": ["bar"],
        "requires": extra.get("requires").cloned().unwrap_or(json!({})),
        "patches": extra.get("patches").and_then(|p| p.as_array())
            .map(|p| p.iter().map(|patch| patch["file"].clone()).collect::<Vec<_>>())
            .unwrap_or_default(),
        "shots": [format!("{id}-shot")],
    }));
    std::fs::write(store.join(format!("{id}.webp")), format!("picture of {id}")).unwrap();
    let picture = json!({ "width": 20, "height": 10, "files": { "dune": {
        "url": format!("{id}.webp"),
        "sha256": sha256_bytes(format!("picture of {id}").as_bytes()),
    }}});
    catalog["previews"][format!("{id}-shot")] = json!({ "en_US": picture });
    std::fs::write(store.join("index.json"), index.to_string()).unwrap();
    std::fs::write(store.join("catalog.json"), catalog.to_string()).unwrap();
    sha256
}

pub fn events(out: &Output) -> Vec<Value> {
    String::from_utf8(out.stdout.clone())
        .unwrap()
        .lines()
        .map(|line| serde_json::from_str(line).unwrap_or_else(|e| panic!("{e}: {line}")))
        .collect()
}

pub fn result(out: &Output) -> Value {
    let last = events(out).pop().expect("a result line");
    assert_eq!(last["event"], "result");
    assert_eq!(last["code"], out.status.code().unwrap());
    last
}

pub fn installed(w: &World) -> Vec<(String, String, String)> {
    let text = |value: &Value| value.as_str().unwrap().to_string();
    result(&w.expect(&["--json", "list"], 0))["data"]["modules"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| (text(&m["id"]), text(&m["version"]), text(&m["state"])))
        .collect()
}

pub fn state_of(w: &World, id: &str) -> Option<String> {
    installed(w)
        .into_iter()
        .find(|(found, _, _)| found == id)
        .map(|(_, version, state)| format!("{version} {state}"))
}

/// A program only iimod's child processes see; returns the PATH for them.
pub fn install_program(w: &World, name: &str, script: &str) -> String {
    use std::os::unix::fs::PermissionsExt;
    let bin = w.root.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::write(bin.join(name), script).unwrap();
    std::fs::set_permissions(bin.join(name), std::fs::Permissions::from_mode(0o755)).unwrap();
    format!("{}:{}", bin.display(), std::env::var("PATH").unwrap())
}

/// Change fields of a JSON file.
pub fn merge_into(path: &Path, extra: Value) {
    let mut document: Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    merge_json(&mut document, extra);
    std::fs::write(path, serde_json::to_string_pretty(&document).unwrap()).unwrap();
}
