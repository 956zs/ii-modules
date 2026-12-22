// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.modules.common
import "logic.js" as Logic
import "strings.js" as Strings

/*
 * What the page knows and everything it can do. iimod does the work: each
 * operation is one detached process, so closing this window does not stop an
 * install, and `--wait` lines them up. Its events drive the progress texts.
 */
Item {
    id: root

    visible: false

    property var installed: []
    property bool installedBroken: false
    property string program: ""
    property bool begun: false
    property var catalog: null
    // The last refresh that did not work, or null.
    property var offline: null
    property bool loading: true
    // A refresh the user asked for.
    property bool refreshing: false
    property var health: null
    property bool guardOn: false
    property bool guardBusy: false

    // id → stage of the running operation; the key "" is the reapply.
    property var jobs: ({})
    // id → { kind, message } of the last failed operation.
    property var errors: ({})
    // { kind: "patches"|"tools"|"remove", id, files, tools, others, proceed }
    property var dialog: null
    // { text, undo, failed }
    property var toast: null
    // id → version whose settings this window has loaded.
    property var settingsSeen: ({})

    readonly property string language: Translation.languageCode
    readonly property string accent: String(Appearance.m3colors.m3primary).slice(-6)
    readonly property var entries: root.catalog?.modules ?? []
    readonly property var updates: {
        const others = root.catalog?.otherUpdates ?? [];
        return root.installed.map(module => {
            const offered = root.entry(module.id)?.version ?? others.find(other => other.id === module.id)?.version;
            return Logic.isNewer(offered, module.version) ? { id: module.id, from: module.version, to: offered } : null;
        }).filter(update => update !== null);
    }
    readonly property bool wantsReapply: root.health?.needsReapply === true
    // Display order: first id is rightmost, or topmost in the vertical bar.
    readonly property var barIds: Logic.orderedBarIds(Config.options.iimp?.barOrderJson ?? "[]", root.enabledBar)
    // A copy: a QML list is not an array to JavaScript.
    readonly property var enabledBar: Array.from(Config.options.iimp?.enabledBar ?? [])
    readonly property bool verticalBar: Config.options.bar?.vertical ?? false

    // The pictures were taken on a dark bar, so a bar around them is dark in
    // the light theme too.
    readonly property bool dark: Appearance.m3colors.darkmode
    readonly property color barColor: root.dark ? Appearance.m3colors.m3background : Appearance.m3colors.m3inverseSurface
    readonly property color barInk: root.dark ? Appearance.m3colors.m3onBackground : Appearance.m3colors.m3inverseOnSurface
    readonly property color barAccent: root.dark ? Appearance.m3colors.m3primary : Appearance.m3colors.m3inversePrimary

    signal installedModule(id: string)

    function tr(text) {
        return Strings.lookup(root.language, text) ?? Translation.tr(text);
    }

    function say(text, value) {
        return Strings.fill(root.tr(text), value);
    }

    function entry(id) {
        return root.entries.find(entry => entry.id === id) ?? null;
    }

    function module(id) {
        return root.installed.find(module => module.id === id) ?? null;
    }

    function updateOf(id) {
        return root.updates.find(update => update.id === id) ?? null;
    }

    function symbolOf(id) {
        const slots = root.module(id)?.slots ?? root.entry(id)?.slots ?? [];
        return root.entry(id)?.icon ?? (slots.includes("bar") ? "toolbar" : "extension");
    }

    function localized(dict) {
        return Logic.localized(dict, root.language, "");
    }

    function nameOf(id) {
        return root.localized(root.entry(id)?.name ?? root.module(id)?.name) || id;
    }

    function aboutOf(id) {
        return root.localized(root.entry(id)?.about ?? root.module(id)?.description);
    }

    function matches(id, query) {
        const entry = root.entry(id), module = root.module(id);
        return Logic.matches(query, [id].concat(
            Object.values(entry?.name ?? {}), Object.values(entry?.about ?? {}),
            Object.values(module?.name ?? {}), Object.values(module?.description ?? {})));
    }

    function stageText(id) {
        const stage = root.jobs[id];
        if (stage === undefined)
            return "";
        return root.tr({
            wait: "Waiting…",
            download: "Downloading…",
            install: root.module(id) ? "Updating…" : "Installing…",
            remove: "Removing…",
            reapply: "Reapplying…",
        }[stage] ?? "Preparing…");
    }

    function errorText(error) {
        return root.tr({
            network: "No connection. Try again.",
            integrity: "The download does not match the list, so nothing was installed",
            incompatible: "This desktop version lacks something the module needs",
            dependency: "A program or module it needs is missing",
            needed: "Another module needs it",
            anchor: "A system file was edited in a way the module does not expect",
            state: "The modules need to be reapplied first",
            protocol: "This needs a newer iimod",
            outdated: "This needs a newer iimod",
            absent: "The iimod command was not found",
        }[error?.kind] ?? "That did not work");
    }

    function assign(name, id, value) {
        const next = Object.assign({}, root[name]);
        if (value === undefined)
            delete next[id];
        else
            next[id] = value;
        root[name] = next;
    }

    function isBusy(id) {
        return root.jobs[id] !== undefined;
    }

    // ---- operations --------------------------------------------------------

    function requestInstall(id) {
        const entry = root.entry(id);
        if (root.isBusy(id))
            return;
        if (!entry) {
            root.updateElsewhere(id);
            return;
        }
        if (entry.missing.length > 0) {
            root.dialog = { kind: "tools", id: id, tools: entry.missing };
            return;
        }
        // The entry as it is now: the list may refresh while the question is open.
        const updating = root.module(id) !== null;
        const ids = [id].concat(entry.along.map(other => other.id));
        root.change(id, ids, ["install", id, "--sha256", entry.sha256], Logic.newPatches(entry, root.installed), data => {
            if (updating) {
                root.announce(root.say("%1 updated", root.nameOf(id)));
                return;
            }
            // Only what is new: a module that was there before stays.
            const added = Array.from(data?.added ?? []).reverse();
            root.announce(root.say("%1 installed", root.nameOf(id)),
                added.length > 0 ? () => root.uninstall(added, root.nameOf(id)) : null);
            root.installedModule(id);
        });
    }

    // A module from another index: only that index knows what the update has,
    // so iimod asks if it changes more than the installed version.
    function updateElsewhere(id) {
        root.change(id, [id], ["update", id], [], data => root.announce(data?.updated?.length === 0
            ? root.tr("Everything is up to date") : root.say("%1 updated", root.nameOf(id))));
    }

    function requestUpdateAll() {
        const ids = root.updates.map(update => update.id).filter(id => !root.isBusy(id));
        const files = Logic.joined(ids.map(id => root.entry(id) ? Logic.newPatches(root.entry(id), root.installed) : []));
        if (ids.length > 0)
            root.change("", ids, ["update"].concat(ids), Array.from(new Set(files)).sort(), data => root.announce(data?.updated?.length === 0
                ? root.tr("Everything is up to date") : root.say("%1 modules updated", data?.updated?.length ?? ids.length)));
    }

    // Something that may change system files. `files` are the ones to agree to
    // first. iimod refuses to change any other and names it, and that is then
    // the next question.
    function change(id, ids, args, files, done) {
        const run = agreed => root.start(ids, args.concat(["--allow-patches-to", agreed.join(",")]), done,
            found => root.ask(id, found, () => run(agreed.concat(found))));
        if (files.length > 0)
            root.ask(id, files, () => run(files));
        else
            run(files);
    }

    function ask(id, files, proceed) {
        root.dialog = { kind: "patches", id: id, files: files, proceed: proceed };
    }

    function requestRemove(id) {
        const others = Logic.dependents(root.installed, id);
        if (root.isBusy(id))
            return;
        const go = () => root.uninstall([id].concat(others), root.nameOf(id));
        if (others.length > 0)
            root.dialog = { kind: "remove", id: id, others: others, proceed: go };
        else
            go();
    }

    // These and no others: iimod refuses if another module needs one of them.
    function uninstall(ids, name) {
        root.start(ids, ["uninstall"].concat(ids), data => {
            const removed = data?.removed ?? ids;
            root.announce(root.say("%1 removed", name), data?.restorable === false ? null
                : () => root.start(removed, ["restore"].concat(removed),
                    () => root.announce(root.say("%1 is back", name))));
        });
    }

    function setEnabled(id, on) {
        if (Logic.isFlippable(root.module(id)) && !root.isBusy(id))
            root.start([id], [on ? "enable" : "disable", id]);
    }

    // A new order for the modules of one bar page.
    function arrange(pageIds) {
        Config.options.iimp.barOrderJson = Logic.reorderPage(
            Config.options.iimp?.barOrderJson ?? "[]", root.enabledBar, pageIds);
    }

    // The modules that share a page with `id`, in display order.
    function neighbours(id) {
        const pages = root.verticalBar ? "{}" : Config.options.iimp?.barPagesJson ?? "{}";
        return root.barIds.filter(other => Logic.pageOf(pages, other) === Logic.pageOf(pages, id));
    }

    function setPage(id, page) {
        Config.options.iimp.barPagesJson = Logic.setPageEntry(Config.options.iimp?.barPagesJson ?? "{}", id, page);
    }

    function pageOf(id) {
        return Logic.pageOf(Config.options.iimp?.barPagesJson ?? "{}", id);
    }

    function placementOf(id) {
        return Logic.parsePageMap(Config.options.iimp?.barPlacementsJson ?? "{}")[id] === "bottom" ? "bottom" : "top";
    }

    function setPlacement(id, place) {
        const next = Logic.parsePageMap(Config.options.iimp?.barPlacementsJson ?? "{}");
        next[id] = place;
        Config.options.iimp.barPlacementsJson = JSON.stringify(next);
    }

    function reapply() {
        if (!root.isBusy(""))
            root.start([""], ["reapply"], data => {
                const names = (data?.issues ?? []).map(issue => root.nameOf(issue.id));
                root.announce(names.length === 0 ? root.tr("All modules are back in place")
                    : root.say("Reapplied. Not working with this desktop version: %1", names.join(root.language.startsWith("zh") ? "、" : ", ")));
            });
    }

    function setGuard(on) {
        root.guardBusy = true;
        root.spawn(["guard", on ? "on" : "off"], null, result => {
            root.guardBusy = false;
            root.guardOn = result.data?.on ?? root.guardOn;
            if (!result.ok)
                root.fail([], result);
        });
    }

    function recheckTools() {
        const waiting = root.dialog;
        root.refresh(["--cached"], () => {
            if (root.dialog !== waiting)
                return;
            const missing = root.entry(waiting.id)?.missing ?? [];
            if (missing.length > 0) {
                root.dialog = { kind: "tools", id: waiting.id, tools: missing, again: true };
                return;
            }
            root.dialog = null;
            root.requestInstall(waiting.id);
        });
    }

    // Qt keeps every component this window has loaded, so after an update the
    // old settings, or a mix of both versions, would come back.
    function noteSettings(id) {
        if (root.settingsSeen[id] === undefined)
            root.assign("settingsSeen", id, root.module(id)?.version ?? "");
    }

    function settingsOutdated(id) {
        const seen = root.settingsSeen[id];
        return seen !== undefined && root.module(id) !== null && seen !== root.module(id).version;
    }

    function reopenWindow() {
        Quickshell.execDetached(["qs", "-p", Quickshell.shellPath("settings.qml")]);
        Qt.quit();
    }

    function copy(text) {
        Quickshell.clipboardText = text;
    }

    function announce(text, undo) {
        root.toast = { text: text, undo: undo ?? null, failed: false };
    }

    function fail(ids, result) {
        for (const id of ids)
            root.assign("errors", id, { kind: result.kind, message: result.message ?? "" });
        const text = root.errorText(result);
        root.toast = {
            text: ids.length === 1 && ids[0] !== "" ? root.nameOf(ids[0]) + (root.language.startsWith("zh") ? "：" : ": ") + text : text,
            undo: null,
            failed: true,
        };
    }

    // The first of `ids` is what the user asked for, the others only come
    // along; an update of several is about all of them. `consent` gets the
    // system files nobody agreed to yet.
    function start(ids, args, done, consent) {
        for (const id of ids) {
            root.assign("jobs", id, "start");
            root.assign("errors", id, undefined);
        }
        root.toast = null;
        root.spawn(args, ids, result => {
            for (const id of ids)
                root.assign("jobs", id, undefined);
            indexFile.reload();
            root.refresh(["--cached"]);
            // A module that was left out may fit after this.
            if (root.wantsReapply || result.kind === "state" || root.installed.some(module => !Logic.isFlippable(module)))
                root.verify();
            const failed = result.data?.failed ?? [];
            const found = result.kind === "needs-allow-patches" ? result.data?.patches ?? [] : [];
            // Not while another question is open: a click could hit this one.
            if (found.length > 0 && consent && root.dialog === null) {
                consent(found);
            } else if (failed.length > 0) {
                for (const one of failed)
                    root.assign("errors", one.id, one);
                root.fail(failed.length === 1 ? [failed[0].id] : [], failed.length === 1 ? failed[0] : result);
            } else if (!result.ok) {
                root.fail(args[0] === "update" ? ids : ids.slice(0, 1), result);
            } else if (done) {
                done(result.data ?? null);
            }
        });
    }

    // ---- reading -----------------------------------------------------------

    // Once the index has said which iimod to run.
    function begin() {
        if (root.begun)
            return;
        root.begun = true;
        root.refresh();
        root.verify();
        root.spawn(["guard", "status"], null, result => root.guardOn = result.data?.on ?? false);
    }

    function refresh(extra, done) {
        const asked = (extra ?? []).includes("--refresh");
        root.loading = root.catalog === null;
        root.refreshing = root.refreshing || asked;
        root.spawn(["search", "--pictures", root.language, "--accent", "#" + root.accent].concat(extra ?? []), null, result => {
            root.loading = false;
            root.refreshing = root.refreshing && !asked;
            // "--cached" is only a new look at this machine.
            if (!(extra ?? []).includes("--cached"))
                root.offline = result.ok ? null : result;
            done?.();
        });
    }

    function verify() {
        root.spawn(["verify"], null, result => root.health = result.data ?? null);
    }

    function spawn(args, ids, done) {
        runner.createObject(root, { args: args, ids: ids ?? [], done: done }).running = true;
    }

    Component {
        id: runner

        Process {
            id: run

            property var args: []
            property var ids: []
            property var done: null
            property var result: null

            // The recorded program is the one that wrote this page; another
            // iimod earlier on the PATH may be too old to know these options.
            command: ["setsid", "--fork", "--wait", "sh", "-c",
                'bin=$1; shift; [ -x "$bin" ] || bin=$(command -v iimod || echo "$HOME/.local/bin/iimod"); [ -x "$bin" ] || exit 127; exec "$bin" --json --wait "$@"',
                "iimod", root.program].concat(run.args)
            workingDirectory: "/"
            stdout: SplitParser {
                onRead: line => run.handle(line)
            }
            onExited: code => {
                run.done(run.result ?? { ok: false, kind: code === 127 ? "absent" : "outdated", message: `iimod: ${code}` });
                run.destroy();
            }

            function handle(line) {
                let event = null;
                try {
                    event = JSON.parse(line);
                } catch (error) {
                    return;
                }
                if (event.event === "result") {
                    run.result = event;
                } else if (event.event === "catalog") {
                    root.catalog = event.catalog;
                } else if (event.event === "wait") {
                    for (const id of run.ids)
                        root.assign("jobs", id, "wait");
                } else if (event.event === "stage" && run.ids.includes(event.id)) {
                    root.assign("jobs", event.id, event.stage);
                }
            }
        }
    }

    FileView {
        id: indexFile
        path: Directories.shellConfig + "/modules/index.json"
        watchChanges: true
        onFileChanged: reload()
        onLoaded: {
            try {
                const document = JSON.parse(text());
                if (!Array.isArray(document.modules))
                    throw new Error("invalid modules projection");
                root.program = document.program ?? "";
                root.installed = document.modules;
                root.installedBroken = false;
            } catch (error) {
                root.installedBroken = true;
            }
            root.begin();
        }
        onLoadFailed: {
            root.installedBroken = true;
            root.begin();
        }
    }

    onLanguageChanged: if (root.catalog !== null) root.refresh()

    Component.onCompleted: {
        // iimod writes files this window has loaded. Reloading for that would
        // close the page in the middle of an install; nothing here needs it.
        Quickshell.watchFiles = false;
    }
}
