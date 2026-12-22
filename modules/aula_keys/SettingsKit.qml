// Vendored from lib/SettingsKit.qml in the ii-modules repository, where
// lib/README.md shows how to use it. Every copy is identical: change that file,
// then run tools/lib-sync/check-settingskit.mjs --write.
//
// The rows of a settings page: name on the left, control on the right, related
// rows in one group. A row reports only what the user did, never a value that
// was just loaded.
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

QtObject {
    component Page: ColumnLayout {
        spacing: 20
    }

    component Group: ColumnLayout {
        id: group

        property string title: ""
        property bool foldable: false
        property bool open: !foldable
        // Small buttons at the end of the title.
        property alias tools: tools.data
        default property alias content: lines.data

        Layout.fillWidth: true
        spacing: 8

        RowLayout {
            visible: group.title !== ""
            Layout.fillWidth: true
            spacing: 4

            RippleButton {
                enabled: group.foldable
                opacity: 1
                Layout.fillWidth: true
                implicitHeight: group.foldable ? 36 : heading.implicitHeight
                padding: 0
                leftPadding: 16
                rightPadding: 16
                buttonRadius: Appearance.rounding.small
                Accessible.name: group.title
                onClicked: group.open = !group.open

                contentItem: RowLayout {
                    spacing: 4
                    StyledText {
                        id: heading
                        text: group.title
                        color: Appearance.colors.colPrimary
                        font.weight: Font.Medium
                    }
                    MaterialSymbol {
                        visible: group.foldable
                        text: group.open ? "expand_less" : "expand_more"
                        iconSize: Appearance.font.pixelSize.larger
                        color: Appearance.colors.colPrimary
                    }
                    Item {
                        Layout.fillWidth: true
                    }
                }
            }
            RowLayout {
                id: tools
                spacing: 4
            }
        }

        ColumnLayout {
            id: lines
            visible: group.open
            Layout.fillWidth: true
            spacing: 2
        }
    }

    // One setting. The control goes below the name when both do not fit side by side.
    component Line: Rectangle {
        id: line

        property string label: ""
        property string hint: ""
        property bool tappable: false
        // How wide the control would like to be.
        property real wanted: slot.implicitWidth
        readonly property real room: width - 32
        readonly property bool stacked: wanted > room - Math.min(name.implicitWidth, room * 0.45) - 16
        readonly property bool first: y < 1
        readonly property bool last: y + height > (parent?.height ?? 0) - 1
        default property alias control: slot.data

        signal tapped

        Layout.fillWidth: true
        implicitHeight: Math.max(56, body.implicitHeight + 20)
        opacity: enabled ? 1 : 0.4
        color: tappable && area.containsMouse ? Appearance.colors.colLayer3Hover : Appearance.colors.colLayer3
        topLeftRadius: first ? Appearance.rounding.normal : Appearance.rounding.unsharpenmore
        topRightRadius: topLeftRadius
        bottomLeftRadius: last ? Appearance.rounding.normal : Appearance.rounding.unsharpenmore
        bottomRightRadius: bottomLeftRadius

        MouseArea {
            id: area
            anchors.fill: parent
            enabled: line.tappable
            hoverEnabled: true
            cursorShape: line.tappable ? Qt.PointingHandCursor : Qt.ArrowCursor
            onClicked: line.tapped()
        }

        GridLayout {
            id: body
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: 16
            anchors.rightMargin: 16
            columns: line.stacked ? 1 : 2
            columnSpacing: 16
            rowSpacing: 8

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2
                StyledText {
                    id: name
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    text: line.label
                    color: Appearance.colors.colOnLayer3
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: line.hint !== ""
                    wrapMode: Text.Wrap
                    text: line.hint
                    color: Appearance.colors.colOnSurfaceVariant
                    font.pixelSize: Appearance.font.pixelSize.smaller
                }
            }
            RowLayout {
                id: slot
                Layout.fillWidth: line.stacked
                Layout.maximumWidth: line.room
                spacing: 12
            }
        }
    }

    component Toggle: Line {
        id: toggle

        property bool checked: false

        signal toggled(bool value)

        tappable: true
        onTapped: toggle.toggled(!toggle.checked)

        StyledSwitch {
            checked: toggle.checked
            Accessible.name: toggle.label
            onClicked: toggle.toggled(checked)
        }
    }

    // `factor` is how many stored units make one shown unit: 1000 for ms shown as s.
    component Number: Line {
        id: number

        property real value: 0
        property real from: 0
        property real to: 100
        property real step: 1
        property real factor: 1
        property string unit: ""

        signal edited(real value)

        SpinBox {
            id: spin

            editable: true
            from: number.from
            to: number.to
            stepSize: number.step
            value: number.value
            implicitWidth: 156
            implicitHeight: 36
            padding: 0
            leftPadding: 36
            rightPadding: 36
            Accessible.name: number.label
            textFromValue: value => {
                // Around zero it is a difference, so it gets its sign.
                const sign = number.from < 0 && value > 0 ? "+" : "";
                const shown = sign + Math.round(value / number.factor * 100) / 100;
                return number.unit === "" ? shown : number.unit === "%" ? `${shown}%` : `${shown} ${number.unit}`;
            }
            valueFromText: text => {
                const read = parseFloat(text.replace(",", "."));
                return isNaN(read) ? spin.value : Math.round(read * number.factor);
            }
            validator: RegularExpressionValidator {
                regularExpression: /^\s*[+-]?\d*[.,]?\d*\D*$/
            }
            onValueModified: number.edited(value)

            background: Rectangle {
                radius: height / 2
                color: Appearance.colors.colLayer4
                border.width: spin.activeFocus ? 2 : 0
                border.color: Appearance.colors.colPrimary
            }
            contentItem: StyledTextInput {
                text: spin.displayText
                color: Appearance.colors.colOnLayer3
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
                selectByMouse: true
                clip: true
                validator: spin.validator
                onActiveFocusChanged: if (activeFocus)
                    selectAll()
                onEditingFinished: text = Qt.binding(() => spin.displayText)
            }
            down.indicator: Stepper {
                x: 0
                symbol: "remove"
                held: spin.down.pressed
                hot: spin.down.hovered
                usable: spin.value > spin.from
            }
            up.indicator: Stepper {
                x: spin.width - width
                symbol: "add"
                held: spin.up.pressed
                hot: spin.up.hovered
                usable: spin.value < spin.to
            }
        }
    }

    component Stepper: Rectangle {
        id: stepper

        property string symbol: ""
        property bool held: false
        property bool hot: false
        property bool usable: true

        implicitWidth: 36
        implicitHeight: 36
        radius: 18
        color: stepper.held ? Appearance.colors.colLayer4Active
            : stepper.hot ? Appearance.colors.colLayer4Hover : Appearance.colors.colLayer4

        MaterialSymbol {
            anchors.centerIn: parent
            text: stepper.symbol
            iconSize: Appearance.font.pixelSize.larger
            color: Appearance.colors.colOnLayer3
            opacity: stepper.usable ? 1 : 0.3
        }
    }

    // For what is judged by eye, like a size, instead of by number.
    component Slide: Line {
        id: slide

        property real value: 0
        property real from: 0
        property real to: 100
        property real step: 1
        property string unit: ""

        signal edited(real value)

        StyledSlider {
            Layout.fillWidth: slide.stacked
            Layout.preferredWidth: 200
            configuration: StyledSlider.Configuration.XS
            stopIndicatorValues: []
            from: slide.from
            to: slide.to
            stepSize: slide.step
            snapMode: StyledSlider.SnapAlways
            value: slide.value
            tooltipContent: shown.text
            Accessible.name: slide.label
            onMoved: slide.edited(Math.round(value))
        }
        StyledText {
            id: shown
            Layout.preferredWidth: 52
            horizontalAlignment: Text.AlignRight
            text: slide.unit === "%" ? `${slide.value}%` : `${slide.value} ${slide.unit}`
            color: Appearance.colors.colOnSurfaceVariant
        }
    }

    // choices: [{ value, label, symbol }]
    component Choice: Line {
        id: choice

        property var choices: []
        property var chosen: undefined

        signal picked(var value)

        wanted: {
            let sum = 0;
            // The number of children is read so that this runs again as they appear.
            for (let i = 0; i < chips.count && flow.children.length > 0; i++)
                sum += (chips.itemAt(i)?.implicitWidth ?? 0) + (i > 0 ? flow.spacing : 0);
            return sum;
        }

        Flow {
            id: flow
            Layout.preferredWidth: Math.min(choice.wanted + 1, choice.room)
            spacing: 2

            Repeater {
                id: chips
                model: choice.choices.length

                RippleButton {
                    id: chip
                    required property int index
                    readonly property var entry: choice.choices[index] ?? {}
                    readonly property color ink: toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer3

                    implicitHeight: 36
                    implicitWidth: Math.max(44, inside.implicitWidth + 28)
                    padding: 0
                    toggled: entry.value === choice.chosen
                    colBackground: Appearance.colors.colLayer4
                    colBackgroundHover: Appearance.colors.colLayer4Hover
                    colRipple: Appearance.colors.colLayer4Active
                    buttonRadius: toggled || index === 0 || index === chips.count - 1 ? height / 2 : Appearance.rounding.unsharpenmore
                    Accessible.name: entry.label ?? ""
                    onClicked: choice.picked(entry.value)

                    contentItem: Item {
                        Row {
                            id: inside
                            anchors.centerIn: parent
                            spacing: 6
                            MaterialSymbol {
                                visible: text !== ""
                                anchors.verticalCenter: parent.verticalCenter
                                text: chip.entry.symbol ?? ""
                                iconSize: Appearance.font.pixelSize.larger
                                color: chip.ink
                            }
                            StyledText {
                                visible: text !== ""
                                anchors.verticalCenter: parent.verticalCenter
                                text: chip.entry.label ?? ""
                                color: chip.ink
                            }
                        }
                    }
                }
            }
        }
    }

    // `lengthy` gives the field a line of its own.
    component Words: Line {
        id: words

        property string text: ""
        property string placeholder: ""
        property bool lengthy: false

        signal edited(string value)

        wanted: words.lengthy ? 100000 : 220

        Rectangle {
            Layout.fillWidth: words.stacked
            implicitWidth: 220
            implicitHeight: 36
            radius: Appearance.rounding.small
            color: Appearance.colors.colLayer4
            border.width: field.activeFocus ? 2 : 0
            border.color: Appearance.colors.colPrimary

            StyledTextInput {
                id: field
                anchors.fill: parent
                anchors.leftMargin: 12
                anchors.rightMargin: 12
                verticalAlignment: Text.AlignVCenter
                selectByMouse: true
                clip: true
                text: words.text
                color: Appearance.colors.colOnLayer3
                Accessible.name: words.label
                onEditingFinished: {
                    if (text !== words.text)
                        words.edited(text);
                    // Shows what was kept, also when that is the old value.
                    text = Qt.binding(() => words.text);
                }
            }
            StyledText {
                anchors.fill: field
                visible: field.text === ""
                verticalAlignment: Text.AlignVCenter
                elide: Text.ElideRight
                text: words.placeholder
                color: Appearance.colors.colOnSurfaceVariant
            }
        }
    }

    component Action: Line {
        id: action

        property string button: ""

        signal triggered

        RippleButton {
            implicitHeight: 36
            implicitWidth: caption.implicitWidth + 32
            padding: 0
            buttonRadius: 18
            colBackground: Appearance.colors.colLayer4
            colBackgroundHover: Appearance.colors.colLayer4Hover
            colRipple: Appearance.colors.colLayer4Active
            Accessible.name: action.button
            onClicked: action.triggered()
            contentItem: StyledText {
                id: caption
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
                text: action.button
                color: Appearance.colors.colOnLayer3
            }
        }
    }

    // The module's tile in the right sidebar. The list is the shell's own setting.
    component SidebarTile: Toggle {
        id: tile

        property string type: ""

        // Asked for anew each time: a list kept in a property is a copy, and
        // what is written to a copy is lost.
        function list() {
            return Config.options?.sidebar?.quickToggles?.android?.toggles ?? null;
        }

        visible: tile.list() !== null
        checked: Array.from(tile.list() ?? []).some(entry => entry?.type === tile.type)
        onToggled: value => {
            const list = tile.list();
            const at = Array.from(list).findIndex(entry => entry?.type === tile.type);
            if (value && at === -1)
                list.push({ type: tile.type, size: 1 });
            else if (!value && at !== -1)
                list.splice(at, 1);
        }
    }
}
