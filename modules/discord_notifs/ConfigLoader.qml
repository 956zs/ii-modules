// Vendored from lib/ConfigLoader.template.qml (golden master; see
// lib/README.md in the ii-modules repository). Each module ships its own
// copy — IIMP modules are self-contained and never import another module's
// files. Keep the skeleton invariants; tools/lib-sync/check-configloader.mjs
// verifies every first-party copy.
//
// Simple variant: every instance watches and materializes values, and only
// the elected owner instance writes defaults back. Modules that persist
// runtime accounting from multiple surfaces need the owner-elected
// intent-queue variant instead; see modules/network_traffic/ConfigLoader.qml.
import QtQuick
import Quickshell.Io
import qs.modules.common

FileView {
    id: root

    // True once the first load (or materialized defaults) completed.
    property bool ready: false
    // Exactly one instance per shell process may write; the window-slot entry
    // (loaded once) should own writes, bar-slot copies are per-monitor.
    property bool owner: false
    // Guards the reload/write echo: adapter updates during materialization
    // must not be written back, or every reload triggers a write loop.
    property bool materializing: true

    path: Directories.shellConfig + "/modules/discord_notifs.json"
    watchChanges: true
    blockWrites: true
    atomicWrites: true

    // A command such as `jq . new > file` empties the file, or removes it, before it writes
    // it. Fill in the file once it is quiet, or the old values go over the edit.
    property Timer fillIn: Timer {
        interval: 100
        onTriggered: root.writeAdapter()
    }

    onFileChanged: {
        fillIn.stop();
        root.materializing = true;
        reload();
    }
    onAdapterUpdated: {
        if (!root.materializing)
            writeAdapter();
    }
    onLoaded: {
        // MODULE VALIDATION (optional): clamp or migrate adapter values here
        // before clearing materializing, so invalid stored values are healed.
        root.materializing = false;
        if (root.owner)
            fillIn.restart();
        root.ready = true;
    }
    onLoadFailed: error => {
        if (error !== FileViewError.FileNotFound)
            return;
        root.materializing = false;
        if (root.owner)
            fillIn.restart();
        root.ready = true;
    }

    property alias options: adapterItem
    adapter: JsonAdapter {
        id: adapterItem

        // MODULE SCHEMA: one typed property per persisted option, with its
        // default value. Never use `property var` here (Quickshell segfaults
        // deserializing objects); store maps as a JSON string and parse at
        // the reader.
        // Active tab of the panel: "all", "dm", "server" or "other".
        property string filter: "all"
        // Most entries listed per tab.
        property int maxItems: 30
        // Notification app names treated as Discord, as a JSON array string (case-insensitive).
        property string appNames: "[\"discord\",\"vesktop\",\"equicord\",\"vencord\",\"legcord\",\"armcord\"]"
        // Panel width in px.
        property int panelWidth: 420
    }
}
