import QtQuick
import qs.modules.common
import qs.modules.common.functions

/*
 * A small desktop on which every motion plays with the values it has now.
 * With `only` just that one plays, so a name never has to be guessed.
 * It rests after a while: a running animation costs CPU for as long as it runs.
 */
Rectangle {
    id: root

    // Token id → { durationMs, bezierCurve }.
    required property var motions
    property string only: ""

    property bool panelOpen: false
    property bool moved: false
    property bool switched: false
    property bool pressed: false
    property bool toggled: false
    property bool grown: false
    property bool scrolled: false
    property int step: 0
    // Four rounds of all motions.
    readonly property int playSteps: 36
    property int stepsLeft: playSteps
    // Never in the middle of a round or with a button held down.
    readonly property bool resting: root.stepsLeft <= 0 && root.step === 0 && !root.pressed

    // Whether the last step has been on the screen. A window that is minimized or on
    // another workspace draws nothing.
    property bool drawn: true
    // Whether the page around it is scrolled to where the stage can be seen. mapToItem()
    // would not notice when something above the stage changes height.
    readonly property bool seen: {
        let top = 0, at = root;
        while (at && at.contentY === undefined) {
            top += at.y;
            at = at.parent;
        }
        return root.visible && (!at || (top < at.height && top + root.height > 0));
    }

    readonly property var steps: ({
        elementMoveEnter: () => root.panelOpen = !root.panelOpen,
        elementMoveFast: () => root.toggled = !root.toggled,
        elementResize: () => root.grown = !root.grown,
        scroll: () => root.scrolled = !root.scrolled,
        elementMoveSmall: () => root.switched = !root.switched,
        elementMove: () => root.moved = !root.moved,
        clickBounce: () => root.pressed = !root.pressed,
    })
    readonly property var order: root.only !== "" ? [root.only]
        : ["elementMoveEnter", "elementMoveFast", "elementResize", "scroll", "elementMoveSmall", "elementMove",
            "clickBounce", "clickBounce", "elementMoveEnter"]
    readonly property list<string> inPanel: ["elementMoveFast", "elementResize", "scroll"]

    function shade(id) {
        return root.only === "" || root.only === id ? 1 : 0.3;
    }

    function advance() {
        const id = root.order[root.step % root.order.length];
        root.steps[id]();
        root.step = (root.step + 1) % root.order.length;
        clock.interval = Math.max(id === "clickBounce" && root.pressed ? 160 : 450, root.motions[id].durationMs + 150);
        root.drawn = false;
        // A step may change nothing that shows, and then no frame would come by itself.
        root.Window.window?.update();
        root.stepsLeft--;
        if (!root.resting)
            clock.restart();
    }

    function replay() {
        root.stepsLeft = root.playSteps;
        if (root.seen)
            clock.restart();
    }

    onOnlyChanged: {
        root.step = 0;
        root.panelOpen = root.inPanel.includes(root.only);
        root.pressed = false;
        clock.interval = 300;
        root.replay();
    }
    // Do not wait out a slow step to show what was just chosen.
    onMotionsChanged: if (clock.running || root.resting) {
        clock.interval = 150;
        root.replay();
    }
    onSeenChanged: if (root.seen) root.stepsLeft = root.playSteps

    implicitHeight: 190
    radius: Appearance.rounding.normal
    color: Appearance.colors.colLayer0
    clip: true
    Accessible.ignored: true

    HoverHandler {
        onHoveredChanged: if (hovered && root.resting) {
            clock.interval = 150;
            root.replay();
        }
    }

    Timer {
        id: clock
        interval: 300
        running: root.seen
        onTriggered: if (root.drawn) root.advance()
    }
    Connections {
        target: root.Window.window
        enabled: !root.drawn
        function onFrameSwapped() {
            root.drawn = true;
            if (root.seen && !root.resting && !clock.running)
                clock.restart();
        }
    }

    component Moves: NumberAnimation {
        property string token
        duration: root.motions[token].durationMs
        easing.type: Easing.BezierSpline
        easing.bezierCurve: root.motions[token].bezierCurve
    }

    // Workspaces.
    Rectangle {
        id: bar
        x: 12
        y: 12
        width: parent.width - 24
        height: 26
        radius: height / 2
        color: Appearance.colors.colLayer1

        Repeater {
            model: 5
            Rectangle {
                required property int index
                x: 14 + index * 20
                anchors.verticalCenter: parent.verticalCenter
                width: 6
                height: 6
                radius: 3
                color: Appearance.colors.colOutline
            }
        }
        Rectangle {
            x: root.switched ? 69 : 9
            anchors.verticalCenter: parent.verticalCenter
            width: 16
            height: 16
            radius: 8
            color: Appearance.colors.colPrimary
            opacity: root.shade("elementMoveSmall")
            Behavior on x {
                Moves {
                    token: "elementMoveSmall"
                }
            }
        }
    }

    // Something large that moves.
    Rectangle {
        x: root.moved ? Math.max(12, root.width - 214 - width - 12) : 12
        y: 50
        width: Math.max(80, root.width * 0.22)
        height: 72
        radius: Appearance.rounding.small
        color: root.only === "elementMove" ? Appearance.colors.colPrimary : Appearance.colors.colSecondaryContainer
        opacity: root.shade("elementMove")
        Behavior on x {
            Moves {
                token: "elementMove"
            }
        }
    }

    // Buttons that give way to the one being pressed.
    Row {
        x: 12
        y: root.height - 12 - 32
        spacing: 4
        opacity: root.shade("clickBounce")

        Repeater {
            model: 3
            Rectangle {
                required property int index
                width: !root.pressed ? 52 : index === 1 ? 72 : 42
                height: 32
                radius: index === 1 ? height / 2 : Appearance.rounding.small
                color: index === 1 ? Appearance.colors.colPrimary : Appearance.colors.colSecondaryContainer
                Behavior on width {
                    Moves {
                        token: "clickBounce"
                    }
                }
            }
        }
    }

    // A panel that comes in from the side.
    Rectangle {
        property real shown: root.panelOpen ? 1 : 0
        x: root.width - (width + 12) * shown
        y: 50
        width: 190
        height: root.height - 62
        radius: Appearance.rounding.small
        color: Appearance.colors.colLayer2
        opacity: root.only === "" || root.inPanel.includes(root.only) ? 1 : root.shade("elementMoveEnter")
        Behavior on shown {
            Moves {
                token: "elementMoveEnter"
            }
        }

        Rectangle {
            x: 12
            y: 12
            width: 44
            height: 26
            radius: 13
            color: root.toggled ? Appearance.colors.colPrimary : ColorUtils.transparentize(Appearance.colors.colPrimary, 0.8)
            opacity: root.shade("elementMoveFast")
            Behavior on color {
                ColorAnimation {
                    duration: root.motions.elementMoveFast.durationMs
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: root.motions.elementMoveFast.bezierCurve
                }
            }
        }
        Rectangle {
            x: 64
            y: 12
            width: root.grown ? 114 : 44
            height: 26
            radius: 13
            color: Appearance.colors.colTertiary
            opacity: root.shade("elementResize")
            Behavior on width {
                Moves {
                    token: "elementResize"
                }
            }
        }
        Item {
            x: 12
            y: 48
            width: parent.width - 24
            height: parent.height - 60
            clip: true
            opacity: root.shade("scroll")

            Column {
                y: root.scrolled ? -48 : 0
                spacing: 8
                Behavior on y {
                    Moves {
                        token: "scroll"
                    }
                }

                Repeater {
                    model: [1, 0.7, 0.85, 0.55, 0.95, 0.65]
                    Rectangle {
                        required property real modelData
                        width: 166 * modelData
                        height: 16
                        radius: 8
                        color: Appearance.colors.colSecondaryContainer
                    }
                }
            }
        }
    }
}
