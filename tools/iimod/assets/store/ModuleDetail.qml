// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.modules.common
import qs.modules.common.widgets

/* Everything there is to know about one module before installing it. */
Item {
    id: root

    required property var store
    required property string moduleId
    readonly property var entry: root.store.entry(root.moduleId)
    readonly property var present: root.store.module(root.moduleId)
    readonly property var update: root.store.updateOf(root.moduleId)
    readonly property var failure: root.store.errors[root.moduleId] ?? null
    readonly property bool narrow: width < 760
    readonly property bool barModule: (root.entry?.slots ?? []).includes("bar") && !!root.entry?.pill
    // The only picture is something on the bar itself, like the clock.
    readonly property var barShot: !root.barModule && root.entry?.shots.length === 1 && root.entry.shots[0].height <= 48
        ? root.entry.shots[0] : null

    readonly property var facts: {
        const tr = text => root.store.tr(text);
        const patches = root.entry?.patches ?? [];
        const missing = (root.entry?.missing ?? []).map(tool => tool.bin);
        const rights = { exec: "run commands", network: "use the network", "filesystem-write": "write files", dbus: "talk to other programs" };
        const slots = root.entry?.slots ?? [];
        return [
            { symbol: "location_on", label: tr("Shows up in"), text: root.store.localized(root.entry?.where)
                || tr(slots.includes("bar") ? "Bar" : "Desktop") },
            { symbol: patches.length > 0 ? "edit_document" : "verified_user", label: tr("System files"),
                text: patches.length > 0 ? root.store.say("Changes %1, put back on removal", patches.length) : tr("Changes none") },
            { symbol: "deployed_code", label: tr("Needs"), alarming: missing.length > 0,
                text: (root.entry?.tools ?? []).map(bin => missing.includes(bin) ? root.store.say("%1 (missing)", bin) : bin).join(", ") },
            { symbol: "library_add", label: tr("Comes with"),
                text: (root.entry?.along ?? []).map(other => root.store.nameOf(other.id)).join(", ") },
            { symbol: "shield_person", label: tr("Allowed to"),
                text: (root.entry?.capabilities ?? []).map(right => rights[right] ? tr(rights[right]) : right).join(", ") },
        ].filter(fact => fact.text !== "");
    }

    signal closed
    signal settingsRequested

    // Beside the text, or above it and scrolling along in a narrow window.
    ClippingRectangle {
        id: stage
        parent: root.narrow ? above : beside
        anchors.fill: parent
        radius: Appearance.rounding.large
        color: Appearance.colors.colLayer2

        Backdrop {
            visible: root.entry?.pictured ?? false
            anchors.fill: parent
        }

        Rectangle {
            visible: root.barShot !== null
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: 12
            height: 48
            radius: Appearance.rounding.windowRounding
            color: root.store.barColor
            Shot {
                anchors.centerIn: parent
                picture: root.barShot
            }
        }

        BarStrip {
            id: strip
            visible: root.barModule
            store: root.store
            guestId: root.barModule && !root.store.barIds.includes(root.moduleId) ? root.moduleId : ""
            selectedId: root.moduleId
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: 12
        }

        Item {
            id: floor
            anchors.fill: parent
            anchors.margins: 24
            anchors.topMargin: root.barModule ? strip.height + 28 : 24

            Row {
                id: shots
                readonly property var pictures: root.barShot ? [] : root.entry?.shots ?? []
                // Side by side where they fit, each as large as its height
                // allows; then together as wide as the stage.
                readonly property real natural: pictures.reduce((sum, picture) =>
                    sum + picture.width * Math.min(1, floor.height / picture.height), 0) + spacing * Math.max(0, pictures.length - 1)
                readonly property real squeeze: Math.min(1, floor.width / Math.max(1, natural))

                anchors.horizontalCenter: parent.horizontalCenter
                y: root.barModule ? 0 : Math.max(0, (floor.height - height) / 2)
                spacing: 20

                Repeater {
                    model: shots.pictures
                    Shot {
                        required property var modelData
                        picture: modelData
                        maxHeight: floor.height * shots.squeeze
                        maxWidth: modelData.width * shots.squeeze
                    }
                }
            }

            MaterialSymbol {
                visible: !(root.entry?.pictured ?? false)
                anchors.centerIn: parent
                text: root.store.symbolOf(root.moduleId)
                iconSize: 96
                fill: 1
                color: Appearance.colors.colPrimary
            }
        }
    }

    RowLayout {
        id: columns
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: actions.top
        anchors.bottomMargin: 12
        spacing: 20

        Item {
            id: beside
            visible: !root.narrow
            Layout.fillWidth: true
            Layout.fillHeight: true
            Layout.preferredWidth: 3
        }

        StyledFlickable {
            id: scroller
            Layout.fillWidth: true
            Layout.fillHeight: true
            Layout.preferredWidth: 2
            contentHeight: info.implicitHeight
            clip: true

            ColumnLayout {
                id: info
                width: scroller.width - (root.narrow ? 0 : 8)
                spacing: 14

                Item {
                    id: above
                    visible: root.narrow
                    Layout.fillWidth: true
                    // Leaves the name and what it does in view.
                    implicitHeight: root.entry?.pictured ?? false ? Math.max(220, Math.min(width * 0.6, scroller.height * 0.62)) : 140
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2
                    StyledText {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        text: root.store.nameOf(root.moduleId)
                        color: Appearance.colors.colOnLayer0
                        font.family: Appearance.font.family.title
                        font.pixelSize: Appearance.font.pixelSize.huge + 6
                        font.variableAxes: Appearance.font.variableAxes.title
                    }
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: [
                            root.update ? `${root.update.from} → ${root.update.to}` : root.present?.version ?? root.entry?.version ?? "",
                            (root.entry?.authors ?? root.present?.authors ?? []).join(", "),
                            root.entry?.license ?? "",
                        ].filter(part => part !== "").join(" · ")
                        color: Appearance.colors.colOnSurfaceVariant
                    }
                }

                Notice {
                    Layout.fillWidth: true
                    visible: root.failure !== null
                    message: root.failure ? root.store.errorText(root.failure) : ""
                    detail: root.failure?.message ?? ""
                }

                StyledText {
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    lineHeight: 1.25
                    text: root.store.aboutOf(root.moduleId)
                    color: Appearance.colors.colOnLayer0
                    font.pixelSize: Appearance.font.pixelSize.normal
                }

                Repeater {
                    model: root.facts

                    RowLayout {
                        id: fact
                        required property var modelData
                        readonly property color tint: modelData.alarming ? Appearance.colors.colError : Appearance.colors.colPrimary
                        Layout.fillWidth: true
                        spacing: 12

                        MaterialSymbol {
                            Layout.alignment: Qt.AlignTop
                            text: fact.modelData.symbol
                            fill: 1
                            iconSize: Appearance.font.pixelSize.huge
                            color: fact.tint
                        }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 0
                            StyledText {
                                text: fact.modelData.label
                                color: Appearance.colors.colOnSurfaceVariant
                                font.pixelSize: Appearance.font.pixelSize.smaller
                            }
                            StyledText {
                                Layout.fillWidth: true
                                wrapMode: Text.Wrap
                                text: fact.modelData.text
                                color: fact.modelData.alarming ? Appearance.colors.colError : Appearance.colors.colOnLayer0
                            }
                        }
                    }
                }
            }
        }
    }

    RowLayout {
        id: actions
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        spacing: 8

        PillButton {
            objectName: "back"
            symbol: "arrow_back"
            label: root.store.tr("Back")
            onClicked: root.closed()
        }
        Item {
            Layout.fillWidth: true
        }
        PillButton {
            readonly property string address: root.store.localized(root.entry?.docs)
            visible: /^https:\/\//.test(address)
            symbol: "open_in_new"
            label: root.store.tr("Guide")
            onClicked: Qt.openUrlExternally(address)
        }
        PillButton {
            visible: root.present !== null && !root.store.isBusy(root.moduleId)
            symbol: "delete"
            label: root.store.tr("Remove")
            onClicked: root.store.requestRemove(root.moduleId)
        }
        PillButton {
            visible: root.present !== null && !root.store.isBusy(root.moduleId)
            symbol: "tune"
            label: root.store.tr("Settings")
            tone: "tonal"
            onClicked: root.settingsRequested()
        }
        InstallButton {
            store: root.store
            moduleId: root.moduleId
        }
    }
}
