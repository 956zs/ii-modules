import QtQuick
import QtQuick.Shapes
import qs.modules.common
import qs.modules.common.widgets
import "MotionMath.js" as MotionMath

/* A curve to pick by its shape. The name is in the tooltip. */
RippleButton {
    id: root

    property var curve: []
    property string name: ""
    property string removeHint: ""
    readonly property bool removable: removeHint !== ""

    signal removed

    implicitWidth: 56
    implicitHeight: 48
    padding: 0
    buttonRadius: Appearance.rounding.small
    colBackground: Appearance.colors.colLayer3
    colBackgroundHover: Appearance.colors.colLayer3Hover
    colRipple: Appearance.colors.colLayer3Active
    Accessible.name: root.name
    Keys.onDeletePressed: if (root.removable) root.removed()

    HoverHandler {
        id: over
    }

    contentItem: Item {
        Shape {
            anchors.centerIn: parent
            width: 32
            height: 20
            preferredRendererType: Shape.CurveRenderer

            ShapePath {
                strokeColor: root.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer3
                strokeWidth: 2
                fillColor: "transparent"
                capStyle: ShapePath.RoundCap
                joinStyle: ShapePath.RoundJoin
                PathPolyline {
                    path: MotionMath.sampleBezier(root.curve, 32).map(point => Qt.point(point.x * 32, 20 - point.y * 20))
                }
            }
        }
    }

    RippleButton {
        visible: root.removable && (over.hovered || root.activeFocus)
        anchors.top: parent.top
        anchors.right: parent.right
        implicitWidth: 20
        implicitHeight: 20
        padding: 0
        buttonRadius: 10
        activeFocusOnTab: false
        colBackground: Appearance.colors.colLayer0
        Accessible.name: root.removeHint
        onClicked: root.removed()
        contentItem: MaterialSymbol {
            text: "close"
            iconSize: 14
            horizontalAlignment: Text.AlignHCenter
            color: Appearance.colors.colOnLayer0
        }
    }

    StyledToolTip {
        text: root.name
    }
}
