// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets

RippleButton {
    id: root

    property string symbol: ""
    property string label: ""
    property int count: 0
    readonly property color colContent: root.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnSurface

    implicitHeight: 44
    implicitWidth: content.implicitWidth + 32
    padding: 0
    buttonRadius: Appearance.rounding.full
    colBackground: Appearance.colors.colLayer2
    colBackgroundHover: Appearance.colors.colLayer2Hover
    colRipple: Appearance.colors.colLayer2Active
    Accessible.role: Accessible.PageTab
    Accessible.name: root.count > 0 ? `${root.label} ${root.count}` : root.label

    contentItem: Item {
        Row {
            id: content
            anchors.centerIn: parent
            spacing: 8

            MaterialSymbol {
                anchors.verticalCenter: parent.verticalCenter
                text: root.symbol
                fill: root.toggled ? 1 : 0
                iconSize: Appearance.font.pixelSize.larger
                color: root.colContent
            }
            StyledText {
                anchors.verticalCenter: parent.verticalCenter
                text: root.label
                color: root.colContent
            }
            Rectangle {
                visible: root.count > 0
                anchors.verticalCenter: parent.verticalCenter
                implicitWidth: Math.max(22, number.implicitWidth + 12)
                implicitHeight: 22
                radius: 11
                color: root.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colSecondaryContainer
                StyledText {
                    id: number
                    anchors.centerIn: parent
                    text: root.count
                    font.pixelSize: Appearance.font.pixelSize.smaller
                    color: root.toggled ? Appearance.colors.colPrimary : Appearance.colors.colOnSecondaryContainer
                }
            }
        }
    }

    Rectangle {
        visible: root.visualFocus
        anchors.fill: parent
        anchors.margins: -3
        radius: height / 2
        color: "transparent"
        border.width: 2
        border.color: Appearance.colors.colPrimary
    }
}
