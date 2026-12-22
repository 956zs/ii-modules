// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick

/* Install or update, whichever applies; nothing when the module is current. */
PillButton {
    id: root

    required property var store
    required property string moduleId
    property bool compact: false
    readonly property bool working: root.store.isBusy(root.moduleId)
    readonly property bool isUpdate: root.store.updateOf(root.moduleId) !== null
    readonly property string verb: root.store.tr(root.isUpdate ? "Update" : "Install")

    visible: root.working || root.isUpdate || root.store.module(root.moduleId) === null
    enabled: !root.working
    opacity: 1
    tone: "primary"
    busy: root.working
    symbol: root.isUpdate ? "upgrade" : "download"
    label: root.compact ? "" : root.working ? root.store.stageText(root.moduleId) : root.verb
    hint: root.compact ? `${root.working ? root.store.stageText(root.moduleId) : root.verb}` : ""
    onClicked: root.store.requestInstall(root.moduleId)
}
