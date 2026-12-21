pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Notifications

Singleton {
    id: root

    component Notif: QtObject {
        required property int notificationId
        property Notification notification
        property bool popup: false
    }

    property bool silent: false
    property list<Notif> list: []

    NotificationServer {
        id: notifServer
        actionsSupported: true
        persistenceSupported: true
    }

    function timeoutNotification(id) {
        const index = root.list.findIndex((notif) => notif.notificationId === id);
        if (root.list[index] != null)
            root.list[index].popup = false;
    }
}
