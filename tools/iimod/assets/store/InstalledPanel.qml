// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.modules.common
import qs.modules.common.widgets
import "logic.js" as Logic

/* One installed module: where it sits on the bar, its own settings, remove. */
Rectangle {
    id: root

    required property var store
    required property string moduleId
    property bool closable: false
    readonly property var module: root.store.module(root.moduleId)
    readonly property var failure: root.store.errors[root.moduleId] ?? null
    readonly property bool arranged: root.module?.state === "enabled" && Logic.onBar(root.module)
    readonly property var neighbours: root.store.neighbours(root.moduleId)
    readonly property int place: root.neighbours.indexOf(root.moduleId)

    readonly property bool outdated: root.store.settingsOutdated(root.moduleId)

    signal closed
    signal detailRequested
    signal neighbourPicked(string id)

    // The module's first place is the rightmost one, or the topmost.
    function move(delta) {
        root.store.arrange(Logic.shifted(root.neighbours, root.moduleId, delta));
    }

    radius: Appearance.rounding.normal
    color: Appearance.colors.colLayer2

    StyledFlickable {
        id: scroller
        anchors.fill: parent
        anchors.margins: 18
        anchors.bottomMargin: 0
        contentHeight: column.implicitHeight + 18
        clip: true

        ColumnLayout {
            id: column
            width: scroller.width
            spacing: 14

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                PillButton {
                    visible: root.closable
                    symbol: "arrow_back"
                    hint: root.store.tr("Back")
                    onClicked: root.closed()
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: root.store.nameOf(root.moduleId)
                        color: Appearance.colors.colOnLayer2
                        font.family: Appearance.font.family.title
                        font.pixelSize: Appearance.font.pixelSize.huge
                        font.variableAxes: Appearance.font.variableAxes.title
                    }
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: root.store.isBusy(root.moduleId) ? root.store.stageText(root.moduleId) : root.module?.version ?? ""
                        color: Appearance.colors.colOnSurfaceVariant
                        font.pixelSize: Appearance.font.pixelSize.smaller
                    }
                }
                PillButton {
                    visible: root.store.entry(root.moduleId) !== null
                    symbol: "info"
                    hint: root.store.tr("Guide")
                    onClicked: root.detailRequested()
                }
                PillButton {
                    symbol: "delete"
                    hint: root.store.tr("Remove")
                    enabled: !root.store.isBusy(root.moduleId)
                    onClicked: root.store.requestRemove(root.moduleId)
                }
                // Beside the list its row has the switch.
                ModuleSwitch {
                    visible: root.closable
                    store: root.store
                    moduleId: root.moduleId
                }
            }

            Notice {
                Layout.fillWidth: true
                visible: message !== ""
                message: root.failure ? root.store.errorText(root.failure)
                    : root.module?.state === "incompatible" ? root.store.tr("This module does not work with the current desktop version")
                    : root.module?.state === "blocked-by-dep" ? root.store.tr("A module this one needs is not working") : ""
                detail: root.failure?.message ?? ""
            }

            // Nothing to set: say what it does instead of leaving it empty.
            StyledText {
                Layout.fillWidth: true
                visible: !root.arranged && !root.module?.settings
                wrapMode: Text.Wrap
                text: root.store.aboutOf(root.moduleId)
                color: Appearance.colors.colOnSurfaceVariant
            }

            ClippingRectangle {
                Layout.fillWidth: true
                visible: root.arranged
                implicitHeight: strip.implicitHeight + 24
                radius: Appearance.rounding.normal
                color: Appearance.colors.colLayer3

                Backdrop {
                    anchors.fill: parent
                }
                BarStrip {
                    id: strip
                    anchors.fill: parent
                    anchors.margins: 12
                    store: root.store
                    selectedId: root.moduleId
                    arrangeable: true
                    onPicked: id => root.neighbourPicked(id)
                }
            }

            RowLayout {
                Layout.fillWidth: true
                visible: root.arranged
                spacing: 12

                Segments {
                    visible: root.neighbours.length > 1
                    readonly property bool upright: root.store.verticalBar
                    choices: upright ? [
                        { value: -1, symbol: "arrow_upward", hint: root.store.tr("Move up"), enabled: root.place > 0 },
                        { value: 1, symbol: "arrow_downward", hint: root.store.tr("Move down"), enabled: root.place < root.neighbours.length - 1 },
                    ] : [
                        { value: 1, symbol: "arrow_back", hint: root.store.tr("Move left"), enabled: root.place < root.neighbours.length - 1 },
                        { value: -1, symbol: "arrow_forward", hint: root.store.tr("Move right"), enabled: root.place > 0 },
                    ]
                    onPicked: delta => root.move(delta)
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: !root.store.verticalBar
                    horizontalAlignment: Text.AlignRight
                    elide: Text.ElideRight
                    text: root.store.tr("Page of the bar")
                    color: Appearance.colors.colOnLayer2
                }
                Segments {
                    visible: !root.store.verticalBar
                    chosen: root.store.pageOf(root.moduleId)
                    choices: Array.from({ length: Math.max(3, root.store.pageOf(root.moduleId) + 1) }, (_, page) =>
                        ({ value: page, label: String(page + 1), hint: root.store.say("Page %1", page + 1) }))
                    onPicked: page => root.store.setPage(root.moduleId, page)
                }
                Item {
                    visible: root.store.verticalBar
                    Layout.fillWidth: true
                }
                Segments {
                    visible: root.store.verticalBar
                    chosen: root.store.placementOf(root.moduleId)
                    choices: [
                        { value: "top", label: root.store.tr("Top"), symbol: "vertical_align_top" },
                        { value: "bottom", label: root.store.tr("Above the tray"), symbol: "vertical_align_bottom" },
                    ]
                    onPicked: place => root.store.setPlacement(root.moduleId, place)
                }
            }

            Rectangle {
                Layout.fillWidth: true
                visible: root.arranged && !!root.module?.settings
                implicitHeight: 1
                color: Appearance.colors.colOutlineVariant
            }

            Loader {
                id: fragment
                Layout.fillWidth: true
                active: !!root.module?.settings && !root.outdated
                // An inactive Loader keeps the height it had.
                visible: active
                source: active ? Quickshell.shellPath(`mod/${root.moduleId}/${root.module.settings}`) : ""
                // Not onStatusChanged: from one module to the next it stays Ready.
                onLoaded: root.store.noteSettings(root.moduleId)
                onStatusChanged: if (status === Loader.Error)
                    console.warn(`[iimp] settings fragment failed: ${root.moduleId}`)
            }

            StyledText {
                Layout.fillWidth: true
                visible: fragment.status === Loader.Error
                wrapMode: Text.Wrap
                text: root.store.tr("These settings could not be opened")
                color: Appearance.colors.colError
            }

            RowLayout {
                Layout.fillWidth: true
                visible: root.outdated
                spacing: 12
                StyledText {
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    text: root.store.tr("The new version’s settings show after this window reopens")
                    color: Appearance.colors.colOnLayer2
                }
                PillButton {
                    tone: "tonal"
                    symbol: "restart_alt"
                    label: root.store.tr("Reopen")
                    onClicked: root.store.reopenWindow()
                }
            }
        }
    }
}
