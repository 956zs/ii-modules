import qs.modules.common
import qs.services
import QtQuick
import QtQuick.Layouts

Item { // Notification item area
    id: root
    property var notificationObject

    ColumnLayout {
        id: contentColumn

            ColumnLayout {
                Item {
                    StyledFlickable { // Notification actions
                        id: actionsFlickable
                    }
                }
            }
    }
}
