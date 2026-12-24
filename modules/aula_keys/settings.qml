import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.modules.common
import qs.modules.common.widgets
import qs.mod.aula_keys
import qs.services
import "AulaKeysLogic.js" as Logic

// Options live in ~/.config/illogical-impulse/modules/aula_keys.json; the
// window slot (main.qml) owns the file and reacts to every change.
SettingsKit.Page {
    id: page

    readonly property bool follows: cfg.options.mode === "playing" || cfg.options.mode === "focused"
    readonly property var presets: [Logic.PRESETS.standard, Logic.PRESETS.mania4k, Logic.PRESETS.mania7k]
    property bool ownKeys: false

    ConfigLoader {
        id: cfg
    }

    // A small screen: the key block sits where it is clicked.
    component ScreenPlace: Rectangle {
        id: place

        property string chosen: ""

        signal picked(string corner)

        implicitWidth: 156
        implicitHeight: 88
        radius: Appearance.rounding.small
        color: Appearance.colors.colLayer4

        Grid {
            id: spots
            anchors.fill: parent
            anchors.margins: 4
            columns: 3

            Repeater {
                model: [
                    { corner: "topLeft", name: Translation.tr("Top left") },
                    { corner: "topCenter", name: Translation.tr("Top centre") },
                    { corner: "topRight", name: Translation.tr("Top right") },
                    { corner: "bottomLeft", name: Translation.tr("Bottom left") },
                    { corner: "bottomCenter", name: Translation.tr("Bottom centre") },
                    { corner: "bottomRight", name: Translation.tr("Bottom right") },
                ]

                MouseArea {
                    id: spot
                    required property var modelData
                    readonly property bool chosen: modelData.corner === place.chosen
                    width: spots.width / 3
                    height: spots.height / 2
                    hoverEnabled: true
                    activeFocusOnTab: true
                    cursorShape: Qt.PointingHandCursor
                    Accessible.role: Accessible.RadioButton
                    Accessible.name: modelData.name
                    Accessible.checked: chosen
                    onClicked: place.picked(modelData.corner)
                    Keys.onSpacePressed: place.picked(modelData.corner)

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 2
                        radius: Appearance.rounding.unsharpenmore
                        color: spot.chosen ? Appearance.colors.colPrimary
                            : spot.containsMouse ? Appearance.colors.colLayer4Hover : "transparent"
                        border.width: spot.activeFocus ? 2 : 0
                        border.color: Appearance.colors.colPrimary
                    }
                    Rectangle {
                        anchors.centerIn: parent
                        visible: !spot.chosen
                        width: 6
                        height: 6
                        radius: 3
                        color: Appearance.colors.colOnSurfaceVariant
                    }
                    StyledToolTip {
                        extraVisibleCondition: spot.containsMouse
                        text: spot.modelData.name
                    }
                }
            }
        }
    }

    SettingsKit.Group {
        SettingsKit.Choice {
            label: Translation.tr("Show")
            chosen: cfg.options.mode
            onPicked: value => cfg.options.mode = value
            choices: [
                { value: "playing", label: Translation.tr("While playing") },
                { value: "focused", label: Translation.tr("While osu! is focused") },
                { value: "always", label: Translation.tr("Always") },
                { value: "off", label: Translation.tr("Off") },
            ]
        }
        SettingsKit.Toggle {
            visible: page.follows
            label: Translation.tr("Also on the results screen")
            checked: Logic.normalizeKeepAfterPlay(cfg.options.keepAfterPlay) === "results"
            onToggled: value => cfg.options.keepAfterPlay = value ? "results" : "delay"
        }
        SettingsKit.Number {
            visible: page.follows
            label: Translation.tr("Hide after")
            value: cfg.options.hideDelaySecs
            from: 0
            to: 60
            unit: "s"
            onEdited: value => cfg.options.hideDelaySecs = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("KPS on the bar")
            checked: cfg.options.barShowKps
            onToggled: value => cfg.options.barShowKps = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Keys")

        SettingsKit.Choice {
            id: keys
            readonly property bool own: page.ownKeys || !page.presets.includes(cfg.options.keys)
            label: Translation.tr("Game mode")
            chosen: own ? "" : cfg.options.keys
            choices: [
                { value: Logic.PRESETS.standard, label: Translation.tr("osu! standard") },
                { value: Logic.PRESETS.mania4k, label: Translation.tr("mania 4K") },
                { value: Logic.PRESETS.mania7k, label: Translation.tr("mania 7K") },
                { value: "", label: Translation.tr("Custom") },
            ]
            onPicked: value => {
                page.ownKeys = value === "";
                if (value !== "")
                    cfg.options.keys = value;
            }
        }
        SettingsKit.Words {
            visible: keys.own
            lengthy: true
            label: Translation.tr("Own keys")
            hint: Translation.tr("Such as KeyZ, Digit1, Space or Semicolon, from left to right")
            text: cfg.options.keys
            placeholder: "KeyZ,KeyX"
            onEdited: value => cfg.options.keys = value
        }
        SettingsKit.Choice {
            label: Translation.tr("How far a key is pressed")
            chosen: cfg.options.travelStyle
            onPicked: value => cfg.options.travelStyle = value
            choices: [
                { value: "fill", label: Translation.tr("Fill") },
                { value: "bar", label: Translation.tr("Side bar") },
                { value: "off", label: Translation.tr("Off") },
            ]
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Place and size")

        SettingsKit.Line {
            label: Translation.tr("Position")
            ScreenPlace {
                chosen: Logic.normalizeCorner(cfg.options.corner)
                onPicked: corner => cfg.options.corner = corner
            }
        }
        SettingsKit.Choice {
            readonly property var names: Quickshell.screens.map(screen => screen.name)
            // The chosen one stays in the list while it is unplugged.
            readonly property var offered: cfg.options.monitor === "" || names.includes(cfg.options.monitor)
                ? names : names.concat([cfg.options.monitor])
            visible: offered.length > 1
            label: Translation.tr("Screen")
            chosen: cfg.options.monitor
            onPicked: value => cfg.options.monitor = value
            choices: [{ value: "", label: Translation.tr("First") }].concat(offered.map(name => ({ value: name, label: name })))
        }
        SettingsKit.Slide {
            label: Translation.tr("Distance from the edge")
            value: cfg.options.marginPx
            from: 0
            to: 400
            step: 4
            unit: "px"
            onEdited: value => cfg.options.marginPx = value
        }
        SettingsKit.Slide {
            label: Translation.tr("Size")
            value: cfg.options.scalePercent
            from: 50
            to: 300
            step: 10
            unit: "%"
            onEdited: value => cfg.options.scalePercent = value
        }
        SettingsKit.Slide {
            label: Translation.tr("Opacity")
            value: cfg.options.opacityPercent
            from: 20
            to: 100
            step: 5
            unit: "%"
            onEdited: value => cfg.options.opacityPercent = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Counters")

        SettingsKit.Toggle {
            label: Translation.tr("Presses under each key")
            checked: cfg.options.showCounts
            onToggled: value => cfg.options.showCounts = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("KPS, peak and total")
            checked: cfg.options.showStats
            onToggled: value => cfg.options.showStats = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("Start from zero with every map")
            checked: cfg.options.resetOnSession
            onToggled: value => cfg.options.resetOnSession = value
        }
        SettingsKit.Action {
            label: Translation.tr("Start from zero now")
            button: Translation.tr("Reset")
            onTriggered: cfg.options.resetRequest = cfg.options.resetRequest + 1
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Advanced")
        foldable: true

        SettingsKit.Toggle {
            label: Translation.tr("Record plays")
            hint: Translation.tr("For “aulactl replay report”")
            checked: cfg.options.record
            onToggled: value => cfg.options.record = value
        }
        SettingsKit.Number {
            label: Translation.tr("Updates per key")
            hint: Translation.tr("0 leaves it to aulactl")
            value: cfg.options.depthHz
            from: 0
            to: 1000
            step: 10
            unit: "Hz"
            onEdited: value => cfg.options.depthHz = value
        }
        SettingsKit.Words {
            label: Translation.tr("aulactl command")
            text: cfg.options.binary
            placeholder: "aulactl"
            onEdited: value => cfg.options.binary = value.trim() || "aulactl"
        }
    }
}
