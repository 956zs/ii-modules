import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets
import qs.services
import qs.mod.animation_tuner
import "MotionMath.js" as MotionMath

/*
 * Speed and feel for everything, on a small desktop that shows the result.
 * Every choice is saved at once; a single motion can be changed further down.
 */
SettingsKit.Page {
    id: root

    readonly property var catalog: MotionMath.tokenCatalog()
    property var draft: MotionMath.defaultDocument()
    property string savedJson: ""
    // What was saved before, latest last.
    property var past: []
    property bool unreadable: false
    property string token: "elementMove"

    readonly property bool off: root.draft.reducedMotion
    readonly property string speed: MotionMath.speedOf(root.draft)
    readonly property string feel: MotionMath.feelOf(root.draft)
    readonly property var stock: root.catalog.find(motion => motion.id === root.token)
    readonly property var current: MotionMath.motionOf(root.draft, root.token)
    readonly property var motions: {
        const motions = {}
        for (const motion of root.catalog) {
            motions[motion.id] = MotionMath.motionOf(root.draft, motion.id)
            if (root.off) motions[motion.id].durationMs = 0
        }
        return motions
    }

    function load(serialized) {
        const parsed = MotionMath.parseDocument(serialized)
        root.draft = JSON.parse(JSON.stringify(parsed.document))
        root.savedJson = serialized
        root.unreadable = !parsed.ok
        if (root.speed === "" || root.feel === "") each.open = true
    }

    function save(next) {
        const serialized = JSON.stringify(next)
        root.draft = next
        if (serialized === root.savedJson || !MotionMath.validateDocument(next).ok) return
        const before = root.savedJson
        // First, so that the write below is not taken for someone else's.
        root.savedJson = serialized
        if (!cfg.commit(serialized)) return
        root.past = root.past.concat([before]).slice(-50)
        root.unreadable = false
    }

    function undo() {
        if (root.past.length === 0) return
        const before = root.past[root.past.length - 1]
        root.past = root.past.slice(0, -1)
        root.load(before)
        cfg.commit(before)
    }

    function change(patch) {
        return MotionMath.withMotion(root.draft, root.token, patch)
    }

    function saveCurve() {
        const next = JSON.parse(JSON.stringify(root.draft))
        const names = next.customPresets.map(preset => preset.name)
        let number = 1
        while (names.includes(Translation.tr("My curve %1").arg(number))) ++number
        next.customPresets.push({ name: Translation.tr("My curve %1").arg(number), bezierCurve: root.current.bezierCurve })
        root.save(next)
    }

    function removeCurve(index) {
        const next = JSON.parse(JSON.stringify(root.draft))
        next.customPresets.splice(index, 1)
        root.save(next)
    }

    ConfigLoader {
        id: cfg
        writable: true
        onReadyChanged: if (ready) root.load(documentJson)
        onDocumentJsonChanged: if (ready && documentJson !== root.savedJson) root.load(documentJson)
    }

    StyledText {
        Layout.fillWidth: true
        visible: root.unreadable
        wrapMode: Text.Wrap
        text: Translation.tr("The saved settings are damaged, so the desktop uses its own motion. The next choice replaces them.")
        color: Appearance.m3colors.m3error
    }

    MotionStage {
        Layout.fillWidth: true
        motions: root.motions
        only: each.open && !root.off ? root.token : ""
    }

    SettingsKit.Group {
        SettingsKit.Choice {
            label: Translation.tr("Speed")
            chosen: root.speed
            onPicked: value => root.save(MotionMath.withSpeed(root.draft, value))
            choices: [
                { value: "off", label: Translation.tr("Off"), symbol: "motion_photos_off" },
                { value: "fast", label: Translation.tr("Fast"), symbol: "bolt" },
                { value: "stock", label: Translation.tr("Default") },
                { value: "slow", label: Translation.tr("Slow"), symbol: "slow_motion_video" },
            ]
        }
        SettingsKit.Choice {
            visible: !root.off
            label: Translation.tr("Feel")
            chosen: root.feel
            onPicked: value => root.save(MotionMath.withFeel(root.draft, value))
            choices: [
                { value: "smooth", label: Translation.tr("Smooth"), symbol: "line_curve" },
                { value: "stock", label: Translation.tr("Default") },
                { value: "bouncy", label: Translation.tr("Bouncy"), symbol: "sports_basketball" },
            ]
        }
    }

    SettingsKit.Group {
        id: each
        visible: !root.off
        title: Translation.tr("Adjust one by one")
        foldable: true
        tools: IconButton {
            symbol: "undo"
            hint: Translation.tr("Undo")
            enabled: root.past.length > 0
            onClicked: root.undo()
        }

        SettingsKit.Choice {
            label: Translation.tr("Motion")
            chosen: root.token
            onPicked: value => root.token = value
            choices: MotionMath.shownMotions().map(motion => ({ value: motion.id, label: Translation.tr(motion.label), symbol: motion.symbol }))
        }

        SettingsKit.Line {
            label: Translation.tr("Duration")

            StyledSlider {
                Layout.fillWidth: false
                Layout.preferredWidth: 240
                configuration: StyledSlider.Configuration.XS
                from: 0
                to: 1500
                stepSize: 10
                snapMode: StyledSlider.SnapAlways
                stopIndicatorValues: [root.stock.durationMs]
                value: root.current.durationMs
                tooltipContent: Translation.tr("%1 ms").arg(Math.round(value))
                Accessible.name: Translation.tr("Duration")
                onMoved: {
                    root.draft = root.change({ durationMs: value })
                    if (!pressed) root.save(root.draft)
                }
                onPressedChanged: if (!pressed) root.save(root.draft)
            }
            StyledText {
                Layout.preferredWidth: 60
                horizontalAlignment: Text.AlignRight
                text: Translation.tr("%1 ms").arg(root.current.durationMs)
                color: Appearance.colors.colOnSurfaceVariant
            }
            IconButton {
                symbol: "restart_alt"
                hint: Translation.tr("Back to default")
                enabled: root.current.durationMs !== root.stock.durationMs
                onClicked: root.save(root.change({ durationMs: root.stock.durationMs }))
            }
        }

        SettingsKit.Line {
            label: Translation.tr("Curve")
            // Always below the name.
            wanted: 100000

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 12

                Flow {
                    id: curves
                    Layout.fillWidth: true
                    spacing: 4

                    readonly property var stockCurves: [
                        { name: Translation.tr("Expressive fast"), curve: [0.42, 1.67, 0.21, 0.9, 1, 1] },
                        { name: Translation.tr("Expressive default"), curve: [0.38, 1.21, 0.22, 1, 1, 1] },
                        { name: Translation.tr("Expressive slow"), curve: [0.39, 1.29, 0.35, 0.98, 1, 1] },
                        { name: Translation.tr("Expressive effects"), curve: [0.34, 0.8, 0.34, 1, 1, 1] },
                        { name: Translation.tr("Emphasized"), curve: [0.05, 0, 2 / 15, 0.06, 1 / 6, 0.4, 5 / 24, 0.82, 0.25, 1, 1, 1] },
                        { name: Translation.tr("Emphasized accelerate"), curve: [0.3, 0, 0.8, 0.15, 1, 1] },
                        { name: Translation.tr("Emphasized decelerate"), curve: [0.05, 0.7, 0.1, 1, 1, 1] },
                        { name: Translation.tr("Standard"), curve: [0.2, 0, 0, 1, 1, 1] },
                        { name: Translation.tr("Standard accelerate"), curve: [0.3, 0, 1, 1, 1, 1] },
                        { name: Translation.tr("Standard decelerate"), curve: [0, 0, 0, 1, 1, 1] },
                    ]
                    readonly property bool known: stockCurves.map(preset => preset.curve)
                        .concat(root.draft.customPresets.map(preset => preset.bezierCurve))
                        .some(curve => MotionMath.sameCurve(curve, root.current.bezierCurve))

                    // By index: modelData would hand the curve over as something that is no Array.
                    Repeater {
                        model: curves.stockCurves.length
                        CurveTile {
                            required property int index
                            curve: curves.stockCurves[index].curve
                            name: curves.stockCurves[index].name
                            toggled: MotionMath.sameCurve(curve, root.current.bezierCurve)
                            onClicked: root.save(root.change({ bezierCurve: curve }))
                        }
                    }
                    Repeater {
                        model: root.draft.customPresets.length
                        CurveTile {
                            required property int index
                            curve: root.draft.customPresets[index]?.bezierCurve ?? []
                            name: root.draft.customPresets[index]?.name ?? ""
                            removeHint: Translation.tr("Remove")
                            toggled: MotionMath.sameCurve(curve, root.current.bezierCurve)
                            onClicked: root.save(root.change({ bezierCurve: curve }))
                            onRemoved: root.removeCurve(index)
                        }
                    }
                    IconButton {
                        visible: !curves.known
                        implicitWidth: 56
                        implicitHeight: 48
                        buttonRadius: Appearance.rounding.small
                        colBackground: Appearance.colors.colLayer4
                        colBackgroundHover: Appearance.colors.colLayer4Hover
                        symbol: "add"
                        hint: Translation.tr("Save this curve")
                        onClicked: root.saveCurve()
                    }
                }

                BezierEditor {
                    Layout.fillWidth: true
                    curve: root.current.bezierCurve
                    baselineCurve: root.stock.bezierCurve
                    onCurveEdited: curve => root.draft = root.change({ bezierCurve: curve })
                    onCurveSettled: curve => root.save(root.change({ bezierCurve: curve }))
                }
            }
        }
    }
}
