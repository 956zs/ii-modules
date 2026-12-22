// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.modules.common
import qs.modules.common.widgets

Item {
    id: root

    required property var store
    property string query: ""
    // A module stays in the list while it is being updated.
    readonly property var ids: root.store.updates.map(update => update.id)
        .filter(id => root.store.matches(id, root.query))

    signal opened(string id)

    ColumnLayout {
        anchors.fill: parent
        spacing: 12

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            PillButton {
                visible: root.store.updates.length > 1
                tone: "primary"
                symbol: "upgrade"
                label: root.store.tr("Update all")
                enabled: !root.store.updates.every(update => root.store.isBusy(update.id))
                onClicked: root.store.requestUpdateAll()
            }
            PillButton {
                symbol: "refresh"
                tone: "tonal"
                label: root.store.tr("Check for updates")
                busy: root.store.refreshing
                enabled: !root.store.refreshing
                onClicked: root.store.refresh(["--refresh"])
            }
            Item {
                Layout.fillWidth: true
            }
        }

        StyledFlickable {
            id: scroller
            Layout.fillWidth: true
            Layout.fillHeight: true
            contentHeight: list.implicitHeight + 8
            clip: true

            Column {
                id: list
                width: scroller.width - 10
                spacing: 8

                Repeater {
                    model: ScriptModel {
                        values: root.ids
                    }
                    ModuleRow {
                        id: line
                        required property string modelData
                        readonly property var update: root.store.updateOf(modelData)
                        width: list.width
                        store: root.store
                        moduleId: modelData
                        failed: root.store.errors[modelData] !== undefined
                        note: failed ? root.store.errorText(root.store.errors[modelData])
                            : update ? `${update.from} → ${update.to}` : ""
                        onOpened: root.opened(modelData)

                        InstallButton {
                            store: root.store
                            moduleId: line.modelData
                        }
                    }
                }
            }

            Empty {
                parent: scroller
                anchors.centerIn: parent
                visible: root.ids.length === 0
                symbol: root.store.updates.length > 0 ? "search_off" : root.store.offline ? "cloud_off" : "check_circle"
                message: root.store.updates.length > 0 ? root.store.say("Nothing found for “%1”", root.query)
                    : root.store.offline ? root.store.errorText(root.store.offline) : root.store.tr("Everything is up to date")
            }
        }

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 56
            radius: Appearance.rounding.normal
            color: Appearance.colors.colLayer2

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 16
                anchors.rightMargin: 16
                spacing: 14
                MaterialSymbol {
                    text: "notifications_active"
                    iconSize: Appearance.font.pixelSize.hugeass
                    color: Appearance.colors.colPrimary
                }
                StyledText {
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                    text: root.store.tr("Remind me to reapply after a dots-hyprland update")
                    color: Appearance.colors.colOnLayer2
                }
                StyledSwitch {
                    scale: 0.85
                    enabled: !root.store.guardBusy
                    checked: root.store.guardOn
                    Accessible.name: root.store.tr("Remind me to reapply after a dots-hyprland update")
                    onClicked: {
                        const wanted = checked;
                        checked = Qt.binding(() => root.store.guardOn);
                        root.store.setGuard(wanted);
                    }
                }
            }
        }
    }
}
