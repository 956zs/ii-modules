// IIMP settings page — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets
import qs.mod.iimp.store

/*
 * Browse, install, arrange and update modules. The parts are in store/; this
 * file only decides which of them is on screen. StoreModel does the work.
 */
FocusScope {
    id: root

    property string tab: "browse"
    // The module whose detail page covers the tabs.
    property string detailId: ""

    focus: true

    function go(tab) {
        root.detailId = "";
        root.tab = tab;
    }

    function openSettings(id) {
        installedPage.wantedId = id;
        search.text = "";
        root.go("installed");
    }

    Keys.onEscapePressed: event => {
        if (storeModel.dialog)
            storeModel.dialog = null;
        else if (search.text !== "")
            search.text = "";
        else if (root.detailId !== "")
            root.detailId = "";
        else
            event.accepted = false;
    }
    Keys.onPressed: event => {
        if (event.key === Qt.Key_F && event.modifiers === Qt.ControlModifier && root.detailId === "") {
            search.focusInput();
            event.accepted = true;
        }
    }

    StoreModel {
        id: storeModel
        objectName: "store"
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 16
        spacing: 12

        Notice {
            Layout.fillWidth: true
            visible: storeModel.wantsReapply
            symbol: "build"
            message: storeModel.tr(storeModel.health?.wiped ? "A dots-hyprland update removed the modules"
                : storeModel.health?.returning ? "A module that did not work before can be used again" : "Some module files are damaged")
            action: storeModel.isBusy("") ? storeModel.stageText("") : storeModel.tr("Reapply")
            busy: storeModel.isBusy("")
            onActed: storeModel.reapply()
        }

        RowLayout {
            Layout.fillWidth: true
            visible: root.detailId === ""
            spacing: 8

            TabPill {
                symbol: "explore"
                label: storeModel.tr("Browse")
                toggled: root.tab === "browse"
                onClicked: root.go("browse")
            }
            TabPill {
                symbol: "check_circle"
                label: storeModel.tr("Installed")
                count: storeModel.installed.length
                toggled: root.tab === "installed"
                onClicked: root.go("installed")
            }
            TabPill {
                symbol: "upgrade"
                label: storeModel.tr("Updates")
                count: storeModel.updates.length
                toggled: root.tab === "updates"
                onClicked: root.go("updates")
            }
            Item {
                Layout.fillWidth: true
            }
            SearchField {
                id: search
                store: storeModel
                Layout.fillWidth: true
                Layout.maximumWidth: 280
            }
        }

        Item {
            id: body
            Layout.fillWidth: true
            Layout.fillHeight: true

            readonly property string view: root.detailId !== "" ? "detail" : root.tab
            onViewChanged: arrive.restart()

            ParallelAnimation {
                id: arrive
                NumberAnimation {
                    target: body
                    property: "opacity"
                    from: 0
                    to: 1
                    duration: Appearance.animation.elementMoveFast.duration
                }
                NumberAnimation {
                    target: slide
                    property: "y"
                    from: 12
                    to: 0
                    duration: Appearance.animation.elementMoveEnter.duration
                    easing.type: Appearance.animation.elementMoveEnter.type
                    easing.bezierCurve: Appearance.animation.elementMoveEnter.bezierCurve
                }
            }
            transform: Translate {
                id: slide
            }

            BrowsePage {
                anchors.fill: parent
                visible: body.view === "browse"
                store: storeModel
                query: search.text
                onOpened: id => root.detailId = id
                onSearchCleared: search.text = ""
            }
            InstalledPage {
                id: installedPage
                anchors.fill: parent
                visible: body.view === "installed"
                store: storeModel
                query: search.text
                onPicked: id => wantedId = id
                onDetailRequested: id => root.detailId = id
                onSearchCleared: search.text = ""
                onBrowseRequested: root.go("browse")
            }
            UpdatesPage {
                anchors.fill: parent
                visible: body.view === "updates"
                store: storeModel
                query: search.text
                onOpened: id => root.detailId = id
            }
            Loader {
                anchors.fill: parent
                active: root.detailId !== ""
                sourceComponent: ModuleDetail {
                    store: storeModel
                    moduleId: root.detailId
                    onClosed: root.detailId = ""
                    onSettingsRequested: root.openSettings(moduleId)
                }
            }
        }
    }

    StoreToast {
        store: storeModel
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 24
    }

    StoreDialog {
        store: storeModel
        anchors.fill: parent
        radius: Appearance.rounding.windowRounding
    }
}
