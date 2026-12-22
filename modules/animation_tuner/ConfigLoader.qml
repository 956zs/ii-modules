// Vendored from lib/ConfigLoader.template.qml, for one JSON document. The
// settings page is the only writer; the shell's copy just follows the file.
import Quickshell.Io
import qs.modules.common

FileView {
    id: root

    property bool ready: false
    property bool writable: false
    // Guards the reload/write echo: a reload is not a change to write back.
    property bool materializing: true
    // What is in effect: the last commit, or the file when it was changed elsewhere.
    property string documentJson: adapterItem.documentJson
    // Own commits whose reload has not come back yet, oldest first.
    property var pending: []

    path: Directories.shellConfig + "/modules/animation_tuner.json"
    watchChanges: true
    blockWrites: true
    atomicWrites: true

    onFileChanged: {
        root.materializing = true
        reload()
    }
    onAdapterUpdated: {
        if (root.writable && !root.materializing) writeAdapter()
    }
    onLoaded: {
        root.materializing = false
        const read = adapterItem.documentJson
        const at = root.pending.lastIndexOf(read)
        // A reload that started before the latest commit brings an older one.
        if (at !== -1 && at < root.pending.length - 1) return
        root.pending = []
        root.documentJson = read
        root.ready = true
    }
    onLoadFailed: error => {
        if (error !== FileViewError.FileNotFound) return
        root.materializing = false
        if (root.writable) writeAdapter()
        root.ready = true
    }

    function commit(serialized) {
        if (!root.writable) return false
        root.pending = root.pending.concat([serialized])
        root.documentJson = serialized
        // Written here, not by onAdapterUpdated: a reload may be under way.
        root.materializing = true
        adapterItem.documentJson = serialized
        writeAdapter()
        root.materializing = false
        return true
    }

    adapter: JsonAdapter {
        id: adapterItem
        property string documentJson: "{\"schemaVersion\":1,\"reducedMotion\":false,\"overrides\":{},\"springLab\":{\"mass\":1,\"spring\":2.5,\"damping\":0.3,\"epsilon\":0.01,\"velocity\":0,\"modulus\":0,\"delayMs\":0},\"customPresets\":[]}"
    }
}
