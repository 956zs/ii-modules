import QtQuick
import Quickshell
import Quickshell.Io
import "OsuStateLogic.js" as OsuLogic
import "AulaKeysLogic.js" as Logic

/*
 * osu! state reader, trimmed from modules/osu_indicator/OsuState.qml: reads
 * $XDG_RUNTIME_DIR/osu-state.json written atomically by the osu-state
 * daemon, which is the single place that detects anything. A missing or
 * malformed file reads as "off".
 */
Item {
    id: root

    // False while no mode needs osu! (always/off): the file is not watched then.
    property bool active: true

    readonly property string path: {
        const runtime = Quickshell.env("XDG_RUNTIME_DIR") ?? "";
        return runtime !== "" ? `${runtime}/osu-state.json` : "";
    }

    property var record: OsuLogic.offState()
    readonly property string state: record.state
    // Unix seconds the current state began; a new value while playing is a
    // new map.
    readonly property int since: record.since
    // Last selected or played beatmap ("" when unknown).
    readonly property string beatmap: record.beatmap
    // True while osu!lazer shows a results screen; absent in older daemons.
    property bool results: false

    // Clearing the path neither loads nor fails, so without this the last
    // state would still count when a mode that needs osu! is picked again. The
    // beatmap stays: the same play may go on and needs its label.
    onActiveChanged: {
        if (root.active)
            return;
        root.record = Object.assign(OsuLogic.offState(), {
            beatmap: root.record.beatmap
        });
        root.results = false;
    }

    FileView {
        id: file
        path: root.active ? root.path : ""
        watchChanges: true
        // No file just means no daemon.
        printErrors: false
        onFileChanged: {
            reload();
            settle.restart();
        }
        onLoaded: {
            const content = text();
            root.record = OsuLogic.parseState(content);
            root.results = root.record.valid && Logic.parseResults(content);
        }
        onLoadFailed: {
            root.record = OsuLogic.offState();
            root.results = false;
        }
    }

    // Two writes in quick succession can arrive as one change with the first
    // text read. Reading once more afterwards gets the last one.
    Timer {
        id: settle
        interval: 1000
        onTriggered: file.reload()
    }
}
