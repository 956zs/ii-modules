import "ConfigLogic.js" as ConfigLogic
import QtQuick
import Quickshell.Io
import qs.modules.common

/*
 * FileView + JsonAdapter persistence for network_traffic.json.
 * Every instance watches and materializes values, but only the elected owner
 * may turn adapter changes into writes. Settings and secondary bars send typed
 * intents over IPC to that owner, keeping accounting and options serialized in
 * one process.
 */
FileView {
    id: root

    property bool ready: false
    property bool owner: false
    property bool ownerReady: false
    property bool materializing: true
    property bool acquiringOwner: false
    property bool internalReload: false
    property var pendingChanges: ({
    })
    // The last content that could be read, for a file that stays empty or broken.
    property string lastText: ""
    property int unreadable: 0
    readonly property var defaults: ({
        "updateInterval": 2000,
        "excludeRegex": "^(lo|docker.*|veth.*|br-.*|virbr.*|tun.*|tap.*|wg.*|tailscale.*|CloudflareWARP)$",
        "displayMode": "auto",
        "autoStackMaxWidth": 1920,
        "stackedShowIcons": true,
        "statsPeriod": "today",
        "statsPeriodSchema": 1,
        "appMonitoring": true,
        "pingHost": "auto",
        "breatheThresholdKB": 1024,
        "acctState": "",
        "appAcctState": ""
    })
    // A command such as `jq . new > file` empties the file before it writes it,
    // and a former owner may still be writing. Readers never write, so they
    // need not wait.
    property Timer reloadDelay: Timer {
        interval: root.owner ? 100 : 0
        onTriggered: {
            root.materializing = true;
            root.reload();
            // Waits for the read: a change made before onLoaded would be dropped.
            root.text();
        }
    }

    property alias options: adapterItem

    signal relinquishing()

    function applyValues(values) {
        root.materializing = true;
        adapterItem.updateInterval = values.updateInterval;
        adapterItem.excludeRegex = values.excludeRegex;
        adapterItem.displayMode = values.displayMode;
        adapterItem.autoStackMaxWidth = values.autoStackMaxWidth;
        adapterItem.stackedShowIcons = values.stackedShowIcons;
        adapterItem.statsPeriod = values.statsPeriod;
        adapterItem.statsPeriodSchema = values.statsPeriodSchema;
        adapterItem.appMonitoring = values.appMonitoring;
        adapterItem.pingHost = values.pingHost;
        adapterItem.breatheThresholdKB = values.breatheThresholdKB;
        adapterItem.acctState = values.acctState;
        adapterItem.appAcctState = values.appAcctState;
        root.materializing = false;
    }

    function queueChange(key, value) {
        if (!root.ready || root.materializing || !root.ownerReady)
            return ;

        const changes = Object.assign({
        }, root.pendingChanges);
        changes[key] = value;
        root.pendingChanges = changes;
        root.materializing = true;
        adapterItem[key] = value;
        root.materializing = false;
        // A changed file is about to be read: the change goes on top of it then.
        if (!root.reloadDelay.running)
            root.flushPendingChanges(false);

    }

    function requestSerializedSetting(key, serializedValue) {
        const intent = ConfigLogic.decodeSettingIntent(key, serializedValue);
        if (!root.ownerReady || !intent.accepted)
            return false;

        root.queueChange(intent.key, intent.value);
        return true;
    }

    // `last`: this instance cannot wait for a half-written file any more.
    function flushPendingChanges(last) {
        root.materializing = true;
        root.internalReload = true;
        root.reload();
        const latest = root.text();
        root.internalReload = false;
        if (last || ConfigLogic.isConfig(latest)) {
            root.commit(latest);
        } else {
            root.materializing = false;
            root.reloadDelay.restart();
        }
    }

    // Puts the waiting changes on top of what the file holds.
    function commit(serialized) {
        const changes = root.pendingChanges;
        root.pendingChanges = {
        };
        root.unreadable = 0;
        const latest = ConfigLogic.isConfig(serialized) ? serialized : root.lastText;
        const merged = ConfigLogic.mergeConfigChanges(latest, changes, root.owner || root.ownerReady);
        const prepared = ConfigLogic.prepareConfig(merged.changed ? merged.serialized : latest, root.defaults, root.owner, 1);
        root.lastText = prepared.serialized;
        // Does nothing when the file already holds this.
        if (root.owner || root.ownerReady)
            root.setText(prepared.serialized);

        root.applyValues(prepared.values);
    }

    path: Directories.shellConfig + "/modules/network_traffic.json"
    watchChanges: true
    blockAllReads: true
    blockWrites: true
    atomicWrites: true
    onFileChanged: {
        if (root.internalReload)
            return ;

        root.reloadDelay.restart();
    }
    onLoaded: {
        if (root.internalReload)
            return ;

        // A slow command may still have to write what it emptied.
        if (!ConfigLogic.isConfig(text()) && root.unreadable < 10) {
            root.unreadable++;
            root.materializing = false;
            root.reloadDelay.restart();
            return ;
        }
        const acquiring = root.acquiringOwner;
        root.acquiringOwner = false;
        root.commit(text());
        root.ready = true;
        if (root.owner && (acquiring || !root.ownerReady))
            root.ownerReady = true;

    }
    onLoadFailed: (error) => {
        if (root.internalReload)
            return ;

        if (error == FileViewError.FileNotFound) {
            root.commit(JSON.stringify(root.defaults));
            root.ready = true;
            root.ownerReady = root.owner;
            root.acquiringOwner = false;
        }
    }
    onOwnerChanged: {
        if (!root.owner) {
            root.acquiringOwner = false;
            if (root.ownerReady) {
                root.relinquishing();
                root.flushPendingChanges(true);
            }
            root.ownerReady = false;
            return ;
        }
        if (!root.ready)
            return ;

        root.ownerReady = false;
        root.acquiringOwner = true;
        root.reloadDelay.restart();
    }
    // The last totals arrive while the shell closes or reloads.
    Component.onDestruction: {
        if (!root.ownerReady)
            return ;

        root.reloadDelay.stop();
        root.flushPendingChanges(true);
    }

    adapter: JsonAdapter {
        id: adapterItem

        property int updateInterval: 2000
        property string excludeRegex: "^(lo|docker.*|veth.*|br-.*|virbr.*|tun.*|tap.*|wg.*|tailscale.*|CloudflareWARP)$"
        property string displayMode: "auto"
        property int autoStackMaxWidth: 1920
        property bool stackedShowIcons: true
        property string statsPeriod: "today"
        property int statsPeriodSchema: 1
        property bool appMonitoring: true
        property string pingHost: "auto"
        property int breatheThresholdKB: 1024
        property string acctState: ""
        property string appAcctState: ""

        onUpdateIntervalChanged: root.queueChange("updateInterval", updateInterval)
        onExcludeRegexChanged: root.queueChange("excludeRegex", excludeRegex)
        onDisplayModeChanged: root.queueChange("displayMode", displayMode)
        onAutoStackMaxWidthChanged: root.queueChange("autoStackMaxWidth", autoStackMaxWidth)
        onStackedShowIconsChanged: root.queueChange("stackedShowIcons", stackedShowIcons)
        onStatsPeriodChanged: root.queueChange("statsPeriod", statsPeriod)
        onStatsPeriodSchemaChanged: root.queueChange("statsPeriodSchema", statsPeriodSchema)
        onAppMonitoringChanged: root.queueChange("appMonitoring", appMonitoring)
        onPingHostChanged: root.queueChange("pingHost", pingHost)
        onBreatheThresholdKBChanged: root.queueChange("breatheThresholdKB", breatheThresholdKB)
        onAcctStateChanged: root.queueChange("acctState", acctState)
        onAppAcctStateChanged: root.queueChange("appAcctState", appAcctState)
    }

}
