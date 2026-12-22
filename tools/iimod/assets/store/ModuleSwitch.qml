// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets
import "logic.js" as Logic

/*
 * Follows the recorded state, never the click: iimod decides, and a failed
 * change snaps back by itself.
 */
Item {
    id: root

    required property var store
    required property string moduleId
    readonly property var module: root.store.module(root.moduleId)
    readonly property bool working: root.store.isBusy(root.moduleId)
    readonly property bool usable: Logic.isFlippable(root.module) && !root.working

    implicitWidth: 52
    implicitHeight: 40

    StyledSwitch {
        anchors.centerIn: parent
        visible: !root.working
        scale: 0.85
        focusPolicy: Qt.NoFocus
        enabled: root.usable
        opacity: Logic.isFlippable(root.module) ? 1 : 0.4
        checked: root.module?.state === "enabled"
    }
    MaterialSymbol {
        id: spinner
        anchors.centerIn: parent
        visible: root.working
        text: "progress_activity"
        iconSize: Appearance.font.pixelSize.huge
        color: Appearance.colors.colPrimary
        RotationAnimation on rotation {
            running: spinner.visible
            from: 0
            to: 360
            duration: 1000
            loops: Animation.Infinite
        }
    }
    MouseArea {
        anchors.fill: parent
        enabled: root.usable
        cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: root.toggle()
    }

    function toggle() {
        if (root.usable)
            root.store.setEnabled(root.moduleId, root.module.state !== "enabled");
    }

    activeFocusOnTab: root.usable
    Keys.onSpacePressed: root.toggle()
    Accessible.role: Accessible.CheckBox
    Accessible.checked: root.module?.state === "enabled"
    Accessible.name: root.store.say("Turn %1 on or off", root.store.nameOf(root.moduleId))
    Accessible.onPressAction: root.toggle()

    Rectangle {
        visible: root.activeFocus
        anchors.centerIn: parent
        width: 52
        height: 34
        radius: 17
        color: "transparent"
        border.width: 2
        border.color: Appearance.colors.colPrimary
    }
}
