// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

/* One module as a line: symbol, name, one more line, and whatever is on the right. */
Rectangle {
    id: root

    required property var store
    required property string moduleId
    property string note: ""
    property bool failed: false
    property bool selected: false
    property bool dimmed: false
    default property alias trailing: extras.data

    signal opened

    implicitHeight: Math.max(60, texts.implicitHeight + 20)
    radius: Appearance.rounding.normal
    color: root.selected ? Appearance.colors.colSecondaryContainer
        : area.containsMouse ? Appearance.colors.colLayer2Hover : Appearance.colors.colLayer2
    Behavior on color {
        animation: Appearance.animation.elementMoveFast.colorAnimation.createObject(this)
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
        radius: root.radius
        color: "transparent"
        border.width: 2
        border.color: Appearance.colors.colPrimary
    }

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: 16
        anchors.rightMargin: 12
        spacing: 14

        MaterialSymbol {
            text: root.store.symbolOf(root.moduleId)
            iconSize: Appearance.font.pixelSize.hugeass
            fill: root.selected ? 1 : 0
            opacity: root.dimmed ? 0.5 : 1
            color: root.selected ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colPrimary
        }
        ColumnLayout {
            id: texts
            Layout.fillWidth: true
            spacing: 1
            opacity: root.dimmed ? 0.6 : 1
            StyledText {
                Layout.fillWidth: true
                elide: Text.ElideRight
                text: root.store.nameOf(root.moduleId)
                color: root.selected ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colOnLayer2
            }
            StyledText {
                Layout.fillWidth: true
                visible: text !== ""
                elide: Text.ElideRight
                text: root.note
                color: root.failed ? Appearance.colors.colError : Appearance.colors.colOnSurfaceVariant
                font.pixelSize: Appearance.font.pixelSize.smaller
            }
        }
        RowLayout {
            id: extras
            spacing: 8
        }
    }
}
