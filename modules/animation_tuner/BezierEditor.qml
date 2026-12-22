import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets
import qs.services
import "MotionMath.js" as MotionMath

ColumnLayout {
    id: root

    property var curve: [0.2, 0, 0, 1, 1, 1]
    property var baselineCurve: []
    readonly property int segmentCount: Math.floor(curve.length / 6)
    readonly property real minimumY: -2
    readonly property real maximumY: 3
    property bool dragging: false
    // The visible part. It stays put while a handle is dragged.
    property real bottomY: -0.25
    property real topY: 1.25

    // While dragging, then once more when the new curve is final.
    signal curveEdited(var curve)
    signal curveSettled(var curve)

    spacing: 8

    function fit() {
        if (root.dragging) return
        const heights = root.curve.filter((_, index) => index % 2 === 1)
        root.bottomY = Math.max(root.minimumY, Math.min(-0.25, Math.min(...heights) - 0.25))
        root.topY = Math.min(root.maximumY, Math.max(1.25, Math.max(...heights) + 0.25))
    }

    onCurveChanged: root.fit()
    Component.onCompleted: root.fit()

    function pointModel() {
        const points = []
        for (let segment = 0; segment < root.segmentCount; ++segment) {
            const offset = segment * 6
            points.push({ index: offset, end: false }, { index: offset + 2, end: false })
            if (segment < root.segmentCount - 1) points.push({ index: offset + 4, end: true })
        }
        return points
    }

    function pointMoved(index, x, y) {
        const next = Array.from(root.curve)
        const segment = Math.floor(index / 6)
        const isEnd = index % 6 === 4
        let minX = segment === 0 ? 0 : next[segment * 6 - 2]
        let maxX = next[segment * 6 + 4]
        if (isEnd) {
            minX += 0.01
            maxX = next[index + 6] - 0.01
        }
        next[index] = Math.max(minX, Math.min(maxX, x))
        next[index + 1] = Math.max(root.bottomY, Math.min(root.topY, y))
        if (isEnd) {
            next[index - 2] = Math.min(next[index], next[index - 2])
            next[index + 2] = Math.max(next[index], next[index + 2])
        }
        return next
    }

    function nudge(index, dx, dy) {
        root.curveSettled(root.pointMoved(index, root.curve[index] + dx, root.curve[index + 1] + dy))
    }

    function addSegment() {
        if (root.segmentCount >= 4) return
        root.curveSettled(MotionMath.withPoint(root.curve))
    }

    function removeSegment() {
        if (root.segmentCount <= 1) return
        const next = root.curve.slice(0, -6)
        next[next.length - 2] = 1
        next[next.length - 1] = 1
        root.curveSettled(next)
    }

    Rectangle {
        id: plot
        Layout.fillWidth: true
        Layout.preferredHeight: 200
        radius: Appearance.rounding.normal
        color: Appearance.colors.colLayer0

        readonly property real padding: 20
        readonly property real plotWidth: width - padding * 2
        readonly property real plotHeight: height - padding * 2

        function mapX(value) {
            return padding + value * plotWidth
        }
        function mapY(value) {
            return padding + (root.topY - value) / (root.topY - root.bottomY) * plotHeight
        }

        Canvas {
            id: canvas
            anchors.fill: parent
            renderStrategy: Canvas.Cooperative

            readonly property var look: [Appearance.colors.colPrimary, Appearance.colors.colTertiary,
                Appearance.colors.colOutline, Appearance.colors.colOutlineVariant, root.bottomY, root.topY, root.baselineCurve, root.curve]
            onLookChanged: requestPaint()
            onAvailableChanged: if (available) requestPaint()
            onWidthChanged: requestPaint()
            onHeightChanged: requestPaint()

            function line(context, color, width, points) {
                context.beginPath()
                context.strokeStyle = color
                context.lineWidth = width
                points.forEach((point, index) => index === 0
                    ? context.moveTo(plot.mapX(point.x), plot.mapY(point.y)) : context.lineTo(plot.mapX(point.x), plot.mapY(point.y)))
                context.stroke()
            }

            onPaint: {
                const context = getContext("2d")
                context.clearRect(0, 0, width, height)
                for (const y of [0, 1])
                    canvas.line(context, Appearance.colors.colOutlineVariant, 1, [{ x: 0, y }, { x: 1, y }])
                if (!MotionMath.sameCurve(root.baselineCurve, root.curve)) {
                    context.fillStyle = Appearance.colors.colOutline
                    for (const point of MotionMath.sampleBezier(root.baselineCurve, 48)) {
                        context.beginPath()
                        context.arc(plot.mapX(point.x), plot.mapY(point.y), 1.5, 0, Math.PI * 2)
                        context.fill()
                    }
                }
                let start = { x: 0, y: 0 }
                for (let at = 0; at < root.curve.length; at += 6) {
                    const end = { x: root.curve[at + 4], y: root.curve[at + 5] }
                    canvas.line(context, Appearance.colors.colTertiary, 1, [start, { x: root.curve[at], y: root.curve[at + 1] }])
                    canvas.line(context, Appearance.colors.colTertiary, 1, [end, { x: root.curve[at + 2], y: root.curve[at + 3] }])
                    start = end
                }
                canvas.line(context, Appearance.colors.colPrimary, 3, MotionMath.sampleBezier(root.curve, 100))
            }
        }

        // By count: a new list on every move would destroy the handle under the pointer.
        Repeater {
            model: root.pointModel().length
            delegate: Rectangle {
                id: handle
                required property int index
                readonly property var point: root.pointModel()[index] ?? { index: 0, end: false }
                readonly property real pointX: root.curve[point.index] ?? 0
                readonly property real pointY: root.curve[point.index + 1] ?? 0
                property var from: ({ x: 0, y: 0 })

                x: plot.mapX(pointX) - width / 2
                y: plot.mapY(pointY) - height / 2
                width: 20
                height: 20
                radius: handle.point.end ? 5 : 10
                color: handle.point.end ? Appearance.colors.colPrimary : Appearance.colors.colTertiary
                border.width: activeFocus || area.hovered || drag.active ? 3 : 0
                border.color: Appearance.colors.colOnLayer0
                activeFocusOnTab: true

                Accessible.role: Accessible.Slider
                Accessible.name: Translation.tr("Point %1 of the curve").arg(handle.index + 1)
                Accessible.description: Translation.tr("%1, %2. The arrow keys move it, with Shift further.")
                    .arg(handle.pointX.toFixed(2)).arg(handle.pointY.toFixed(2))
                Accessible.onIncreaseAction: root.nudge(handle.point.index, 0, 0.01)
                Accessible.onDecreaseAction: root.nudge(handle.point.index, 0, -0.01)

                Keys.onPressed: event => {
                    const step = event.modifiers & Qt.ShiftModifier ? 0.1 : 0.01
                    if (event.key === Qt.Key_Left) root.nudge(handle.point.index, -step, 0)
                    else if (event.key === Qt.Key_Right) root.nudge(handle.point.index, step, 0)
                    else if (event.key === Qt.Key_Up) root.nudge(handle.point.index, 0, step)
                    else if (event.key === Qt.Key_Down) root.nudge(handle.point.index, 0, -step)
                    else return
                    event.accepted = true
                }

                HoverHandler {
                    id: area
                    cursorShape: drag.active ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                }
                TapHandler {
                    onTapped: handle.forceActiveFocus()
                }
                DragHandler {
                    id: drag
                    target: null
                    onActiveChanged: {
                        if (active) {
                            handle.from = { x: handle.pointX, y: handle.pointY }
                            root.dragging = true
                            return
                        }
                        root.dragging = false
                        root.curveSettled(Array.from(root.curve))
                        root.fit()
                    }
                    onActiveTranslationChanged: if (active) root.curveEdited(root.pointMoved(handle.point.index,
                        handle.from.x + activeTranslation.x / plot.plotWidth,
                        handle.from.y - activeTranslation.y / plot.plotHeight * (root.topY - root.bottomY)))
                }
            }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 4

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 36
            radius: Appearance.rounding.small
            color: Appearance.colors.colLayer4
            border.width: numbers.activeFocus ? 2 : 0
            border.color: Appearance.colors.colPrimary

            StyledTextInput {
                id: numbers
                readonly property string written: MotionMath.formatCurve(root.curve)
                anchors.fill: parent
                anchors.leftMargin: 12
                anchors.rightMargin: 12
                verticalAlignment: Text.AlignVCenter
                selectByMouse: true
                clip: true
                Accessible.name: Translation.tr("Curve as numbers")
                text: written
                color: MotionMath.parseCurve(text) ? Appearance.colors.colOnLayer3 : Appearance.m3colors.m3error
                onWrittenChanged: text = written
                onEditingFinished: {
                    const read = MotionMath.parseCurve(text)
                    // Rounded for reading: leaving the field must not change the curve.
                    if (read && text !== written) root.curveSettled(read)
                    else text = written
                }
            }
        }
        IconButton {
            symbol: "add"
            hint: Translation.tr("Add a point")
            enabled: root.segmentCount < 4
            onClicked: root.addSegment()
        }
        IconButton {
            symbol: "remove"
            hint: Translation.tr("Remove a point")
            enabled: root.segmentCount > 1
            onClicked: root.removeSegment()
        }
        IconButton {
            symbol: "restart_alt"
            hint: Translation.tr("Back to default")
            enabled: !MotionMath.sameCurve(root.baselineCurve, root.curve)
            onClicked: root.curveSettled(root.baselineCurve)
        }
    }
}
