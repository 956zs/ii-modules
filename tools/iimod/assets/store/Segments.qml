// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets

/* A few choices side by side; `chosen` is the value of the active one. */
Row {
    id: root

    // [{ value, label, symbol, hint, enabled }]
    property var choices: []
    property var chosen: undefined

    signal picked(var value)

    spacing: 2

    Repeater {
        model: root.choices

        delegate: RippleButton {
            id: segment
            required property var modelData
            required property int index
            readonly property real outer: height / 2
            readonly property real inner: Appearance.rounding.unsharpenmore

            implicitHeight: 36
            implicitWidth: Math.max(44, segmentContent.implicitWidth + 24)
            padding: 0
            enabled: modelData.enabled ?? true
            toggled: modelData.value === root.chosen
            Accessible.name: modelData.hint ?? modelData.label ?? ""
            colBackground: Appearance.colors.colLayer3
            colBackgroundHover: Appearance.colors.colLayer3Hover
            colRipple: Appearance.colors.colLayer3Active
            // The two ends are round, the joints are not.
            buttonRadius: index === 0 || index === root.choices.length - 1 || toggled ? outer : inner
            onClicked: root.picked(modelData.value)

            contentItem: Item {
                Row {
                    id: segmentContent
                    anchors.centerIn: parent
                    spacing: 6
                    MaterialSymbol {
                        visible: text !== ""
                        anchors.verticalCenter: parent.verticalCenter
                        text: segment.modelData.symbol ?? ""
                        iconSize: Appearance.font.pixelSize.larger
                        color: segment.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer3
                    }
                    StyledText {
                        visible: text !== ""
                        anchors.verticalCenter: parent.verticalCenter
                        text: segment.modelData.label ?? ""
                        color: segment.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer3
                    }
                }
            }

            StyledToolTip {
                text: segment.modelData.hint ?? ""
                extraVisibleCondition: text !== ""
            }
        }
    }
}
