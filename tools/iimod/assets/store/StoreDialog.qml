// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

/* The one question asked before something happens that is worth a question. */
Rectangle {
    id: root

    required property var store
    // Kept while fading out.
    property var shown: null
    readonly property var request: root.store.dialog
    readonly property bool open: root.request !== null
    readonly property string kind: root.shown?.kind ?? ""
    readonly property string name: root.shown?.id ? root.store.nameOf(root.shown.id) : ""
    readonly property bool updating: root.shown?.id ? root.store.module(root.shown.id) !== null : true

    onRequestChanged: {
        if (!root.request)
            return;
        root.shown = root.request;
        confirm.forceActiveFocus();
    }

    function dismiss() {
        root.store.dialog = null;
    }

    function accept() {
        if (root.kind === "tools") {
            root.store.recheckTools();
            return;
        }
        const proceed = root.request?.proceed;
        root.dismiss();
        proceed?.();
    }

    color: Appearance.colors.colScrim
    opacity: root.open ? 1 : 0
    visible: opacity > 0
    Behavior on opacity {
        animation: Appearance.animation.elementMoveFast.numberAnimation.createObject(this)
    }

    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        onClicked: root.dismiss()
        onWheel: wheel => wheel.accepted = true
    }

    FocusScope {
        anchors.centerIn: parent
        width: Math.min(460, parent.width - 48)
        height: card.height
        Keys.onEscapePressed: root.dismiss()

        Rectangle {
            id: card
            width: parent.width
            height: column.implicitHeight + 44
            radius: Appearance.rounding.large
            // Opaque even when the shell is set to be see-through.
            color: Appearance.colors.colLayer3Base
            scale: root.open ? 1 : 0.96
            Behavior on scale {
                animation: Appearance.animation.elementMoveFast.numberAnimation.createObject(this)
            }

            MouseArea {
                anchors.fill: parent
            }

            ColumnLayout {
                id: column
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 22
                spacing: 14

                StyledText {
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    text: root.kind === "tools" ? root.store.say("%1 is missing", root.shown.tools.map(tool => tool.bin).join(", "))
                        : root.kind === "remove" ? root.store.say("Remove %1?", root.name)
                        : !root.shown?.id ? root.store.tr("Update all modules?")
                        : root.store.say(root.updating ? "Update %1?" : "Install %1?", root.name)
                    color: Appearance.colors.colOnLayer3
                    font.family: Appearance.font.family.title
                    font.pixelSize: Appearance.font.pixelSize.huge
                    font.variableAxes: Appearance.font.variableAxes.title
                }

                StyledText {
                    Layout.fillWidth: true
                    visible: text !== ""
                    wrapMode: Text.Wrap
                    text: root.kind === "patches" ? root.store.tr("These system files will be changed. Removing the module puts them back.")
                        : root.kind === "remove" ? root.store.tr("These modules need it and will be removed too:") : ""
                    color: Appearance.colors.colOnSurfaceVariant
                }

                StyledFlickable {
                    id: files
                    Layout.fillWidth: true
                    visible: lines.count > 0
                    implicitHeight: Math.min(180, fileColumn.implicitHeight)
                    contentHeight: fileColumn.implicitHeight
                    clip: true
                    ColumnLayout {
                        id: fileColumn
                        width: files.width
                        spacing: 6
                        Repeater {
                            id: lines
                            model: root.kind === "patches" ? root.shown.files
                                : root.kind === "remove" ? root.shown.others.map(id => root.store.nameOf(id)) : []
                            StyledText {
                                required property string modelData
                                Layout.fillWidth: true
                                wrapMode: Text.WrapAnywhere
                                text: modelData
                                color: Appearance.colors.colOnLayer3
                                font.family: root.kind === "patches" ? Appearance.font.family.monospace : Appearance.font.family.main
                                font.pixelSize: root.kind === "patches" ? Appearance.font.pixelSize.smaller : Appearance.font.pixelSize.small
                            }
                        }
                    }
                }

                Repeater {
                    model: root.kind === "tools" ? root.shown.tools : []

                    Rectangle {
                        id: tool
                        required property var modelData
                        Layout.fillWidth: true
                        implicitHeight: Math.max(48, command.implicitHeight + 20)
                        radius: Appearance.rounding.small
                        color: Appearance.m3colors.m3surfaceContainerLow

                        StyledText {
                            id: command
                            anchors.left: parent.left
                            anchors.right: copyButton.left
                            anchors.leftMargin: 14
                            anchors.rightMargin: 6
                            anchors.verticalCenter: parent.verticalCenter
                            wrapMode: Text.Wrap
                            text: tool.modelData.hint
                            textFormat: Text.PlainText
                            color: Appearance.colors.colOnLayer1
                            font.family: Appearance.font.family.monospace
                            font.pixelSize: Appearance.font.pixelSize.smallie
                        }
                        PillButton {
                            id: copyButton
                            property bool copied: false
                            anchors.right: parent.right
                            anchors.rightMargin: 4
                            anchors.verticalCenter: parent.verticalCenter
                            symbol: copied ? "check" : "content_copy"
                            hint: root.store.tr(copied ? "Copied" : "Copy")
                            onClicked: {
                                root.store.copy(tool.modelData.hint);
                                copied = true;
                                copiedTimer.restart();
                            }
                            Timer {
                                id: copiedTimer
                                interval: 1500
                                onTriggered: copyButton.copied = false
                            }
                        }
                    }
                }

                StyledText {
                    Layout.fillWidth: true
                    visible: root.shown?.again === true
                    text: root.store.tr("Still missing")
                    color: Appearance.colors.colError
                }

                RowLayout {
                    Layout.fillWidth: true
                    Layout.topMargin: 4
                    spacing: 8
                    Item {
                        Layout.fillWidth: true
                    }
                    PillButton {
                        label: root.store.tr("Cancel")
                        onClicked: root.dismiss()
                        KeyNavigation.tab: confirm
                    }
                    PillButton {
                        id: confirm
                        tone: "primary"
                        label: root.store.tr(root.kind === "tools" ? "Done, continue" : root.kind === "remove" ? "Remove"
                            : root.updating ? "Update" : "Install")
                        onClicked: root.accept()
                        Keys.onReturnPressed: root.accept()
                    }
                }
            }
        }
    }
}
