// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.modules.common
import qs.modules.common.widgets
import "logic.js" as Logic

/* The user's bar on top, their modules below, one of them opened up. */
Item {
    id: root

    required property var store
    property string query: ""
    property string wantedId: ""

    readonly property bool wide: width >= 760
    readonly property var ids: root.store.installed
        .map(module => module.id)
        .filter(id => root.store.matches(id, root.query))
        .sort((a, b) => root.store.nameOf(a).localeCompare(root.store.nameOf(b)))
    readonly property string selectedId: root.ids.includes(root.wantedId) ? root.wantedId
        : root.wide ? root.ids[0] ?? "" : ""

    signal detailRequested(string id)
    signal picked(string id)
    signal searchCleared
    signal browseRequested

    ColumnLayout {
        anchors.fill: parent
        spacing: 12
        visible: root.ids.length > 0

        ClippingRectangle {
            Layout.fillWidth: true
            visible: root.store.barIds.length > 0
            implicitHeight: strip.implicitHeight + 24
            radius: Appearance.rounding.large
            color: Appearance.colors.colLayer2

            Backdrop {
                anchors.fill: parent
            }
            BarStrip {
                id: strip
                anchors.fill: parent
                anchors.margins: 12
                store: root.store
                selectedId: root.selectedId
                arrangeable: true
                onPicked: id => {
                    if (!root.ids.includes(id))
                        root.searchCleared();
                    root.picked(id);
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 12

            StyledFlickable {
                id: scroller
                visible: root.wide || root.selectedId === ""
                Layout.fillHeight: true
                Layout.fillWidth: !root.wide
                Layout.preferredWidth: root.wide ? Math.min(360, root.width * 0.4) : -1
                contentHeight: list.implicitHeight + 8
                clip: true

                Column {
                    id: list
                    width: scroller.width - 10
                    spacing: 4

                    Repeater {
                        model: ScriptModel {
                            values: root.ids
                        }
                        ModuleRow {
                            id: line
                            required property string modelData
                            readonly property var module: root.store.module(modelData)
                            width: list.width
                            store: root.store
                            moduleId: modelData
                            selected: modelData === root.selectedId
                            dimmed: module?.state === "disabled"
                            failed: true
                            note: root.store.errors[modelData] ? root.store.errorText(root.store.errors[modelData])
                                : module?.state === "incompatible" ? root.store.tr("This module does not work with the current desktop version")
                                : module?.state === "blocked-by-dep" ? root.store.tr("A module this one needs is not working") : ""
                            implicitHeight: 56
                            onOpened: root.picked(modelData)

                            ModuleSwitch {
                                store: root.store
                                moduleId: line.modelData
                            }
                        }
                    }
                }
            }

            Loader {
                visible: root.selectedId !== ""
                active: root.selectedId !== ""
                Layout.fillWidth: true
                Layout.fillHeight: true
                sourceComponent: InstalledPanel {
                    store: root.store
                    moduleId: root.selectedId
                    closable: !root.wide
                    onClosed: root.picked("")
                    onDetailRequested: root.detailRequested(root.selectedId)
                }
            }
        }
    }

    Empty {
        anchors.centerIn: parent
        visible: root.ids.length === 0
        readonly property bool searching: root.store.installed.length > 0
        symbol: root.store.installedBroken ? "error" : searching ? "search_off" : "extension"
        message: searching ? root.store.say("Nothing found for “%1”", root.query)
            : root.store.installedBroken ? root.store.tr("The installed modules could not be read")
            : root.store.tr("Nothing installed yet")
        action: searching ? root.store.tr("Clear search") : root.store.installedBroken ? "" : root.store.tr("Browse")
        onActed: searching ? root.searchCleared() : root.browseRequested()
    }
}
