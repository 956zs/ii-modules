// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

/* Something is wrong, and what to do about it. */
Rectangle {
    id: root

    property string symbol: "error"
    property string message: ""
    // The untranslated words of iimod, for whoever wants them.
    property string detail: ""
    property bool severe: true
    property alias action: actionButton.label
    property alias busy: actionButton.busy
    readonly property color colContent: root.severe ? Appearance.colors.colOnErrorContainer : Appearance.colors.colOnSecondaryContainer

    signal acted

    implicitHeight: row.implicitHeight + 20
    radius: Appearance.rounding.normal
    color: root.severe ? Appearance.colors.colErrorContainer : Appearance.colors.colSecondaryContainer

    RowLayout {
        id: row
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        anchors.leftMargin: 16
        anchors.rightMargin: 10
        spacing: 12

        MaterialSymbol {
            Layout.alignment: root.detail === "" ? Qt.AlignVCenter : Qt.AlignTop
            text: root.symbol
            fill: 1
            iconSize: Appearance.font.pixelSize.huge
            color: root.colContent
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 4
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                text: root.message
                color: root.colContent
            }
            StyledText {
                Layout.fillWidth: true
                visible: text !== ""
                wrapMode: Text.WrapAnywhere
                maximumLineCount: 6
                elide: Text.ElideRight
                text: root.detail
                textFormat: Text.PlainText
                color: root.colContent
                opacity: 0.8
                font.family: Appearance.font.family.monospace
                font.pixelSize: Appearance.font.pixelSize.smaller
            }
        }
        PillButton {
            id: actionButton
            visible: label !== ""
            enabled: !busy
            tone: "primary"
            implicitHeight: 36
            onClicked: root.acted()
        }
    }
}
