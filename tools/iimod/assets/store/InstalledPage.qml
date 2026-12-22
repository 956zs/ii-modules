// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.modules.common
import qs.modules.common.widgets
import "logic.js" as Logic

/* The user's modules, those on the bar first, and one of them opened up. */
Item {
    id: root

    required property var store
    property string query: ""
    property string wantedId: ""

    readonly property bool wide: width >= 760
    readonly property var groups: {
        const found = root.store.installed
            .filter(module => root.store.matches(module.id, root.query))
            .sort((a, b) => root.store.nameOf(a.id).localeCompare(root.store.nameOf(b.id)));
        return [
            { title: root.store.tr("Bar"), ids: found.filter(Logic.onBar).map(module => module.id) },
            { title: root.store.tr("Other"), ids: found.filter(module => !Logic.onBar(module)).map(module => module.id) },
        ].filter(group => group.ids.length > 0);
    }
    readonly property var ids: Logic.joined(root.groups.map(group => group.ids))
    readonly property string selectedId: root.ids.includes(root.wantedId) ? root.wantedId
        : root.wide ? root.ids[0] ?? "" : ""

    signal detailRequested(string id)
    signal picked(string id)
    signal searchCleared
    signal browseRequested

    RowLayout {
        anchors.fill: parent
        spacing: 12
        visible: root.ids.length > 0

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
                spacing: 16

                Repeater {
                    model: root.groups

                    Column {
                        id: group
                        required property var modelData
                        width: list.width
                        spacing: 4

                        StyledText {
                            visible: root.groups.length > 1
                            leftPadding: 16
                            bottomPadding: 4
                            text: group.modelData.title
                            color: Appearance.colors.colOnSurfaceVariant
                        }
                        Repeater {
                            model: ScriptModel {
                                values: group.modelData.ids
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
                onNeighbourPicked: id => {
                    if (!root.ids.includes(id))
                        root.searchCleared();
                    root.picked(id);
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
