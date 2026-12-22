// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common
import qs.modules.common.widgets

/* What just happened, and a way back. */
Rectangle {
    id: root

    required property var store
    property var shown: null
    readonly property var message: root.store.toast

    onMessageChanged: {
        if (!root.message)
            return;
        root.shown = root.message;
        life.restart();
    }

    implicitWidth: row.implicitWidth + (undo.visible ? 26 : 40)
    implicitHeight: 52
    radius: height / 2
    color: root.shown?.failed ? Appearance.colors.colErrorContainer : Appearance.m3colors.m3inverseSurface
    opacity: root.message ? 1 : 0
    visible: opacity > 0
    transform: Translate {
        y: (1 - root.opacity) * 16
    }
    Behavior on opacity {
        animation: Appearance.animation.elementMoveFast.numberAnimation.createObject(this)
    }
    Accessible.role: Accessible.AlertMessage
    Accessible.name: root.shown?.text ?? ""

    Timer {
        id: life
        interval: root.shown?.failed ? 9000 : 6000
        running: root.message !== null && !hover.hovered
        onTriggered: root.store.toast = null
    }
    HoverHandler {
        id: hover
    }

    Row {
        id: row
        x: 20
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10

        StyledText {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, root.parent.width - 180)
            elide: Text.ElideRight
            text: root.shown?.text ?? ""
            color: root.shown?.failed ? Appearance.colors.colOnErrorContainer : Appearance.m3colors.m3inverseOnSurface
        }
        RippleButton {
            id: undo
            visible: !!root.shown?.undo
            anchors.verticalCenter: parent.verticalCenter
            implicitHeight: 40
            implicitWidth: undoLabel.implicitWidth + 28
            padding: 0
            buttonRadius: Appearance.rounding.full
            colBackgroundHover: Qt.alpha(Appearance.m3colors.m3inverseOnSurface, 0.12)
            colRipple: Qt.alpha(Appearance.m3colors.m3inverseOnSurface, 0.2)
            Accessible.name: undoLabel.text
            onClicked: {
                const back = root.message?.undo;
                root.store.toast = null;
                back?.();
            }
            contentItem: Item {
                StyledText {
                    id: undoLabel
                    anchors.centerIn: parent
                    text: root.store.tr("Undo")
                    color: Appearance.m3colors.m3inversePrimary
                    font.weight: Font.DemiBold
                }
            }
        }
    }
}
