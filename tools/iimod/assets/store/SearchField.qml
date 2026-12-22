// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets

Rectangle {
    id: root

    required property var store
    property alias text: input.text

    function focusInput() {
        input.forceActiveFocus();
        input.selectAll();
    }

    implicitHeight: 44
    implicitWidth: 280
    radius: height / 2
    color: Appearance.colors.colLayer2
    border.width: input.activeFocus ? 2 : 0
    border.color: Appearance.colors.colPrimary

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.IBeamCursor
        onClicked: input.forceActiveFocus()
    }
    MaterialSymbol {
        id: glass
        anchors.left: parent.left
        anchors.leftMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        text: "search"
        iconSize: Appearance.font.pixelSize.larger
        color: Appearance.colors.colOnSurfaceVariant
    }
    StyledTextInput {
        id: input
        anchors.left: glass.right
        anchors.right: clear.visible ? clear.left : parent.right
        anchors.leftMargin: 10
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        clip: true
        activeFocusOnTab: true
        Accessible.role: Accessible.EditableText
        Accessible.name: root.store.tr("Search")
        color: Appearance.colors.colOnLayer2

        StyledText {
            visible: input.text === "" && input.preeditText === ""
            anchors.verticalCenter: parent.verticalCenter
            text: root.store.tr("Search")
            color: Appearance.colors.colOnSurfaceVariant
        }
    }
    PillButton {
        id: clear
        visible: input.text !== ""
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.verticalCenter: parent.verticalCenter
        implicitHeight: 36
        symbol: "close"
        hint: root.store.tr("Clear")
        onClicked: {
            input.text = "";
            input.forceActiveFocus();
        }
    }
}
