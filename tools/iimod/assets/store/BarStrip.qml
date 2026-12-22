// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import Quickshell
import qs.modules.common
import qs.modules.common.widgets
import "logic.js" as Logic

/*
 * The end of the user's bar with their modules in the real order and page.
 * Each module shows the picture from the store, not its live widget: a second
 * instance would count and record everything twice. In a vertical bar the
 * first module is the topmost one, so the strip then reads left to right.
 */
Rectangle {
    id: root

    required property var store
    property string selectedId: ""
    // A module that is not on the bar yet, shown where it would land.
    property string guestId: ""
    property bool arrangeable: false

    readonly property bool rightToLeft: !root.store.verticalBar
    readonly property string pagesJson: root.rightToLeft ? Config.options.iimp?.barPagesJson ?? "{}" : "{}"
    readonly property var pages: Logic.pagesInUse(root.pagesJson, root.store.barIds)
    property int pageIndex: 0
    readonly property int page: root.pages[Math.min(root.pageIndex, root.pages.length - 1)] ?? 0
    readonly property var settledIds: {
        const ids = root.store.barIds.filter(id => Logic.pageOf(root.pagesJson, id) === root.page);
        return root.guestId !== "" && !ids.includes(root.guestId) ? ids.concat([root.guestId]) : ids;
    }
    // While dragging, the order under the pointer; otherwise the settled one.
    property var draftIds: null
    readonly property var ids: root.draftIds ?? root.settledIds
    property var widths: ({})
    readonly property real gap: 8

    signal picked(string id)

    function reveal(id) {
        const index = root.pages.indexOf(Logic.pageOf(root.pagesJson, id));
        if (index !== -1 && root.store.barIds.includes(id))
            root.pageIndex = index;
    }

    function offsetOf(id) {
        let offset = 0;
        for (const other of root.ids) {
            if (other === id)
                break;
            offset += (root.widths[other] ?? 0) + root.gap;
        }
        return offset;
    }

    readonly property real wanted: root.ids.reduce((sum, id) => sum + (root.widths[id] ?? 0) + root.gap, -root.gap)

    onSelectedIdChanged: reveal(selectedId)
    onPagesChanged: if (pageIndex >= pages.length) pageIndex = 0

    implicitHeight: 48
    radius: Appearance.rounding.windowRounding
    color: root.store.barColor

    Row {
        id: tray
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: root.rightToLeft ? parent.right : undefined
        anchors.left: root.rightToLeft ? undefined : parent.left
        anchors.margins: 16
        spacing: 12
        layoutDirection: root.rightToLeft ? Qt.LeftToRight : Qt.RightToLeft

        PillButton {
            visible: root.pages.length > 1
            anchors.verticalCenter: parent.verticalCenter
            implicitHeight: 28
            tone: root.pageIndex === 0 ? "plain" : "tonal"
            label: `${root.pageIndex + 1}/${root.pages.length}`
            hint: root.store.tr("Next page")
            onClicked: root.pageIndex = (root.pageIndex + 1) % root.pages.length
        }
        Repeater {
            model: root.rightToLeft ? ["volume_up", "wifi", "bluetooth"] : []
            MaterialSymbol {
                required property string modelData
                anchors.verticalCenter: parent.verticalCenter
                text: modelData
                iconSize: Appearance.font.pixelSize.larger
                color: root.store.barInk
            }
        }
    }

    Item {
        id: lane
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        anchors.left: root.rightToLeft ? parent.left : tray.right
        anchors.right: root.rightToLeft ? tray.left : parent.right
        anchors.margins: 0
        anchors.leftMargin: 14
        anchors.rightMargin: 14

        Item {
            id: chips
            readonly property real fit: root.wanted > lane.width ? lane.width / root.wanted : 1
            width: lane.width / fit
            height: lane.height / fit
            anchors.verticalCenter: parent.verticalCenter
            scale: fit
            transformOrigin: root.rightToLeft ? Item.Right : Item.Left
            anchors.right: root.rightToLeft ? parent.right : undefined

            Repeater {
                model: ScriptModel {
                    values: Array.from(root.settledIds).sort()
                }

                delegate: Item {
                    id: chip
                    required property string modelData
                    readonly property var pill: root.store.entry(modelData)?.pill ?? null
                    readonly property bool guest: modelData === root.guestId
                    readonly property bool selected: modelData === root.selectedId
                    readonly property real restX: root.rightToLeft
                        ? chips.width - root.offsetOf(modelData) - width : root.offsetOf(modelData)
                    property bool placed: false

                    width: pill ? pill.width : plain.implicitWidth + 24
                    height: 40
                    anchors.verticalCenter: parent.verticalCenter
                    z: grip.drag.active ? 2 : 1
                    onWidthChanged: root.widths = Object.assign({}, root.widths, { [modelData]: width })
                    Component.onCompleted: {
                        root.widths = Object.assign({}, root.widths, { [modelData]: width });
                        Qt.callLater(() => placed = true);
                    }

                    Binding on x {
                        when: !grip.drag.active
                        value: chip.restX
                        restoreMode: Binding.RestoreNone
                    }
                    Behavior on x {
                        enabled: chip.placed && !grip.drag.active
                        animation: Appearance.animation.elementMoveSmall.numberAnimation.createObject(this)
                    }

                    Rectangle {
                        visible: !chip.pill
                        anchors.fill: parent
                        anchors.topMargin: 4
                        anchors.bottomMargin: 4
                        radius: Appearance.rounding.small
                        color: Qt.alpha(root.store.barInk, 0.08)
                    }
                    Row {
                        id: plain
                        visible: !chip.pill
                        anchors.centerIn: parent
                        spacing: 6
                        MaterialSymbol {
                            anchors.verticalCenter: parent.verticalCenter
                            text: root.store.symbolOf(chip.modelData)
                            iconSize: Appearance.font.pixelSize.large
                            color: root.store.barInk
                        }
                        // A name is much wider than what the module draws.
                        StyledText {
                            visible: chip.selected || chip.guest
                            anchors.verticalCenter: parent.verticalCenter
                            text: root.store.nameOf(chip.modelData)
                            color: root.store.barInk
                            font.pixelSize: Appearance.font.pixelSize.smaller
                        }
                    }
                    Shot {
                        anchors.centerIn: parent
                        picture: chip.pill
                    }

                    Rectangle {
                        visible: chip.selected || chip.guest || grip.containsMouse && root.arrangeable
                        anchors.fill: parent
                        anchors.topMargin: 2
                        anchors.bottomMargin: 2
                        radius: Appearance.rounding.small + 2
                        color: "transparent"
                        border.width: 2
                        border.color: chip.selected || chip.guest ? root.store.barAccent : Appearance.colors.colOutlineVariant
                    }

                    MouseArea {
                        id: grip
                        anchors.fill: parent
                        enabled: root.arrangeable
                        hoverEnabled: root.arrangeable
                        cursorShape: drag.active ? Qt.ClosedHandCursor : Qt.PointingHandCursor
                        drag.target: chip
                        preventStealing: true
                        drag.axis: Drag.XAxis
                        drag.threshold: 6
                        drag.minimumX: 0
                        drag.maximumX: chips.width - chip.width
                        onClicked: root.picked(chip.modelData)
                        onPositionChanged: if (drag.active) {
                            const rest = root.settledIds.filter(id => id !== chip.modelData);
                            // Middles as if this chip were not there, so the
                            // others moving aside does not change the answer.
                            let run = 0;
                            const middles = rest.map(id => {
                                const middle = run + (root.widths[id] ?? 0) / 2;
                                run += (root.widths[id] ?? 0) + root.gap;
                                return root.rightToLeft ? chips.width - middle : middle;
                            });
                            const at = Logic.dropIndex(chip.x + (root.rightToLeft ? chip.width : 0), middles, root.rightToLeft);
                            root.draftIds = rest.slice(0, at).concat([chip.modelData], rest.slice(at));
                        }
                        onReleased: {
                            if (root.draftIds)
                                root.store.arrange(root.draftIds);
                            root.draftIds = null;
                        }
                        onCanceled: root.draftIds = null
                        Accessible.role: Accessible.Button
                        Accessible.name: root.store.nameOf(chip.modelData)

                        StyledToolTip {
                            text: root.store.nameOf(chip.modelData)
                            extraVisibleCondition: root.arrangeable && grip.containsMouse && !grip.drag.active
                        }
                    }
                }
            }
        }
    }
}
