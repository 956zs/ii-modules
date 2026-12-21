pragma Singleton
import QtQuick
import Quickshell

// Harness only: windows register the frame that should be grabbed.
Singleton {
    property var frames: ({})
    property var objects: ({})
    function put(name, item) {
        const next = Object.assign({}, frames);
        next[name] = item;
        frames = next;
    }
    function obj(name, o) {
        const next = Object.assign({}, objects);
        next[name] = o;
        objects = next;
    }
}
