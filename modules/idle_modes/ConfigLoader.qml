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

    path: Directories.shellConfig + "/modules/idle_modes.json"
    watchChanges: true
    blockWrites: true
    atomicWrites: true

    function clamp(value, low, high, fallback) {
        const n = Math.round(Number(value));
        return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback;
    }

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
        if (!["off", "half", "full"].includes(adapterItem.mode))
            adapterItem.mode = "off";
        // Same ranges as idle-mode-gate.sh, which clamps on its own too.
        adapterItem.keepAwakeBatteryFloor = root.clamp(adapterItem.keepAwakeBatteryFloor, 0, 100, 20);
        adapterItem.keepAwakeMaxAgeSecs = root.clamp(adapterItem.keepAwakeMaxAgeSecs, 15, 3600, 90);
        adapterItem.keepAwakeRecheckSecs = root.clamp(adapterItem.keepAwakeRecheckSecs, 15, 600, 60);
        adapterItem.keepAwakeMaxHoldMins = root.clamp(adapterItem.keepAwakeMaxHoldMins, 1, 1440, 120);
        adapterItem.keepAwakeReleaseGraceSecs = root.clamp(adapterItem.keepAwakeReleaseGraceSecs, 15, 600, 45);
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
        // "off": lock, screen off and suspend on idle; "half": lock and screen
        // off but never suspend; "full": no idle action at all.
        property string mode: "off"
        // While androlink reports a call, camera or transfer (keep_awake in
        // its status file), the gate script skips the idle suspend on AC, or
        // on battery at or above this percent.
        property int keepAwakeBatteryFloor: 20
        // androlink's status file counts only when written within this many
        // seconds (three of its 30 s heartbeats by default), or within three
        // of the heartbeat_s the file names, whichever is longer.
        property int keepAwakeMaxAgeSecs: 90
        // While the idle suspend is held, the gate checks again this often
        // and suspends once the hold no longer applies.
        property int keepAwakeRecheckSecs: 60
        // The gate holds the idle suspend for at most this many minutes per
        // idle period, then suspends whatever androlink reports.
        property int keepAwakeMaxHoldMins: 120
        // When keep_awake empties during a hold (a call's mic or camera
        // reconnecting), the gate suspends only once it stayed empty this
        // many seconds.
        property int keepAwakeReleaseGraceSecs: 45
    }
}
