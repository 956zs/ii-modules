import qs.modules.common
import qs.modules.common.widgets
import QtQuick
import Quickshell

// Harness only: same frame as the stock StyledPopup, always open, on a
// FloatingWindow because PanelWindow has no offscreen backend.
LazyLoader {
    id: root
    property Item hoverTarget
    default property Item contentItem
    property real popupBackgroundMargin: 0
    active: false
    // Opened a moment later so modules see the same false -> true edge as a hover.
    property var opener: Timer { interval: 1200; running: true; onTriggered: root.active = true }

    component: FloatingWindow {
        id: popupWindow
        color: "transparent"
        visible: true
        implicitWidth: popupBackground.implicitWidth + 40
        implicitHeight: popupBackground.implicitHeight + 40

        Rectangle {
            id: popupBackground
            readonly property real margin: 10
            x: 20
            y: 20
            width: implicitWidth
            height: implicitHeight
            implicitWidth: root.contentItem.implicitWidth + margin * 2
            implicitHeight: root.contentItem.implicitHeight + margin * 2
            color: Appearance.m3colors.m3surfaceContainer
            radius: Appearance.rounding.small
            children: [root.contentItem]
            border.width: 1
            border.color: Appearance.colors.colLayer0Border
            Component.onCompleted: {
                const name = String(root).split("_QMLTYPE")[0].split("(")[0];
                SnapReg.put(name, popupBackground);
                SnapReg.obj(name, root);
            }
        }
    }
}
