// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common.widgets

/* One module picture, never larger than it was drawn. */
StyledImage {
    id: root

    property var picture: null
    property real maxWidth: Infinity
    property real maxHeight: Infinity
    readonly property real fit: root.picture
        ? Math.min(1, root.maxWidth / root.picture.width, root.maxHeight / root.picture.height) : 0

    width: root.picture ? Math.round(root.picture.width * root.fit) : 0
    height: root.picture ? Math.round(root.picture.height * root.fit) : 0
    source: root.picture ? "file://" + root.picture.path : ""
    fillMode: Image.PreserveAspectFit
    mipmap: true
    // The files are twice the drawn size; mipmaps handle the rest.
    sourceSize: undefined
}
