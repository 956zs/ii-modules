// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
import QtQuick
import qs.modules.common

/* The user's own wallpaper behind module pictures. */
Rectangle {
    id: root

    readonly property string path: {
        const wallpaper = Config.options.background?.wallpaperPath ?? "";
        const moving = /\.(mp4|webm|mkv|avi|mov)$/i.test(wallpaper);
        return moving ? Config.options.background?.thumbnailPath ?? "" : wallpaper;
    }

    color: Appearance.m3colors.m3secondaryContainer
    clip: true

    Image {
        anchors.fill: parent
        asynchronous: true
        fillMode: Image.PreserveAspectCrop
        // One size for every use, so the cards share one decoded picture.
        sourceSize.width: 1280
        source: root.path === "" ? "" : Qt.resolvedUrl(root.path.startsWith("/") ? "file://" + root.path : root.path)
    }
}
