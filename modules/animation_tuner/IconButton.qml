import QtQuick
import qs.modules.common
import qs.modules.common.widgets

RippleButton {
    id: root

    property string symbol: ""
    property string hint: ""

    implicitWidth: 40
    implicitHeight: 40
    padding: 0
    buttonRadius: 20
    Accessible.name: root.hint

    contentItem: MaterialSymbol {
        text: root.symbol
        iconSize: Appearance.font.pixelSize.larger
        horizontalAlignment: Text.AlignHCenter
        color: Appearance.colors.colOnLayer2
    }

    StyledToolTip {
        text: root.hint
    }
}
