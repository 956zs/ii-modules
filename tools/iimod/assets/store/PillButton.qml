// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets

/* A round button with a symbol, a label, or both. */
RippleButton {
    id: root

    property string symbol: ""
    property string label: ""
    // "primary", "tonal" or "plain"
    property string tone: "plain"
    property bool busy: false
    property string hint: ""
    readonly property color colContent: !root.enabled ? Appearance.colors.colOnSurfaceVariant : root.tone === "primary" ? Appearance.colors.colOnPrimary
        : root.tone === "tonal" ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colOnSurface

    implicitHeight: 40
    implicitWidth: root.label === "" ? root.implicitHeight : content.implicitWidth + 32
    padding: 0
    buttonRadius: Appearance.rounding.full
    Accessible.name: root.label !== "" ? root.label : root.hint
    Accessible.role: Accessible.Button

    colBackground: root.tone === "primary" ? Appearance.colors.colPrimary
        : root.tone === "tonal" ? Appearance.colors.colSecondaryContainer : "transparent"
    colBackgroundHover: root.tone === "primary" ? Appearance.colors.colPrimaryHover
        : root.tone === "tonal" ? Appearance.colors.colSecondaryContainerHover : Appearance.colors.colLayer3Hover
    colRipple: root.tone === "primary" ? Appearance.colors.colPrimaryActive
        : root.tone === "tonal" ? Appearance.colors.colSecondaryContainerActive : Appearance.colors.colLayer3Active

    contentItem: Item {
        Row {
            id: content
            anchors.centerIn: parent
            spacing: 8

            MaterialSymbol {
                id: glyph
                visible: text !== ""
                anchors.verticalCenter: parent.verticalCenter
                text: root.busy ? "progress_activity" : root.symbol
                iconSize: Appearance.font.pixelSize.larger
                fill: root.tone === "primary" ? 1 : 0
                color: root.colContent
                rotation: 0
                RotationAnimation on rotation {
                    running: root.busy && root.visible
                    from: 0
                    to: 360
                    duration: 1000
                    loops: Animation.Infinite
                    onStopped: glyph.rotation = 0
                }
            }
            StyledText {
                visible: text !== ""
                anchors.verticalCenter: parent.verticalCenter
                text: root.label
                color: root.colContent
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

    StyledToolTip {
        text: root.hint
        extraVisibleCondition: root.hint !== ""
    }
}
