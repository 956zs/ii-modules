// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import Quickshell.Widgets
import qs.modules.common
import qs.modules.common.widgets

/* A module with a picture, on the user's wallpaper. */
Item {
    id: root

    required property var store
    required property string moduleId
    readonly property var entry: root.store.entry(root.moduleId)
    readonly property bool present: root.store.module(root.moduleId) !== null

    signal opened

    ClippingRectangle {
        anchors.fill: parent
        radius: Appearance.rounding.normal
        color: Appearance.colors.colLayer2

        Backdrop {
            anchors.fill: parent
        }

        Item {
            anchors.fill: parent
            anchors.margins: 16
            anchors.bottomMargin: 52

            // A picture of something on the bar needs the bar around it.
            Rectangle {
                visible: shot.thin
                anchors.centerIn: parent
                width: root.width + 40
                height: shot.height + 8
                color: root.store.barColor
            }
            Shot {
                id: shot
                readonly property real room: parent.height
                readonly property bool thin: height > 0 && height <= 48
                picture: root.entry?.shots?.[0] ?? null
                maxWidth: parent.width
                anchors.horizontalCenter: parent.horizontalCenter
                // A tall picture shows its top and runs under the name.
                y: Math.max(0, (room - height) / 2) - (area.containsMouse && !thin ? 4 : 0)
                Behavior on y {
                    animation: Appearance.animation.elementMoveFast.numberAnimation.createObject(this)
                }
            }
        }

        Rectangle {
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            height: 112
            gradient: Gradient {
                GradientStop { position: 0; color: "transparent" }
                GradientStop { position: 0.55; color: "#b0000000" }
                GradientStop { position: 1; color: "#e6000000" }
            }
        }
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: root.opened()
    }

    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: root.store.nameOf(root.moduleId)
    Accessible.onPressAction: root.opened()
    Keys.onReturnPressed: root.opened()
    Keys.onSpacePressed: root.opened()

    Rectangle {
        visible: root.activeFocus
        anchors.fill: parent
        anchors.margins: -3
        radius: Appearance.rounding.normal + 3
        color: "transparent"
        border.width: 2
        border.color: Appearance.colors.colPrimary
    }

    StyledText {
        anchors.left: parent.left
        anchors.right: action.left
        anchors.verticalCenter: action.verticalCenter
        anchors.leftMargin: 16
        anchors.rightMargin: 8
        text: root.store.nameOf(root.moduleId)
        elide: Text.ElideRight
        color: "white"
        font.pixelSize: Appearance.font.pixelSize.large
        font.weight: Font.DemiBold
    }

    MaterialSymbol {
        id: check
        visible: !action.visible
        anchors.centerIn: action
        text: "check_circle"
        fill: 1
        iconSize: Appearance.font.pixelSize.huge
        color: "white"
        Accessible.name: root.store.tr("Installed")
    }

    InstallButton {
        id: action
        store: root.store
        moduleId: root.moduleId
        compact: true
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: 10
    }
}
