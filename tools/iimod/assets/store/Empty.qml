// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

/* What a view shows instead of nothing. */
ColumnLayout {
    id: root

    property string symbol: ""
    property string message: ""
    property string action: ""
    property bool busy: false

    signal acted

    spacing: 12

    MaterialSymbol {
        Layout.alignment: Qt.AlignHCenter
        text: root.symbol
        iconSize: 48
        color: Appearance.colors.colOnSurfaceVariant
    }
    StyledText {
        Layout.alignment: Qt.AlignHCenter
        text: root.message
        color: Appearance.colors.colOnSurfaceVariant
        font.pixelSize: Appearance.font.pixelSize.large
    }
    PillButton {
        Layout.alignment: Qt.AlignHCenter
        visible: root.action !== ""
        tone: "tonal"
        label: root.action
        busy: root.busy
        enabled: !root.busy
        onClicked: root.acted()
    }
}
