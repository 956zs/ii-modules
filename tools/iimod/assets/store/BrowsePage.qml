// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.modules.common
import qs.modules.common.widgets

/* Every module of the catalog: pictures first, the ones without below. */
Item {
    id: root

    required property var store
    property string query: ""
    property string category: ""

    readonly property var found: root.store.entries
        .filter(entry => (root.category === "" || entry.category === root.category) && root.store.matches(entry.id, root.query))
    readonly property var pictured: root.found.filter(entry => entry.pictured).map(entry => entry.id)
    readonly property var plain: root.found.filter(entry => !entry.pictured).map(entry => entry.id)

    signal opened(string id)
    signal searchCleared

    ColumnLayout {
        anchors.fill: parent
        spacing: 12

        Notice {
            Layout.fillWidth: true
            visible: root.store.offline !== null && root.store.catalog !== null
            severe: false
            symbol: "cloud_off"
            message: root.store.tr("Offline, showing the last list")
            action: root.store.tr("Try again")
            busy: root.store.refreshing
            onActed: root.store.refresh(["--refresh"])
        }

        Row {
            visible: root.store.entries.length > 0
            spacing: 6

            Repeater {
                model: [{ id: "", name: null }].concat(root.store.catalog?.categories ?? [])

                RippleButton {
                    id: chip
                    required property var modelData
                    implicitHeight: 34
                    implicitWidth: chipLabel.implicitWidth + 28
                    padding: 0
                    buttonRadius: Appearance.rounding.full
                    toggled: root.category === modelData.id
                    colBackgroundHover: Appearance.colors.colLayer2Hover
                    colBackgroundToggled: Appearance.colors.colSecondaryContainer
                    colBackgroundToggledHover: Appearance.colors.colSecondaryContainerHover
                    colRippleToggled: Appearance.colors.colSecondaryContainerActive
                    onClicked: root.category = modelData.id
                    Accessible.role: Accessible.RadioButton
                    Accessible.checked: toggled
                    Accessible.name: chipLabel.text

                    contentItem: Item {
                        StyledText {
                            id: chipLabel
                            anchors.centerIn: parent
                            text: chip.modelData.id === "" ? root.store.tr("All") : root.store.localized(chip.modelData.name)
                            color: chip.toggled ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colOnSurfaceVariant
                        }
                    }
                    Rectangle {
                        anchors.fill: parent
                        radius: height / 2
                        color: "transparent"
                        border.width: chip.visualFocus ? 2 : chip.toggled ? 0 : 1
                        border.color: chip.visualFocus ? Appearance.colors.colPrimary : Appearance.colors.colOutlineVariant
                    }
                }
            }
        }

        StyledFlickable {
            id: scroller
            Layout.fillWidth: true
            Layout.fillHeight: true
            visible: root.found.length > 0
            contentHeight: content.implicitHeight + 16
            clip: true

            Column {
                id: content
                // Room for the focus ring and the scroll bar.
                x: 3
                y: 3
                width: scroller.width - 14
                spacing: 12

                Grid {
                    id: grid
                    readonly property real cell: (width - (columns - 1) * spacing) / columns
                    width: parent.width
                    visible: root.pictured.length > 0
                    columns: Math.max(2, Math.round(width / 300))
                    spacing: 12

                    Repeater {
                        model: ScriptModel {
                            values: root.pictured
                        }
                        StoreCard {
                            required property string modelData
                            width: grid.cell
                            height: Math.round(grid.cell * 0.66)
                            store: root.store
                            moduleId: modelData
                            onOpened: root.opened(modelData)
                        }
                    }
                }

                Grid {
                    id: rows
                    width: parent.width
                    visible: root.plain.length > 0
                    columns: width > 640 ? 2 : 1
                    columnSpacing: 12
                    rowSpacing: 8

                    Repeater {
                        model: ScriptModel {
                            values: root.plain
                        }
                        ModuleRow {
                            id: line
                            required property string modelData
                            width: (rows.width - (rows.columns - 1) * rows.columnSpacing) / rows.columns
                            store: root.store
                            moduleId: modelData
                            note: root.store.aboutOf(modelData)
                            onOpened: root.opened(modelData)

                            MaterialSymbol {
                                visible: !rowAction.visible
                                Layout.rightMargin: 8
                                text: "check_circle"
                                fill: 1
                                iconSize: Appearance.font.pixelSize.huge
                                color: Appearance.colors.colOnSurfaceVariant
                            }
                            InstallButton {
                                id: rowAction
                                store: root.store
                                moduleId: line.modelData
                                compact: true
                            }
                        }
                    }
                }
            }
        }
    }

    MaterialLoadingIndicator {
        anchors.centerIn: parent
        visible: root.store.loading
        loading: visible
        implicitSize: 64
    }

    Empty {
        anchors.centerIn: parent
        visible: !root.store.loading && root.found.length === 0
        readonly property bool unreachable: root.store.catalog === null
        symbol: unreachable ? "cloud_off" : "search_off"
        message: !unreachable ? root.store.say("Nothing found for “%1”", root.query)
            : ["absent", "outdated", "protocol"].includes(root.store.offline?.kind) ? root.store.errorText(root.store.offline)
            : root.store.tr("The module list could not be loaded")
        action: unreachable ? root.store.tr("Try again") : root.store.tr("Clear search")
        busy: root.store.refreshing
        onActed: {
            if (unreachable) {
                root.store.refresh(["--refresh"]);
            } else {
                root.category = "";
                root.searchCleared();
            }
        }
    }
}
