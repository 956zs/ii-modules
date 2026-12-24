import QtQuick
import Quickshell.Io
import qs.modules.common

FileView {
    id: root

    property bool ready: false
    property bool owner: false
    property bool materializing: true

    path: Directories.shellConfig + "/modules/clock_popup_slim.json"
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

        property bool showDate: false
        property string timeFormat: "HH:mm"
        property string dateFormat: "ddd, dd/MM"
        property string separator: "•"
        property int contentSpacing: 4
        property int horizontalPadding: 0
        property int timeSizeOffset: 0
        property int dateSizeOffset: 0
        property bool slimPopup: true
    }
}
